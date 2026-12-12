# Etapa 2 — Autenticação e persistência

## Backup

Antes de qualquer alteração foi criado o backup completo da versão funcional:

- `backup/etapa2-auth-20261211-1723/`
- `backup/etapa2-auth-20261211-1723.zip`

## Arquitetura implementada

### Servidor

- `server/db.js` — camada PostgreSQL. Em produção usa `pg` com `DATABASE_URL`; para testes locais usa PGlite (PostgreSQL embarcado, persistente em disco) quando `DB_DRIVER=pglite`. Cria o schema automaticamente.
- `server/auth.js` — cadastro, login, logout, `/api/me`, `/api/achievements`, hash bcrypt (custo 12), sessões de token aleatório armazenadas apenas como SHA-256, bloqueio após 5 tentativas em 15 minutos, sessão única por conta e limite de uma conexão de jogo por conta.
- `server/persistence.js` — salvamento autoritativo de nome, vida, posição, arma, armadura, conquistas e progresso. Salva com throttle de 1s, a cada 30s, na saída e no SIGTERM.
- `server/js/ws.js` — API HTTP (`/api/*`) no mesmo servidor do WebSocket, CORS, token lido do cabeçalho `Authorization` ou da query string do WebSocket.
- `server/js/player.js` — no `HELLO`, ignora equipamento e progresso enviados pelo navegador: usa os dados do banco; para conta nova aplica apenas equipamento padrão (`CLOTHARMOR` + `SWORD1`).
- `server/js/main.js` — inicializa o banco antes de abrir portas, registra a API, a autenticação de sockets e o salvamento periódico.

### Tabelas

- `users` — id, nome de usuário (mantido como digitado), hash da senha, datas.
- `sessions` — hash do token, usuário, expiração.
- `player_data` — nome do personagem, vida, x, y, armadura, arma, `achievements`, `progress`, `client_achievements` e `extra` (JSONB).
- `login_attempts` — tentativas de login para rate limiting.

O nome de usuário compara sem diferenciar maiúsculas/minúsculas, mas preserva a grafia digitada. Corrigido também o atalho global que bloqueava as teclas A e F: os campos de autenticação agora são ignorados por esse handler.

### Extensão

- `extension/js/auth.js` — tela de entrada/cadastro em PT-BR, com nome de usuário, senha, confirmação, **Criar conta**, **Entrar** e **Sair da conta**. Nenhuma senha é guardada no navegador; apenas o token de sessão.
- `extension/js/extension-init.js` — carrega a configuração do servidor antes da autenticação e mantém a sondagem de status.
- `extension/js/gameclient.js` — envia o token na URL do WebSocket.
- `extension/index.html` / `extension/css/eldoria.css` — painel medieval em pixel art, integrado à identidade visual, sem dados pessoais extras.

## Hospedagem PostgreSQL gratuita (pesquisada em 11/12/2026)

| Provedor | Armazenamento | Limite principal | Observação |
|---|---|---|---|
| Neon (recomendado) | 1 GB por projeto, até 100 projetos | 100 CU-horas/mês; escala a zero após 5 min | Sem expiração; histórico de restauração de 6h |
| Supabase | 500 MB, 2 projetos ativos | Pausa após 1 semana inativa | Sem expiração, mas sem backup no gratuito |
| Render | 1 GB, 1 por workspace | **Expira 30 dias após criação** e depois é apagado | Não recomendado para dados permanentes |

O serviço web do Render já recebe `PORT` automaticamente. Para conectar ao banco, basta definir `DATABASE_URL` no painel do Render; o código usa `pg` com TLS. `render.yaml` declara a variável com `sync: false` para que o valor nunca entre no repositório.

## Testes executados

Testes locais com PGlite e Chromium visível, sem tocar no servidor de produção:

1. Cadastro de duas contas de teste e login/senha corretos.
2. Cadastro duplicado e inválido rejeitados; senha errada bloqueada após 5 tentativas.
3. Login aceita maiúsculas e minúsculas e preserva a grafia cadastrada.
4. `/api/me` exige token; logout invalida a sessão.
5. Dois jogadores simultâneos em partida com tokens distintos.
6. Equipamento forjado enviado pelo cliente foi ignorado (armadura 21, arma 60).
7. Progresso salvo (nome, vida, x/y, armadura, arma) e preservado após **reinício do servidor** com o mesmo banco.
8. Um jogador não conseguiu alterar os dados do outro.
9. Digitação real das letras A e F nos campos de login/cadastro (antes bloqueadas por atalhos do jogo).
10. Reconexão/restauração automática do personagem após o reinício.

## Correção TLS aplicada após validação em produção

Os logs do Render mostraram dois pontos:

1. Aviso do `pg`: `See https://www.postgresql.org/docs/current/libpq-ssl.html for libpq SSL mode definitions` — causado por `sslmode=require` na URL do Neon. A documentação do Neon recomenda trocar para `sslmode=verify-full`, que mantém TLS com verificação de certificado e elimina o aviso.
2. Erro `attrPairs.get is not a function` durante a autenticação SCRAM do PostgreSQL, fazendo a API retornar 500.

Para não enfraquecer a segurança, `server/db.js` deixou de sobrescrever a configuração TLS com `rejectUnauthorized:false` e agora confia no `sslmode` da URL (que deve ser `verify-full`). Também foi adicionado um listener de erro ao pool e o timeout de conexão subiu para 20 s, porque o Neon suspende o compute por inatividade.

A correção exige: alterar `sslmode=require` para `sslmode=verify-full` no valor de `DATABASE_URL` no Render e implantar o novo commit. Nada disso foi feito automaticamente.

## Limitações

- Conquistas do cliente são guardadas como snapshot `client_achievements` apenas para exibição; o servidor não as usa como autoridade (implementar validação exigiria mudar a lógica do jogo, fora do escopo).
- O estado do mundo (monstros, baús, itens dropados) continua em memória, como no BrowserQuest original.
- O plano gratuito do Render suspende o serviço por inatividade; o banco externo recomendado (Neon) também escala a zero e pode levar segundos para acordar.
- Não foi contratado nenhum serviço pago e o servidor de produção **não foi atualizado** com esta etapa.

## Dependências da sua participação

1. Criar conta no Neon (ou Supabase) e fornecer a `DATABASE_URL` para ser configurada como variável de ambiente no Render.
2. Autorizar a atualização do serviço no Render com o novo código (somente após você validar os testes).
3. Caso queira, informar se deseja que o Neon/Supabase seja usado em vez do Render Postgres (o gratuito do Render expira em 30 dias).
