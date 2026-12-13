# Relatório da Etapa 6 — Fortalecimento de Equipamentos

**Projeto:** Lendas de Eldoria
**Data:** 13/12/2026
**Escopo:** implementar o fortalecimento individual de equipamentos com o Cristal da Evolução, interface própria, painel administrativo, persistência, auditoria e testes locais, preservando integralmente as Etapas 1 a 5.

> Situação: **Etapa concluída e validada localmente**. Nada foi implantado no Render e o Auto-Deploy permanece desabilitado. A Etapa 7 não foi iniciada.

---

## 1. Preservação do que já existia

- Backup completo anterior às alterações: `backup/etapa6-pre-20261213-0717/` (2.085 arquivos) e arquivo compactado `backup/etapa6-pre-20261213-0717.zip` (≈128 MB).
- Backup consolidado ao final da etapa: `backup/etapa6-consolidada-20261213-0827/`
  (2.102 arquivos) e `backup/etapa6-consolidada-20261213-0827.zip` (≈129 MB).
- As migrações são **não destrutivas**: apenas `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` e `CREATE TABLE IF NOT EXISTS`; nenhuma coluna, tabela ou linha existente é removida.
- Contas (`evertonwap`, `evertonwap2` e administradores), personagens, inventários, equipamentos, atributos, níveis, XP, permissões e auditoria foram mantidos.
- Inventários antigos continuam funcionando: equipamentos sem `uid` recebem identidade ao serem carregados e o slot equipado é resolvido pelo `kind` quando `weapon_uid`/`armor_uid` ainda não existem.
- Os sistemas das Etapas 1–5 (autenticação, mapa, combate, progressão, inventário, administração) continuam cobertos pela suíte e passaram nos testes finais.

---

## 2. Modelo de dados

### 2.1 Inventário

Cada equipamento passou a ser uma instância individual:

```json
{ "id": "sword1", "qty": 1, "uid": "6987942a113b2511", "upgrade": 3 }
```

- `uid`: identidade única e estável da instância (16 caracteres hexadecimais).
- `upgrade`: nível de fortalecimento, começando em `+0`, sem teto fixo de jogo
  (o servidor usa o limite técnico `Items.MAX_LEVEL = 1.000.000` apenas como proteção).
- Itens não equipáveis e materiais continuam empilhados (`qty`), sem `uid`.
- Dois itens iguais têm níveis independentes; o nível acompanha a instância ao
  equipar, desequipar, desconectar e reiniciar o servidor.

### 2.2 Colunas e tabela novas

```sql
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS weapon_uid TEXT;
ALTER TABLE player_data ADD COLUMN IF NOT EXISTS armor_uid  TEXT;

CREATE TABLE IF NOT EXISTS upgrade_history (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    item_uid TEXT NOT NULL,
    from_level INTEGER NOT NULL,
    to_level INTEGER NOT NULL,
    cost INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'player',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS upgrade_history_user_idx
    ON upgrade_history(user_id, id DESC);
```

- `weapon_uid` / `armor_uid` apontam para a instância equipada.
- String vazia (`''`) significa “slot explicitamente vazio”; `NULL` significa
  “inventário legado”, que adota o primeiro item do `kind` equipado.
- `upgrade_history` registra nível anterior, novo nível, custo, origem
  (`player`, `admin`, `reward`) e data.

### 2.3 Transações

`db.transaction()` foi implementado para os dois drivers:

- **PostgreSQL (Neon/Render):** `BEGIN` / `COMMIT` / `ROLLBACK` com um cliente dedicado.
- **PGlite (testes locais):** `pglite.transaction()`.

Toda operação que altera inventário/nível usa transação e `SELECT ... FOR UPDATE`
na linha de `player_data`, serializando requisições simultâneas.

---

## 3. Regras de fortalecimento

### 3.1 Material

- Material obrigatório: **Cristal da Evolução** (`cristal_evolucao`).
- O cristal existe no catálogo, aparece no inventário e é consumido pelo servidor.
- Aquisição: baús de exploração têm **8%** de chance (`drop.chest_chance`),
  concedendo 1 unidade (`min = max = 1`), anunciada no chat.
- Toda concessão, consumo e remoção é validada no servidor; o cliente não
  informa quantidades nem níveis.

### 3.2 Custos

Configuração em `server/config/upgrades.json`. Os níveis 1 a 5 usam a tabela
`overrides`; a partir do nível 6 vale a fórmula:

```
custo = max(1, ceil(base * growth ^ nível_atual))
```

| Próximo nível | Arma | Armadura |
|---|---|---|
| +1 | 1 | 1 |
| +2 | 2 | 2 |
| +3 | 3 | 3 |
| +4 | 4 | 4 |
| +5 | 5 | 5 |
| +6 | 7 | 6 |
| +7 | 10 | 8 |
| +8 | 14 | 11 |
| +9 | 20 | 15 |
| +10 | 29 | 21 |

- Arma: `base = 1`, `growth = 1.45`.
- Armadura: `base = 1`, `growth = 1.4`.
- O custo é sempre crescente e nunca inferior a 1.
- **Sucesso garantido:** não há falha, quebra, perda de nível ou de item.

### 3.3 Bônus por nível

Bônus fixos por nível, multiplicados pela raridade do item
(`comum 1,0 · incomum 1,15 · raro 1,35 · épico 1,6 · lendário 1,9 · mítico 2,3`):

| Categoria | Bônus por nível |
|---|---|
| Arma | `physical_attack +1`, `accuracy +0.5` |
| Armadura | `physical_defense +1`, `magic_defense +0.5`, `evasion +0.5` |

- O bônus só é aplicado nos atributos que o item já possui.
- Os atributos finais = base da Etapa 5 (já com raridade) + bônus de fortalecimento.
- `Attributes.computeForRow` resolve a instância equipada por `uid` e recalcula
  `power_combat` em toda alteração.
- Correção incluída: o cálculo de crítico passou a usar `crit_damage`
  (antes usava `critical_damage`, campo inexistente).

---

## 4. Servidor

### 4.1 Endpoints do jogador

| Método | Rota | Função |
|---|---|---|
| `GET` | `/api/items` | Catálogo (inclui o cristal e a configuração pública) |
| `GET` | `/api/attributes` | Atributos calculados e equipamentos com `+N` |
| `POST` | `/api/upgrades/preview` | Prévia: nível, custo, cristais, bônus atuais/próximos |
| `POST` | `/api/upgrades/apply` | Consome cristais e fortalece a instância (`uid`) |
| `POST` | `/api/inventory/equip` | Equipa por `uid` (fallback por `item_id` legado) |
| `POST` | `/api/inventory/unequip` | Desequipa o slot e limpa o `uid` equipado |

O cliente envia somente o `uid`. Nível, custo, bônus e quantidades são sempre
recalculados no servidor.

### 4.2 Endpoints administrativos

Todos exigem perfil administrativo e geram auditoria em `admin_actions`:

| Método | Rota | Função |
|---|---|---|
| `GET` | `/api/admin/players/:id/upgrades` | Equipamentos, níveis, cristais, custos, bônus e histórico |
| `POST` | `/api/admin/players/:id/upgrades/set` | Altera o nível de um equipamento |
| `POST` | `/api/admin/players/:id/upgrades/restore` | Restaura um equipamento ou todos |
| `POST` | `/api/admin/players/:id/upgrades/crystals` | Adiciona ou remove cristais |
| `POST` | `/api/admin/players/:id/upgrades/grant` | Cria equipamento de teste com nível e equipa opcionalmente |

### 4.3 Arquivos alterados/criados no servidor

- `server/items.js` — `uid`, `upgrade`, normalização, busca por `uid`, remoção segura.
- `server/upgrades.js` — custos, bônus, prévia, fortalecimento, admin, histórico e recompensa de baú.
- `server/config/upgrades.json` — cristal, custos, bônus e chance de drop.
- `server/attributes.js` — `computeForRow`, bônus de upgrade e correção de `crit_damage`.
- `server/db.js` — colunas, tabela, índice e `transaction()`.
- `server/persistence.js` — persistência de `weapon_uid`/`armor_uid` e inventário com `upgrade`.
- `server/gameapi.js` — rotas de prévia/aplicação e equipar/desequipar por `uid`.
- `server/auth.js` — validação dos novos campos.
- `server/admin.js` — módulo `upgrades` e auditoria.
- `server/js/player.js` — carregamento de instâncias e `refreshAttributes`.
- `server/js/main.js` — atualização do jogador online (inventário, uids, níveis).
- `server/js/worldserver.js` — concessão rara do cristal ao abrir baús.

---

## 5. Cliente e interface

- `extension/js/inventory.js` — inventário com `+N`, botão **Fortalecer** e ações por `uid`.
- `extension/js/upgrade-panel.js` — janela **Forja do Cristal** (tecla `U`).
- `extension/js/character-panel.js` — ficha com equipamentos fortalecidos.
- `extension/js/ui-icons.js` — recorte do primeiro quadro das folhas de sprite,
  exibindo os ícones em pixel art sem distorção.
- `extension/js/admin.js` — aba **Fortalecimento** no painel administrativo.
- `extension/index.html` e `extension/css/eldoria.css` — HUD, janela, estilos e animação.
  Os botões de inventário, atributos e fortalecimento receberam posições próprias
  na barra para não se sobreporem (o de fortalecimento interceptava o clique).
- `extension/img/1/item-cristal_evolucao.png` — ícone original do cristal (32×32).
- `extension/img/1/icon-armor.png` — ícone de armadura do botão de atributos (32×32).

A janela de fortalecimento mostra:

- lista de equipamentos com ícone, nome, raridade e `+N`;
- item selecionado com ícone, raridade, categoria, nível atual → próximo;
- tabela de atributos atuais e após o fortalecimento;
- cristais disponíveis e necessários;
- botão **Fortalecer +N** desabilitado sem materiais;
- confirmação (“Sucesso garantido...”) e mensagem de resultado;
- efeito visual (`upg-flash`) após o fortalecimento.

Tudo em PT-BR, estética medieval, bordas douradas, painéis escuros, pixel art e
layout responsivo, mantendo os créditos do BrowserQuest.

---

## 6. Segurança e integridade

- Servidor autoritativo: nenhum nível, custo, bônus ou cristal vem do cliente.
- Transações atômicas e bloqueio de linha impedem:
  - fortalecimento duplicado em requisições simultâneas;
  - consumo negativo ou de quantidade maior que a disponível;
  - fortalecimento sem cristais;
  - duplicação de instâncias/`uid`.
- Isolamento entre contas: um `uid` de outra conta responde `404`.
- Permissões: jogador comum não acessa o módulo administrativo.
- Credenciais e tokens não são expostos em respostas ou logs.
- Toda ação administrativa é auditada com autor, alvo, ação e detalhes.

---

## 7. Testes locais

Suíte: `documentation/test_etapa6.js` (PGlite, servidor em `localhost:8099`,
Chromium com a extensão carregada). Saída completa em
`documentation/etapa6_test_output.txt`.

**Resultado final: `RESULTADO: SUCESSO` — 43 verificações aprovadas, 0 falhas.**

Cobertura:

1. servidor inicia e bootstrap de administrador;
2. dois jogadores simultâneos;
3. cristal catalogado;
4. equipamentos iguais recebem `uids` distintos;
5. prévia inicial (custo e cristais);
6. fortalecimento `+1` e progressão até `+3`;
7. itens iguais com níveis diferentes;
8. equipar instância `+3` recalcula poder de combate;
9. `uid` equipado persistido;
10. desequipar restaura atributos e reequipar mantém o nível;
11. prévia e fortalecimento de armadura;
12. bloqueio por falta de cristais (prévia e ação);
13. isolamento entre contas;
14. duas solicitações simultâneas não duplicam nível nem consumo;
15. cristal obtido por recompensa de baú;
16. reinício com o mesmo banco;
17. persistência de atributos, poder, níveis e `uids`;
18. cliente não consegue forjar equipamento nem nível pelo `HELLO`;
19. administrador consulta equipamentos, níveis, custos, bônus e histórico;
20. jogador comum não acessa o módulo de fortalecimento;
21. admin altera nível, restaura um equipamento e restaura todos;
22. admin adiciona e remove cristais;
23. admin concede e equipa equipamento fortalecido, afetando atributos;
24. auditoria registra fortalecimento;
25. catálogo, personagem e atributos continuam respondendo;
26. janela de fortalecimento abre no mapa com ícones;
27. fortalecimento pela interface exibe mensagem;
28. ficha de atributos continua funcionando;
29. inventário mostra `+N` e ícones em pixel art;
30. painel administrativo exibe o módulo **Fortalecimento**.

### Capturas

- `documentation/etapa6_fortalecimento.png` — janela Forja do Cristal com item, atributos, custo e mensagem.
- `documentation/etapa6_inventario.png` — inventário com ícones, cristais e níveis `+N`.
- `documentation/etapa6_admin.png` — aba **Fortalecimento** do painel administrativo.

### Como repetir

```powershell
node documentation\test_etapa6.js
```

O teste recria banco, perfil e cópia da extensão em
`G:/OpenCut/automation/temp/opencode/` e não toca no banco de produção.

### Regressão das etapas anteriores

- `documentation/test_etapa5.js`: **SUCESSO** (15 verificações) — atributos,
  poder de combate, administração, persistência e janela de atributos.
- `documentation/test_etapa4.js`: **SUCESSO** (22 verificações) — catálogo
  administrativo, inventário, equipar/desequipar, introdução, nível/XP, auditoria,
  persistência, isolamento, abertura do inventário e XP por monstro. O teste foi
  atualizado para a nova regra: dois equipamentos iguais agora são instâncias
  distintas com `uid`s diferentes, em vez de recusar a segunda cópia.
- A suíte da Etapa 6 também revalida catálogo, personagem, atributos e
  auditoria, garantindo que a base das Etapas 1–5 permanece funcional.

---

## 8. Limitações e decisões

- Não há limite máximo de fortalecimento no jogo; existe apenas o limite técnico
  de 1.000.000 para evitar valores absurdos.
- O cristal é obtido somente por baús (8%); não há loja, crafting ou compra.
- Nível de equipamento é individual por instância; itens antigos sem `uid`
  recebem identidade ao carregar.
- Como consequência, **dois equipamentos iguais são permitidos** e passam a ter
  `uid` e níveis independentes; a proteção contra duplicação vale para a mesma
  requisição/instância, não para a posse legítima de duas cópias.
- O equipamento inicial de personagens novos não é uma instância do inventário;
  os slots são gravados como vazios (`''`) para não “adotar” outra arma do
  inventário por engano.
- Nenhuma funcionalidade da Etapa 7, crafting, loja, PvP, novas campanhas ou
  monetização foi implementada.

---

## 9. Situação de implantação

- Alterações commitadas e enviadas ao GitHub neste encerramento da Etapa 6.
- **Auto-Deploy desabilitado.**
- **Nada foi implantado no Render.** A implantação depende de autorização explícita.
  Verificação após o push: o serviço de produção continuou na versão anterior e
  `POST /api/upgrades/preview` respondeu `404`.
- Contas temporárias de validação em produção (`ValE5A`/`ValE5B`) continuam
  existindo; limpeza opcional:
  `DELETE FROM users WHERE lower(username) IN ('vale5a','vale5b');`
