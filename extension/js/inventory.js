/* Inventário persistente — botão na barra e tecla I.
 * Equipamentos possuem uid individual e nível de fortalecimento. */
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
        var r = rarity(item.rarity), upgrade = Number(entry.upgrade) || 0;
        var attrs = Object.keys(item.attributes || {}).map(function (k) {
            return '<li>' + esc(k) + ': ' + esc(item.attributes[k]) + '</li>';
        }).join('');
        detail.innerHTML = '<h3 style="color:' + r.color + '">' + esc(item.name) +
            (upgrade > 0 ? ' +' + upgrade : '') + '</h3>' +
            '<p><strong>' + esc(r.label) + '</strong> · ' + esc(item.category) + '</p>' +
            '<p>' + esc(item.description) + '</p>' +
            '<ul>' + attrs + '</ul>' +
            (upgrade > 0 ? '<p class="inv-upgrade">Fortalecimento: +' + upgrade + '</p>' : '') +
            (item.category === 'arma' || item.category === 'armadura'
                ? '<button type="button" class="inv-action" id="inv-equip">Equipar</button>' +
                  '<button type="button" class="inv-action" id="inv-upgrade">Fortalecer</button>' +
                  '<button type="button" class="inv-action" id="inv-unequip">Desequipar</button>'
                : '');
        var eq = document.getElementById('inv-equip');
        if (eq) {
            eq.addEventListener('click', function () {
                window.BQ_API('api/inventory/equip', 'POST', { uid: entry.uid, item_id: item.id })
                    .then(function () {
                        say(item.name + (upgrade > 0 ? ' +' + upgrade : '') + ' equipado.');
                        window.BQ_PROGRESSION.refresh();
                        return load();
                    })
                    .catch(function (e) { say(e.message, true); });
            });
        }
        var up = document.getElementById('inv-upgrade');
        if (up) {
            up.addEventListener('click', function () {
                if (window.BQ_UPGRADE) { window.BQ_UPGRADE.open(entry.uid); }
            });
        }
        var un = document.getElementById('inv-unequip');
        if (un) {
            un.addEventListener('click', function () {
                window.BQ_API('api/inventory/unequip', 'POST', { slot: item.category === 'arma' ? 'arma' : 'armadura' })
                    .then(function () { say(item.name + ' desequipado.'); window.BQ_PROGRESSION.refresh(); return load(); })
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
            var upgrade = entry && Number(entry.upgrade) || 0;
            html += '<div class="inv-slot' + (entry ? ' filled' : '') + '" data-slot="' + i + '"' +
                (r ? ' style="border-color:' + r.color + '"' : '') + '>' +
                (item ? window.BQ_ICON.markup(item.icon, 'fill') +
                    (entry.qty > 1 ? '<span class="inv-qty">' + entry.qty + '</span>' : '') +
                    (upgrade > 0 ? '<span class="inv-plus">+' + upgrade + '</span>' : '') +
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
        if (selected && selected.uid) {
            var current = inv.filter(function (e) { return e.uid === selected.uid; })[0];
            if (current) { showDetail(current); }
        }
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
