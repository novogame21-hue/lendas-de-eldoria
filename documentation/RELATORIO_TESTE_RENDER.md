# Relatório — conexão pública no Render (11/12/2026)

## Configuração aplicada

A extensão passou a usar o servidor público como padrão:

- Host: `lendas-de-eldoria-9ahj.onrender.com`
- Porta: `443`
- Protocolo: `wss://` (`secure: true`)

Arquivos alterados: `extension/config/config_local.json`, `extension/config/config_public.json-dist`, `extension/js/extension-init.js`, `extension/options.html`, `extension/options.js`, `extension/manifest.json`, `README.md`, `documentation/LEIA-ME.md`, `documentation/ESTADO_E_LIMITACOES.md` e `server/README-Render.md`.

Commit enviado: `bcbd0df` — `Configura servidor publico Render como padrao e atualiza documentacao`.

Não foi necessário reinstalar a extensão no Google Chrome do usuário; apenas foi clicado **Atualizar** no cartão da extensão em `chrome://extensions`. O ID permaneceu `befkcimelekghfdefifaihpolgnebefc`.

## Testes realizados

| Teste | Resultado |
|---|---|
| `GET https://lendas-de-eldoria-9ahj.onrender.com/health` | HTTP 200, `{"ok":true,"uptimeSeconds":...,"playersPerWorld":[...]}` |
| WebSocket seguro `wss://lendas-de-eldoria-9ahj.onrender.com:443/` | Aberto; servidor enviou `go` |
| Servidor local de testes (`localhost:8000`) | Desligado; porta inacessível durante todo o teste |
| Extensão recarregada no Chrome visível do usuário | OK, sem reinstalação |
| Personagem existente carregado no Chrome do usuário | OK (`wretwretwer` dentro do mapa) |
| Jogador no Chrome conectado somente ao Render | `/health` passou a `[1,0,0,0,0]` com o servidor local desligado |
| Dois jogadores simultâneos | OK — segundo jogador `Eldoria2` entrou; `/health` = `[2,0,0,0,0]` e interface exibiu **2 jogadores** |
| Socket dos dois jogadores | `wss://lendas-de-eldoria-9ahj.onrender.com/` (o Chrome omite a porta padrão 443), `readyState = 1` |
| Estado final | Jogo deixado aberto e em primeiro plano no Chrome do usuário; `/health` = `[1,0,0,0,0]` após o jogador de teste sair |

## Reconexão

A lógica de reconexão foi preservada: mensagem “Servidor suspenso ou em reinício. Tentando reconectar em Xs… (tentativa N)”, backoff de 1s a 10s, recarregamento da página após o WebSocket responder e restauração do personagem pelo `localStorage`. O keepalive ping/pong de 25s continua ativo no servidor.

## Erros e limitações observados

1. O plano gratuito do Render suspende por inatividade; o próprio painel do Render avisa que isso pode atrasar requisições em 50 s ou mais. A reconexão automática trata falhas transitórias, mas não elimina esse tempo de inicialização.
2. No navegador de teste, o indicador da tela inicial chegou a mostrar “Servidor suspenso ou indisponível” porque a sondagem curta (2,5 s) expirou; o jogo conectou normalmente em seguida com o mesmo endereço. É um limite do indicador da intro, não da conexão do jogo.
3. Avisos não bloqueantes já conhecidos do projeto original: falhas ao gerar silhueta de alguns sprites (`getImageData`) e ausência opcional de `audio/music/village.mp3`.
4. O endereço WebSocket exibido pelo navegador não mostra `:443` porque 443 é a porta padrão de `wss://`; a configuração continua com porta 443.
5. Nenhum serviço pago foi contratado. O computador local não foi usado como servidor público.
6. Nenhuma mecânica, interface, mapa, gráfico ou personagem foi alterado nesta etapa.
