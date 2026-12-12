/* Helper compartilhado para as APIs autenticadas do jogador. */
(function () {
    'use strict';
    function base() {
        var c = window.BQ_SERVER_CONFIG || {
            host: 'lendas-de-eldoria-9ahj.onrender.com', port: 443, secure: true
        };
        return (c.secure ? 'https://' : 'http://') + c.host + (c.secure ? '' : ':' + c.port) + '/';
    }
    window.BQ_API = function (route, method, body) {
        var token = localStorage.getItem('bq_auth_token') || '';
        return Promise.resolve(window.BQ_CONFIG_READY).then(function () {
            return fetch(base() + route, {
                method: method || 'GET',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: method && method !== 'GET' ? JSON.stringify(body || {}) : undefined
            });
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok || j.ok === false) {
                    throw new Error(j.mensagem || 'Erro na solicitação (' + r.status + ').');
                }
                return j;
            });
        });
    };
})();
