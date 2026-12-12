/* Níveis, experiência e introdução narrativa do jogador. */
(function () {
    'use strict';
    var badge = document.getElementById('level-badge'),
        bar = document.getElementById('xpbar'),
        fill = document.getElementById('xpfill'),
        text = document.getElementById('xptext'),
        intro = document.getElementById('story-intro'),
        skip = document.getElementById('story-skip'),
        lastLevel = null,
        introShown = false;

    function showLevelUp(level) {
        var box = document.createElement('div');
        box.className = 'levelup-notice';
        box.textContent = 'Nível ' + level + ' alcançado!';
        var host = document.getElementById('notifications') || document.getElementById('container');
        if (host) { host.appendChild(box); }
        setTimeout(function () { if (box.parentNode) { box.parentNode.removeChild(box); } }, 4000);
    }

    function update(data) {
        var c = data.character;
        if (!c) { return; }
        if (badge) { badge.textContent = 'Nível ' + c.level; }
        if (fill) {
            var pct = c.xpForNext > 0 ? Math.min(100, (c.xp / c.xpForNext) * 100) : 0;
            fill.style.width = pct + '%';
        }
        if (text) { text.textContent = c.xp + ' / ' + c.xpForNext + ' XP'; }
        if (lastLevel !== null && c.level > lastLevel) { showLevelUp(c.level); }
        lastLevel = c.level;
        if (!introShown && !c.intro_seen && document.body.classList.contains('started')) {
            introShown = true;
            if (intro) { intro.classList.remove('hidden'); }
        }
    }

    if (skip) {
        skip.addEventListener('click', function () {
            if (intro) { intro.classList.add('hidden'); }
            window.BQ_API('api/intro/seen', 'POST', {}).catch(function () { });
        });
    }

    function refresh() {
        if (!localStorage.getItem('bq_auth_token')) { return; }
        if (!document.body.classList.contains('started')) { return; }
        window.BQ_API('api/character').then(update).catch(function () { });
    }
    setInterval(refresh, 4000);
    window.BQ_PROGRESSION = { refresh: refresh, update: update };
})();
