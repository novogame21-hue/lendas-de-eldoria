# Implantação no Render (sem publicar automaticamente)

O servidor não exige certificado TLS próprio: o Render termina o TLS no balanceador e encaminha para o processo Node em `PORT` usando WebSocket comum. No cliente, o endereço público deve usar `wss://`.

## Arquivos preparados

- `render.yaml` (Blueprint na raiz do repositório) — serviço web Node, `rootDir: server`, `buildCommand: npm install`, `startCommand: npm start`, `healthCheckPath: /health`.
- `Procfile` — alternativa para plataformas que o utilizam.
- `server/package.json` — dependências mínimas (`ws`, `underscore`) e engines Node >= 18.
- `server/js/main.js` — usa `process.env.PORT` quando definido e resolve o mapa relativo ao diretório do servidor.
- `server/js/ws.js` — escuta em `0.0.0.0`, expõe `/health` e `/status` e mantém keepalive WebSocket.

## Como implantar (quando autorizado)

1. Faça commit/push do repositório no GitHub.
2. No Render, crie um serviço a partir do Blueprint `render.yaml` (ou Novo Web Service apontando para o repositório, Runtime Node).
3. O Render define `PORT` automaticamente; não sobrescreva essa variável.
4. Após o deploy, teste `https://<servico>.onrender.com/health` — deve responder JSON com `ok: true`.
5. No cliente Lendas de Eldoria, abra Opções da extensão e informe:
   - Host: `<servico>.onrender.com`
   - Porta: `443`
   - Protocolo: `wss:// (público, TLS)`
6. Salve e abra o jogo. A extensão reutiliza esse endereço automaticamente nas próximas sessões.

Alternativa sem interface: copiar `extension/config/config_public.json-dist` para `extension/config/config_local.json`, editar host/porta/secure e recarregar a extensão.

## Observações

- Não publique nem contrate o plano sem autorização.
- O plano gratuito suspende serviços inativos; veja a seção de reconexão em `documentation/LEIA-ME.md`.
- O endereço `ws://localhost:8000` continua válido apenas para testes locais.
