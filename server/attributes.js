/* Atributos e poder de combate — calculados sempre no servidor. */
'use strict';

const db = require('./db');
const config = require('./config/attributes.json');
const Items = require('./items');

const KEYS = Object.keys(config.base);
let liveUpdater = null;

function setLiveUpdater(fn) { liveUpdater = fn; }

function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function parseJson(value, fallback) {
    if (value == null) { return fallback; }
    if (typeof value !== 'string') { return value; }
    try { return JSON.parse(value); } catch (e) { return fallback; }
}

function compute(state) {
    const level = Math.max(1, Math.floor(num(state.level) || 1));
    const out = {};
    KEYS.forEach(function (key) {
        out[key] = num(config.base[key]) + num(config.per_level[key]) * (level - 1);
    });

    [state.armor, state.weapon].forEach(function (kind) {
        const item = Items.byKind(kind);
        if (!item || !item.bonuses) { return; }
        const mult = num(config.rarity_multiplier[item.rarity]) || 1;
        Object.keys(item.bonuses).forEach(function (key) {
            if (KEYS.indexOf(key) < 0) { return; }
            out[key] += num(item.bonuses[key]) * mult;
        });
    });

    const admin = parseJson(state.admin_bonuses, {});
    Object.keys(admin).forEach(function (key) {
        if (KEYS.indexOf(key) < 0) { return; }
        out[key] += num(admin[key]);
    });

    KEYS.forEach(function (key) {
        out[key] = Math.round(out[key] * 100) / 100;
    });
    out.crit_chance = clamp(out.crit_chance, 0, config.combat.crit_chance_max);
    out.crit_damage = clamp(out.crit_damage, 0, 1000);
    out.accuracy = Math.max(0, out.accuracy);
    out.evasion = Math.max(0, out.evasion);
    out.attack_speed = clamp(out.attack_speed, 20, 400);
    out.move_speed = clamp(out.move_speed, 20, 400);

    let power = 0;
    Object.keys(config.power_weights).forEach(function (key) {
        power += num(out[key]) * num(config.power_weights[key]);
    });
    out.power_combat = Math.max(0, Math.round(power));
    return out;
}

async function recalculate(userId) {
    const r = await db.query('SELECT * FROM player_data WHERE user_id = $1', [userId]);
    const row = r.rows[0];
    if (!row) { return null; }
    const attrs = compute(row);
    await db.query(
        `UPDATE player_data SET attributes = $2, power_combat = $3,
         mana = LEAST(GREATEST($4, 0), $5) WHERE user_id = $1`,
        [userId, JSON.stringify(attrs), attrs.power_combat,
         row.mana == null ? attrs.max_mana : Math.min(Number(row.mana), attrs.max_mana),
         attrs.max_mana]
    );
    if (liveUpdater) {
        try { liveUpdater(userId, { attributes: attrs, mana: row.mana == null ? attrs.max_mana : Number(row.mana) }); }
        catch (e) { /* ignore */ }
    }
    return attrs;
}

function combatRoll(attackerAttrs, defenderAttrs) {
    const c = config.combat, a = attackerAttrs || {}, d = defenderAttrs || {};
    const acc = num(a.accuracy) + c.accuracy_base;
    const eva = num(d.evasion) / c.evasion_divisor;
    const hit = Math.random() * 100 < clamp(acc - eva, 5, 100);
    const crit = Math.random() * 100 < clamp(num(a.crit_chance), 0, c.crit_chance_max);
    const variance = c.variance_min + Math.random() * (c.variance_max - c.variance_min);
    const attack = crit
        ? num(a.physical_attack) * (1 + num(a.critical_damage) / 100)
        : num(a.physical_attack);
    const defense = num(d.physical_defense) / c.defense_divisor;
    const damage = Math.max(c.min_damage,
        Math.round((attack - defense * c.defense_floor) * variance));
    return { hit, crit, damage };
}

module.exports = {
    compute, recalculate, combatRoll, setLiveUpdater,
    keys: function () { return KEYS.slice(); },
    config
};
