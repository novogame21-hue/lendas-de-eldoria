
define(['character'], function(Character) {

    var NpcTalk = {
        "guard": [
            "Olá, aventureiro",
            "Não precisamos ver sua identificação",
            "Você não é o jogador que procuramos",
            "Vá embora, vá embora..."
        ],
    
        "king": [
            "Olá, eu sou o Rei",
            "Eu comando este lugar",
            "Que nem um chefe",
            "Eu converso com as pessoas",
            "Que nem um chefe",
            "Eu uso uma coroa",
            "Que nem um chefe",
            "Não faço nada o dia inteiro",
            "Que nem um chefe",
            "Agora me deixe em paz",
            "Que nem um chefe"
        ],
    
        "villagegirl": [
            "Olá, aventureiro!",
            "O que achou deste jogo?",
            "Tudo isso acontece em uma única página da web! Não é incrível?",
            "Tudo isso é possível graças aos WebSockets.",
            "Não entendo muito disso, afinal sou apenas um programa.",
            'Por que não lê este <a target="_blank" href="http://hacks.mozilla.org/2012/03/browserquest/">post do blog</a> e aprende tudo sobre isso?'
        ],
    
        "villager": [
            "Olá, estranho. Você gosta de poesia?",
            "Rosas são vermelhas, violetas são azuis...",
            "Eu gosto de caçar ratos, e você também...",
            "Os ratos estão mortos, e agora, o que fazer?",
            "Para ser sincero, não faço ideia.",
            "Talvez a floresta desperte seu interesse...",
            "Ou então, prepare um ensopado de rato."
        ],
    
        "agent": [
            "Não tente dobrar a espada",
            "Isso é impossível",
            "Em vez disso, tente perceber a verdade...",
            "Não existe espada."
        ],
    
        "rick": [
            "Não somos estranhos ao amor",
            "Você conhece as regras e eu também",
            "Estou pensando em um compromisso total",
            "Você não conseguiria isso de outro alguém",
            "Só quero te dizer o que estou sentindo",
            "Preciso fazer você entender",
            "Nunca vou te abandonar",
            "Nunca vou te decepcionar",
            "Nunca vou fugir e te deixar",
            "Nunca vou te fazer chorar",
            "Nunca vou dizer adeus",
            "Nunca vou mentir e te ferir"
        ],
        
        "scientist": [
            "Saudações.",
            "Sou o inventor destas duas poções.",
            "A vermelha restaura seus pontos de vida...",
            "A laranja transforma você em um firefox e deixa você invencível...",
            "Mas só dura pouco tempo.",
            "Então aproveite bem!",
            "Agora, se me permitem, preciso voltar aos meus experimentos..."
        ],
    
        "nyan": [
            "nyan nyan nyan nyan nyan",
            "nyan nyan nyan nyan nyan nyan nyan",
            "nyan nyan nyan nyan nyan nyan",
            "nyan nyan nyan nyan nyan nyan nyan nyan"
        ],
        
        "beachnpc": [
            "texto de preenchimento em português",
            "usado apenas para testar a caixa de diálogo"
        ],
        
        "forestnpc": [
            "texto de preenchimento em português",
            "usado apenas para testar a caixa de diálogo"
        ],
        
        "desertnpc": [
            "texto de preenchimento em português",
            "usado apenas para testar a caixa de diálogo"
        ],
        
        "lavanpc": [
            "texto de preenchimento em português",
            "usado apenas para testar a caixa de diálogo"
        ],
    
        "priest": [
            "Ah, olá, jovem.",
            "A sabedoria é tudo, então vou compartilhar alguns conselhos com você.",
            "Você pode ir a qualquer lugar neste mundo",
            "mas cuidado com os muitos inimigos que esperam por você.",
            "Você pode encontrar muitas armas e armaduras derrotando inimigos.",
            "Quanto mais forte o inimigo, maiores as recompensas possíveis.",
            "Você também pode desbloquear conquistas explorando e caçando.",
            "Clique no ícone da taça para ver a lista de todas as conquistas.",
            "Fique um pouco e aproveite as muitas surpresas de Lendas de Eldoria",
            "Adeus, jovem amigo."
        ],
        
        "sorcerer": [
            "Ah... eu previra que você viria me ver.",
            "Bem? O que achou do meu novo cajado?",
            "Bem legal, não?",
            "Onde eu consegui, você pergunta?",
            "Entendo. É fácil ficar com inveja.",
            "Eu mesmo o fiz, usando minhas habilidades de mágico maluco.",
            "Mas deixe-me dizer uma coisa...",
            "Há muitos itens neste jogo.",
            "Alguns mais poderosos que outros.",
            "Para encontrá-los, a exploração é fundamental.",
            "Boa sorte."
        ],
        
        "octocat": [
            "Bem-vindo a Lendas de Eldoria!",
            "Quer ver o código-fonte?",
            'Confira <a target="_blank" href="http://github.com/mozilla/BrowserQuest">o repositório no GitHub</a>'
        ],
        
        "coder": [
            "Oi! Você sabia que também pode jogar Lendas de Eldoria no tablet ou no celular?",
            "Essa é a beleza do HTML5!",
            "Experimente..."
        ],
    
        "beachnpc": [
            "Não ligue para mim, estou aqui de férias.",
            "Devo dizer...",
            "Esses caranguejos gigantes são meio irritantes.",
            "Você pode se livrar deles para mim, por favor?"
        ],
        
        "desertnpc": [
            "Não se entra assim nessas montanhas...",
            "Dizem que um antigo senhor morto-vivo habita aqui.",
            "Ninguém sabe exatamente como ele é...",
            "...pois ninguém sobreviveu para contar a história.",
            "Ainda não é tarde para voltar para casa, garoto."
        ],
    
        "othernpc": [
            "texto de preenchimento",
            "texto de preenchimento"
        ]
    };

    var Npc = Character.extend({
        init: function(id, kind) {
            this._super(id, kind, 1);
            this.itemKind = Types.getKindAsString(this.kind);
            this.talkCount = NpcTalk[this.itemKind].length;
            this.talkIndex = 0;
        },
    
        talk: function() {
            var msg = null;
        
            if(this.talkIndex > this.talkCount) {
                this.talkIndex = 0;
            }
            if(this.talkIndex < this.talkCount) {
                msg = NpcTalk[this.itemKind][this.talkIndex];
            }
            this.talkIndex += 1;
            
            return msg;
        }
    });
    
    return Npc;
});