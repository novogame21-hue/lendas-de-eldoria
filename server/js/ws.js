/*
 * BrowserQuest WebSocket transport - modernised for current Node.js.
 *
 * The original server used the abandoned "websocket-server" (miksago) and
 * "websocket" (Worlize) packages for old WebSocket drafts. This module keeps
 * the exact public API expected by the original worldserver.js / player.js
 * (Server, Connection, MultiVersionWebsocketServer, onConnect, listen,
 * send, sendUTF8, broadcast, onRequestStatus, ...) but implements it with the
 * maintained `ws` package and a single HTTP server (which also serves the
 * /status health check used by Render/Koyeb).
 */
'use strict';

var cls = require('./lib/class'),

    http = require('http'),
    WebSocket = require('ws'),
    Utils = require('./utils'),
    _ = require('underscore'),
    WS = {};

module.exports = WS;

var Server = cls.Class.extend({
    init: function (port) {
        this.port = port;
        this._connections = {};
        this._counter = 0;
    },

    onConnect: function (callback) {
        this.connection_callback = callback;
    },

    onError: function (callback) {
        this.error_callback = callback;
    },

    onRequestApi: function (callback) {
        this.api_callback = callback;
    },

    onAuthenticate: function (callback) {
        this.auth_callback = callback;
    },

    onActiveConnection: function (callback) {
        this.active_connection_callback = callback;
    },

    broadcast: function (message) {
        throw 'Not implemented';
    },

    forEachConnection: function (callback) {
        _.each(this._connections, callback);
    },

    addConnection: function (connection) {
        this._connections[connection.id] = connection;
    },

    removeConnection: function (id) {
        delete this._connections[id];
    },

    getConnection: function (id) {
        return this._connections[id];
    },

    _createId: function () {
        return '5' + Utils.random(99) + '' + (this._counter++);
    }
});

var Connection = cls.Class.extend({
    init: function (id, connection, server) {
        this._connection = connection;
        this._server = server;
        this.id = id;
    },

    onClose: function (callback) {
        this.close_callback = callback;
    },

    listen: function (callback) {
        this.listen_callback = callback;
    },

    broadcast: function (message) {
        throw 'Not implemented';
    },

    send: function (message) {
        throw 'Not implemented';
    },

    sendUTF8: function (data) {
        throw 'Not implemented';
    },

    close: function (logError) {
        var address = (this._connection._socket && this._connection._socket.remoteAddress) ||
            this._connection.remoteAddress;
        log.info('Closing connection to ' + address + '. Error: ' + logError);
        this._connection.close();
    }
});

WS.ModernWebSocketConnection = Connection.extend({
    init: function (id, connection, server) {
        var self = this;
        this._super(id, connection, server);

        /* Keep idle sockets alive through proxies that close silent streams. */
        this._isAlive = true;
        connection.on('pong', function () { self._isAlive = true; });
        this._heartbeat = setInterval(function () {
            if (!self._isAlive) {
                connection.terminate();
                return;
            }
            self._isAlive = false;
            if (connection.readyState === WebSocket.OPEN) {
                connection.ping();
            }
        }, 25000);

        connection.on('message', function (data, isBinary) {
            if (!self.listen_callback || isBinary) {
                return;
            }
            var message = data.toString();
            try {
                self.listen_callback(JSON.parse(message));
            } catch (e) {
                if (e instanceof SyntaxError) {
                    self.close('Received message was not valid JSON.');
                } else {
                    throw e;
                }
            }
        });

        connection.on('close', function () {
            clearInterval(self._heartbeat);
            if (self.close_callback) {
                self.close_callback();
            }
            self._server.removeConnection(self.id);
        });

        connection.on('error', function (error) {
            if (self._server.error_callback) {
                self._server.error_callback(error && error.message);
            }
        });
    },

    send: function (message) {
        this.sendUTF8(JSON.stringify(message));
    },

    sendUTF8: function (data) {
        if (this._connection.readyState === WebSocket.OPEN) {
            this._connection.send(data);
        }
    }
});

/* Kept for compatibility with code that referenced the old class names. */
WS.worlizeWebSocketConnection = WS.ModernWebSocketConnection;
WS.miksagoWebSocketConnection = WS.ModernWebSocketConnection;

WS.MultiVersionWebsocketServer = Server.extend({
    init: function (port) {
        var self = this;
        this._super(port);

        /* Health check / population status (Render uses /health as its probe). */
        self._startedAt = Date.now();
        this._httpServer = http.createServer(function (request, response) {
            var parsed = new URL(request.url, 'http://localhost'),
                path = parsed.pathname;

            var cors = {
                'Content-Type': 'application/json; charset=utf-8',
                'Access-Control-Allow-Origin': request.headers.origin || '*',
                'Access-Control-Allow-Headers': 'Content-Type, Authorization',
                'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                'Cache-Control': 'no-store'
            };

            function sendJson(status, body) {
                response.writeHead(status, cors);
                response.end(JSON.stringify(body));
            }

            function readBody(callback) {
                var chunks = [], size = 0;
                request.on('data', function (chunk) {
                    size += chunk.length;
                    if (size > 65536) {
                        callback({});
                        return;
                    }
                    chunks.push(chunk);
                });
                request.on('end', function () {
                    try {
                        callback(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
                    } catch (e) {
                        callback({});
                    }
                });
            }

            if (path.indexOf('/api/') === 0) {
                if (request.method === 'OPTIONS') {
                    response.writeHead(204, cors);
                    response.end();
                    return;
                }
                if (!self.api_callback) {
                    sendJson(503, { ok: false, mensagem: 'Autenticação indisponível.' });
                    return;
                }
                var authHeader = request.headers.authorization || '',
                    token = authHeader.indexOf('Bearer ') === 0
                        ? authHeader.slice(7)
                        : (parsed.searchParams.get('token') || '');
                readBody(function (body) {
                    self.api_callback(request.method, path, body || {}, {
                        token: token,
                        ip: (request.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
                            (request.connection && request.connection.remoteAddress) || ''
                    }).then(function (result) {
                        sendJson(result.status, result.body);
                    }).catch(function (error) {
                        log.error('API error: ' + (error && error.message));
                        sendJson(500, { ok: false, mensagem: 'Erro interno do servidor.' });
                    });
                });
                return;
            }

            if (path === '/health') {
                var players = null;
                if (self.status_callback) {
                    try { players = JSON.parse(self.status_callback()); }
                    catch (e) { players = null; }
                }
                response.writeHead(200, {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*',
                    'Cache-Control': 'no-store'
                });
                response.end(JSON.stringify({
                    ok: true,
                    uptimeSeconds: Math.floor((Date.now() - self._startedAt) / 1000),
                    playersPerWorld: players
                }));
            } else if (path === '/status' && self.status_callback) {
                response.writeHead(200, {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*'
                });
                response.end(self.status_callback());
            } else {
                response.writeHead(404, { 'Content-Type': 'text/plain' });
                response.end('Not found');
            }
        });

        this._httpServer.on('error', function (error) {
            if (self.error_callback) {
                self.error_callback(error.message);
            } else {
                console.error('HTTP server error: ' + error.message);
            }
        });

        this._wss = new WebSocket.Server({ server: this._httpServer });
        this._wss.on('connection', function (socket, request) {
            var connection = new WS.ModernWebSocketConnection(
                self._createId(), socket, self),
                token = '';
            try {
                token = new URL(request && request.url ? request.url : '/', 'http://localhost')
                    .searchParams.get('token') || '';
            } catch (e) { token = ''; }
            connection.token = token;
            connection.account = null;
            self.addConnection(connection);

            function finish(account) {
                connection.account = account || null;
                if (account && self.active_connection_callback) {
                    self.active_connection_callback(account.id, connection);
                }
                if (self.connection_callback) {
                    self.connection_callback(connection);
                }
            }
            if (self.auth_callback) {
                Promise.resolve(self.auth_callback(token)).then(finish).catch(function () { finish(null); });
            } else {
                finish(null);
            }
        });

        this._wss.on('error', function (error) {
            if (self.error_callback) {
                self.error_callback(error.message);
            } else {
                console.error('WebSocket server error: ' + error.message);
            }
        });

        /* Bind to all interfaces so the server works behind Render/Koyeb. */
        this._httpServer.listen(port, '0.0.0.0', function () {
            log.info('Server is listening on port ' + port);
        });
    },

    broadcast: function (message) {
        this.forEachConnection(function (connection) {
            connection.send(message);
        });
    },

    onRequestStatus: function (status_callback) {
        this.status_callback = status_callback;
    }
});
