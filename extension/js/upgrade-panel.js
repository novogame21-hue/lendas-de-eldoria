/* Forja do Cristal — janela de fortalecimento de equipamentos (tecla U). */
(function () {
    'use strict';
    var button = document.getElementById('upgradebutton'),
        panel = document.getElementById('upgrade-panel'),
        closeButton = document.getElementById('upgrade-close'),
        content = document.getElementById('upgrade-content'),
        message = document.getElementById('upgrade-message'),
        catalog = [], inventory = [], rarities = [],
        selectedUid = null, currentPreview = null, busy = false;

    var labels = {
        max_hp: 'Vida máxima', max_mana: 'Mana máxima',
        physical_attack: 'Ataque físico', magic_attack: 'Ataque mágico',
        physical_defense: 'Defesa física', magic_defense: 'Defesa mágica',
        crit_chance: 'Chance de crítico', crit_damage: 'Dano crítico',
        accuracy: 'Precisão', evasion: 'Esquiva',
        attack_speed: 'Velocidade de ataque', move_speed: 'Velocidade de movimento'
    };

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function rarity(id) {
        return rarities.filter(function (r) { return r.id === id; })[0] || {
            id: id, label: id, color: '#b8b8b8'
        };
    }
    function itemById(id) {
        return catalog.filter(function (i) { return i.id === id; })[0];
    }
    function equipmentOf(list) {
        return list.filter(function (entry) {
            var item = itemById(entry.id);
            return item && (item.category === 'arma' || item.category === 'armadura');
        });
    }
    function say(text, error) {
        if (!message) { return; }
        message.textContent = text || '';
        message.className = error ? 'erro' : '';
    }
    function attrRows(now, next) {
        var keys = {};
        Object.keys(now || {}).forEach(function (k) { keys[k] = true; });
        Object.keys(next || {}).forEach(function (k) { keys[k] = true; });
        return Object.keys(keys).map(function (key) {
            return '<div class="upg-row"><span>' + esc(labels[key] || key) + '</span><span>' +
                esc(now && now[key] != null ? now[key] : 0) + '</span><strong>+' +
                esc(next && next[key] != null ? next[key] : 0) + '</strong></div>';
        }).join('');
    }

    function renderList() {
        var items = equipmentOf(inventory);
        if (!items.length) {
            return '<p class="upg-empty">Nenhum equipamento no inventário. Encontre armas e armaduras explorando Eldoria.</p>';
        }
        return '<div class="upg-list">' + items.map(function (entry) {
            var item = itemById(entry.id), r = rarity(item.rarity);
            var upgrade = Number(entry.upgrade) || 0;
            return '<button type="button" class="upg-choice' +
                (entry.uid === selectedUid ? ' active' : '') + '" data-uid="' + esc(entry.uid) + '"' +
                ' style="border-color:' + r.color + '">' +
                window.BQ_ICON.markup(item.icon, 26) +
                '<span>' + esc(item.name) + (upgrade > 0 ? ' <b>+' + upgrade + '</b>' : '') + '</span></button>';
        }).join('') + '</div>';
    }

    function renderPreview(data) {
        currentPreview = data;
        var item = data.item, r = rarity(item.rarity), cost = data.cost;
        var enough = data.can_upgrade;
        content.innerHTML = renderList() +
            '<div class="upg-detail">' +
                '<div class="upg-title">' + window.BQ_ICON.markup(item.icon, 44) + '<div>' +
                    '<h3 style="color:' + r.color + '">' + esc(item.name) + ' +' + item.upgrade + '</h3>' +
                    '<p>' + esc(r.label) + ' · ' + esc(item.category) + '</p>' +
                '</div></div>' +
                '<div class="upg-levels"><span>Atual <strong>+' + item.upgrade + '</strong></span>' +
                    '<span class="upg-arrow">→</span>' +
                    '<span>Próximo <strong>+' + data.next_level + '</strong></span></div>' +
                '<div class="upg-attrs"><div class="upg-row upg-head"><span>Atributo</span><span>Atual</span><strong>Após</strong></div>' +
                    attrRows(data.current_bonuses, data.next_bonuses) + '</div>' +
                '<div class="upg-cost">' + window.BQ_ICON.markup(data.crystal && data.crystal.icon || '', 20) +
                    'Cristais: <strong>' + data.crystals + '</strong> disponíveis · ' +
                    '<strong>' + cost + '</strong> necessários</div>' +
                '<button type="button" id="upg-apply" class="upg-apply"' +
                    (enough && !busy ? '' : ' disabled') + '>' +
                    (busy ? 'Fortalecendo…' : 'Fortalecer +' + data.next_level) + '</button>' +
                (enough ? '<p class="upg-note">Sucesso garantido. O Cristal da Evolução será consumido.</p>'
                        : '<p class="upg-note erro">Cristais insuficientes. Encontre Cristais da Evolução em baús durante a exploração.</p>') +
                '<div id="upg-flash" class="upg-flash"></div>' +
            '</div>';
        Array.prototype.forEach.call(content.querySelectorAll('.upg-choice'), function (el) {
            el.addEventListener('click', function () {
                selectedUid = el.getAttribute('data-uid');
                say('');
                preview(selectedUid).catch(function (e) { say(e.message, true); });
            });
        });
        var apply = document.getElementById('upg-apply');
        if (apply) { apply.addEventListener('click', strengthen); }
    }

    async function preview(uid) {
        var data = await window.BQ_API('api/upgrades/preview', 'POST', { uid: uid });
        selectedUid = uid;
        renderPreview(data);
    }

    async function strengthen() {
        if (!selectedUid || busy) { return; }
        busy = true;
        say('Fortalecendo…');
        try {
            var result = await window.BQ_API('api/upgrades/apply', 'POST', { uid: selectedUid });
            busy = false;
            await load(true);
            say(result.entry.name + ' fortalecido para +' + result.to_level + '!');
            var flash = document.getElementById('upg-flash');
            if (flash) { flash.classList.add('active'); }
            if (window.BQ_PROGRESSION) { window.BQ_PROGRESSION.refresh(); }
            if (window.BQ_INVENTORY && !document.getElementById('inventory-panel').classList.contains('hidden')) {
                window.BQ_INVENTORY.load().catch(function () { });
            }
        } catch (e) {
            busy = false;
            say(e.message, true);
            try { await preview(selectedUid); } catch (ignore) { /* keep panel */ }
        }
    }

    async function load(afterAction) {
        var data = await window.BQ_API('api/items');
        catalog = data.items || [];
        rarities = data.rarities || [];
        var me = await window.BQ_API('api/character');
        inventory = me.character.inventory || [];
        var equipment = equipmentOf(inventory);
        if (!equipment.length) {
            content.innerHTML = renderList();
            currentPreview = null;
            return;
        }
        if (!selectedUid || !equipment.some(function (e) { return e.uid === selectedUid; })) {
            selectedUid = equipment[0].uid;
        }
        if (afterAction) { say(''); }
        await preview(selectedUid);
    }

    function open(uid) {
        if (!panel) { return; }
        if (uid) { selectedUid = uid; }
        panel.classList.remove('hidden');
        content.innerHTML = '<p>Carregando equipamentos…</p>';
        load().catch(function (e) { content.textContent = e.message; });
    }
    function toggle() {
        if (!panel) { return; }
        if (panel.classList.contains('hidden')) { open(); }
        else { panel.classList.add('hidden'); }
    }
    function close() {
        if (panel) { panel.classList.add('hidden'); }
        if (currentPreview) { currentPreview = null; }
    }

    if (button) { button.addEventListener('click', toggle); }
    if (closeButton) { closeButton.addEventListener('click', close); }
    document.addEventListener('keydown', function (e) {
        if (e.which !== 85 && e.key !== 'u' && e.key !== 'U') { return; }
        var tag = (e.target && e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') { return; }
        e.preventDefault();
        toggle();
    });

    window.BQ_UPGRADE = { open: open, toggle: toggle, refresh: function () { return load().catch(function () { }); } };
})();
