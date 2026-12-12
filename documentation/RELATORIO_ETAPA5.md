# Etapa 5 — Atributos e Poder de Combate

## Backup

`backup/etapa5-atributos-20261212-1450/` e `backup/etapa5-atributos-20261212-1450.zip`.

## Fórmulas utilizadas

Todas configuráveis em `server/config/attributes.json`:

- Atributo = `base[key] + per_level[key] × (nível − 1)`
- Bônus de equipamento = `item.bonuses[key] × rarity_multiplier[rarity]`
- Bônus administrativo = soma de `admin_bonuses[key]`
- Poder de combate = `Σ (atributo[key] × power_weights[key])`, arredondado
- Dano = `max(min_damage, round((ataque_físico × multiplicador_critico − defesa_física/divisor) × variância))`
- Acerto = `random(100) < clamp(precisão + accuracy_base − esquiva/divisor, 5, 100)`
- Crítico = `random(100) < clamp(chance_critica, 0, crit_chance_max)`

Valores padrão: base HP 80, mana 40, ataque físico 6, ataque mágico 3, defesa física 2, defesa mágica 1, crítico 3% e 50%, precisão 80, esquiva 5, velocidades 100. Incrementos por nível e pesos de poder estão no arquivo de configuração.

## Atributos implementados

Vida máxima e atual, mana máxima e atual, ataque físico, ataque mágico, defesa física, defesa mágica, chance de crítico, dano crítico, precisão, esquiva, velocidade de ataque e velocidade de movimento. Equipamentos possuem `bonuses` individuais; a estrutura `evolution` existe vazia para uso futuro.

## Interface

Janela **Ficha do Personagem** pelo botão no HUD ou tecla **C**, com nome, nível, XP, poder de combate em destaque, todos os atributos e equipamentos com seus bônus. Visual medieval, escuro, bordas douradas, ícones pixel art e textos em PT-BR.

## Administração

Novo módulo **Atributos e Poder** no painel do Mestre do Jogo: consultar atributos, aplicar bônus de teste, restaurar vida/mana, recalcular e restaurar atributos naturais. Todas as ações entram em `admin_actions` e os dados alterados são marcados como gerados por administração.

## Banco e segurança

Migrações não destrutivas adicionam `mana`, `attributes`, `admin_bonuses` e `power_combat` com padrões seguros. Nenhuma conta, senha, sessão, personagem, inventário, nível, XP, posição ou permissão foi removida. O cliente nunca envia atributos, dano ou poder: tudo é recalculado no servidor.

## Testes locais — SUCESSO

Personagens novos e existentes, progressão por nível, equipar/desequipar com recálculo de poder, cálculo de combate, persistência após reinício, dois jogadores simultâneos, permissões administrativas, auditoria, proteção contra manipulação pelo cliente e aparência da interface.

Não foi implementado loja, crafting, evolução de equipamentos, PvP nem alteração de mapas. Nenhum serviço pago foi contratado.

## Validação final em produção

- Combate real contra monstros dentro do mapa validado manualmente pelo responsável do projeto em 12/12/2026 (ataque, dano recebido, morte de monstro, coleta e XP).
- Entrada no mapa validada com conta administrativa `evertonwap` e com conta comum.
- Janela de atributos e inventário abertos dentro do mapa.
- Persistência comprovada após reinício real do processo no Render: `/health` passou de `uptimeSeconds` 3106 para 1052, indicando nova instância.
- Após o reinício, `/api/attributes` e `/api/character` retornaram os mesmos valores: poder 227, vida máxima 86, ataque físico 11, arma equipada e inventário preservados.
- Contas `evertonwap` e `evertonwap2`, personagens, permissões e auditoria preservados.

## Correção visual

- Selo promocional da Mozilla (`#moztab`) removido do HTML e do CSS, sem espaços reservados.
- Créditos obrigatórios do BrowserQuest mantidos no rodapé e nos metadados.
