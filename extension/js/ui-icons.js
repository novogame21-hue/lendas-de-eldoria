/* Ícones de itens em pixel art.
 * As imagens do catálogo são folhas de sprite com quadros quadrados (por
 * exemplo 96x16 = 6 quadros de 16x16). Mostrar a folha inteira num <img>
 * espremia o desenho; este auxiliar recorta o primeiro quadro usando o
 * próprio tamanho da imagem, sem precisar conhecer cada arquivo. */
(function () {
    'use strict';
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function markup(icon, size, extraClass) {
        var cls = 'ui-icon' + (extraClass ? ' ' + extraClass : ''),
            style = 'background-image:url(&quot;' + esc(icon || '') + '&quot;);';
        if (size === 'fill') {
            cls += ' ui-icon-fill';
        } else {
            size = Number(size) || 32;
            style += 'width:' + size + 'px;height:' + size + 'px;background-size:auto ' + size + 'px;';
        }
        return '<span class="' + cls + '" style="' + style + '" aria-hidden="true"></span>';
    }
    window.BQ_ICON = { markup: markup };
})();
