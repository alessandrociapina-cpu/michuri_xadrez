// Partidas históricas pré-cadastradas para estudo no módulo Análise.
//
// Como em todo o app, NÃO gravamos FEN: cada partida é só a lista de lances em
// SAN inglês (que o chess.js reproduz). As notas são um mapa esparso
// ply(0-based) -> explicação em PT-BR, anotando os momentos instrutivos. A nota
// começa pelo próprio lance ("4.dxe5!", "17...Be6!!"), em notação PT-BR: o teste
// conteudo.test.ts confere se ele é mesmo o lance daquele índice.

export type JogoFamoso = {
  id: string;
  titulo: string;
  brancas: string;
  pretas: string;
  evento: string;
  ano: number;
  resultado: string;
  /** Apresentação da partida (contexto histórico e por que é famosa). */
  resumo: string;
  /** Lances em SAN inglês. */
  sans: string[];
  /** Comentários por meio-lance (índice 0-based). */
  notas: Record<number, string>;
};

function split(s: string): string[] {
  return s.trim().split(/\s+/);
}

export const PARTIDAS_FAMOSAS: JogoFamoso[] = [
  {
    id: 'opera-1858',
    titulo: 'A Partida da Ópera',
    brancas: 'Paul Morphy',
    pretas: 'Duque de Brunswick & Conde Isouard',
    evento: 'Paris, camarote da Ópera',
    ano: 1858,
    resultado: '1–0',
    resumo:
      'A miniatura mais famosa da história. Morphy, o maior gênio de sua época, jogou esta partida num camarote da Ópera de Paris enquanto assistia a "O Barbeiro de Sevilha", contra dois aristocratas amadores que jogavam em consulta. É uma aula perfeita dos três princípios da abertura: desenvolva rápido, ocupe o centro e abra linhas para atacar o rei adversário. Cada peça branca entra no jogo com ameaça; termina num duplo sacrifício de torre e dama.',
    sans: split(
      'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
    ),
    notas: {
      0: 'Morphy abre com o lance mais principista: ocupa o centro e libera bispo e dama.',
      3: '2...d6: a Defesa Philidor. Sólida, mas um pouco passiva — tranca o próprio bispo de f8.',
      5: '3...Bg4: a cravada do bispo parece ativa, mas vai dar a Morphy os tempos de que ele precisa.',
      6: '4.dxe5! Morphy abre o centro de imediato — contra reis atrasados no desenvolvimento, abrir linhas é a regra de ouro.',
      7: '4...Bxf3: as pretas têm de capturar; se 4...dxe5, vem 5.Dxd8+ Rxd8 6.Cxe5 e as brancas ganham um peão.',
      8: '5.Dxf3: a dama recaptura e já mira f7, o ponto fraco. Morphy desenvolve sempre COM ameaça.',
      10: '6.Bc4: o bispo se junta ao ataque sobre f7. As brancas já têm duas peças ativas; as pretas ainda não desenvolveram nenhuma.',
      12: '7.Db3! Dupla pressão sobre b7 e f7 ao mesmo tempo. As pretas já têm de se defender de forma passiva.',
      13: '7...De7 defende f7, mas tranca o bispo de f8 e deixa o rei preso no centro.',
      14: '8.Cc3: Morphy ignora o peão de b7 — desenvolvimento e ataque valem mais que um peão.',
      16: '9.Bg5: a última peça menor entra no jogo, cravando o cavalo de f6. As pretas mal se moveram.',
      17: '9...b5? Tentativa desesperada de ganhar espaço — mas abre a posição justamente onde Morphy é mais forte.',
      18: '10.Cxb5!! O sacrifício temático. Abre linhas contra o rei preto, ainda preso no centro.',
      22: '12.O-O-O! Morphy roca e ao mesmo tempo coloca a torre na coluna "d" aberta, aumentando a pressão sobre o cavalo cravado em d7.',
      24: '13.Txd7! Sacrifício de torre para eliminar o defensor e manter o rei preto sob fogo.',
      26: '14.Td1: a segunda torre entra na coluna "d" contra a torre cravada em d7. As pretas estão totalmente paralisadas.',
      28: '15.Bxd7+: limpa o caminho para o golpe final.',
      30: '16.Db8+!! O sacrifício de dama que imortaliza a partida — desvia o cavalo de d7 para b8 e abre a coluna "d" para a torre.',
      32: '17.Td8#: mate puro. Restavam a Morphy só a torre e o bispo de g5 — exatamente as peças que dão o mate.',
    },
  },
  {
    id: 'immortal-1851',
    titulo: 'A Partida Imortal',
    brancas: 'Adolf Anderssen',
    pretas: 'Lionel Kieseritzky',
    evento: 'Londres (partida amistosa)',
    ano: 1851,
    resultado: '1–0',
    resumo:
      'O ícone do Xadrez Romântico. Jogada de forma informal durante uma pausa do primeiro torneio internacional da história, Anderssen sacrifica um bispo, as duas torres e a dama — fica com apenas três peças menores — e dá mate. Não é a partida mais "correta" segundo os motores modernos, mas é a celebração máxima do ataque acima do material. O Gambito do Rei em estado puro.',
    sans: split(
      'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#',
    ),
    notas: {
      2: '2.f4: o Gambito do Rei. Anderssen oferece o peão "f" por desenvolvimento e ataque, o estilo da época.',
      7: '4...b5!? — o Contragambito Bryan. Kieseritzky devolve material para ganhar tempo contra o bispo.',
      8: '5.Bxb5: Anderssen aceita — toma o peão e mantém a iniciativa.',
      16: '9.Cf5! O cavalo crava-se no coração da posição preta; ameaças começam a se acumular.',
      18: '10.g4! Anderssen avança os peões do flanco do rei mesmo com o próprio rei exposto — tudo pela iniciativa.',
      20: '11.Tg1! Deixa o bispo de b5 à mercê das pretas: prioriza o ataque em vez de salvar material.',
      28: '15.Bxf4: a dama preta é caçada pelo tabuleiro enquanto as brancas desenvolvem com ameaças.',
      32: '17.Cd5! O cavalo ataca a dama e prepara o golpe, ignorando o destino das próprias torres.',
      33: '17...Dxb2: as pretas devoram material (vão capturar as duas torres), mas cada captura as afasta da defesa.',
      34: '18.Bd6!! A joia da partida: entrega as duas torres para montar a rede de mate.',
      36: '19.e5! Corta a diagonal da dama preta, que não consegue mais voltar para defender o próprio rei.',
      40: '21.Cxg7+: começa o mate. O rei preto é arrastado para a rede.',
      42: '22.Df6+!! Sacrifício de dama: desvia o cavalo e prepara o golpe final com as peças menores.',
      44: '23.Be7#: mate com os dois cavalos e o bispo, tendo sacrificado bispo, duas torres e a dama. Imortal.',
    },
  },
  {
    id: 'evergreen-1852',
    titulo: 'A Partida Sempre-Viva (Evergreen)',
    brancas: 'Adolf Anderssen',
    pretas: 'Jean Dufresne',
    evento: 'Berlim (partida amistosa)',
    ano: 1852,
    resultado: '1–0',
    resumo:
      'Apelidada de "Evergreen" (sempre-viva) por Wilhelm Steinitz, que a considerava um exemplo eterno de beleza. Saída de um Gambito Evans, culmina numa das combinações de mate mais elegantes já jogadas: um sacrifício de torre e dama que entrelaça as peças menores numa rede perfeita. A prova de que Anderssen não foi um acaso na Imortal.',
    sans: split(
      'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#',
    ),
    notas: {
      6: '4.b4: o Gambito Evans. Anderssen oferece um peão para ganhar tempo e montar um centro forte.',
      14: '8.Db3! Mira f7 e prepara pressão; o tema do gambito é a iniciativa, não o material.',
      20: '11.Ba3! O bispo na diagonal a3–f8 impede o roque preto — o rei de Dufresne ficará no centro, fatal.',
      28: '15.Ce4! Centraliza o cavalo e mira f6/d6; as brancas concentram forças contra o rei preso.',
      32: '17.Cf6+!? gxf6 18.exf6 — Anderssen rasga a frente do rei preto e abre a coluna "e" contra ele.',
      36: '19.Tad1!! O lance imortal desta partida: em vez de salvar o cavalo atacado em f3, Anderssen traz a ÚLTIMA peça ao ataque, preparando o sacrifício de dama em d7.',
      38: '20.Txe7+! Começa a combinação final, eliminando um defensor do rei.',
      40: '21.Dxd7+!! Sacrifício de dama que arrasta o rei para a rede de mate das peças menores.',
      42: '22.Bf5+: xeque duplo, do bispo e da torre de d1. O rei só pode fugir.',
      44: '23.Bd7+: o bispo dança, fechando a rede.',
      46: '24.Bxe7#: mate, com os dois bispos e o peão de f6 coordenados. Steinitz batizou-a de "sempre-viva".',
    },
  },
  {
    id: 'fischer-1956',
    titulo: 'A Partida do Século',
    brancas: 'Donald Byrne',
    pretas: 'Robert J. Fischer',
    evento: 'Torneio Rosenwald, Nova York',
    ano: 1956,
    resultado: '0–1',
    resumo:
      'Bobby Fischer tinha apenas 13 anos quando jogou esta obra-prima contra um forte mestre. O lance 11...Ca4!! e o subsequente sacrifício da dama com 17...Be6!! revelaram um gênio precoce. Fischer entrega a dama mas obtém torre e dois bispos, além de uma rede de mate inescapável que conduz com precisão fria. Batizada de "Partida do Século" pela revista Chess Review.',
    sans: split(
      'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6 Bxb6 Bxc4+ Kg1 Ne2+ Kf1 Nxd4+ Kg1 Ne2+ Kf1 Nc3+ Kg1 axb6 Qb4 Ra4 Qxb6 Nxd1 h3 Rxa2 Kh2 Nxf2 Re1 Rxe1 Qd8+ Bf8 Nxe1 Bd5 Nf3 Ne4 Qb8 b5 h4 h5 Ne5 Kg7 Kg1 Bc5+ Kf1 Ng3+ Ke1 Bb4+ Kd1 Bb3+ Kc1 Ne2+ Kb1 Nc3+ Kc1 Rc2#',
    ),
    notas: {
      8: '5.Bf4: a partida entra numa Defesa Grünfeld (5...d5), a escolha mais combativa de Fischer contra o centro branco.',
      16: '9.Td1 parece natural, mas deixa a dama branca aventurada longe do rei — Fischer vai explorar isso.',
      21: '11...Ca4!! O lance que anuncia o gênio: oferece a troca em c3 para destruir o centro branco e expor a dama.',
      25: '13...Cxe4!! Início da combinação imortal: Fischer abre a coluna "e" com o rei branco ainda no centro.',
      27: '14...Db6! Fischer deixa a torre de f8 à mercê do bispo e continua o ataque.',
      33: '17...Be6!! O sacrifício de dama. Fischer entrega a peça mais valiosa porque vê que suas outras peças, coordenadas, são imparáveis.',
      34: '18.Bxb6: Byrne aceita a dama; agora Fischer faz a colheita com xeques sucessivos.',
      37: '19...Ce2+ inicia o "moinho" de xeques que recupera material e desmonta a posição branca.',
      49: '25...Cxd1: a poeira baixa. Fischer tem torre, dois bispos e um peão pela dama — vantagem material e ataque.',
      81: '41...Tc2#: o mate final, conduzido com precisão absoluta por um menino de 13 anos. Lendária.',
    },
  },
];
