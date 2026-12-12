/* Catálogo configurável de itens e raridades de Lendas de Eldoria. */
'use strict';

const path = require('path');
const itemsConfig = require('./config/items.json');
const progression = require('./config/progression.json');

const ITEMS = {};
const BY_KIND = {};
const SLOTS = 24;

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

function normalizeEntry(entry) {
    const item = get(entry && entry.id);
    if (!item) { return null; }
    const qty = Number(entry.qty);
    if (!Number.isInteger(qty) || qty <= 0) { return null; }
    return { id: item.id, qty: Math.min(qty, item.stackable ? item.maxStack : 1) };
}

function normalizeInventory(list) {
    if (!Array.isArray(list)) { return []; }
    const seen = {}, out = [];
    list.forEach(function (entry) {
        const clean = normalizeEntry(entry);
        if (!clean || seen[clean.id]) { return; }
        seen[clean.id] = true;
        out.push(clean);
    });
    return out.slice(0, SLOTS);
}

function addItem(list, id, qty) {
    const item = get(id);
    if (!item) { return { ok: false, mensagem: 'Item desconhecido.' }; }
    const amount = qty === undefined ? 1 : Number(qty);
    if (!Number.isInteger(amount) || amount <= 0) {
        return { ok: false, mensagem: 'Quantidade inválida.' };
    }
    const inventory = normalizeInventory(list);
    const existing = inventory.filter(function (e) { return e.id === item.id; })[0];
    if (!item.stackable) {
        if (existing) { return { ok: false, mensagem: 'Este item não é acumulável.' }; }
        if (inventory.length >= SLOTS) { return { ok: false, mensagem: 'Inventário cheio.' }; }
        inventory.push({ id: item.id, qty: 1 });
        return { ok: true, inventory };
    }
    if (existing) {
        const total = existing.qty + amount;
        if (total > item.maxStack) {
            const remaining = total - item.maxStack;
            existing.qty = item.maxStack;
            const second = inventory.filter(function (e) { return e.id === item.id && e !== existing; })[0];
            if (second) {
                second.qty = Math.min(second.qty + remaining, item.maxStack);
            } else if (remaining > 0) {
                if (inventory.length >= SLOTS) {
                    return { ok: false, mensagem: 'Inventário cheio.' };
                }
                inventory.push({ id: item.id, qty: Math.min(remaining, item.maxStack) });
            }
        } else {
            existing.qty = total;
        }
        return { ok: true, inventory };
    }
    if (inventory.length >= SLOTS) { return { ok: false, mensagem: 'Inventário cheio.' }; }
    inventory.push({ id: item.id, qty: Math.min(amount, item.maxStack) });
    return { ok: true, inventory };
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
    return { ok: true, inventory: out, removed };
}

module.exports = {
    all, get, byKind, rarities, slots, isEquipment,
    normalizeInventory, addItem, removeItem,
    recipes: function () { return itemsConfig.recipes || []; },
    stations: function () { return itemsConfig.stations || []; }
};
