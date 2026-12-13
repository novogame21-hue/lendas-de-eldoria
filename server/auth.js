/*
 * Authentication and session management for Lendas de Eldoria.
 * Passwords are hashed with bcrypt (cost 12). Sessions are random tokens,
 * stored only as SHA-256 hashes in the database.
 */
'use strict';

const bcrypt = require('bcryptjs');
const db = require('./db');
const Persistence = require('./persistence');

const SESSION_HOURS = Number(process.env.SESSION_HOURS || 24 * 7);
const MAX_ATTEMPTS = Number(process.env.MAX_LOGIN_ATTEMPTS || 5);
const WINDOW_MINUTES = Number(process.env.LOGIN_WINDOW_MINUTES || 15);

const activeConnections = new Map();

function cleanText(value, max) {
    return String(value == null ? '' : value).trim().slice(0, max);
}

function validUsername(username) {
    return /^[\p{L}\p{N}_-]{3,20}$/u.test(username);
}

function validPassword(password) {
    return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

function fail(status, message, extra) {
    return { status, body: Object.assign({ ok: false, mensagem: message }, extra || {}) };
}

async function countAttempts(key) {
    const r = await db.query(
        'SELECT count(*)::int AS n FROM login_attempts WHERE attempt_key = $1 AND created_at > now() - ($2::int * interval \'1 minute\')',
        [key, WINDOW_MINUTES]
    );
    return Number((r.rows[0] || {}).n || 0);
}

async function registerAttempt(key) {
    await db.query('INSERT INTO login_attempts(attempt_key) VALUES($1)', [key]);
}

async function clearAttempts(key) {
    await db.query('DELETE FROM login_attempts WHERE attempt_key = $1', [key]);
}

async function getUserByUsername(username) {
    // Case-insensitive match, but the stored spelling is preserved.
    const r = await db.query(
        'SELECT id, username, password_hash FROM users WHERE lower(username) = lower($1)',
        [username]
    );
    return r.rows[0] || null;
}

async function getUserById(id) {
    const r = await db.query(
        'SELECT id, username, created_at, last_login_at, is_admin FROM users WHERE id = $1', [id]);
    return r.rows[0] || null;
}

async function createSession(userId) {
    const token = db.newToken();
    await db.query(
        'INSERT INTO sessions(token_hash, user_id, expires_at) VALUES($1, $2, now() + ($3::int * interval \'1 hour\'))',
        [db.hashToken(token), userId, SESSION_HOURS]
    );
    return token;
}

async function validateToken(token) {
    if (!token || typeof token !== 'string' || token.length !== 64) { return null; }
    const r = await db.query(
        `SELECT u.id, u.username, u.is_admin FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [db.hashToken(token)]
    );
    return r.rows[0] || null;
}

async function revokeSession(token) {
    if (!token) { return; }
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [db.hashToken(token)]);
}

async function revokeAllSessions(userId) {
    await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}

async function register(body) {
    // O nome é guardado exatamente como digitado; a comparação no login ignora maiúsculas.
    const username = cleanText(body.username, 20);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!validUsername(username)) {
        return fail(400, 'Nome de usuário inválido. Use de 3 a 20 letras, números, _ ou -.');
    }
    if (!validPassword(password)) {
        return fail(400, 'A senha deve ter entre 8 e 128 caracteres.');
    }
    if (await getUserByUsername(username)) {
        return fail(409, 'Este nome de usuário já está em uso.');
    }
    const hash = await bcrypt.hash(password, 12);
    let inserted;
    try {
        inserted = await db.query(
            'INSERT INTO users(username, password_hash) VALUES($1, $2) RETURNING id, username',
            [username, hash]
        );
    } catch (e) {
        return fail(409, 'Este nome de usuário já está em uso.');
    }
    const user = inserted.rows[0];
    const token = await createSession(user.id);
    return { status: 201, body: { ok: true, token, user: { id: user.id, username: user.username } } };
}

async function login(body, meta) {
    const username = cleanText(body.username, 20);
    const password = typeof body.password === 'string' ? body.password : '';
    const ip = cleanText(meta && meta.ip, 50) || 'desconhecido';
    const key = ip + ':' + username.toLowerCase();

    if (await countAttempts(key) >= MAX_ATTEMPTS) {
        return fail(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
    }
    const user = await getUserByUsername(username);
    let valid = false;
    if (user) {
        valid = await bcrypt.compare(password, user.password_hash);
    }
    if (!valid) {
        await registerAttempt(key);
        const remaining = Math.max(0, MAX_ATTEMPTS - await countAttempts(key));
        return fail(401, 'Usuário ou senha incorretos.', { tentativasRestantes: remaining });
    }

    await clearAttempts(key);
    // One valid session per account: a new login invalidates the previous one.
    await revokeAllSessions(user.id);
    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    const token = await createSession(user.id);
    return { status: 200, body: { ok: true, token, user: { id: user.id, username: user.username } } };
}

async function me(token) {
    const user = await validateToken(token);
    if (!user) { return fail(401, 'Sessão inválida ou expirada.'); }
    const r = await db.query('SELECT * FROM player_data WHERE user_id = $1', [user.id]);
    return {
        status: 200,
        body: {
            ok: true,
            user: { id: user.id, username: user.username, is_admin: !!user.is_admin },
            character: r.rows[0] || null
        }
    };
}

async function logout(token) {
    await revokeSession(token);
    return { status: 200, body: { ok: true, mensagem: 'Sessão encerrada.' } };
}

function setActiveConnection(userId, connection) {
    const previous = activeConnections.get(userId);
    if (previous && previous !== connection && typeof previous.close === 'function') {
        try { previous.close('Outra sessão iniciou nesta conta.'); } catch (e) { /* ignore */ }
    }
    activeConnections.set(userId, connection);
}

function clearActiveConnection(userId, connection) {
    if (activeConnections.get(userId) === connection) {
        activeConnections.delete(userId);
    }
}

async function logAdminAction(adminId, targetId, action, details, ip) {
    await db.query(
        `INSERT INTO admin_actions(admin_id, target_id, action, details, ip)
         VALUES($1,$2,$3,$4,$5)`,
        [adminId, targetId || null, action, JSON.stringify(details || {}), String(ip || '').slice(0, 200)]
    );
}

function closeActiveConnection(userId) {
    const connection = activeConnections.get(userId);
    if (connection && typeof connection.close === 'function') {
        try { connection.close('Desconectado por um administrador.'); } catch (e) { /* ignore */ }
        activeConnections.delete(userId);
        return true;
    }
    return false;
}

async function handleApi(method, path, body, meta) {
    if (path === '/api/character' || path === '/api/items' || path === '/api/attributes' ||
        path.indexOf('/api/inventory/') === 0 || path.indexOf('/api/intro/') === 0 ||
        path.indexOf('/api/upgrades') === 0) {
        return require('./gameapi').handle(method, path, body, meta);
    }
    if (path.indexOf('/api/admin/') === 0) {
        return require('./admin').handle(method, path, body, meta);
    }
    if (path === '/api/register' && method === 'POST') { return register(body || {}); }
    if (path === '/api/login' && method === 'POST') { return login(body || {}, meta); }
    if (path === '/api/me') {
        const token = (meta && meta.token) || (body && body.token) || '';
        return me(token);
    }
    if (path === '/api/achievements' && method === 'POST') {
        const token = (meta && meta.token) || (body && body.token) || '';
        const user = await validateToken(token);
        if (!user) { return fail(401, 'Sessão inválida ou expirada.'); }
        const list = Array.isArray(body.achievements) ? body.achievements.slice(0, 200) : [];
        await Persistence.saveClientAchievements(user.id, list);
        return { status: 200, body: { ok: true } };
    }
    if (path === '/api/logout' && method === 'POST') {
        const token = (meta && meta.token) || (body && body.token) || '';
        await logout(token);
        return { status: 200, body: { ok: true, mensagem: 'Sessão encerrada.' } };
    }
    return fail(404, 'Endpoint não encontrado.');
}

module.exports = {
    init: db.init,
    validateToken,
    getUserById,
    revokeSession,
    setActiveConnection,
    clearActiveConnection,
    handleApi,
    logAdminAction,
    closeActiveConnection,
    hashPassword: (password) => bcrypt.hash(password, 12),
    verifyPassword: (password, hash) => bcrypt.compare(password, hash)
};
