/* Progressão de nível e experiência — sempre calculada no servidor. */
'use strict';

const db = require('./db');
const config = require('./config/progression.json');
const Types = require('./shared/js/gametypes');
const Attributes = require('./attributes');

function xpForLevel(level) {
    const n = Math.max(1, Math.floor(Number(level) || 1));
    return Math.round(config.xp_base * Math.pow(config.xp_growth, n - 1));
}

function xpForMob(kind) {
    const name = Types.getKindAsString ? Types.getKindAsString(Number(kind)) : '';
    const value = config.mob_xp[name];
    return Number.isFinite(value) ? value : config.default_mob_xp;
}

async function awardKill(player, mobKind) {
    if (!player || !player.account || !player.account.id) { return null; }
    const gained = xpForMob(mobKind);
    const r = await db.query('SELECT level, xp FROM player_data WHERE user_id = $1', [player.account.id]);
    const row = r.rows[0] || {};
    let level = Math.max(1, Number(row.level) || 1);
    let xp = Math.max(0, Number(row.xp) || 0) + gained;
    let leveled = false;
    let guard = 0;
    while (xp >= xpForLevel(level) && guard < 10000) {
        xp -= xpForLevel(level);
        level += 1;
        leveled = true;
        guard += 1;
    }
    await db.query('UPDATE player_data SET level = $2, xp = $3 WHERE user_id = $1',
        [player.account.id, level, xp]);
    player.level = level;
    player.xp = xp;
    if (player.refreshAttributes) { player.refreshAttributes(); }
    await Attributes.recalculate(player.account.id);
    return { level, xp, gained, leveled, xpForNext: xpForLevel(level) };
}

async function setProgress(userId, level, xp) {
    await db.query('UPDATE player_data SET level = $2, xp = $3 WHERE user_id = $1', [userId, level, xp]);
    await Attributes.recalculate(userId);
    return { level, xp, xpForNext: xpForLevel(level) };
}

module.exports = {
    xpForLevel,
    xpForMob,
    awardKill,
    setProgress,
    config
};
