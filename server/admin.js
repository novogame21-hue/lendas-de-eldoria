/*
 * Administrative modules for Lendas de Eldoria.
 *
 * Every endpoint validates the session AND the administrator flag on the
 * server. The extension is never trusted. New features should add a module via
 * registerModule() and expose its controls in the client panel at the same
 * time; nothing about future mechanics is enabled here.
 */
'use strict';

const db = require('./db');
const Auth = require('./auth');
const Types = require('./shared/js/gametypes');
const Utils = require('./js/utils');
const Formulas = require('./js/formulas');
const Properties = require('./js/properties');
const Items = require('./items');
const Progression = require('./progression');
const Attributes = require('./attributes');
const Upgrades = require('./upgrades');
const map = require('./maps/world_server.json');

const modules = [];
let onlinePlayerUpdater = null;

function registerModule(module) {
    modules.push(module);
}

function setOnlinePlayerUpdater(fn) {
    onlinePlayerUpdater = fn;
}

function fail(status, message) {
    return { status, body: { ok: false, mensagem: message } };
}

function parseJson(value, fallback) {
    if (value == null) { return fallback; }
    if (typeof value !== 'string') { return value; }
    try { return JSON.parse(value); } catch (e) { return fallback; }
}

function ok(body) {
    return { status: 200, body: Object.assign({ ok: true }, body || {}) };
}

async function requireAdmin(meta) {
    if (!meta || !meta.token) { return null; }
    const user = await Auth.validateToken(meta.token);
    if (!user || !user.is_admin) { return null; }
    return user;
}

async function getCharacter(userId) {
    const r = await db.query('SELECT * FROM player_data WHERE user_id = $1', [userId]);
    return r.rows[0] || null;
}

async function ensureCharacter(userId) {
    await db.query('INSERT INTO player_data(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING', [userId]);
}

async function markGenerated(userId, fields) {
    const row = await getCharacter(userId);
    if (!row) { return; }
    const current = typeof row.admin_generated === 'object'
        ? row.admin_generated || {}
        : JSON.parse(row.admin_generated || '{}');
    fields.forEach((field) => { current[field] = true; });
    await db.query('UPDATE player_data SET admin_generated = $2 WHERE user_id = $1',
        [userId, JSON.stringify(current)]);
}

function validKind(kind, type) {
    const n = Number(kind);
    if (!Number.isInteger(n) || n <= 0 || !Types.Entities ||
        Object.values(Types.Entities).indexOf(n) < 0) {
        return false;
    }
    return type === 'armor' ? Types.isArmor(n) : Types.isWeapon(n);
}

function maxHp(armor) {
    return Formulas.hp(Properties.getArmorLevel(armor));
}

function applyOnline(userId, patch) {
    if (onlinePlayerUpdater) {
        try { onlinePlayerUpdater(userId, patch); } catch (e) { /* log below */ }
    }
}

async function audit(user, targetId, action, details, meta) {
    await Auth.logAdminAction(user.id, targetId, action, details, meta && meta.ip);
}

/* --- Módulos existentes ------------------------------------------------- */

registerModule({
    id: 'players',
    routes: [{
        method: 'GET',
        pattern: /^\/api\/admin\/players$/,
        handler: async (ctx) => {
            const r = await db.query(
                `SELECT u.id, u.username, u.is_admin,
                        p.character_name, p.hit_points, p.x, p.y, p.armor, p.weapon, p.admin_generated
                 FROM users u LEFT JOIN player_data p ON p.user_id = u.id
                 ORDER BY u.id LIMIT 200`
            );
            return ok({ players: r.rows });
        }
    }, {
        method: 'GET',
        pattern: /^\/api\/admin\/players\/(\d+)$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            const u = await Auth.getUserById(id);
            if (!u) { return fail(404, 'Jogador não encontrado.'); }
            return ok({ user: u, character: await getCharacter(id) });
        }
    }]
});

registerModule({
    id: 'character',
    routes: [{
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/character$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const patch = {};
            if (ctx.body.name !== undefined) {
                const name = Utils.sanitize(String(ctx.body.name)).substr(0, 20);
                if (!name) { return fail(400, 'Nome inválido.'); }
                patch.character_name = name;
            }
            if (ctx.body.hit_points !== undefined) {
                const hp = Number(ctx.body.hit_points);
                if (!Number.isInteger(hp) || hp < 1 || hp > 10000) {
                    return fail(400, 'Vida deve ser um inteiro entre 1 e 10000.');
                }
                patch.hit_points = hp;
            }
            if (!Object.keys(patch).length) { return fail(400, 'Nenhum campo válido informado.'); }
            const keys = Object.keys(patch);
            await db.query(
                `UPDATE player_data SET ${keys.map((k, i) => k + '=$' + (i + 1)).join(', ')}
                 WHERE user_id = $${keys.length + 1}`,
                keys.map((k) => patch[k]).concat([id])
            );
            await markGenerated(id, keys.filter((k) => k === 'hit_points'));
            applyOnline(id, patch);
            await audit(ctx.user, id, 'character.update', patch, ctx.meta);
            return ok({ character: await getCharacter(id) });
        }
    }]
});

registerModule({
    id: 'equipment',
    routes: [{
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/equipment$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const patch = {};
            if (ctx.body.armor !== undefined) {
                if (!validKind(ctx.body.armor, 'armor')) { return fail(400, 'Armadura inválida.'); }
                patch.armor = Number(ctx.body.armor);
            }
            if (ctx.body.weapon !== undefined) {
                if (!validKind(ctx.body.weapon, 'weapon')) { return fail(400, 'Arma inválida.'); }
                patch.weapon = Number(ctx.body.weapon);
            }
            if (!Object.keys(patch).length) { return fail(400, 'Nenhum equipamento válido informado.'); }
            const keys = Object.keys(patch);
            await db.query(
                `UPDATE player_data SET ${keys.map((k, i) => k + '=$' + (i + 1)).join(', ')}
                 WHERE user_id = $${keys.length + 1}`,
                keys.map((k) => patch[k]).concat([id])
            );
            // O equipamento administrativo é aplicado por categoria; limpa a
            // instância anterior para não herdar um fortalecimento incorreto.
            const uidPatch = {};
            if (patch.weapon) { uidPatch.weapon_uid = ''; }
            if (patch.armor) { uidPatch.armor_uid = ''; }
            if (Object.keys(uidPatch).length) {
                const uidKeys = Object.keys(uidPatch);
                await db.query(
                    `UPDATE player_data SET ${uidKeys.map((k, i) => k + '=$' + (i + 1)).join(', ')}
                     WHERE user_id = $${uidKeys.length + 1}`,
                    uidKeys.map((k) => uidPatch[k]).concat([id])
                );
                Object.assign(patch, uidPatch);
            }
            if (patch.armor) {
                await db.query('UPDATE player_data SET hit_points = $2 WHERE user_id = $1',
                    [id, maxHp(patch.armor)]);
                patch.hit_points = maxHp(patch.armor);
            }
            await markGenerated(id, keys);
            applyOnline(id, patch);
            await audit(ctx.user, id, 'equipment.update', patch, ctx.meta);
            return ok({ character: await getCharacter(id) });
        }
    }]
});

registerModule({
    id: 'position',
    routes: [{
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/position$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const x = Number(ctx.body.x), y = Number(ctx.body.y);
            if (!Number.isInteger(x) || !Number.isInteger(y) ||
                x < 0 || y < 0 || x >= map.width || y >= map.height) {
                return fail(400, 'Posição fora do mapa.');
            }
            await db.query('UPDATE player_data SET x = $2, y = $3 WHERE user_id = $1', [id, x, y]);
            await markGenerated(id, ['x', 'y']);
            applyOnline(id, { x, y });
            await audit(ctx.user, id, 'position.update', { x, y }, ctx.meta);
            return ok({ character: await getCharacter(id) });
        }
    }]
});

registerModule({
    id: 'session',
    routes: [{
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/kick$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            const kicked = Auth.closeActiveConnection(id);
            await audit(ctx.user, id, 'session.kick', { kicked }, ctx.meta);
            return ok({ kicked });
        }
    }]
});

registerModule({
    id: 'progression',
    routes: [{
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/progression$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const row = await getCharacter(id);
            let level = Number(row.level) || 1;
            let xp = Number(row.xp) || 0;
            if (ctx.body.level !== undefined) {
                const n = Number(ctx.body.level);
                if (!Number.isInteger(n) || n < 1 || n > 1000000) {
                    return fail(400, 'Nível inválido.');
                }
                level = n;
            }
            if (ctx.body.add_xp !== undefined) {
                const n = Number(ctx.body.add_xp);
                if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 10000000) {
                    return fail(400, 'Experiência inválida.');
                }
                xp = Math.max(0, xp + n);
            }
            if (ctx.body.xp !== undefined) {
                const n = Number(ctx.body.xp);
                if (!Number.isInteger(n) || n < 0) { return fail(400, 'Experiência inválida.'); }
                xp = n;
            }
            await Progression.setProgress(id, level, xp);
            applyOnline(id, { level, xp });
            await markGenerated(id, ['level', 'xp']);
            await audit(ctx.user, id, 'progression.update',
                { level, xp, add_xp: ctx.body.add_xp }, ctx.meta);
            return ok({ level, xp, xpForNext: Progression.xpForLevel(level) });
        }
    }]
});

registerModule({
    id: 'inventory',
    routes: [{
        method: 'GET',
        pattern: /^\/api\/admin\/players\/(\d+)\/inventory$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            const row = await getCharacter(id);
            return ok({ inventory: row ? Items.normalizeInventory(row.inventory) : [] });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/inventory\/(add|remove)$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]), action = ctx.match[2];
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const row = await getCharacter(id);
            const current = Items.normalizeInventory(row.inventory);
            const result = action === 'add'
                ? Items.addItem(current, ctx.body.item_id, ctx.body.qty)
                : Items.removeItem(current, ctx.body.item_id, ctx.body.qty);
            if (!result.ok) { return fail(400, result.mensagem); }
            await db.query('UPDATE player_data SET inventory = $2 WHERE user_id = $1',
                [id, JSON.stringify(result.inventory)]);
            await markGenerated(id, ['inventory']);
            applyOnline(id, { inventory: result.inventory });
            await audit(ctx.user, id, 'inventory.' + action,
                { item_id: ctx.body.item_id, qty: ctx.body.qty }, ctx.meta);
            return ok({ inventory: result.inventory });
        }
    }]
});

registerModule({
    id: 'catalog',
    routes: [{
        method: 'GET',
        pattern: /^\/api\/admin\/catalog$/,
        handler: async () => ok({
            items: Items.all(), rarities: Items.rarities(),
            recipes: Items.recipes(), stations: Items.stations()
        })
    }]
});

registerModule({
    id: 'intro',
    routes: [{
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/intro\/reset$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            await db.query('UPDATE player_data SET intro_seen = false WHERE user_id = $1', [id]);
            applyOnline(id, { introSeen: false });
            await audit(ctx.user, id, 'intro.reset', {});
            return ok();
        }
    }]
});

registerModule({
    id: 'attributes',
    routes: [{
        method: 'GET',
        pattern: /^\/api\/admin\/players\/(\d+)\/attributes$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const attrs = await Attributes.recalculate(id);
            const row = await getCharacter(id);
            const equipment = Upgrades.equipmentForRow(row);
            return ok({
                attributes: attrs, mana: row.mana, admin_bonuses: parseJson(row.admin_bonuses, {}),
                equipment: equipment.map(i => ({
                    id: i.id, name: i.name, rarity: i.rarity, upgrade: i.upgrade,
                    bonuses: i.bonuses || {}
                }))
            });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/attributes$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const row = await getCharacter(id);
            const bonuses = parseJson(row.admin_bonuses, {});
            if (ctx.body.restore_natural) {
                Object.keys(bonuses).forEach(k => { delete bonuses[k]; });
            }
            if (ctx.body.bonuses && typeof ctx.body.bonuses === 'object') {
                Object.keys(ctx.body.bonuses).forEach(function (key) {
                    if (Attributes.keys().indexOf(key) < 0) { return; }
                    const n = Number(ctx.body.bonuses[key]);
                    if (!Number.isFinite(n) || Math.abs(n) > 100000) { return; }
                    bonuses[key] = n;
                });
            }
            await db.query('UPDATE player_data SET admin_bonuses = $2 WHERE user_id = $1',
                [id, JSON.stringify(bonuses)]);
            if (ctx.body.heal) {
                await db.query('UPDATE player_data SET hit_points = $2, mana = $3 WHERE user_id = $1',
                    [id, 9999, 9999]);
            }
            const attrs = await Attributes.recalculate(id);
            await db.query('UPDATE player_data SET hit_points = LEAST(hit_points, $2), mana = LEAST(mana, $3) WHERE user_id = $1',
                [id, attrs.max_hp, attrs.max_mana]);
            await markGenerated(id, ['attributes']);
            applyOnline(id, { attributes: attrs, mana: Math.min(attrs.max_mana, 9999) });
            await audit(ctx.user, id, 'attributes.update', {
                bonuses, restore_natural: !!ctx.body.restore_natural, heal: !!ctx.body.heal
            }, ctx.meta);
            return ok({ attributes: attrs, admin_bonuses: bonuses });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/attributes\/recalculate$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const attrs = await Attributes.recalculate(id);
            applyOnline(id, { attributes: attrs });
            await audit(ctx.user, id, 'attributes.recalculate', {}, ctx.meta);
            return ok({ attributes: attrs });
        }
    }]
});

registerModule({
    id: 'upgrades',
    routes: [{
        method: 'GET',
        pattern: /^\/api\/admin\/players\/(\d+)\/upgrades$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const row = await getCharacter(id);
            return ok({
                equipment: Upgrades.equipmentForRow(row),
                crystals: Upgrades.crystals(row && row.inventory),
                config: Upgrades.publicConfig(),
                armor_uid: row ? row.armor_uid : null,
                weapon_uid: row ? row.weapon_uid : null,
                history: await Upgrades.history(id, 100)
            });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/upgrades\/set$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const level = Number(ctx.body.level);
            if (!Number.isInteger(level) || level < 0 || level > Items.MAX_LEVEL) {
                return fail(400, 'Nível de fortalecimento inválido.');
            }
            const result = await Upgrades.adminSetLevel(id, ctx.body.uid, level, 'admin');
            if (!result.ok) { return fail(result.status || 400, result.mensagem); }
            applyOnline(id, Object.assign({
                inventory: result.inventory, attributes: result.attributes,
                mana: result.mana
            }, result.equipped || {}));
            await markGenerated(id, ['inventory']);
            await audit(ctx.user, id, 'upgrades.set',
                { uid: ctx.body.uid, level: level }, ctx.meta);
            return ok({
                entry: result.entry, attributes: result.attributes,
                equipment: Upgrades.equipmentForRow(Object.assign({}, await getCharacter(id)))
            });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/upgrades\/restore$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const result = await Upgrades.adminRestore(id, ctx.body.uid || null, 'admin');
            if (!result.ok) { return fail(result.status || 400, result.mensagem); }
            applyOnline(id, Object.assign({
                inventory: result.inventory, attributes: result.attributes,
                mana: result.mana
            }, result.equipped || {}));
            await markGenerated(id, ['inventory']);
            await audit(ctx.user, id, 'upgrades.restore',
                { uid: ctx.body.uid || null, restored: result.restored }, ctx.meta);
            return ok({
                restored: result.restored, attributes: result.attributes,
                equipment: result.equipment
            });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/crystals$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const action = ctx.body.action === 'remove' ? 'remove' : 'add';
            const qty = Number(ctx.body.qty);
            if (!Number.isInteger(qty) || qty <= 0 || qty > 1000) {
                return fail(400, 'Quantidade de cristais inválida.');
            }
            const result = await Upgrades.addCrystals(id, action === 'remove' ? -qty : qty, 'admin');
            if (!result.ok) { return fail(result.status || 400, result.mensagem); }
            applyOnline(id, {
                inventory: result.inventory, attributes: result.attributes, mana: result.mana
            });
            await markGenerated(id, ['inventory']);
            await audit(ctx.user, id, 'crystals.' + action,
                { qty: qty, total: result.crystals }, ctx.meta);
            return ok({ crystals: result.crystals, inventory: result.inventory });
        }
    }, {
        method: 'POST',
        pattern: /^\/api\/admin\/players\/(\d+)\/upgrades\/grant$/,
        handler: async (ctx) => {
            const id = Number(ctx.match[1]);
            if (!await Auth.getUserById(id)) { return fail(404, 'Jogador não encontrado.'); }
            await ensureCharacter(id);
            const item = Items.get(ctx.body.item_id);
            if (!Items.isEquipment(item)) { return fail(400, 'Equipamento inválido.'); }
            const level = Number(ctx.body.level) || 0;
            if (!Number.isInteger(level) || level < 0 || level > Items.MAX_LEVEL) {
                return fail(400, 'Nível de fortalecimento inválido.');
            }
            const result = await Upgrades.adminGrant(id, item.id, level, !!ctx.body.equip, 'admin');
            if (!result.ok) { return fail(result.status || 400, result.mensagem); }
            applyOnline(id, Object.assign({
                inventory: result.inventory, attributes: result.attributes,
                mana: result.mana
            }, result.equipped || {}));
            if (result.equipped_now) {
                await db.query('UPDATE player_data SET hit_points = LEAST(hit_points, $2) WHERE user_id = $1',
                    [id, result.attributes.max_hp]);
                applyOnline(id, { hit_points: Math.min(result.attributes.max_hp, 10000) });
            }
            await markGenerated(id, ['inventory']);
            await audit(ctx.user, id, 'upgrades.grant',
                { item_id: item.id, level: level, equip: !!ctx.body.equip, uid: result.entry && result.entry.uid },
                ctx.meta);
            return ok({
                entry: result.entry, attributes: result.attributes,
                equipment: Upgrades.equipmentForRow(await getCharacter(id))
            });
        }
    }]
});

registerModule({
    id: 'audit',
    routes: [{
        method: 'GET',
        pattern: /^\/api\/admin\/audit$/,
        handler: async (ctx) => {
            const r = await db.query(
                `SELECT a.id, a.action, a.details, a.target_id, a.ip, a.created_at, u.username AS admin
                 FROM admin_actions a JOIN users u ON u.id = a.admin_id
                 ORDER BY a.id DESC LIMIT 100`
            );
            return ok({ actions: r.rows });
        }
    }]
});

async function handle(method, path, body, meta) {
    let user;
    try { user = await requireAdmin(meta); }
    catch (e) { return fail(500, 'Erro ao validar administrador.'); }
    if (!user) { return fail(403, 'Acesso restrito a administradores.'); }

    for (const module of modules) {
        for (const route of module.routes) {
            if (route.method !== method) { continue; }
            const match = path.match(route.pattern);
            if (!match) { continue; }
            try {
                return await route.handler({ method, path, body, meta, user, match });
            } catch (e) {
                console.error('[ERRO] Admin ' + module.id + ': ' + e.message);
                return fail(500, 'Erro interno no módulo administrativo.');
            }
        }
    }
    return fail(404, 'Ação administrativa não encontrada.');
}

function listModules() {
    return modules.map((m) => m.id);
}

/* Bootstrap seguro: define BOOTSTRAP_ADMIN_USERNAME no ambiente, reinicia o
 * serviço e remove a variável depois. Nenhuma senha ou chave é versionada. */
async function bootstrapFromEnv() {
    const username = process.env.BOOTSTRAP_ADMIN_USERNAME;
    if (!username) { return; }
    const r = await db.query(
        'UPDATE users SET is_admin = true WHERE lower(username) = lower($1) RETURNING username',
        [username]
    );
    if (r.rows.length) {
        console.log('[INFO] Administrador habilitado por variável de ambiente: ' + r.rows[0].username);
    }
}

module.exports = {
    handle, registerModule, setOnlinePlayerUpdater, listModules, bootstrapFromEnv
};
