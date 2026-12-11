'use strict';

const DEFAULT_SERVER = {
  host: 'lendas-de-eldoria-9ahj.onrender.com',
  port: 443,
  secure: true,
  dispatcher: false
};

const $ = (id) => document.getElementById(id);

function show(message, isError) {
  const el = $('status');
  el.textContent = message;
  el.className = isError ? 'err' : 'ok';
}

function load() {
  chrome.storage.local.get({ server: DEFAULT_SERVER }, (data) => {
    const s = Object.assign({}, DEFAULT_SERVER, data.server);
    $('host').value = s.host;
    $('port').value = s.port;
    $('protocol').value = s.secure ? 'wss' : 'ws';
  });
}

function save() {
  const host = $('host').value.trim().replace(/^wss?:\/\//i, '').replace(/\/.*$/, '');
  const port = parseInt($('port').value, 10);
  if (!host || !port || port < 1 || port > 65535) {
    show('Informe um host e uma porta válidos.', true);
    return;
  }
  const secure = $('protocol').value === 'wss';
  const server = { host, port, secure, dispatcher: false };
  const origin = `${secure ? 'wss' : 'ws'}://${host}:${port}/*`;

  const finish = () => {
    // Synchronous copy used by the game at startup; chrome.storage keeps a
    // durable, manageable copy of the same setting.
    localStorage.setItem('bq_server_config', JSON.stringify(server));
    chrome.storage.local.set({ server }, () => {
      if (chrome.runtime.lastError) {
        show('Não foi possível salvar: ' + chrome.runtime.lastError.message, true);
      } else {
        show('Salvo ' + (secure ? 'wss://' : 'ws://') + host + ':' + port +
             ' Recarregue as abas abertas do jogo para usar o novo endereço.', false);
      }
    });
  };

  // Localhost is already granted by the manifest. Other hosts need explicit
  // user consent; optional_host_permissions keeps the default install minimal.
  if (host === 'localhost' || host === '127.0.0.1') {
    finish();
  } else {
    chrome.permissions.request({ origins: [origin] }, (granted) => {
      if (chrome.runtime.lastError) {
        show('Erro de permissão: ' + chrome.runtime.lastError.message, true);
      } else if (granted) {
        finish();
      } else {
        show('O acesso ao site não foi concedido; o jogo não pode alcançar esse servidor.', true);
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  load();
  $('save').addEventListener('click', save);
});
