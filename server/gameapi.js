/* APIs do jogador autenticado: progressão, inventário e introdução. */
'use strict';

const db = require('./db');
const Auth = require('./auth');
const Items = require('./items');
const Progression = require('./progression');
const Persistence = require('./persistence');
const Attributes = require('./attributes');
const Types = require('./shared/js/gametypes');

let liveUpdater = null;
function setLiveUpdater(fn) { liveUpdater = fn; }

function ok(body) { return { status: 200, body: Object.assign({ ok: true }, body || {}) }; }
function fail(status, message) { return { status, body: { ok: false, mensagem: message } }; }

async function load(userId) {
    const r = await db.query('SELECT * FROM player_data WHERE user_id = $1', [userId]);
    return r.rows[0] || null;
}

function applyLive(userId, patch) {
    if (liveUpdater) {
        try { liveUpdater(userId, patch); } catch (e) { /* ignore */ }
    }
}

async function handle(method, path, body, meta) {
    const user = meta && meta.token ? await Auth.validateToken(meta.token) : null;
    if (!user) { return fail(401, 'Sessão inválida.'); }
    const userId = user.id;

    if (path === '/api/character' && method === 'GET') {
        const row = await load(userId);
        if (!row) { return fail(404, 'Personagem não encontrado.'); }
        return ok({
            character: {
                name: row.character_name,
                level: row.level || 1,
                xp: row.xp || 0,
                xpForNext: Progression.xpForLevel(row.level || 1),
                intro_seen: !!row.intro_seen,
                inventory: Items.normalizeInventory(row.inventory),
                armor: row.armor,
                weapon: row.weapon
            }
        });
    }

    if (path === '/api/attributes' && method === 'GET') {
        const row = await load(userId);
        if (!row) { return fail(404, 'Personagem não encontrado.'); }
        const attrs = await Attributes.recalculate(userId);
        const equipment = [row.armor, row.weapon].map(function (kind) {
            return Items.byKind(kind);
        }).filter(Boolean);
        return ok({
            character: { name: row.character_name, level: row.level || 1, xp: row.xp || 0 },
            attributes: attrs, equipment: equipment,
            bonuses: equipment.map(function (item) {
                return { id: item.id, name: item.name, rarity: item.rarity, bonuses: item.bonuses || {} };
            })
        });
    }

    if (path === '/api/items' && method === 'GET') {
        return ok({
            items: Items.all(), rarities: Items.rarities(),
            recipes: Items.recipes(), stations: Items.stations(), slots: Items.slots()
        });
    }

    if (path === '/api/intro/seen' && method === 'POST') {
        await db.query('UPDATE player_data SET intro_seen = true WHERE user_id = $1', [userId]);
        const player = liveUpdater ? liveUpdater(userId, { introSeen: true }) : null;
        if (player) { Persistence.scheduleSave(player); }
        return ok();
    }

    if (path === '/api/inventory/equip' && method === 'POST') {
        const row = await load(userId);
        if (!row) { return fail(404, 'Personagem não encontrado.'); }
        const item = Items.get(body && body.item_id);
        if (!item || !Items.isEquipment(item)) { return fail(400, 'Equipamento inválido.'); }
        const inventory = Items.normalizeInventory(row.inventory);
        if (!inventory.some((e) => e.id === item.id)) {
            return fail(400, 'Este item não está no inventário.');
        }
        const patch = item.category === 'arma' ? { weapon: item.kind } : { armor: item.kind };
        await db.query(
            'UPDATE player_data SET ' +
            (item.category === 'arma' ? 'weapon' : 'armor') + ' = $2 WHERE user_id = $1',
            [userId, item.kind]
        );
        if (item.category === 'armadura') {
            const hp = require('./js/formulas').hp(require('./js/properties').getArmorLevel(item.kind));
            await db.query('UPDATE player_data SET hit_points = $2 WHERE user_id = $1', [userId, hp]);
            patch.hit_points = hp;
        }
        const refreshed = await Attributes.recalculate(userId);
        applyLive(userId, Object.assign({}, patch, { attributes: refreshed }));
        return ok({ equipped: item.id, armor: patch.armor, weapon: patch.weapon, attributes: refreshed });
    }

    if (path === '/api/inventory/unequip' && method === 'POST') {
        const slot = body && body.slot;
        if (slot !== 'arma' && slot !== 'armadura') { return fail(400, 'Slot inválido.'); }
        const patch = slot === 'arma'
            ? { weapon: Types.Entities.SWORD1 }
            : { armor: Types.Entities.CLOTHARMOR };
        await db.query('UPDATE player_data SET ' +
            (slot === 'arma' ? 'weapon' : 'armor') + ' = $2 WHERE user_id = $1',
            [userId, patch[slot === 'arma' ? 'weapon' : 'armor']]);
        if (slot === 'armadura') {
            const hp = require('./js/formulas').hp(require('./js/properties').getArmorLevel(patch.armor));
            await db.query('UPDATE player_data SET hit_points = $2 WHERE user_id = $1', [userId, hp]);
            patch.hit_points = hp;
        }
        const refreshed = await Attributes.recalculate(userId);
        applyLive(userId, Object.assign({}, patch, { attributes: refreshed }));
        return ok({ unequipped: slot, attributes: refreshed });
    }

    return fail(404, 'Endpoint não encontrado.');
}

module.exports = { handle, setLiveUpdater };
