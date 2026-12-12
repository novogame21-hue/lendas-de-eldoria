# Lendas de Eldoria

Versão em português brasileiro do BrowserQuest da Mozilla, empacotada como extensão Chrome Manifest V3, com servidor multiplayer modernizado. Créditos e licenças originais preservados em `LICENSE` e em `documentation/README-*-original.txt`.

## Pastas

- `extension/` — extensão pronta (carregue esta pasta no Chrome).
- `server/` — servidor multiplayer Node.js (`npm install` e `npm start`).
- `original/` — código-fonte original do BrowserQuest.
- `documentation/` — instruções, scripts de tradução e testes locais.

## Instalar no Google Chrome (Chrome 137 ou superior)

O Chrome removeu a opção `--load-extension` da linha de comando. Instale pelo modo desenvolvedor:

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `extension` (por exemplo `C:\Users\evert\OneDrive\Desktop\jogo\extension`).
5. Clique no ícone **Lendas de Eldoria** na barra de ferramentas, ou abra `chrome-extension://<ID>/index.html`.

Após alterar arquivos da extensão, clique no botão **Atualizar** (recarregar) no cartão da extensão em `chrome://extensions` e recarregue a aba do jogo.

## Servidor público (padrão)

O cliente já vem configurado para o servidor hospedado no Render:

- Host: `lendas-de-eldoria-9ahj.onrender.com`
- Porta: `443`
- Protocolo: `wss://` (`secure: true`)

Verificação: `https://lendas-de-eldoria-9ahj.onrender.com/health` responde HTTP 200 com `{"ok":true,...}`. O plano gratuito pode suspender o serviço por inatividade; nesse caso a extensão exibe a mensagem de reconexão e tenta novamente com backoff de 1s a 10s, restaurando o personagem após a conexão.

## Teste local no Windows (opcional)

Execute `TESTAR.bat` na raiz do projeto apenas se quiser um servidor local. Ele instala dependências, inicia o servidor na porta 8000 e abre o jogo. Verificação rápida: `http://localhost:8000/status` deve responder `[0]` (ou a contagem de jogadores). Para voltar ao servidor público, use a página de opções da extensão.

## Servidor

```powershell
cd server
npm install
npm start
```

Configuração: `server/config.json` (padrão) ou `server/config_local.json` (override local). Em hospedagem (Render/Koyeb), a variável `PORT` substitui a porta do arquivo de configuração. Endpoints: `/health` (disponibilidade) e `/status` (formato original, por mundo).

O endereço do servidor no cliente pode ser alterado sem reconstruir a extensão: abra a página de opções da extensão (clique direito no ícone → Opções) e informe host, porta e protocolo (`ws://` local, `wss://` público). O padrão é `wss://lendas-de-eldoria-9ahj.onrender.com:443`.

## Tradução e identidade

- Interface, NPC, itens, monstros, conquistas e mensagens em PT-BR.
- Nome oficial: **Lendas de Eldoria**; imagem oficial em `extension/img/common/lendas-de-eldoria.png`.
- A arte é plano de fundo CSS e não empurra o formulário para fora da tela.
- A janela de teste real no Chrome ficou com o personagem dentro do mapa para verificação manual.

## Preparação para hospedagem

Arquivos adicionados: `render.yaml`, `Procfile`, `server/README-Render.md`, `extension/config/config_public.json-dist` e `documentation/ESTADO_E_LIMITACOES.md`.

Endpoint de disponibilidade: `GET /health` retorna `{"ok":true,"uptimeSeconds":N,"playersPerWorld":[...]}`. O formato original `/status` foi preservado.

O servidor usa `PORT` (definido automaticamente no Render), escuta em `0.0.0.0` e mantém keepalive WebSocket. No Render, o WSS é encerrado pelo balanceador; o cliente deve usar `wss://<host>:443`.

Um backup completo da versão funcional está em `backup/funcional-20261211/` e `backup/funcional-20261211.zip`.

Relatório da validação com o servidor público e dois jogadores: `documentation/RELATORIO_TESTE_RENDER.md`.

Para criar/habilitar uma conta de administrador, veja `documentation/PROMOVER_ADMIN.md`.

A tela de acesso oferece **Entrar**, **Criar conta**, **Sair da conta** e **Trocar de conta**. Trocar de conta apenas encerra a sessão e limpa o cache local; nenhum personagem é excluído — cada conta carrega somente o personagem salvo no PostgreSQL.

## Resultados do teste visível no Google Chrome

Realizado em 11/12/2026 no Chrome 158 (instância visível do usuário):

- Extensão **Lendas de Eldoria** instalada por `chrome://extensions` → Modo do desenvolvedor → Carregar sem compactação.
- Tela inicial aberta com a imagem oficial como plano de fundo; campo de nome e botão **JOGAR** dentro da área visível após o ajuste de CSS.
- Entrada no jogo com o personagem **Eldoria**: mapa carregado, instruções em PT-BR e contador `1 jogador`.
- Movimentação e ataque demonstrados ao clicar no rato próximo (animação de ataque visível).
- Personagem deixado dentro do mapa, com a aba do jogo aberta para jogo manual.
- Em teste paralelo, dois clientes conectados simultaneamente: contador `2 jogadores`, confirmando multiplayer.

## Limitações verificadas

- O Chrome 158 ignorou a flag `--load-extension`; a instalação manual pelo modo desenvolvedor é necessária neste navegador.
- Foram observados avisos não bloqueantes no console: alguns sprites não geram silhueta (`getImageData` em imagens ainda não carregadas) e um arquivo de música MP3 opcional não carrega.
- Não foi contratada hospedagem nem publicado qualquer projeto.
