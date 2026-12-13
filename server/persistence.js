/*
 * Server-authoritative character persistence.
 *
 * Equipment, hit points and position are always taken from the live server
 * entity, never from values supplied by the browser. Achievements reported by
 * the client are kept only as a non-authoritative snapshot for display;
 * server-owned progress counters live in the `progress` column.
 */
'use strict';

const db = require('./db');
const Types = require('./shared/js/gametypes');
const Items = require('./items');
const Attributes = require('./attributes');

const saveTimers = new Map();

function intValue(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : fallback;
}

function json(value, fallback) {
    if (value == null) { return JSON.stringify(fallback); }
    if (typeof value === 'string') {
        try { JSON.parse(value); return value; } catch (e) { return JSON.stringify(fallback); }
    }
    return JSON.stringify(value);
}

async function load(userId) {
    const r = await db.query('SELECT * FROM player_data WHERE user_id = $1', [userId]);
    return r.rows[0] || null;
}

function snapshotFromPlayer(player) {
    return {
        name: String(player.name || '').slice(0, 20),
        hitPoints: intValue(player.hitPoints, null),
        x: intValue(player.x, null),
        y: intValue(player.y, null),
        armor: intValue(player.armor, Types.Entities.CLOTHARMOR),
        weapon: intValue(player.weapon, Types.Entities.SWORD1),
        weaponUid: player.weaponUid === '' ? '' : (player.weaponUid || null),
        armorUid: player.armorUid === '' ? '' : (player.armorUid || null),
        level: Math.max(1, intValue(player.level, 1)),
        xp: Math.max(0, intValue(player.xp, 0)),
        introSeen: !!player.introSeen,
        inventory: Items.normalizeInventory(player.inventory || []),
        mana: Math.max(0, intValue(player.mana, null)),
        attributes: player.attributes || Attributes.compute({
            level: player.level, armor: player.armor, weapon: player.weapon,
            armor_upgrade: player.armorUpgrade || 0,
            weapon_upgrade: player.weaponUpgrade || 0,
            admin_bonuses: player.adminBonuses || {}
        }),
        adminBonuses: player.adminBonuses || {},
        powerCombat: intValue(player.powerCombat, 0),
        achievements: player.serverAchievements || [],
        progress: player.serverProgress || {},
        clientAchievements: player.clientAchievements || [],
        extra: player.serverExtra || {}
    };
}

async function save(userId, data) {
    if (!userId) { return; }
    const s = {
        name: String(data.name || 'Aventureiro').slice(0, 20),
        hitPoints: intValue(data.hitPoints, null),
        x: intValue(data.x, null),
        y: intValue(data.y, null),
        armor: intValue(data.armor, Types.Entities.CLOTHARMOR),
        weapon: intValue(data.weapon, Types.Entities.SWORD1),
        weaponUid: data.weaponUid === '' ? '' : (data.weaponUid || null),
        armorUid: data.armorUid === '' ? '' : (data.armorUid || null),
        level: Math.max(1, intValue(data.level, 1)),
        xp: Math.max(0, intValue(data.xp, 0)),
        introSeen: !!data.introSeen,
        inventory: Items.normalizeInventory(data.inventory || []),
        mana: intValue(data.mana, null),
        attributes: data.attributes || {},
        adminBonuses: data.adminBonuses || {},
        powerCombat: intValue(data.powerCombat, 0),
        achievements: data.achievements || [],
        progress: data.progress || {},
        clientAchievements: data.clientAchievements || [],
        extra: data.extra || {}
    };
    await db.query(
        `INSERT INTO player_data
          (user_id, character_name, hit_points, x, y, armor, weapon, weapon_uid, armor_uid,
           level, xp, intro_seen, inventory, mana, attributes, admin_bonuses, power_combat,
           achievements, progress, client_achievements, extra, updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,now())
         ON CONFLICT (user_id) DO UPDATE SET
          character_name=EXCLUDED.character_name,
          hit_points=EXCLUDED.hit_points,
          x=EXCLUDED.x, y=EXCLUDED.y,
          armor=EXCLUDED.armor, weapon=EXCLUDED.weapon,
          weapon_uid=EXCLUDED.weapon_uid, armor_uid=EXCLUDED.armor_uid,
          level=EXCLUDED.level, xp=EXCLUDED.xp,
          intro_seen=EXCLUDED.intro_seen, inventory=EXCLUDED.inventory,
          mana=EXCLUDED.mana, attributes=EXCLUDED.attributes,
          admin_bonuses=EXCLUDED.admin_bonuses, power_combat=EXCLUDED.power_combat,
          achievements=EXCLUDED.achievements,
          progress=EXCLUDED.progress,
          client_achievements=EXCLUDED.client_achievements,
          extra=EXCLUDED.extra,
          updated_at=now()`,
        [userId, s.name, s.hitPoints, s.x, s.y, s.armor, s.weapon,
         s.weaponUid, s.armorUid, s.level, s.xp, s.introSeen, json(s.inventory, []),
         s.mana, json(s.attributes, {}), json(s.adminBonuses, {}), s.powerCombat,
         json(s.achievements, []), json(s.progress, {}),
         json(s.clientAchievements, []), json(s.extra, {})]
    );
}

function scheduleSave(player) {
    if (!player || !player.account || !player.hasEnteredGame) { return; }
    const key = player.account.id;
    if (saveTimers.has(key)) { return; }
    const timer = setTimeout(() => {
        saveTimers.delete(key);
        save(key, snapshotFromPlayer(player)).catch((e) => {
            console.error('[ERRO] Falha ao salvar personagem:', e.message);
        });
    }, 1000);
    saveTimers.set(key, timer);
}

async function saveNow(player) {
    if (!player || !player.account || !player.hasEnteredGame) { return; }
    const key = player.account.id;
    const timer = saveTimers.get(key);
    if (timer) { clearTimeout(timer); saveTimers.delete(key); }
    await save(key, snapshotFromPlayer(player));
}

async function saveAll(worlds) {
    const players = [];
    for (const world of worlds) {
        for (const id in world.players) {
            players.push(world.players[id]);
        }
    }
    for (const player of players) {
        try { await saveNow(player); }
        catch (e) { console.error('[ERRO] Falha no salvamento periódico:', e.message); }
    }
}

async function saveClientAchievements(userId, achievements) {
    const row = await load(userId);
    const extra = row && row.extra ? json(row.extra, {}) : json({}, {});
    await db.query(
        'UPDATE player_data SET client_achievements = $2, updated_at = now() WHERE user_id = $1',
        [userId, json(achievements, [])]
    );
    return extra;
}

module.exports = {
    load,
    save,
    saveNow,
    scheduleSave,
    saveAll,
    snapshotFromPlayer,
    saveClientAchievements
};
