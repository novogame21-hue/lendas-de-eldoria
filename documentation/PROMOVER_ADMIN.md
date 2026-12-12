# Como criar sua conta de administrador

Não existe senha fixa, código de administrador nem credencial no repositório. A conta é promovida no banco, por você.

## Opção 1 — SQL Editor do Neon (recomendada)

1. Entre no Neon → seu projeto → branch `produção` → **SQL Editor**.
2. Crie sua conta normalmente no jogo (`Criar conta`) com o nome de usuário desejado.
3. Execute, substituindo `SEU_USUARIO` pelo nome exato usado no cadastro:

```sql
UPDATE users
SET is_admin = true
WHERE lower(username) = lower('SEU_USUARIO');
```

4. Recarregue a extensão no Chrome e entre novamente. O botão **Painel administrativo** aparecerá no rodapé da tela inicial.

Para revogar:

```sql
UPDATE users SET is_admin = false WHERE lower(username) = lower('SEU_USUARIO');
```

## Opção 2 — variável de ambiente no Render

1. No Render → serviço `lendas-de-eldoria` → **Environment**, adicione temporariamente:

```
BOOTSTRAP_ADMIN_USERNAME = SEU_USUARIO
```

2. Reinicie o serviço. Na inicialização, o servidor marca essa conta como administrador e registra a ação no log.
3. Remova a variável e reinicie novamente. O administrador permanece no banco.

A comparação ignora maiúsculas/minúsculas, mas a grafia cadastrada é preservada.

## Segurança

- A permissão `is_admin` é lida do banco a cada requisição; o cliente não pode alterá-la.
- Nenhum endpoint permite que um jogador comum se promova.
- Todas as ações do painel são registradas em `admin_actions` com admin, alvo, ação, detalhes, IP e data.
- Campos alterados por administração são marcados em `player_data.admin_generated` e exibidos como **Gerado por admin** no painel.

## Arquitetura expansível

`server/admin.js` mantém um registro de módulos (`registerModule`). Os módulos atuais são: `players`, `character`, `equipment`, `position`, `session` e `audit`.

Quando uma nova funcionalidade do jogo for implementada, adicione:
1. um módulo servidor em `server/admin.js` com validação no servidor e auditoria;
2. o controle correspondente em `extension/js/admin.js` com `BQ_ADMIN.registerPanelModule(...)`.

Nenhum controle de sistema futuro (nível, experiência, crafting, profissões, missões, monstros, recursos, cristais ou fortalecimento) existe agora: eles devem ser adicionados somente quando esses sistemas passarem a existir no jogo.
