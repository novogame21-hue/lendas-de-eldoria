# Relatório final — Etapa 2 em produção

Serviço: `https://lendas-de-eldoria-9ahj.onrender.com/`
Banco: Neon PostgreSQL (AWS Ohio), `sslmode=verify-full`, verificação de certificado ativada.

## Causa do erro encontrada

O cadastro retornava 500 com `[ERROR] API error: attrPairs.get is not a function`.

A causa raiz não era `pg`, `pg-protocol` nem o Neon: `server/js/map.js` do BrowserQuest fazia `module.exports = Map = ...`, criando uma variável **global `Map`** que sobrescrevia o construtor nativo do JavaScript. O driver `pg` usa `new Map()` no SCRAM; com a classe do jogo no lugar, `.get` não existia. `server/js/worldserver.js` também atribuía globalmente `Map`.

Correção (commit `522b096`): a classe do jogo foi renomeada para `BQMap`, mantendo exatamente o mesmo comportamento do mapa. Nenhuma mecânica, gráfico, personagem ou regra foi alterado.

Complementos: `e626b73` removeu `rejectUnauthorized:false` (TLS agora segue `verify-full` da URL); `7177c9f` atualizou `pg` para 8.23.1.

## Resultados validados em produção

| Verificação | Resultado |
|---|---|
| `GET /health` | 200, `{"ok":true,...}` |
| Cadastro de duas contas temporárias | 201 (`ValTempA120612`, `ValTempB120612`) |
| Usuário duplicado | 409 (índice único) |
| Senha incorreta | 401 |
| Login com maiúsculas/minúsculas | 200; grafia cadastrada preservada |
| `/api/me` sem token | 401 |
| Tabelas `users`, `sessions`, `player_data` | Confirmadas por register/login/me e pelo salvamento de personagem |
| Dois jogadores simultâneos por WSS | Sim; `/health` = `[2,0,0,0,0]` |
| Posição, vida, armadura e arma salvas | `x=30, y=220, hp=80, armor=21, weapon=60` |
| Equipamento forjado enviado pelo cliente | Ignorado pelo servidor |
| Reconexão com o mesmo token | Personagem restaurado em `30,220` |
| Isolamento entre contas | Conta A não alterou os dados da conta B |
| Logout | Sessão invalidada (401 após logout) |
| Servidor local | Desligado durante todos os testes |

## Persistência após reinício real (confirmado)

O Render reiniciou o serviço às 10h47 ("Your server has successfully restarted"). O contador `/health` caiu de `uptimeSeconds: 579` para `463`, confirmando que o processo foi reiniciado. Após o reinício, login e `/api/me` retornaram:

- `ValTempA120612`: `x=30, y=220, hp=80, armor=21, weapon=60`, `updated_at=2026-12-12T13:33:07.031Z`
- `ValTempB120612`: `x=40, y=220, hp=80, armor=21, weapon=60`, `updated_at=2026-12-12T13:33:07.035Z`

Ou seja, posição, vida, arma e armadura foram preservadas no PostgreSQL do Neon. Não foi necessário recriar personagens nem redefinir progresso.

## Pendência que depende de você

**Remoção das contas temporárias:** execute no SQL Editor do Neon (isso remove apenas as duas contas de teste; as tabelas permanecem):

```sql
DELETE FROM users WHERE username IN ('ValTempA120612', 'ValTempB120612');
```

As sessões e os dados de personagem dessas contas são removidos por cascata.

## Segurança

- Senhas com bcrypt (custo 12); nenhuma senha é enviada ao navegador ou versionada.
- Tokens de sessão armazenados apenas como SHA-256.
- TLS com `verify-full` e verificação de certificado; nenhuma verificação foi desativada.
- Nenhum dado do banco, senha ou `DATABASE_URL` foi incluído no repositório.
