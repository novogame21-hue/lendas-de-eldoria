/*
 * Lendas de Eldoria - interface de autenticação.
 * Nunca armazena senhas no navegador: apenas o token de sessão.
 */
(function () {
    'use strict';

    var TOKEN_KEY = 'bq_auth_token',
        cfg = window.BQ_SERVER_CONFIG || {
            host: 'lendas-de-eldoria-9ahj.onrender.com', port: 443, secure: true
        },
        apiBaseFor = function () {
            var current = window.BQ_SERVER_CONFIG || cfg;
            return (current.secure ? 'https://' : 'http://') + current.host +
                (current.secure ? '' : ':' + current.port) + '/';
        },
        overlay = document.getElementById('eldoria-auth'),
        message = document.getElementById('auth-message'),
        submit = document.getElementById('auth-submit'),
        toggle = document.getElementById('auth-toggle'),
        logout = document.getElementById('auth-logout'),
        switchButton = document.getElementById('auth-switch'),
        createButton = document.getElementById('auth-create'),
        userInput = document.getElementById('auth-username'),
        passInput = document.getElementById('auth-password'),
        confirmInput = document.getElementById('auth-confirm'),
        mode = 'login';

    if (!overlay) { return; }

    function token() {
        return localStorage.getItem(TOKEN_KEY) || '';
    }

    function setToken(value) {
        if (value) {
            localStorage.setItem(TOKEN_KEY, value);
            window.BQ_AUTH_TOKEN = value;
        } else {
            localStorage.removeItem(TOKEN_KEY);
            window.BQ_AUTH_TOKEN = '';
        }
    }

    function say(text, isError) {
        if (!message) { return; }
        message.textContent = text;
        message.className = isError ? 'error' : 'ok';
    }

    function setMode(next) {
        mode = next;
        overlay.className = 'auth-' + mode;
        if (submit) { submit.textContent = mode === 'login' ? 'Entrar' : 'Criar conta'; }
        if (toggle) { toggle.textContent = mode === 'login' ? 'Criar conta' : 'Já tenho conta'; }
        var confirmLabel = document.querySelector('label[for="auth-confirm"]');
        if (confirmInput) { confirmInput.value = ''; }
        if (confirmInput) { confirmInput.style.display = mode === 'register' ? '' : 'none'; }
        if (confirmLabel) { confirmLabel.style.display = mode === 'register' ? '' : 'none'; }
        say('');
    }

    function applyCharacter(data, reload) {
        if (!data || !data.character) {
            say('Conta criada. Você pode criar seu personagem agora.', false);
            hide();
            if (reload) { window.location.reload(); }
            return;
        }
        var c = data.character,
            Types = window.Types,
            kindName = function (kind) {
                return Types && Types.getKindAsString ? Types.getKindAsString(Number(kind)) : '';
            },
            stored = {};
        try { stored = JSON.parse(localStorage.data || '{}'); } catch (e) { stored = {}; }
        stored.hasAlreadyPlayed = true;
        stored.player = stored.player || {};
        stored.player.name = c.character_name || stored.player.name || '';
        stored.player.armor = kindName(c.armor) || stored.player.armor || 'clotharmor';
        stored.player.weapon = kindName(c.weapon) || stored.player.weapon || 'sword1';
        stored.player.image = stored.player.image || 'img/1/clotharmor.png';
        stored.achievements = stored.achievements || {};
        try { stored.achievements.unlocked = JSON.parse(c.client_achievements || '[]'); }
        catch (e) { stored.achievements.unlocked = []; }
        localStorage.data = JSON.stringify(stored);
        var nameEl = document.getElementById('playername'),
            imageEl = document.getElementById('playerimage');
        if (nameEl) { nameEl.textContent = stored.player.name || ''; }
        if (imageEl) { imageEl.src = stored.player.image || ''; }
        hide();
        // Reload so the original character-loading screen is initialised with
        // the server-provided data and its play button becomes active.
        if (reload) { window.location.reload(); }
    }

    function show() {
        document.body.classList.remove('autenticado');
        overlay.classList.remove('hidden');
        if (logout) { logout.hidden = true; }
        if (switchButton) { switchButton.hidden = true; }
        if (createButton) { createButton.hidden = false; }
    }

    function hide() {
        document.body.classList.add('autenticado');
        overlay.classList.add('hidden');
        if (logout) { logout.hidden = false; }
        if (switchButton) { switchButton.hidden = false; }
        if (createButton) { createButton.hidden = true; }
    }

    function clearLocalCharacter() {
        try { localStorage.data = ''; } catch (e) { /* ignore */ }
    }

    function api(route, body, method) {
        var headers = { 'Content-Type': 'application/json' };
        if (token()) { headers.Authorization = 'Bearer ' + token(); }
        var verb = method || 'POST';
        // Waits for the packaged server configuration so the API never falls
        // back to the production address while a local test is running.
        return Promise.resolve(window.BQ_CONFIG_READY).then(function () {
            return fetch(apiBaseFor() + route, {
                method: verb,
                headers: headers,
                body: (verb !== 'GET' && body) ? JSON.stringify(body) : undefined
            });
        }).then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (json) {
                return { status: response.status, data: json };
            });
        });
    }

    function submitAuth() {
        var username = (userInput && userInput.value || '').trim(),
            password = passInput && passInput.value || '',
            confirm = confirmInput && confirmInput.value || '';

        if (username.length < 3 || username.length > 20) {
            say('Informe um nome de usuário entre 3 e 20 caracteres.', true);
            return;
        }
        if (password.length < 8) {
            say('A senha deve ter pelo menos 8 caracteres.', true);
            return;
        }
        if (mode === 'register' && password !== confirm) {
            say('As senhas não coincidem.', true);
            return;
        }
        if (submit) { submit.disabled = true; }
        say('Conectando ao servidor…', false);

        api(mode === 'login' ? 'api/login' : 'api/register', {
            username: username, password: password
        }).then(function (result) {
            if (!result.data || !result.data.ok) {
                say(result.data && result.data.mensagem || 'Não foi possível entrar.', true);
                return;
            }
            setToken(result.data.token);
            return api('api/me', {}, 'GET').then(function (meResult) {
                if (meResult.data && meResult.data.user) { window.BQ_USER = meResult.data.user; }
                if (meResult.data && meResult.data.character) {
                    var unlocked = [];
                    try { unlocked = JSON.parse(localStorage.data || '{}').achievements.unlocked || []; }
                    catch (e) { unlocked = []; }
                    api('api/achievements', { achievements: unlocked });
                }
                applyCharacter(meResult.data, true);
            });
        }).catch(function () {
            say('Servidor indisponível. Tente novamente em instantes.', true);
        }).then(function () {
            if (submit) { submit.disabled = false; }
        });
    }

    setMode('login');
    show();

    if (submit) { submit.addEventListener('click', submitAuth); }
    if (toggle) {
        toggle.addEventListener('click', function () {
            setMode(mode === 'login' ? 'register' : 'login');
        });
    }
    [userInput, passInput, confirmInput].forEach(function (input) {
        if (!input) { return; }
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { submitAuth(); }
        });
    });
    function endSession(reload) {
        api('api/logout', { token: token() }).catch(function () { }).then(function () {
            window.BQ_USER = null;
            setToken('');
            clearLocalCharacter();
            try { sessionStorage.removeItem('bq_auth_restored'); } catch (e) { /* ignore */ }
            if (reload) { window.location.reload(); }
            else { show(); }
        });
    }

    if (logout) {
        logout.addEventListener('click', function () { endSession(true); });
    }
    if (switchButton) {
        switchButton.addEventListener('click', function () { endSession(true); });
    }
    if (createButton) {
        createButton.addEventListener('click', function () {
            setMode('register');
            show();
            if (userInput) { userInput.focus(); }
        });
    }

    /* Restore an existing session without asking for the password again.
       The browser cache is cleared first: only the server-provided character
       may populate the loading screen, so an old account cannot leak into a
       different one. */
    if (token()) {
        clearLocalCharacter();
        hide();
        api('api/me', {}, 'GET').then(function (result) {
            if (result.data && result.data.ok) {
                if (result.data.user) { window.BQ_USER = result.data.user; }
                var restored;
                try { restored = sessionStorage.getItem('bq_auth_restored') === '1'; }
                catch (e) { restored = false; }
                if (restored) { applyCharacter(result.data, false); }
                else {
                    try { sessionStorage.setItem('bq_auth_restored', '1'); } catch (e) { /* ignore */ }
                    applyCharacter(result.data, true);
                }
            } else {
                setToken('');
                clearLocalCharacter();
                show();
            }
        }).catch(function () {
            setToken('');
            clearLocalCharacter();
            show();
        });
    }

    window.BQ_AUTH = { endSession: endSession, show: show, hide: hide };
})();
