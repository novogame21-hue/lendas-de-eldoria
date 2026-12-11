# -*- coding: utf-8 -*-
"""Second pass: remaining strings, console messages and branding details."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "extension"

REPL = {
"index.html": [
 ('>Saiba mais</a> about the technology', '>Saiba mais</a> sobre a tecnologia'),
 ('>Baixe o código-fonte</a> on Github', '>Baixe o código-fonte</a> no GitHub'),
 ('<span>jogadores</span> in your instance', '<span>jogadores</span> na sua instância'),
 ('<span>jogadores</span> total', '<span>jogadores</span> no total'),
 ('Share this on ', 'Compartilhe em '),
],
"js/main.js": [
 ('setWorldPlayersString("player");', 'setWorldPlayersString("jogador");'),
 ('setWorldPlayersString("players");', 'setWorldPlayersString("jogadores");'),
 ('setTotalPlayersString("player");', 'setTotalPlayersString("jogador");'),
 ('setTotalPlayersString("players");', 'setTotalPlayersString("jogadores");'),
 ('log.info("App initialized.");', 'log.info("Aplicação inicializada.");'),
],
"js/app.js": [
 ('log.debug("Starting game with local dev config.");', 'log.debug("Iniciando jogo com configuração local.");'),
 ('log.debug("Starting game with default dev config.");', 'log.debug("Iniciando jogo com configuração padrão.");'),
 ('log.debug("Starting game with build config.");', 'log.debug("Iniciando jogo com configuração de produção.");'),
],
"js/renderer.js": [
 ('throw Error("A problem occured when trying to draw on the canvas");',
  'throw Error("Ocorreu um problema ao desenhar na tela");'),
],
"js/sprite.js": [
 ('"Error getting image data for sprite : "', '"Erro ao obter dados de imagem do sprite: "'),
],
"js/entity.js": [
 ('"Error"', '"Erro"'),
 ('"No animation called "', '"Nenhuma animação chamada "'),
 ('"Not ready for animation"', '"Não está pronto para animação"'),
],
"js/game.js": [
 ('log.info("Map loaded.");', 'log.info("Mapa carregado.");'),
 ('log.debug("Finished initPlayer");', 'log.debug("Jogador inicializado");'),
 ('log.debug("All sprites loaded.");', 'log.debug("Todos os sprites foram carregados.");'),
 ('log.info("Game loop started.");', 'log.info("Loop do jogo iniciado.");'),
 ('log.info("Game stopped.");', 'log.info("Jogo interrompido.");'),
 ('log.debug("Starting client/server handshake");', 'log.debug("Iniciando comunicação cliente/servidor");'),
 ('log.info("Received player ID from server : ", ', 'log.info("ID do jogador recebido do servidor: ", '),
 ('log.info("Received player ID from server : "', 'log.info("ID do jogador recebido do servidor: "'),
 ('log.debug("Dispatched to game server "', 'log.debug("Encaminhado para o servidor de jogo "'),
 ('log.error("This entity already exists : ", ', 'log.error("Esta entidade já existe: ", '),
 ('log.error("This entity already exists : "', 'log.error("Esta entidade já existe: "'),
 ('log.error("Cannot remove entity. Unknown ID : "', 'log.error("Não é possível remover a entidade. ID desconhecido: "'),
 ('log.error("Cannot remove item. Unknown ID : "', 'log.error("Não é possível remover o item. ID desconhecido: "'),
 ('log.error("Unknown entity id : "', 'log.error("ID de entidade desconhecido: "'),
 ('log.error("Error while finding the path to "', 'log.error("Erro ao encontrar o caminho para "'),
 ('log.debug("Initialized the pathing grid with static colliding cells.");', 'log.debug("Grade de caminhos inicializada com células estáticas de colisão.");'),
 ('log.debug("Initialized the entity grid.");', 'log.debug("Grade de entidades inicializada.");'),
 ('log.debug("Initialized the rendering grid.");', 'log.debug("Grade de renderização inicializada.");'),
 ('log.debug("Initialized the item grid.");', 'log.debug("Grade de itens inicializada.");'),
],
"js/character.js": [
 ('" couldn\'t request pathfinding to "', '" não conseguiu solicitar caminho até "'),
 ('" is already attacked by "', '" já está sendo atacado por "'),
 ('" is not attacked by "', '" não está sendo atacado por "'),
 ('" is already the target of "', '" já é o alvo de "'),
],
"js/chat.js": [],
}


def main():
    for name, pairs in REPL.items():
        p = ROOT / name
        if not p.exists() or not pairs:
            continue
        text = p.read_text(encoding="utf-8")
        for old, new in pairs:
            if old in text:
                text = text.replace(old, new)
            elif new in text:
                continue
            else:
                print(f"missing: {name}: {old!r}")
        p.write_text(text, encoding="utf-8")
    print("Second pass done.")


if __name__ == "__main__":
    main()
