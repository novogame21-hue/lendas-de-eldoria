/* APIs do jogador autenticado: progressão, inventário, atributos e
 * fortalecimento. O servidor é a única autoridade sobre custos e níveis. */
'use strict';

const db = require('./db');
const Auth = require('./auth');
const Items = require('./items');
const Progression = require('./progression');
const Persistence = require('./persistence');
const Attributes = require('./attributes');
const Upgrades = require('./upgrades');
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

function equippedViews(row) {
    const inventory = Items.normalizeInventory(row.inventory);
    const armor = Items.equippedEntry(inventory, row.armor_uid, row.armor);
    const weapon = Items.equippedEntry(inventory, row.weapon_uid, row.weapon);
    return [armor, weapon].filter(Boolean).map(function (entry) {
        const item = Items.get(entry.id);
        const level = Items.levelOf(entry);
        return {
            uid: entry.uid,
            id: item.id,
            name: item.name,
            rarity: item.rarity,
            icon: item.icon,
            category: item.category,
            upgrade: level,
            bonuses: Upgrades.totalBonuses(item, level)
        };
    });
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
                weapon: row.weapon,
                armor_uid: row.armor_uid || null,
                weapon_uid: row.weapon_uid || null,
                equipment: equippedViews(row)
            }
        });
    }

    if (path === '/api/attributes' && method === 'GET') {
        const row = await load(userId);
        if (!row) { return fail(404, 'Personagem não encontrado.'); }
        const attrs = await Attributes.recalculate(userId);
        const current = await load(userId);
        const equipment = equippedViews(current || row);
        return ok({
            character: { name: row.character_name, level: row.level || 1, xp: row.xp || 0 },
            attributes: attrs,
            equipment: equipment,
            bonuses: equipment.map(function (item) {
                return {
                    uid: item.uid, id: item.id, name: item.name, rarity: item.rarity,
                    upgrade: item.upgrade, bonuses: item.bonuses
                };
            }),
            weapon_uid: (current || row).weapon_uid || null,
            armor_uid: (current || row).armor_uid || null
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

    if (path === '/api/upgrades' && method === 'GET') {
        const row = await load(userId);
        if (!row) { return fail(404, 'Personagem não encontrado.'); }
        const inventory = Items.normalizeInventory(row.inventory);
        return ok({
            config: Upgrades.publicConfig(),
            crystals: Upgrades.crystals(inventory),
            equipment: Upgrades.equipmentForRow(row)
        });
    }

    if (path === '/api/upgrades/preview' && method === 'POST') {
        const result = await Upgrades.preview(userId, body && body.uid);
        if (!result.ok) { return fail(result.status || 400, result.mensagem); }
        return ok(result);
    }

    if (path === '/api/upgrades/apply' && method === 'POST') {
        const result = await Upgrades.strengthen(userId, body && body.uid);
        if (!result.ok) { return fail(result.status || 400, result.mensagem); }
        applyLive(userId, Object.assign({
            inventory: result.inventory,
            attributes: result.attributes,
            mana: result.mana
        }, result.equipped || {}));
        return ok({
            entry: result.entry,
            attributes: result.attributes,
            from_level: result.from_level,
            to_level: result.to_level,
            cost: result.cost,
            crystals: result.crystals
        });
    }

    if (path === '/api/inventory/equip' && method === 'POST') {
        const row = await load(userId);
        if (!row) { return fail(404, 'Personagem não encontrado.'); }
        const inventory = Items.normalizeInventory(row.inventory);
        const entry = body && body.uid
            ? Items.findByUid(inventory, body.uid)
            : inventory.filter(function (e) { return e.id === String(body && body.item_id); })[0];
        if (!entry) { return fail(400, 'Este item não está no inventário.'); }
        const item = Items.get(entry.id);
        if (!item || !Items.isEquipment(item)) { return fail(400, 'Equipamento inválido.'); }

        const patch = item.category === 'arma'
            ? { weapon: item.kind, weapon_uid: entry.uid, weapon_upgrade: Items.levelOf(entry) }
            : { armor: item.kind, armor_uid: entry.uid, armor_upgrade: Items.levelOf(entry) };
        if (item.category === 'arma') {
            await db.query('UPDATE player_data SET weapon = $2, weapon_uid = $3 WHERE user_id = $1',
                [userId, item.kind, entry.uid]);
        } else {
            await db.query('UPDATE player_data SET armor = $2, armor_uid = $3 WHERE user_id = $1',
                [userId, item.kind, entry.uid]);
            const hp = require('./js/formulas').hp(require('./js/properties').getArmorLevel(item.kind));
            await db.query('UPDATE player_data SET hit_points = $2 WHERE user_id = $1', [userId, hp]);
            patch.hit_points = hp;
        }
        const refreshed = await Attributes.recalculate(userId);
        applyLive(userId, Object.assign({}, patch, { attributes: refreshed }));
        return ok({
            equipped: { uid: entry.uid, id: item.id, name: item.name, upgrade: Items.levelOf(entry) },
            armor: patch.armor, weapon: patch.weapon,
            armor_uid: patch.armor_uid, weapon_uid: patch.weapon_uid,
            attributes: refreshed
        });
    }

    if (path === '/api/inventory/unequip' && method === 'POST') {
        const slot = body && body.slot;
        if (slot !== 'arma' && slot !== 'armadura') { return fail(400, 'Slot inválido.'); }
        const patch = slot === 'arma'
            ? { weapon: Types.Entities.SWORD1, weapon_uid: null, weapon_upgrade: 0 }
            : { armor: Types.Entities.CLOTHARMOR, armor_uid: null, armor_upgrade: 0 };
        if (slot === 'arma') {
            await db.query("UPDATE player_data SET weapon = $2, weapon_uid = '' WHERE user_id = $1",
                [userId, patch.weapon]);
        } else {
            await db.query("UPDATE player_data SET armor = $2, armor_uid = '' WHERE user_id = $1",
                [userId, patch.armor]);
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
