/* Inventário persistente — botão na barra e tecla I. */
(function () {
    'use strict';
    var button = document.getElementById('inventorybutton'),
        panel = document.getElementById('inventory-panel'),
        close = document.getElementById('inventory-close'),
        grid = document.getElementById('inventory-grid'),
        detail = document.getElementById('inventory-detail'),
        message = document.getElementById('inventory-message'),
        catalog = [], rarities = [],
        selected = null;

    function rarity(id) {
        return rarities.filter(function (r) { return r.id === id; })[0] || {
            id: id, label: id, color: '#b8b8b8'
        };
    }
    function itemById(id) {
        return catalog.filter(function (i) { return i.id === id; })[0];
    }
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function say(text, error) {
        if (!message) { return; }
        message.textContent = text || '';
        message.className = error ? 'erro' : '';
    }
    function showDetail(entry) {
        selected = entry;
        var item = entry && itemById(entry.id);
        if (!item) {
            detail.innerHTML = '<p>Selecione um item para ver seus detalhes.</p>';
            return;
        }
        var r = rarity(item.rarity), attrs = Object.keys(item.attributes || {}).map(function (k) {
            return '<li>' + esc(k) + ': ' + esc(item.attributes[k]) + '</li>';
        }).join('');
        detail.innerHTML = '<h3 style="color:' + r.color + '">' + esc(item.name) + '</h3>' +
            '<p><strong>' + esc(r.label) + '</strong> · ' + esc(item.category) + '</p>' +
            '<p>' + esc(item.description) + '</p>' +
            '<ul>' + attrs + '</ul>' +
            (item.category === 'arma' || item.category === 'armadura'
                ? '<button type="button" class="inv-action" id="inv-equip">Equipar</button>' +
                  '<button type="button" class="inv-action" id="inv-unequip">Desequipar</button>'
                : '');
        var eq = document.getElementById('inv-equip');
        if (eq) {
            eq.addEventListener('click', function () {
                window.BQ_API('api/inventory/equip', 'POST', { item_id: item.id })
                    .then(function () { say(item.name + ' equipado.'); window.BQ_PROGRESSION.refresh(); })
                    .catch(function (e) { say(e.message, true); });
            });
        }
        var un = document.getElementById('inv-unequip');
        if (un) {
            un.addEventListener('click', function () {
                window.BQ_API('api/inventory/unequip', 'POST', { slot: item.category === 'arma' ? 'arma' : 'armadura' })
                    .then(function () { say(item.name + ' desequipado.'); window.BQ_PROGRESSION.refresh(); })
                    .catch(function (e) { say(e.message, true); });
            });
        }
    }

    async function load() {
        var data = await window.BQ_API('api/items');
        catalog = data.items || [];
        rarities = data.rarities || [];
        var me = await window.BQ_API('api/character');
        var inv = me.character.inventory || [];
        var slots = data.slots || 24;
        var html = '';
        for (var i = 0; i < slots; i++) {
            var entry = inv[i], item = entry && itemById(entry.id), r = item && rarity(item.rarity);
            html += '<div class="inv-slot' + (entry ? ' filled' : '') + '" data-slot="' + i + '"' +
                (r ? ' style="border-color:' + r.color + '"' : '') + '>' +
                (item ? '<img src="' + esc(item.icon) + '" alt="">' +
                    (entry.qty > 1 ? '<span class="inv-qty">' + entry.qty + '</span>' : '') +
                    '<span class="inv-name">' + esc(item.name) + '</span>' : '') +
                '</div>';
        }
        grid.innerHTML = html;
        Array.prototype.forEach.call(grid.querySelectorAll('.inv-slot.filled'), function (el) {
            el.addEventListener('click', function () {
                var index = Number(el.getAttribute('data-slot'));
                showDetail(inv[index]);
            });
        });
    }

    function toggle() {
        if (!panel) { return; }
        var hidden = panel.classList.contains('hidden');
        if (hidden) {
            panel.classList.remove('hidden');
            load().catch(function (e) { say(e.message, true); });
        } else { panel.classList.add('hidden'); }
    }

    if (button) { button.addEventListener('click', toggle); }
    if (close) { close.addEventListener('click', function () { panel.classList.add('hidden'); }); }
    document.addEventListener('keydown', function (e) {
        if (e.which !== 73 && e.key !== 'i' && e.key !== 'I') { return; }
        var tag = (e.target && e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') { return; }
        e.preventDefault();
        toggle();
    });

    window.BQ_INVENTORY = { toggle: toggle, load: load };
})();
