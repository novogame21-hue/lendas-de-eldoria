/* Janela de atributos e poder de combate (botão no HUD e tecla C). */
(function () {
    'use strict';
    var button = document.getElementById('attributesbutton'),
        panel = document.getElementById('character-panel'),
        close = document.getElementById('character-close'),
        content = document.getElementById('character-content');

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

    async function load() {
        var data = await window.BQ_API('api/attributes');
        var a = data.attributes, c = data.character;
        var rows = Object.keys(labels).map(function (key) {
            return '<div class="char-row"><span>' + labels[key] + '</span><strong>' +
                esc(a[key]) + '</strong></div>';
        }).join('');
        var equips = (data.equipment || []).map(function (b) {
            var bonus = Object.keys(b.bonuses || {}).map(function (k) {
                return (labels[k] || k) + ': +' + b.bonuses[k];
            }).join(', ');
            return '<div class="char-item">' + window.BQ_ICON.markup(b.icon || '', 24) + ' <strong>' +
                esc(b.name) + (b.upgrade > 0 ? ' +' + b.upgrade : '') + '</strong> (' +
                esc(b.rarity) + ')<br><span>' + esc(bonus || 'Sem bônus') + '</span></div>';
        }).join('');
        content.innerHTML = '<p><strong>' + esc(c.name) + '</strong> · Nível ' + esc(c.level) +
            ' · ' + esc(c.xp) + ' XP</p>' +
            '<div class="char-power">Poder de combate: ' + esc(a.power_combat) + '</div>' +
            '<div class="char-grid">' + rows + '</div>' +
            '<h3>Equipamentos e bônus</h3><div class="char-equip">' +
            (equips || '<span>Sem equipamentos especiais.</span>') + '</div>';
    }

    function toggle() {
        if (!panel) { return; }
        var hidden = panel.classList.contains('hidden');
        if (hidden) {
            panel.classList.remove('hidden');
            load().catch(function (e) { content.textContent = e.message; });
        } else { panel.classList.add('hidden'); }
    }

    if (button) { button.addEventListener('click', toggle); }
    if (close) { close.addEventListener('click', function () { panel.classList.add('hidden'); }); }
    document.addEventListener('keydown', function (e) {
        if (e.which !== 67 && e.key !== 'c' && e.key !== 'C') { return; }
        var tag = (e.target && e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') { return; }
        e.preventDefault();
        toggle();
    });

    window.BQ_CHARACTER = { toggle: toggle, load: load };
})();
