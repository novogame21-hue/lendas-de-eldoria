/*
 * BrowserQuest Chrome extension bootstrap.
 *
 * Replaces the two inline <script> blocks of the original client (Manifest V3
 * does not permit inline scripts) and reads the server address configured on
 * the options page.
 */
(function () {
    'use strict';

    /* Loads the packaged server configuration for modules that need it before
       RequireJS starts (authentication UI and connection status). */
    window.BQ_CONFIG_READY = new Promise(function (resolve) {
        if (window.BQ_SERVER_CONFIG) { resolve(window.BQ_SERVER_CONFIG); return; }
        fetch('config/config_local.json').then(function (response) {
            return response.json();
        }).then(function (config) {
            window.BQ_SERVER_CONFIG = config;
            resolve(config);
        }).catch(function () { resolve(null); });
    });

    // RequireJS configuration. The text plugin is bundled locally so the
    // config JSON files can be loaded as AMD dependencies without remote code.
    window.require = {
        waitSeconds: 60,
        paths: {
            text: 'lib/text'
        }
    };

    // The options page stores the server config in localStorage (synchronous
    // read at startup) and mirrors it in chrome.storage for management/backup.
    try {
        var stored = localStorage.getItem('bq_server_config');
        if (stored) {
            window.BQ_SERVER_CONFIG = JSON.parse(stored);
        }
    } catch (e) {
        console.warn('Lendas de Eldoria: não foi possível ler as configurações do servidor', e);
    }

    /*
     * Connection loss handling. The game is rebuilt from scratch on reconnect
     * (a clean reload avoids duplicating entities and input handlers); the
     * character is restored from localStorage by main.js.
     */
    /* Real server state for the intro panel. A short-lived WebSocket probe
       reports whether the configured multiplayer server is reachable. */
    function showServerState() {
        var el = document.getElementById('eldoria-status');
        if (!el) { return; }
        var cfg = window.BQ_SERVER_CONFIG || {
            host: 'lendas-de-eldoria-9ahj.onrender.com', port: 443, secure: true, dispatcher: false
        };
        var label = el.querySelector('.label'),
            url = (cfg.secure ? 'wss://' : 'ws://') + cfg.host + ':' + cfg.port + '/',
            done = false,
            probe;

        function set(text, online) {
            label.textContent = text;
            el.className = online ? 'online' : 'offline';
        }

        try {
            probe = new WebSocket(url);
        } catch (e) {
            set('Servidor indisponível', false);
            return;
        }
        var timer = setTimeout(function () {
            if (done) { return; }
            done = true;
            probe.close();
            set('Servidor suspenso ou indisponível', false);
        }, 2500);

        probe.onopen = function () {
            if (done) { return; }
            done = true;
            clearTimeout(timer);
            set('Servidor conectado · ' + cfg.host + ':' + cfg.port, true);
            probe.close();
        };
        probe.onerror = function () {
            if (done) { return; }
            done = true;
            clearTimeout(timer);
            set('Servidor indisponível', false);
        };
    }
    window.BQ_CONFIG_READY.then(showServerState);

    window.BQ_reconnect = function (host, port, secure) {
        if (window.BQ_reconnecting) {
            return;
        }
        window.BQ_reconnecting = true;
        var attempt = 0,
            url = (secure ? 'wss://' : 'ws://') + host + ':' + port + '/',
            status = document.querySelector('#death p');

        function retry() {
            attempt += 1;
            var delay = Math.min(1000 * attempt, 10000);
            if (status) {
                status.innerHTML = 'Servidor suspenso ou em reinício. ' +
                    'Tentando reconectar em ' + (delay / 1000) +
                    's… (tentativa ' + attempt + ')';
            }
            setTimeout(function () {
                var probe;
                try {
                    probe = new WebSocket(url);
                } catch (e) {
                    retry();
                    return;
                }
                var done = false;
                probe.onopen = function () {
                    if (done) { return; }
                    done = true;
                    probe.close();
                    sessionStorage.setItem('bq_auto_reconnect', '1');
                    window.location.reload();
                };
                probe.onerror = function () {
                    if (done) { return; }
                    done = true;
                    retry();
                };
            }, delay);
        }
        retry();
    };

    var ctx = document.querySelector('canvas').getContext('2d'),
        parchment = document.getElementById('parchment');

    if (!Detect.supportsWebSocket()) {
        parchment.className = 'error';
    }

    if (ctx.mozImageSmoothingEnabled === undefined) {
        document.querySelector('body').className += ' upscaled';
    }

    if (!Modernizr.localstorage) {
        var alertBox = document.createElement('div');
        alertBox.className = 'alert';
        alertBox.appendChild(document.createTextNode(
            'Você precisa habilitar cookies/localStorage para jogar Lendas de Eldoria'));
        document.body.insertBefore(alertBox, document.getElementById('intro'));
    } else if (localStorage && localStorage.data) {
        parchment.className = 'loadcharacter';
    }
})();
