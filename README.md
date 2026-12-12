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

**Servidor público (padrão da extensão):** `wss://lendas-de-eldoria-9ahj.onrender.com:443`. Verificação: `https://lendas-de-eldoria-9ahj.onrender.com/health`.

Para executar localmente, use `ws://localhost:8000`. A variável `PORT` substitui a porta (definida automaticamente no Render). Endpoints: `/health` (disponibilidade) e `/status` (população por mundo). Consulte `server/README-Render.md` para detalhes da implantação.

**Etapa 5 — atributos e poder de combate:** 12 atributos calculados no servidor, fórmulas configuráveis em `server/config/attributes.json`, ficha do personagem (botão no HUD ou tecla C) e módulo administrativo de atributos. Consulte `documentation/RELATORIO_ETAPA5.md`.

**Administrador (Etapa 3):** painel em PT-BR visível somente para contas com `is_admin=true`, módulos servidor validados, auditoria e marcação de dados gerados por administração. Consulte `documentation/PROMOVER_ADMIN.md`.

**Etapa 2 — autenticação e persistência:** cadastro/login com bcrypt, sessões, proteção a tentativas excessivas e tela em PT-BR integrada à identidade do jogo. O banco é configurado por `DATABASE_URL`; nunca versionar credenciais. Para testes locais sem serviço externo, use `DB_DRIVER=pglite`. Detalhes em `documentation/AUTENTICACAO_E_BANCO.md`.

## Créditos e licenças

Baseado em **BrowserQuest**, criado por Little Workshop (Guillaume Lecollinet e Franck Lecollinet) para a Mozilla.

- Código: **MPL 2.0** — ver `LICENSE`.
- Conteúdo: **CC-BY-SA 3.0** — ver `documentation/LICENSE-BrowserQuest.txt`.
- Atribuições originais preservadas em `documentation/README-*-original.txt` e na interface da extensão.

Nenhuma hospedagem paga foi contratada. O computador local não é utilizado como servidor público.
