/*
 * Database layer for Lendas de Eldoria.
 *
 * Production: real PostgreSQL through `pg`, configured by DATABASE_URL.
 * Local tests: PGlite (embedded PostgreSQL) with on-disk persistence, enabled
 * when DB_DRIVER=pglite or when DATABASE_URL is not set.
 *
 * No credentials are stored in source code or in the extension.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let pool = null;
let pglite = null;
let ready = null;

const usesEmbedded = () => process.env.DB_DRIVER === 'pglite' || !process.env.DATABASE_URL;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(20) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users(lower(username));
CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS player_data (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    character_name VARCHAR(20) NOT NULL DEFAULT '',
    hit_points INTEGER,
    x INTEGER,
    y INTEGER,
    armor INTEGER,
    weapon INTEGER,
    achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
    progress JSONB NOT NULL DEFAULT '{}'::jsonb,
    client_achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
    extra JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS login_attempts (
    attempt_key VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_key_idx ON login_attempts(attempt_key);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS inventory JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS xp BIGINT NOT NULL DEFAULT 0;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS intro_seen BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS mana INTEGER NOT NULL DEFAULT 40;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS admin_bonuses JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS power_combat INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS admin_generated JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS weapon_uid TEXT;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS armor_uid TEXT;
CREATE TABLE IF NOT EXISTS admin_actions (
    id BIGSERIAL PRIMARY KEY,
    admin_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_id BIGINT,
    action TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_actions_created_idx ON admin_actions(created_at DESC);
CREATE TABLE IF NOT EXISTS upgrade_history (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    item_uid TEXT NOT NULL,
    from_level INTEGER NOT NULL,
    to_level INTEGER NOT NULL,
    cost INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'player',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS upgrade_history_user_idx ON upgrade_history(user_id, id DESC);
`;

async function query(text, params) {
    if (!ready) {
        throw new Error('Database was not initialized');
    }
    await ready;
    if (pool) {
        return pool.query(text, params || []);
    }
    return pglite.query(text, params || []);
}

/* Transação atômica para PostgreSQL (pool) e PGlite (testes locais).
 * O callback recebe um objeto com `query(text, params)`. */
async function transaction(fn) {
    if (!ready) { throw new Error('Database was not initialized'); }
    await ready;
    if (pool) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const result = await fn({ query: (text, params) => client.query(text, params || []) });
            await client.query('COMMIT');
            return result;
        } catch (e) {
            try { await client.query('ROLLBACK'); } catch (rollbackError) { /* ignore */ }
            throw e;
        } finally {
            client.release();
        }
    }
    return pglite.transaction((tx) => fn({ query: (text, params) => tx.query(text, params || []) }));
}

function init() {
    if (ready) {
        return ready;
    }
    ready = (async () => {
        if (usesEmbedded()) {
            const { PGlite } = require('@electric-sql/pglite');
            const dataDir = process.env.PGLITE_DATA_DIR || path.join(__dirname, '..', '.data', 'pglite');
            fs.mkdirSync(dataDir, { recursive: true });
            pglite = new PGlite(dataDir);
            await pglite.waitReady;
            console.log('[INFO] Banco local (PGlite) em ' + dataDir);
        } else {
            const { Pool } = require('pg');
            // A URL do Neon define sslmode=verify-full (TLS com verificação de
            // certificado). Não sobrescrevemos essa configuração com
            // rejectUnauthorized:false, para não enfraquecer a conexão.
            pool = new Pool({
                connectionString: process.env.DATABASE_URL,
                max: Number(process.env.DB_POOL_MAX || 5),
                connectionTimeoutMillis: 20000
            });
            // Neon pode encerrar conexões ociosas ao escalar o compute a zero.
            pool.on('error', (error) => {
                console.error('[ERRO] Pool PostgreSQL: ' + error.message);
            });
            console.log('[INFO] Banco PostgreSQL conectado via DATABASE_URL (TLS verificado)');
        }
        if (pool) { await pool.query(SCHEMA); }
        else { await pglite.exec(SCHEMA); }
    })().catch((e) => {
        ready = null;
        throw e;
    });
    return ready;
}

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

function newToken() {
    return crypto.randomBytes(32).toString('hex');
}

module.exports = {
    init,
    query,
    transaction,
    hashToken,
    newToken,
    usesEmbedded,
    close: async function () {
        if (pool) { await pool.end(); pool = null; }
        if (pglite) { await pglite.close(); pglite = null; }
        ready = null;
    }
};
