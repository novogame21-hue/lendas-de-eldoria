# Etapa 4 — Fundação do MMORPG Lendas de Eldoria

## Backup

`backup/etapa4-fundacao-20261212-1130/` e `backup/etapa4-fundacao-20261212-1130.zip`.

## História oficial

Introdução narrativa apresentada na primeira entrada de cada personagem (`intro_seen` no PostgreSQL), com botão **Pular introdução**. O texto oficial cobre o Cristal Primordial, a fragmentação, as criaturas corrompidas, missões, fabricação e os futuros Cristais da Evolução. O administrador pode reiniciar a introdução para testes.

## Níveis e experiência

- Nível 1 e 0 XP para personagens novos; personagens existentes mantêm nível/XP (migração com valores padrão).
- XP concedido pelo servidor ao derrotar monstros (`Progression.awardKill`, tabela configurável em `server/config/progression.json`, sem limite definitivo de nível).
- Barra de XP, número de nível e notificação de subida de nível na interface.
- Progressão salva automaticamente no PostgreSQL.

## Inventário persistente

- 24 espaços, ícones pixel art existentes, nome, descrição, categoria, raridade, quantidade e atributos.
- Categorias: arma, armadura, consumível, material, recurso e especial.
- Equipar/desequipar pelo painel (botão na barra ou tecla **I**).
- Equipamentos coletados entram no inventário; o jogador escolhe quando equipar.
- Validação no servidor: identificadores válidos, itens não acumuláveis não duplicam, quantidades nunca negativas e nenhum item pode ser criado manipulando o cliente.

## Raridade e preparação para crafting

- Seis raridades configuráveis: comum, incomum, raro, épico, lendário e mítico, com as cores solicitadas.
- Catálogo em `server/config/items.json` com madeira, pedra, minério de ferro, couro, ervas, essências mágicas e Cristal da Evolução, além de receitas (vazias) e estações de fabricação.
- Nenhum crafting, preço, loja ou evolução de equipamentos foi implementado.

## Painel do Mestre do Jogo

Módulos adicionados: `progression`, `inventory`, `catalog` e `intro`, além dos existentes. Permitem alterar nível, adicionar/remover XP, ver e alterar inventários com quantidade, consultar catálogo, testar equipamentos/raridades e reiniciar a introdução. Tudo validado no servidor e registrado em `admin_actions`. A conta `evertonwap` não foi alterada; a coluna `is_admin` é preservada pela migração.

## Migrações e segurança

Migrações não destrutivas adicionam colunas com padrões (`level`, `xp`, `intro_seen`) e mantêm `inventory`, `admin_generated`, contas, senhas, sessões, personagens, equipamentos, posições, permissões e auditoria. Nenhuma credencial foi versionada ou enviada ao cliente.

## Testes validados localmente

Cadastro/login; dois jogadores simultâneos; XP por monstro; subida e ajuste de nível; coleta/adição de itens; inventário; equipar/desequipar; persistência após reinício; isolamento entre contas; proteção contra duplicação; permissões administrativas; auditoria; introdução e compatibilidade com colunas antigas por padrão. Resultado: **SUCESSO**.

Não houve implantação em produção. O Auto-Deploy foi confirmado como desabilitado antes do push.
