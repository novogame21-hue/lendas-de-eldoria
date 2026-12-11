# Lendas de Eldoria

Versão em português brasileiro do **BrowserQuest** da Mozilla, empacotada como extensão Chrome Manifest V3 e acompanhada de um servidor multiplayer Node.js preparado para hospedagem no Render.

## Pastas

- `extension/` — extensão Chrome pronta para instalação pelo modo desenvolvedor.
- `server/` — servidor multiplayer (dependências em `package.json`/`package-lock.json`).
- `original/` — código-fonte original do BrowserQuest.
- `documentation/` — instruções, tradução, estado de persistência e limitações.
- `render.yaml` / `Procfile` — configuração de implantação.
- `TESTAR.bat` — teste local no Windows.

## Servidor

```powershell
cd server
npm install
npm start
```

Local: `ws://localhost:8000`. Variável `PORT` substitui a porta (usada automaticamente no Render). Endpoints: `/health` (disponibilidade) e `/status` (população por mundo).

Implantação no Render: consulte `server/README-Render.md`. O cliente deve usar `wss://<host>:443` quando hospedado.

## Créditos e licenças

Baseado em **BrowserQuest**, criado por Little Workshop (Guillaume Lecollinet e Franck Lecollinet) para a Mozilla.

- Código: **MPL 2.0** — ver `LICENSE`.
- Conteúdo: **CC-BY-SA 3.0** — ver `documentation/LICENSE-BrowserQuest.txt`.
- Atribuições originais preservadas em `documentation/README-*-original.txt` e na interface da extensão.

Nenhuma hospedagem paga foi contratada. O computador local não é utilizado como servidor público.
