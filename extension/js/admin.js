/*
 * Painel administrativo de Lendas de Eldoria.
 *
 * A visibilidade é decidida pelo servidor (/api/me -> user.is_admin).
 * Novos módulos devem ser registrados com registerPanelModule() no mesmo
 * commit que implementa a funcionalidade correspondente no jogo.
 */
(function () {
    'use strict';

    var panel = document.getElementById('admin-panel'),
        openButton = document.getElementById('admin-open'),
        closeButton = document.getElementById('admin-close'),
        tabs = document.getElementById('admin-tabs'),
        content = document.getElementById('admin-content'),
        message = document.getElementById('admin-message'),
        modules = [],
        players = [];

    if (!panel || !openButton) { return; }

    function registerPanelModule(module) { modules.push(module); }

    function apiBase() {
        var cfg = window.BQ_SERVER_CONFIG || {
            host: 'lendas-de-eldoria-9ahj.onrender.com', port: 443, secure: true
        };
        return (cfg.secure ? 'https://' : 'http://') + cfg.host +
            (cfg.secure ? '' : ':' + cfg.port) + '/';
    }

    function request(route, method, body) {
        var token = localStorage.getItem('bq_auth_token') || '';
        return Promise.resolve(window.BQ_CONFIG_READY).then(function () {
            return fetch(apiBase() + route, {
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
    }

    function say(text, isError) {
        if (!message) { return; }
        message.textContent = text || '';
        message.className = isError ? 'erro' : '';
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function kindName(kind, type) {
        var T = window.Types;
        if (!T) { return String(kind); }
        return T.getKindAsString ? T.getKindAsString(Number(kind)) : String(kind);
    }

    function kindOptions(type) {
        var T = window.Types, out = [];
        if (!T || !T.Entities) { return out; }
        Object.keys(T.Entities).forEach(function (name) {
            var kind = T.Entities[name], ok = type === 'armor' ? T.isArmor(kind) : T.isWeapon(kind);
            if (ok) { out.push({ kind: kind, label: name }); }
        });
        return out;
    }

    function playerOptions(selected) {
        return '<select id="admin-player">' + players.map(function (p) {
            return '<option value="' + p.id + '"' +
                (String(selected) === String(p.id) ? ' selected' : '') + '>' +
                escapeHtml(p.username) + '</option>';
        }).join('') + '</select>';
    }

    async function loadPlayers() {
        var r = await request('api/admin/players');
        players = r.players || [];
        return players;
    }

    function selectedPlayer() {
        var el = document.getElementById('admin-player');
        return players.filter(function (p) { return String(p.id) === String(el && el.value); })[0];
    }

    function renderTabButtons(active) {
        tabs.innerHTML = modules.map(function (m) {
            return '<button type="button" data-module="' + m.id + '"' +
                (m.id === active ? ' class="active"' : '') + '>' + escapeHtml(m.label) + '</button>';
        }).join('');
        Array.prototype.forEach.call(tabs.querySelectorAll('button'), function (button) {
            button.addEventListener('click', function () { showModule(button.getAttribute('data-module')); });
        });
    }

    async function showModule(id) {
        var module = modules.filter(function (m) { return m.id === id; })[0];
        if (!module) { return; }
        say('Carregando…');
        try {
            await loadPlayers();
            renderTabButtons(id);
            await module.render(content);
            say('');
        } catch (e) { say(e.message, true); }
    }

    registerPanelModule({
        id: 'players',
        label: 'Jogadores',
        render: async function (el) {
            el.innerHTML = '<table><thead><tr><th>ID</th><th>Usuário</th><th>Personagem</th>' +
                '<th>Vida</th><th>Posição</th><th>Equipamento</th><th>Origem</th></tr></thead><tbody>' +
                players.map(function (p) {
                    var generated = p.admin_generated && Object.keys(p.admin_generated).length;
                    return '<tr><td>' + p.id + '</td><td>' + escapeHtml(p.username) + '</td><td>' +
                        escapeHtml(p.character_name || '—') + '</td><td>' + (p.hit_points || '—') +
                        '</td><td>' + (p.x != null ? p.x + ',' + p.y : '—') + '</td><td>' +
                        (p.armor ? kindName(p.armor, 'armor') + ' / ' + kindName(p.weapon, 'weapon') : '—') +
                        '</td><td>' + (generated ? '<span class="admin-badge">Gerado por admin</span>' : '—') +
                        '</td></tr>';
                }).join('') + '</tbody></table>';
        }
    });

    registerPanelModule({
        id: 'character',
        label: 'Personagem',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                '<label>Nome</label><input id="admin-name" maxlength="20">' +
                '<label>Vida</label><input id="admin-hp" type="number" min="1" max="10000">' +
                ' <button type="button" class="admin-action" id="admin-save-character">Salvar</button>';
            var fill = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id);
                document.getElementById('admin-name').value = r.character ? r.character.character_name : '';
                document.getElementById('admin-hp').value = r.character ? r.character.hit_points : '';
            };
            document.getElementById('admin-player').addEventListener('change', function () {
                fill().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('admin-save-character').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { say('Selecione um jogador.', true); return; }
                request('api/admin/players/' + p.id + '/character', 'POST', {
                    name: document.getElementById('admin-name').value,
                    hit_points: Number(document.getElementById('admin-hp').value)
                }).then(function () { say('Personagem atualizado.'); })
                  .catch(function (e) { say(e.message, true); });
            });
            await fill();
        }
    });

    registerPanelModule({
        id: 'equipment',
        label: 'Equipamentos',
        render: async function (el) {
            var armors = kindOptions('armor'), weapons = kindOptions('weapon');
            var options = function (list) {
                return list.map(function (k) {
                    return '<option value="' + k.kind + '">' + escapeHtml(k.label) + '</option>';
                }).join('');
            };
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                '<label>Armadura</label><select id="admin-armor">' + options(armors) + '</select>' +
                '<label>Arma</label><select id="admin-weapon">' + options(weapons) + '</select>' +
                ' <button type="button" class="admin-action" id="admin-save-equipment">Equipar</button>' +
                '<p class="admin-note">Equipamentos concedidos por aqui são marcados na auditoria e no personagem.</p>';
            var fill = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id);
                if (r.character) {
                    document.getElementById('admin-armor').value = r.character.armor;
                    document.getElementById('admin-weapon').value = r.character.weapon;
                }
            };
            document.getElementById('admin-player').addEventListener('change', function () {
                fill().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('admin-save-equipment').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { say('Selecione um jogador.', true); return; }
                request('api/admin/players/' + p.id + '/equipment', 'POST', {
                    armor: Number(document.getElementById('admin-armor').value),
                    weapon: Number(document.getElementById('admin-weapon').value)
                }).then(function () { say('Equipamento atualizado.'); })
                  .catch(function (e) { say(e.message, true); });
            });
            await fill();
        }
    });

    registerPanelModule({
        id: 'position',
        label: 'Posição',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                '<label>X</label><input id="admin-x" type="number">' +
                '<label>Y</label><input id="admin-y" type="number">' +
                ' <button type="button" class="admin-action" id="admin-save-position">Teleportar</button>';
            var fill = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id);
                if (r.character) {
                    document.getElementById('admin-x').value = r.character.x || 0;
                    document.getElementById('admin-y').value = r.character.y || 0;
                }
            };
            document.getElementById('admin-player').addEventListener('change', function () {
                fill().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('admin-save-position').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { say('Selecione um jogador.', true); return; }
                request('api/admin/players/' + p.id + '/position', 'POST', {
                    x: Number(document.getElementById('admin-x').value),
                    y: Number(document.getElementById('admin-y').value)
                }).then(function () { say('Posição atualizada.'); })
                  .catch(function (e) { say(e.message, true); });
            });
            await fill();
        }
    });

    registerPanelModule({
        id: 'session',
        label: 'Sessões',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                ' <button type="button" class="admin-action" id="admin-kick">Desconectar</button>';
            document.getElementById('admin-kick').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { say('Selecione um jogador.', true); return; }
                request('api/admin/players/' + p.id + '/kick', 'POST', {})
                    .then(function (r) { say(r.kicked ? 'Jogador desconectado.' : 'Jogador não estava online.'); })
                    .catch(function (e) { say(e.message, true); });
            });
        }
    });

    registerPanelModule({
        id: 'progression',
        label: 'Nível e XP',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                '<label>Nível</label><input id="adm-level" type="number" min="1">' +
                '<label>Adicionar XP</label><input id="adm-addxp" type="number">' +
                ' <button type="button" class="admin-action" id="adm-save-progress">Aplicar</button>';
            var fill = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id);
                document.getElementById('adm-level').value = r.character ? r.character.level : 1;
            };
            document.getElementById('admin-player').addEventListener('change', function () {
                fill().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('adm-save-progress').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { return; }
                request('api/admin/players/' + p.id + '/progression', 'POST', {
                    level: Number(document.getElementById('adm-level').value),
                    add_xp: Number(document.getElementById('adm-addxp').value) || 0
                }).then(function () { say('Progressão atualizada.'); })
                  .catch(function (e) { say(e.message, true); });
            });
            await fill();
        }
    });

    registerPanelModule({
        id: 'inventory',
        label: 'Inventário',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                '<label>Item</label><select id="adm-item"></select>' +
                '<label>Quantidade</label><input id="adm-qty" type="number" min="1" value="1">' +
                ' <button type="button" class="admin-action" id="adm-add-item">Adicionar</button>' +
                ' <button type="button" class="admin-action" id="adm-remove-item">Remover</button>' +
                '<div id="adm-inventory"></div>';
            var catalog = await request('api/admin/catalog');
            document.getElementById('adm-item').innerHTML = (catalog.items || []).map(function (i) {
                return '<option value="' + escapeHtml(i.id) + '">' + escapeHtml(i.name) +
                    ' (' + escapeHtml(i.rarity) + ')</option>';
            }).join('');
            var fill = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id + '/inventory');
                document.getElementById('adm-inventory').innerHTML = (r.inventory || []).map(function (e) {
                    return '<div class="admin-badge">' + escapeHtml(e.id) + ' × ' + e.qty + '</div>';
                }).join('') || '<p>Inventário vazio.</p>';
            };
            var action = function (verb) {
                var p = selectedPlayer(); if (!p) { return; }
                request('api/admin/players/' + p.id + '/inventory/' + verb, 'POST', {
                    item_id: document.getElementById('adm-item').value,
                    qty: Number(document.getElementById('adm-qty').value)
                }).then(function () { say('Inventário atualizado.'); return fill(); })
                  .catch(function (e) { say(e.message, true); });
            };
            document.getElementById('admin-player').addEventListener('change', function () {
                fill().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('adm-add-item').addEventListener('click', function () { action('add'); });
            document.getElementById('adm-remove-item').addEventListener('click', function () { action('remove'); });
            await fill();
        }
    });

    registerPanelModule({
        id: 'catalog',
        label: 'Catálogo',
        render: async function (el) {
            var data = await request('api/admin/catalog');
            el.innerHTML = '<table><thead><tr><th>ID</th><th>Nome</th><th>Categoria</th><th>Raridade</th></tr></thead><tbody>' +
                (data.items || []).map(function (i) {
                    return '<tr><td>' + escapeHtml(i.id) + '</td><td>' + escapeHtml(i.name) +
                        '</td><td>' + escapeHtml(i.category) + '</td><td>' + escapeHtml(i.rarity) + '</td></tr>';
                }).join('') + '</tbody></table>' +
                '<p class="admin-note">Itens administrativos ficam marcados como gerados por administração.</p>';
        }
    });

    registerPanelModule({
        id: 'intro',
        label: 'Introdução',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                ' <button type="button" class="admin-action" id="adm-reset-intro">Reiniciar introdução</button>';
            document.getElementById('adm-reset-intro').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { return; }
                request('api/admin/players/' + p.id + '/intro/reset', 'POST', {})
                    .then(function () { say('Introdução reiniciada.'); })
                    .catch(function (e) { say(e.message, true); });
            });
        }
    });

    registerPanelModule({
        id: 'attributes',
        label: 'Atributos e Poder',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                ' <button type="button" class="admin-action" id="adm-attr-load">Consultar</button>' +
                '<div id="adm-attr-result"></div>' +
                '<h3>Bônus administrativos de teste</h3>' +
                '<label>Ataque físico</label><input id="adm-atk" type="number">' +
                '<label>Defesa física</label><input id="adm-def" type="number">' +
                '<label>Vida máxima</label><input id="adm-hp" type="number">' +
                '<label>Mana máxima</label><input id="adm-mana" type="number">' +
                '<br><button type="button" class="admin-action" id="adm-attr-apply">Aplicar bônus</button>' +
                ' <button type="button" class="admin-action" id="adm-attr-heal">Restaurar vida e mana</button>' +
                ' <button type="button" class="admin-action" id="adm-attr-recalc">Recalcular</button>' +
                ' <button type="button" class="admin-action" id="adm-attr-reset">Atributos naturais</button>';
            var load = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id + '/attributes');
                document.getElementById('adm-attr-result').innerHTML =
                    '<p><strong>Poder de combate:</strong> ' + escapeHtml(r.attributes.power_combat) + '</p>' +
                    '<p>' + Object.keys(r.attributes).filter(k => k !== 'power_combat').map(function (k) {
                        return escapeHtml(k) + ': ' + escapeHtml(r.attributes[k]);
                    }).join(' · ') + '</p>' +
                    '<p>Bônus admin: ' + escapeHtml(JSON.stringify(r.admin_bonuses)) + '</p>';
            };
            var post = function (body, route) {
                var p = selectedPlayer(); if (!p) { return; }
                request('api/admin/players/' + p.id + (route || '/attributes'), 'POST', body)
                    .then(function () { say('Atributos atualizados.'); return load(); })
                    .catch(function (e) { say(e.message, true); });
            };
            document.getElementById('adm-attr-load').addEventListener('click', function () {
                load().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('adm-attr-apply').addEventListener('click', function () {
                    post({ bonuses: {
                        physical_attack: Number(document.getElementById('adm-atk').value) || 0,
                        physical_defense: Number(document.getElementById('adm-def').value) || 0,
                        max_hp: Number(document.getElementById('adm-hp').value) || 0,
                        max_mana: Number(document.getElementById('adm-mana').value) || 0
                    } });
                });
            document.getElementById('adm-attr-heal').addEventListener('click', function () { post({ heal: true }); });
            document.getElementById('adm-attr-recalc').addEventListener('click', function () { post({}, '/attributes/recalculate'); });
            document.getElementById('adm-attr-reset').addEventListener('click', function () { post({ restore_natural: true, heal: true }); });
            await load();
        }
    });

    registerPanelModule({
        id: 'upgrades',
        label: 'Fortalecimento',
        render: async function (el) {
            el.innerHTML = '<label>Jogador</label>' + playerOptions() +
                '<div id="adm-upg-summary"></div>' +
                '<h3>Equipamentos do personagem</h3><div id="adm-upg-list"></div>' +
                '<h3>Alterar nível de fortalecimento</h3>' +
                '<select id="adm-upg-uid"></select> ' +
                '<label>Nível</label><input id="adm-upg-level" type="number" min="0" value="0">' +
                ' <button type="button" class="admin-action" id="adm-upg-set">Aplicar</button>' +
                ' <button type="button" class="admin-action" id="adm-upg-restore-one">Restaurar selecionado</button>' +
                ' <button type="button" class="admin-action" id="adm-upg-restore-all">Restaurar todos</button>' +
                '<h3>Cristais da Evolução</h3>' +
                '<label>Quantidade</label><input id="adm-crystal-qty" type="number" min="1" value="1">' +
                ' <button type="button" class="admin-action" id="adm-crystal-add">Adicionar</button>' +
                ' <button type="button" class="admin-action" id="adm-crystal-remove">Remover</button>' +
                '<h3>Testar equipamento fortalecido</h3>' +
                '<select id="adm-upg-item"></select> ' +
                '<label>Nível</label><input id="adm-upg-grant-level" type="number" min="0" value="1">' +
                ' <label><input id="adm-upg-equip" type="checkbox" checked> equipar</label>' +
                ' <button type="button" class="admin-action" id="adm-upg-grant">Conceder</button>' +
                '<h3>Custos e bônus configurados</h3><div id="adm-upg-config"></div>' +
                '<h3>Histórico de fortalecimento</h3><div id="adm-upg-history"></div>';

            var catalog = await request('api/admin/catalog');
            var equipItems = (catalog.items || []).filter(function (i) {
                return i.category === 'arma' || i.category === 'armadura';
            });
            document.getElementById('adm-upg-item').innerHTML = equipItems.map(function (i) {
                return '<option value="' + escapeHtml(i.id) + '">' + escapeHtml(i.name) +
                    ' (' + escapeHtml(i.category) + ' · ' + escapeHtml(i.rarity) + ')</option>';
            }).join('');

            var load = async function () {
                var p = selectedPlayer(); if (!p) { return; }
                var r = await request('api/admin/players/' + p.id + '/upgrades');
                var equipment = r.equipment || [];
                document.getElementById('adm-upg-summary').innerHTML =
                    '<p><strong>Cristais da Evolução:</strong> ' + escapeHtml(r.crystals) +
                    ' · <strong>Equipados:</strong> ' +
                    escapeHtml((r.weapon_uid || '—') + ' / ' + (r.armor_uid || '—')) + '</p>';
                document.getElementById('adm-upg-list').innerHTML = equipment.length
                    ? '<table><thead><tr><th>UID</th><th>Equipamento</th><th>Raridade</th>' +
                      '<th>Nível</th><th>Equipado</th></tr></thead><tbody>' +
                      equipment.map(function (e) {
                          return '<tr><td>' + escapeHtml(e.uid) + '</td><td>' + escapeHtml(e.name) +
                              '</td><td>' + escapeHtml(e.rarity) + '</td><td>+' + escapeHtml(e.upgrade) +
                              '</td><td>' + (e.equipped ? 'Sim' : '—') + '</td></tr>';
                      }).join('') + '</tbody></table>'
                    : '<p>Nenhum equipamento no inventário.</p>';
                document.getElementById('adm-upg-uid').innerHTML = equipment.map(function (e) {
                    return '<option value="' + escapeHtml(e.uid) + '">' + escapeHtml(e.name) +
                        ' +' + escapeHtml(e.upgrade) + ' [' + escapeHtml(e.uid) + ']</option>';
                }).join('');
                var config = r.config || {};
                var bonusRows = Object.keys(config.bonus_per_level || {}).map(function (category) {
                    return '<div class="admin-badge">' + escapeHtml(category) + ': ' +
                        escapeHtml(JSON.stringify(config.bonus_per_level[category])) + '</div>';
                }).join('');
                document.getElementById('adm-upg-config').innerHTML =
                    '<p>Cristal: ' + escapeHtml(config.crystal_item_id) +
                    ' · Raridade multiplica bônus: ' + (config.use_rarity_multiplier ? 'sim' : 'não') +
                    ' · Baú: ' + escapeHtml((config.drop && config.drop.chest_chance) || 0) + '</p>' +
                    '<p><strong>Custos por nível (1–10)</strong></p>' +
                    '<div class="admin-badge">Arma: ' + escapeHtml((config.sample_costs.arma || []).join(' · ')) + '</div>' +
                    '<div class="admin-badge">Armadura: ' + escapeHtml((config.sample_costs.armadura || []).join(' · ')) + '</div>' +
                    bonusRows;
                document.getElementById('adm-upg-history').innerHTML = (r.history || []).length
                    ? '<table><thead><tr><th>Data</th><th>Equipamento</th><th>De</th><th>Para</th>' +
                      '<th>Custo</th><th>Origem</th></tr></thead><tbody>' +
                      r.history.map(function (h) {
                          return '<tr><td>' + escapeHtml(h.created_at) + '</td><td>' +
                              escapeHtml(h.item_id) + '</td><td>+' + escapeHtml(h.from_level) +
                              '</td><td>+' + escapeHtml(h.to_level) + '</td><td>' + escapeHtml(h.cost) +
                              '</td><td>' + escapeHtml(h.source) + '</td></tr>';
                      }).join('') + '</tbody></table>'
                    : '<p>Nenhum fortalecimento registrado.</p>';
            };
            var selectedUid = function () {
                return document.getElementById('adm-upg-uid').value || null;
            };
            var after = function (promise, label) {
                promise.then(function () { say(label); return load(); })
                    .catch(function (e) { say(e.message, true); });
            };
            document.getElementById('admin-player').addEventListener('change', function () {
                load().catch(function (e) { say(e.message, true); });
            });
            document.getElementById('adm-upg-set').addEventListener('click', function () {
                var p = selectedPlayer(), uid = selectedUid(); if (!p || !uid) { return; }
                after(request('api/admin/players/' + p.id + '/upgrades/set', 'POST', {
                    uid: uid, level: Number(document.getElementById('adm-upg-level').value)
                }), 'Fortalecimento alterado.');
            });
            document.getElementById('adm-upg-restore-one').addEventListener('click', function () {
                var p = selectedPlayer(), uid = selectedUid(); if (!p || !uid) { return; }
                after(request('api/admin/players/' + p.id + '/upgrades/restore', 'POST', { uid: uid }),
                    'Fortalecimento restaurado.');
            });
            document.getElementById('adm-upg-restore-all').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { return; }
                after(request('api/admin/players/' + p.id + '/upgrades/restore', 'POST', {}),
                    'Todos os fortalecimentos restaurados.');
            });
            document.getElementById('adm-crystal-add').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { return; }
                after(request('api/admin/players/' + p.id + '/crystals', 'POST', {
                    action: 'add', qty: Number(document.getElementById('adm-crystal-qty').value)
                }), 'Cristais adicionados.');
            });
            document.getElementById('adm-crystal-remove').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { return; }
                after(request('api/admin/players/' + p.id + '/crystals', 'POST', {
                    action: 'remove', qty: Number(document.getElementById('adm-crystal-qty').value)
                }), 'Cristais removidos.');
            });
            document.getElementById('adm-upg-grant').addEventListener('click', function () {
                var p = selectedPlayer(); if (!p) { return; }
                after(request('api/admin/players/' + p.id + '/upgrades/grant', 'POST', {
                    item_id: document.getElementById('adm-upg-item').value,
                    level: Number(document.getElementById('adm-upg-grant-level').value),
                    equip: document.getElementById('adm-upg-equip').checked
                }), 'Equipamento de teste concedido.');
            });
            await load();
        }
    });

    registerPanelModule({
        id: 'audit',
        label: 'Auditoria',
        render: async function (el) {
            var r = await request('api/admin/audit');
            el.innerHTML = '<table><thead><tr><th>Data</th><th>Admin</th><th>Ação</th><th>Alvo</th><th>Detalhes</th></tr></thead><tbody>' +
                (r.actions || []).map(function (a) {
                    return '<tr><td>' + escapeHtml(a.created_at) + '</td><td>' + escapeHtml(a.admin) +
                        '</td><td>' + escapeHtml(a.action) + '</td><td>' + (a.target_id || '—') +
                        '</td><td>' + escapeHtml(JSON.stringify(a.details)) + '</td></tr>';
                }).join('') + '</tbody></table>';
        }
    });

    function refreshAdminState() {
        return request('api/me').then(function (r) {
            var isAdmin = !!(r.user && r.user.is_admin);
            if (isAdmin) { openButton.hidden = false; }
            else { openButton.hidden = true; panel.classList.add('hidden'); }
            return isAdmin;
        }).catch(function () {
            openButton.hidden = true;
            panel.classList.add('hidden');
            return false;
        });
    }

    openButton.addEventListener('click', function () {
        panel.classList.remove('hidden');
        showModule(modules[0] && modules[0].id);
    });
    closeButton.addEventListener('click', function () { panel.classList.add('hidden'); });

    Promise.resolve(window.BQ_CONFIG_READY).then(function () {
        if (!localStorage.getItem('bq_auth_token')) { return; }
        return refreshAdminState();
    });

    window.BQ_ADMIN = {
        registerPanelModule: registerPanelModule,
        refresh: refreshAdminState,
        modules: function () { return modules.map(function (m) { return m.id; }); }
    };
})();
