/*
 * Fortalecimento de equipamentos — Cristal da Evolução.
 *
 * Toda decisão (nível atual, custo, bônus, consumo e persistência) acontece no
 * servidor. O cliente envia apenas o `uid` do equipamento; níveis, custos e
 * atributos jamais são aceitos do navegador. As operações que alteram
 * inventário usam transação e bloqueio de linha (SELECT ... FOR UPDATE).
 */
'use strict';

const crypto = require('crypto');
const db = require('./db');
const Items = require('./items');
const config = require('./config/upgrades.json');
const attributesConfig = require('./config/attributes.json');

function int(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : fallback;
}

function round2(value) {
    return Math.round(Number(value) * 100) / 100;
}

function parseJson(value, fallback) {
    if (value == null) { return fallback; }
    if (typeof value !== 'string') { return value; }
    try { return JSON.parse(value); } catch (e) { return fallback; }
}

function crystalItem() {
    return Items.get(config.crystal_item_id);
}

function crystals(inventory) {
    return Items.normalizeInventory(inventory).reduce(function (total, entry) {
        return entry.id === config.crystal_item_id ? total + entry.qty : total;
    }, 0);
}

function costFor(category, level) {
    const table = config.costs[category] || config.costs.default;
    const current = Math.max(0, Math.floor(Number(level) || 0));
    const next = current + 1;
    if (table && table.overrides && table.overrides[String(next)] != null) {
        return Math.max(1, Math.floor(Number(table.overrides[String(next)])));
    }
    const base = Math.max(1, Number(table && table.base) || 1);
    const growth = Math.max(1, Number(table && table.growth) || 1.4);
    return Math.max(1, Math.ceil(base * Math.pow(growth, current)));
}

function rarityMultiplier(rarity) {
    if (config.use_rarity_multiplier === false) { return 1; }
    const mult = Number(attributesConfig.rarity_multiplier[rarity]);
    return Number.isFinite(mult) && mult > 0 ? mult : 1;
}

/* Bônus adicionados pelo fortalecimento, já multiplicados pela raridade. */
function upgradeBonus(item, level) {
    const table = config.bonus_per_level[item.category] || {};
    const lvl = Math.max(0, Math.floor(Number(level) || 0));
    const mult = rarityMultiplier(item.rarity);
    const out = {};
    Object.keys(table).forEach(function (key) {
        if (!item.bonuses || item.bonuses[key] == null) { return; }
        out[key] = round2(Number(table[key]) * lvl * mult);
    });
    return out;
}

/* Bônus totais do item: base (com raridade, igual à Etapa 5) + fortalecimento. */
function totalBonuses(item, level) {
    if (!item) { return {}; }
    const mult = rarityMultiplier(item.rarity);
    const out = {};
    Object.keys(item.bonuses || {}).forEach(function (key) {
        out[key] = round2(Number(item.bonuses[key]) * mult + (upgradeBonus(item, level)[key] || 0));
    });
    return out;
}

function equipmentView(entry, equippedUids) {
    const item = Items.get(entry.id);
    if (!Items.isEquipment(item)) { return null; }
    const level = Items.levelOf(entry);
    return {
        uid: entry.uid,
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        rarity: item.rarity,
        icon: item.icon,
        upgrade: level,
        bonuses: totalBonuses(item, level),
        upgrade_bonus: upgradeBonus(item, level),
        equipped: !!equippedUids[entry.uid]
    };
}

function equippedUids(row) {
    const out = {};
    if (row && row.weapon_uid) { out[row.weapon_uid] = true; }
    if (row && row.armor_uid) { out[row.armor_uid] = true; }
    return out;
}

function equipmentForRow(row) {
    const uids = equippedUids(row);
    return Items.equipmentList(row && row.inventory).map(function (entry) {
        return equipmentView(entry, uids);
    }).filter(Boolean);
}

function equippedState(row, inventory) {
    const clean = Items.normalizeInventory(inventory);
    const armor = Items.equippedEntry(clean, row.armor_uid, row.armor);
    const weapon = Items.equippedEntry(clean, row.weapon_uid, row.weapon);
    return {
        armor_uid: row.armor_uid === '' ? '' : (armor ? armor.uid : null),
        armor_upgrade: armor ? Items.levelOf(armor) : 0,
        weapon_uid: row.weapon_uid === '' ? '' : (weapon ? weapon.uid : null),
        weapon_upgrade: weapon ? Items.levelOf(weapon) : 0
    };
}

function publicConfig() {
    const samples = { arma: [], armadura: [] };
    ['arma', 'armadura'].forEach(function (category) {
        for (let level = 0; level < 10; level += 1) {
            samples[category].push(costFor(category, level));
        }
    });
    return {
        crystal_item_id: config.crystal_item_id,
        crystal: crystalItem(),
        costs: config.costs,
        bonus_per_level: config.bonus_per_level,
        use_rarity_multiplier: config.use_rarity_multiplier !== false,
        sample_costs: samples,
        drop: config.drop
    };
}

async function lockRow(tx, userId) {
    const r = await tx.query('SELECT * FROM player_data WHERE user_id = $1 FOR UPDATE', [userId]);
    return r.rows[0] || null;
}

async function persistInventory(tx, userId, row, inventory) {
    const clean = Items.normalizeInventory(inventory);
    const Attributes = require('./attributes');
    const attrs = Attributes.computeForRow(Object.assign({}, row, { inventory: clean }));
    const mana = row.mana == null
        ? attrs.max_mana
        : Math.min(Math.max(0, Number(row.mana)), attrs.max_mana);
    await tx.query(
        `UPDATE player_data
         SET inventory = $2, attributes = $3, power_combat = $4, mana = $5
         WHERE user_id = $1`,
        [userId, JSON.stringify(clean), JSON.stringify(attrs), attrs.power_combat, mana]
    );
    return { inventory: clean, attributes: attrs, mana: mana };
}

async function logHistory(tx, userId, entry, from, to, cost, source) {
    await tx.query(
        `INSERT INTO upgrade_history(user_id, item_id, item_uid, from_level, to_level, cost, source)
         VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [userId, entry.id, entry.uid, from, to, cost, source]
    );
}

async function preview(userId, uid) {
    const r = await db.query('SELECT * FROM player_data WHERE user_id = $1', [userId]);
    const row = r.rows[0];
    if (!row) { return { ok: false, status: 404, mensagem: 'Personagem não encontrado.' }; }
    const inventory = Items.normalizeInventory(row.inventory);
    const entry = Items.findByUid(inventory, uid);
    if (!entry) { return { ok: false, status: 404, mensagem: 'Equipamento não encontrado no inventário.' }; }
    const item = Items.get(entry.id);
    if (!Items.isEquipment(item)) { return { ok: false, status: 400, mensagem: 'Este item não pode ser fortalecido.' }; }

    const level = Items.levelOf(entry), cost = costFor(item.category, level);
    const have = crystals(inventory), uids = equippedUids(row);
    return {
        ok: true,
        item: equipmentView(entry, uids),
        current_level: level,
        next_level: level + 1,
        current_bonuses: totalBonuses(item, level),
        next_bonuses: totalBonuses(item, level + 1),
        upgrade_bonus: upgradeBonus(item, level + 1),
        cost: cost,
        crystals: have,
        can_upgrade: have >= cost,
        crystal: crystalItem(),
        config: publicConfig()
    };
}

async function strengthen(userId, uid, source) {
    return db.transaction(async function (tx) {
        const row = await lockRow(tx, userId);
        if (!row) { return { ok: false, status: 404, mensagem: 'Personagem não encontrado.' }; }

        const inventory = Items.normalizeInventory(row.inventory);
        const entry = Items.findByUid(inventory, uid);
        if (!entry) { return { ok: false, status: 404, mensagem: 'Equipamento não encontrado no inventário.' }; }
        const item = Items.get(entry.id);
        if (!Items.isEquipment(item)) { return { ok: false, status: 400, mensagem: 'Este item não pode ser fortalecido.' }; }

        const level = Items.levelOf(entry), cost = costFor(item.category, level);
        const have = crystals(inventory);
        if (have < cost) {
            return { ok: false, status: 400, mensagem: 'Cristais da Evolução insuficientes.', cost: cost, crystals: have };
        }

        const removed = Items.removeItem(inventory, config.crystal_item_id, cost);
        if (!removed.ok) { return { ok: false, status: 400, mensagem: removed.mensagem }; }
        const updated = Items.findByUid(removed.inventory, uid);
        if (!updated) { return { ok: false, status: 409, mensagem: 'Equipamento alterado por outra ação. Tente novamente.' }; }
        updated.upgrade = level + 1;

        const saved = await persistInventory(tx, userId, row, removed.inventory);
        await logHistory(tx, userId, updated, level, level + 1, cost, source || 'player');

        return {
            ok: true,
            entry: equipmentView(updated, equippedUids(row)),
            inventory: saved.inventory,
            attributes: saved.attributes,
            mana: saved.mana,
            equipped: equippedState(row, saved.inventory),
            from_level: level,
            to_level: level + 1,
            cost: cost,
            crystals: crystals(saved.inventory)
        };
    });
}

async function adminSetLevel(userId, uid, level, source) {
    return db.transaction(async function (tx) {
        const row = await lockRow(tx, userId);
        if (!row) { return { ok: false, status: 404, mensagem: 'Personagem não encontrado.' }; }
        const inventory = Items.normalizeInventory(row.inventory);
        const entry = Items.findByUid(inventory, uid);
        if (!entry) { return { ok: false, status: 404, mensagem: 'Equipamento não encontrado no inventário.' }; }
        const item = Items.get(entry.id);
        if (!Items.isEquipment(item)) { return { ok: false, status: 400, mensagem: 'Este item não pode ser fortalecido.' }; }
        const from = Items.levelOf(entry);
        const to = Math.max(0, Math.min(Items.MAX_LEVEL, int(level, 0)));
        entry.upgrade = to;
        const saved = await persistInventory(tx, userId, row, inventory);
        if (from !== to) { await logHistory(tx, userId, entry, from, to, 0, source || 'admin'); }
        return {
            ok: true, entry: equipmentView(entry, equippedUids(row)),
            inventory: saved.inventory, attributes: saved.attributes, mana: saved.mana,
            equipped: equippedState(row, saved.inventory)
        };
    });
}

async function adminRestore(userId, uid, source) {
    return db.transaction(async function (tx) {
        const row = await lockRow(tx, userId);
        if (!row) { return { ok: false, status: 404, mensagem: 'Personagem não encontrado.' }; }
        const inventory = Items.normalizeInventory(row.inventory);
        const targets = inventory.filter(function (entry) {
            if (!Items.isEquipment(Items.get(entry.id))) { return false; }
            if (uid) { return entry.uid === uid; }
            return Items.levelOf(entry) > 0;
        });
        if (!targets.length) {
            return { ok: false, status: 400, mensagem: 'Nenhum equipamento para restaurar.' };
        }
        for (const entry of targets) {
            const from = Items.levelOf(entry);
            if (from === 0) { continue; }
            entry.upgrade = 0;
            await logHistory(tx, userId, entry, from, 0, 0, source || 'admin');
        }
        const saved = await persistInventory(tx, userId, row, inventory);
        return {
            ok: true, restored: targets.length, inventory: saved.inventory,
            attributes: saved.attributes, mana: saved.mana,
            equipped: equippedState(row, saved.inventory),
            equipment: equipmentForRow(Object.assign({}, row, { inventory: saved.inventory }))
        };
    });
}

async function addCrystals(userId, delta, source) {
    return db.transaction(async function (tx) {
        const row = await lockRow(tx, userId);
        if (!row) { return { ok: false, status: 404, mensagem: 'Personagem não encontrado.' }; }
        const inventory = Items.normalizeInventory(row.inventory);
        const amount = int(delta, 0);
        if (!amount || Math.abs(amount) > 100000) {
            return { ok: false, status: 400, mensagem: 'Quantidade de cristais inválida.' };
        }
        const result = amount > 0
            ? Items.addItem(inventory, config.crystal_item_id, amount)
            : Items.removeItem(inventory, config.crystal_item_id, -amount);
        if (!result.ok) { return { ok: false, status: 400, mensagem: result.mensagem }; }
        const saved = await persistInventory(tx, userId, row, result.inventory);
        return {
            ok: true, inventory: saved.inventory, crystals: crystals(saved.inventory),
            attributes: saved.attributes, source: source || 'admin'
        };
    });
}

async function adminGrant(userId, itemId, level, equip, source) {
    return db.transaction(async function (tx) {
        const row = await lockRow(tx, userId);
        if (!row) { return { ok: false, status: 404, mensagem: 'Personagem não encontrado.' }; }
        const item = Items.get(itemId);
        if (!Items.isEquipment(item)) { return { ok: false, status: 400, mensagem: 'Equipamento inválido.' }; }
        const to = Math.max(0, Math.min(Items.MAX_LEVEL, int(level, 0)));
        const inventory = Items.normalizeInventory(row.inventory);
        const added = Items.addItem(inventory, item.id, 1, { upgrade: to });
        if (!added.ok) { return { ok: false, status: 400, mensagem: added.mensagem }; }
        const patch = {};
        if (equip) {
            if (item.category === 'arma') { patch.weapon = item.kind; patch.weapon_uid = added.uid; }
            else {
                patch.armor = item.kind; patch.armor_uid = added.uid;
                const hp = require('./js/formulas').hp(require('./js/properties').getArmorLevel(item.kind));
                patch.hit_points = hp;
            }
        }
        const mergedRow = Object.assign({}, row, patch);
        const saved = await persistInventory(tx, userId, mergedRow, added.inventory);
        if (Object.keys(patch).length) {
            const keys = Object.keys(patch);
            await tx.query(
                `UPDATE player_data SET ${keys.map((k, i) => k + '=$' + (i + 2)).join(', ')}
                 WHERE user_id = $1`,
                [userId].concat(keys.map((k) => patch[k]))
            );
        }
        await logHistory(tx, userId, added.entry, 0, to, 0, source || 'admin');
        return {
            ok: true, entry: equipmentView(added.entry, equippedUids(mergedRow)),
            inventory: saved.inventory, attributes: saved.attributes, mana: saved.mana,
            equipped: equippedState(mergedRow, saved.inventory),
            equipped_now: Object.keys(patch).length > 0
        };
    });
}

async function history(userId, limit) {
    const max = Math.max(1, Math.min(200, int(limit, 50)));
    const r = await db.query(
        `SELECT id, item_id, item_uid, from_level, to_level, cost, source, created_at
         FROM upgrade_history WHERE user_id = $1 ORDER BY id DESC LIMIT ${max}`,
        [userId]
    );
    return r.rows;
}

/* Recompensa rara de exploração: baús podem conter Cristais da Evolução. */
function chestReward(inventory) {
    const drop = config.drop || {};
    const chance = Math.min(1, Math.max(0, Number(drop.chest_chance) || 0));
    if (chance <= 0 || Math.random() >= chance) { return null; }
    const min = Math.max(1, int(drop.min, 1));
    const max = Math.max(min, int(drop.max, min));
    const qty = crypto.randomInt(min, max + 1);
    const added = Items.addItem(inventory || [], config.crystal_item_id, qty);
    if (!added.ok) { return null; }
    return { ok: true, inventory: added.inventory, qty: qty };
}

module.exports = {
    config,
    crystalItem,
    crystals,
    costFor,
    upgradeBonus,
    totalBonuses,
    equipmentView,
    equipmentForRow,
    equippedState,
    publicConfig,
    preview,
    strengthen,
    adminSetLevel,
    adminRestore,
    addCrystals,
    adminGrant,
    history,
    chestReward
};
