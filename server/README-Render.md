# Implantação no Render (sem publicar automaticamente)

O servidor não exige certificado TLS próprio: o Render termina o TLS no balanceador e encaminha para o processo Node em `PORT` usando WebSocket comum. No cliente, o endereço público deve usar `wss://`.

## Arquivos preparados

- `render.yaml` (Blueprint na raiz do repositório) — serviço web Node, `rootDir: server`, `buildCommand: npm install`, `startCommand: npm start`, `healthCheckPath: /health`.
- `Procfile` — alternativa para plataformas que o utilizam.
- `server/package.json` — dependências mínimas (`ws`, `underscore`) e engines Node >= 18.
- `server/js/main.js` — usa `process.env.PORT` quando definido e resolve o mapa relativo ao diretório do servidor.
- `server/js/ws.js` — escuta em `0.0.0.0`, expõe `/health` e `/status` e mantém keepalive WebSocket.

## Serviço publicado

O serviço já está no Render em `https://lendas-de-eldoria-9ahj.onrender.com/`. O cliente foi atualizado para usar esse endereço por padrão:

- Host: `lendas-de-eldoria-9ahj.onrender.com`
- Porta: `443`
- Protocolo: `wss://` (`secure: true`)

Health check: `https://lendas-de-eldoria-9ahj.onrender.com/health` → HTTP 200, JSON com `ok: true`.

Para implantar novamente (somente com autorização):

1. Faça commit/push do repositório no GitHub.
2. No Render, crie um serviço a partir do Blueprint `render.yaml` (ou Novo Web Service apontando para o repositório, Runtime Node).
3. O Render define `PORT` automaticamente; não sobrescreva essa variável.
4. Após o deploy, teste `https://<servico>.onrender.com/health`.
5. Atualize host/porta/protocolo na página de opções da extensão ou em `extension/config/config_local.json`.

O endereço de opções é salvo em `localStorage` e `chrome.storage.local`, portanto a extensão reutiliza a configuração nas próximas sessões sem reconstruir.

Alternativa sem interface: copiar `extension/config/config_public.json-dist` para `extension/config/config_local.json`, editar host/porta/secure e recarregar a extensão.

## Banco de dados (etapa 2)

O servidor usa PostgreSQL em produção. Defina `DATABASE_URL` no painel do Render (declarada em `render.yaml` com `sync: false`, portanto sem credenciais no repositório). O schema é criado automaticamente na inicialização.

Para testes locais sem conta externa: `DB_DRIVER=pglite` e opcionalmente `PGLITE_DATA_DIR`. Nesse modo o PostgreSQL embarcado grava em disco e sobrevive a reinícios do processo.

Endpoints de autenticação: `/api/register`, `/api/login`, `/api/logout`, `/api/me` e `/api/achievements`. O token de sessão vai no cabeçalho `Authorization: Bearer <token>` ou na query string do WebSocket (`?token=`).

## Observações

- Não publique nem contrate o plano sem autorização.
- O plano gratuito suspende serviços inativos; veja a seção de reconexão em `documentation/LEIA-ME.md`.
- O endereço `ws://localhost:8000` continua válido apenas para testes locais e não é mais o padrão da extensão.
- O computador local não deve ser usado como servidor público.
