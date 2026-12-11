# Servidor multiplayer: estado, persistência e limitações

## Arquitetura (inalterada)

- `server/js/main.js` — carrega `config.json` / `config_local.json`, aplica `process.env.PORT`, cria os mundos e instala o tratamento de SIGTERM.
- `server/js/worldserver.js` — simulação do mundo: jogadores, monstros, baús, grupos e Broadcast. Tudo em memória.
- `server/js/ws.js` — transporte WebSocket com a biblioteca `ws`, HTTP compartilhado, `/health`, `/status`, keepalive ping/pong e bind em `0.0.0.0`.
- `shared/js/gametypes.js` — tipos compartilhados cliente/servidor (cópia local em `extension/js/lib/gametypes.js`).
- O protocolo de mensagens e as mecânicas do jogo não foram alterados.

## Compatibilidade com o Render

O Render encerra TLS no balanceador e encaminha para o container em `PORT` com WebSocket comum. Portanto:

- O servidor **não precisa** de certificado próprio nem de WSS interno.
- O cliente deve usar `wss://<host>:443/`. Endereço publicado: `wss://lendas-de-eldoria-9ahj.onrender.com:443/`.
- `PORT` é definido automaticamente pelo Render; `server/js/main.js` já o utiliza.
- O servidor escuta em `0.0.0.0`, necessário para receber tráfego do balanceador.
- `healthCheckPath: /health` está configurado em `render.yaml`.

Endpoint de disponibilidade:

```
GET /health   -> 200 { ok:true, uptimeSeconds:N, playersPerWorld:[...] }
GET /status   -> 200 [0,0,...]   (formato original, por mundo)
```

## Persistência de dados

### Sobrevive ao reinício do servidor (no navegador)

- Nome, imagem, armadura e arma do personagem (`localStorage.data`).
- Contadores e conquistas desbloqueadas.
- Flag de primeiro acesso.
- Endereço do servidor escolhido nas opções da extensão (`localStorage` + `chrome.storage.local`).

No reconhecimento inicial, o cliente envia nome, armadura e arma ao servidor (`HELLO`), então equipamento e nome são recuperados.

### Perdido ao reiniciar o servidor

- Jogadores online, posições no mapa e pontos de vida atuais (HP volta ao máximo e o personagem reaparece no spawn).
- Estado dos mundos: monstros vivos/mortos, baús abertos e itens dropados.
- Histórico de chat, grupos e qualquer contagem em memória.
- Os contadores de métricas do antigo memcache não são utilizados (`metrics_enabled: false`).

Não existe banco de dados: o projeto original nunca persistiu estado de mundo no servidor. Implementar persistência exigiria um novo sistema, explicitamente fora do escopo desta etapa.

## Reconexão e suspensão do plano gratuito

- O plano gratuito do Render pode suspender serviços inativos; a primeira conexão após a suspensão pode demorar ou falhar.
- O cliente monitora `onclose` e exibe: “Servidor suspenso ou em reinício. Tentando reconectar em Xs… (tentativa N)”.
- As tentativas usam backoff de 1s até 10s; quando o WebSocket responde, a página recarrega e o personagem é restaurado automaticamente pelo `localStorage`.
- O keepalive de 25s reduz a chance de o proxy encerrar conexões ociosas.

## Limitações encontradas

1. Chrome 158 ignora `--load-extension`; a instalação manual pelo modo desenvolvedor é necessária.
2. O Render fornece WSS apenas na camada pública; internamente o Node atende `ws://` na porta `PORT`.
3. O processo do servidor é único; executar mais de uma instância no Render criaria mundos independentes, sem compartilhar jogadores entre eles (o cliente precisa apontar para uma única URL).
4. Sem banco de dados, reinícios reiniciam o mundo. Isso é comportamento original do BrowserQuest, não uma regressão.
5. Avisos não bloqueantes já conhecidos: alguns sprites não geram silhueta e um arquivo de música MP3 opcional não existe no repositório original.
6. O servidor foi publicado no Render no plano gratuito; nenhum serviço pago foi contratado. O computador local não é usado como servidor público.
7. Como o plano gratuito suspende por inatividade, o primeiro acesso após um período parado pode levar alguns segundos; a reconexão automática trata falhas transitórias, mas a primeira conexão ainda depende do tempo de inicialização do Render.
