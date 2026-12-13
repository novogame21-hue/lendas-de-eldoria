/* Catálogo configurável de itens e raridades de Lendas de Eldoria.
 *
 * Equipamentos possuem identidade individual (`uid`) e nível de
 * fortalecimento (`upgrade`). Itens acumuláveis continuam empilhados e são
 * agrupados por quantidade. Toda normalização é feita no servidor.
 */
'use strict';

const crypto = require('crypto');
const itemsConfig = require('./config/items.json');
const progression = require('./config/progression.json');

const ITEMS = {};
const BY_KIND = {};
const SLOTS = 24;
const MAX_LEVEL = 1000000;

itemsConfig.items.forEach(function (item) {
    ITEMS[item.id] = item;
    if (item.kind !== undefined) { BY_KIND[item.kind] = item; }
});

function all() { return itemsConfig.items.slice(); }
function get(id) { return ITEMS[String(id)] || null; }
function byKind(kind) { return BY_KIND[Number(kind)] || null; }
function rarities() { return progression.rarities.slice(); }
function slots() { return SLOTS; }
function isEquipment(item) { return item && (item.category === 'arma' || item.category === 'armadura'); }

function newUid() {
    return crypto.randomBytes(8).toString('hex');
}

function validUid(uid) {
    return typeof uid === 'string' && /^[A-Za-z0-9:_-]{1,80}$/.test(uid);
}

function levelOf(entry) {
    const n = Math.floor(Number(entry && entry.upgrade));
    if (!Number.isFinite(n) || n < 0) { return 0; }
    return Math.min(n, MAX_LEVEL);
}

function normalizeEntry(entry, counters) {
    const item = get(entry && entry.id);
    if (!item) { return null; }
    if (!item.stackable) {
        let count = counters[item.id] || 0;
        counters[item.id] = count + 1;
        const uid = validUid(entry.uid) ? entry.uid : 'legacy:' + item.id + ':' + (count + 1);
        return { id: item.id, qty: 1, uid: uid, upgrade: levelOf(entry) };
    }
    const qty = Number(entry.qty);
    if (!Number.isInteger(qty) || qty <= 0) { return null; }
    return { id: item.id, qty: Math.min(qty, item.maxStack) };
}

function normalizeInventory(list) {
    if (!Array.isArray(list)) { return []; }
    const counters = {}, uids = {}, stacks = {}, out = [];
    list.forEach(function (entry) {
        const clean = normalizeEntry(entry, counters);
        if (!clean) { return; }
        const item = get(clean.id);
        if (!item.stackable) {
            if (uids[clean.uid]) { return; }
            uids[clean.uid] = true;
            if (out.length < SLOTS) { out.push(clean); }
            return;
        }
        // Empilháveis: preenche pilhas existentes e cria novas quando
        // necessário, sem descartar quantidades acima de maxStack.
        let remaining = clean.qty;
        if (!stacks[item.id]) { stacks[item.id] = []; }
        while (remaining > 0) {
            let stack = stacks[item.id][stacks[item.id].length - 1];
            if (!stack || stack.qty >= item.maxStack) {
                if (out.length >= SLOTS) { break; }
                stack = { id: item.id, qty: 0 };
                out.push(stack);
                stacks[item.id].push(stack);
            }
            const add = Math.min(remaining, item.maxStack - stack.qty);
            stack.qty += add;
            remaining -= add;
        }
    });
    return out;
}

function addItem(list, id, qty, options) {
    const item = get(id);
    if (!item) { return { ok: false, mensagem: 'Item desconhecido.' }; }
    const amount = qty === undefined ? 1 : Number(qty);
    if (!Number.isInteger(amount) || amount <= 0) {
        return { ok: false, mensagem: 'Quantidade inválida.' };
    }
    const inventory = normalizeInventory(list);
    if (!item.stackable) {
        if (inventory.length >= SLOTS) { return { ok: false, mensagem: 'Inventário cheio.' }; }
        const opts = options || {};
        const uid = validUid(opts.uid) ? opts.uid : newUid();
        const entry = { id: item.id, qty: 1, uid: uid, upgrade: levelOf(opts) };
        inventory.push(entry);
        return { ok: true, inventory: inventory, uid: uid, entry: entry };
    }
    let remaining = amount;
    while (remaining > 0) {
        let stack = inventory.filter(function (e) { return e.id === item.id && e.qty < item.maxStack; })[0];
        if (!stack) {
            if (inventory.length >= SLOTS) {
                return { ok: false, mensagem: 'Inventário cheio.' };
            }
            stack = { id: item.id, qty: 0 };
            inventory.push(stack);
        }
        const add = Math.min(remaining, item.maxStack - stack.qty);
        stack.qty += add;
        remaining -= add;
    }
    return { ok: true, inventory: inventory };
}

function removeItem(list, id, qty) {
    const amount = qty === undefined ? 1 : Number(qty);
    if (!Number.isInteger(amount) || amount <= 0) {
        return { ok: false, mensagem: 'Quantidade inválida.' };
    }
    const inventory = normalizeInventory(list), out = [];
    let remaining = amount, removed = 0;
    inventory.forEach(function (entry) {
        if (entry.id === String(id) && remaining > 0) {
            const take = Math.min(entry.qty, remaining);
            removed += take;
            remaining -= take;
            entry.qty -= take;
            if (entry.qty > 0) { out.push(entry); }
        } else {
            out.push(entry);
        }
    });
    if (removed < amount) { return { ok: false, mensagem: 'Quantidade insuficiente.' }; }
    return { ok: true, inventory: out, removed: removed };
}

/* Busca por uid em uma lista já normalizada (retorna a própria entrada,
 * preservando mutações feitas pelo chamador). */
function findByUid(list, uid) {
    if (!validUid(uid) || !Array.isArray(list)) { return null; }
    return list.filter(function (entry) { return entry.uid === uid; })[0] || null;
}

function removeByUid(list, uid, qty) {
    const entry = findByUid(list, uid);
    if (!entry) { return { ok: false, mensagem: 'Equipamento não encontrado.' }; }
    const amount = qty === undefined ? 1 : Number(qty);
    if (!Number.isInteger(amount) || amount <= 0) {
        return { ok: false, mensagem: 'Quantidade inválida.' };
    }
    const inventory = normalizeInventory(list);
    const out = [];
    let remaining = amount, removed = 0;
    inventory.forEach(function (e) {
        if (e.uid === uid && remaining > 0) {
            const take = Math.min(e.qty, remaining);
            removed += take;
            remaining -= take;
            e.qty -= take;
            if (e.qty > 0) { out.push(e); }
        } else {
            out.push(e);
        }
    });
    if (removed < amount) { return { ok: false, mensagem: 'Quantidade insuficiente.' }; }
    return { ok: true, inventory: out, removed: removed };
}

/* Entrada equipada: resolve pelo uid persistido. Para linhas anteriores à
 * Etapa 6 (uid NULL) adota o primeiro item do mesmo `kind`; a string vazia
 * significa "slot explicitamente vazio" e não adota nada. */
function equippedEntry(list, uid, kind) {
    const inventory = normalizeInventory(list);
    if (validUid(uid)) {
        return inventory.filter(function (e) { return e.uid === uid; })[0] || null;
    }
    if (uid === null || uid === undefined) {
        if (kind !== undefined && kind !== null) {
            return inventory.filter(function (e) {
                const item = get(e.id);
                return item && Number(item.kind) === Number(kind);
            })[0] || null;
        }
    }
    return null;
}

function equipmentList(list) {
    return normalizeInventory(list).filter(function (entry) {
        return isEquipment(get(entry.id));
    });
}

module.exports = {
    all, get, byKind, rarities, slots, isEquipment,
    normalizeInventory, addItem, removeItem, findByUid, removeByUid,
    equippedEntry, equipmentList, levelOf, newUid, validUid, MAX_LEVEL,
    recipes: function () { return itemsConfig.recipes || []; },
    stations: function () { return itemsConfig.stations || []; }
};
