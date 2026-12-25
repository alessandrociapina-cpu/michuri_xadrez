import { Chess } from './chess';

/** Nome com que o app assina o usuário nos PGNs das partidas dele. */
export const NOME_USUARIO = 'Você';

// Exportação e importação de partidas em PGN. O chess.js é a fonte da verdade:
// ele gera o PGN (com cabeçalhos) e também o interpreta de volta para uma lista
// de lances em SAN, que é o formato que os dois módulos consomem.

export type CabecalhosPgn = Record<string, string>;

export type PartidaPgn = {
  /** Lances em SAN inglês (como o chess.js gera). */
  sans: string[];
  /** Cabeçalhos das sete tags + extras, se houver. */
  cabecalhos: CabecalhosPgn;
};

function dataPgn(quando = Date.now()): string {
  const d = new Date(quando);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/** PGN de uma partida do usuário contra o motor, com cada lado identificado. */
export function pgnDoUsuario(sans: string[], lado: 'white' | 'black', quando?: number): string {
  return gerarPgn(sans, {
    Date: dataPgn(quando),
    White: lado === 'white' ? NOME_USUARIO : 'Michuri',
    Black: lado === 'white' ? 'Michuri' : NOME_USUARIO,
  });
}

/**
 * Monta o texto PGN a partir de uma lista de lances em SAN. Preenche cabeçalhos
 * padrão (Event, Site, Date…) quando não forem fornecidos.
 */
export function gerarPgn(sans: string[], cabecalhos: CabecalhosPgn = {}): string {
  const chess = new Chess();
  for (const s of sans) {
    try {
      chess.move(s);
    } catch {
      break; // lance inválido encerra a reconstrução
    }
  }

  const padrao: CabecalhosPgn = {
    Event: 'Xadrez do Michuri',
    Site: 'Xadrez do Michuri (PWA)',
    Date: dataPgn(),
    Round: '-',
    White: 'Brancas',
    Black: 'Pretas',
    Result: resultadoPgn(chess),
  };
  const todos = { ...padrao, ...cabecalhos };
  for (const [k, v] of Object.entries(todos)) {
    if (v) chess.header(k, v);
  }

  return chess.pgn();
}

function resultadoPgn(chess: Chess): string {
  if (!chess.isGameOver()) return '*';
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  return '1/2-1/2';
}

const PECA_PT_EN: Record<string, string> = { R: 'K', D: 'Q', T: 'R', B: 'B', C: 'N' };

/** Aplica `f` só aos lances, preservando cabeçalhos [..] e comentários {..} e ;.. */
function nosLances(pgn: string, f: (lances: string) => string): string {
  return pgn
    .split(/(^[ \t]*\[[^\n]*\][ \t]*$|\{[^}]*\}|;[^\n]*)/m)
    .map((parte, i) => (i % 2 === 0 ? f(parte) : parte))
    .join('');
}

/** Traduz os lances de um PGN em português (R D T B C) para o inglês (K Q R B N). */
export function pgnPtParaEn(pgn: string): string {
  return nosLances(pgn, (t) =>
    t
      .replace(/\b([RDTC])(?=[a-h]?[1-8]?x?[a-h][1-8])/g, (p) => PECA_PT_EN[p])
      .replace(/([a-h][18])(=?)([DTC])\b/g, (_, casa: string, _ig: string, p: string) => `${casa}=${PECA_PT_EN[p]}`),
  );
}

/** Há peças escritas em português (Cavalo, Dama ou Torre) entre os lances? */
function pareceEmPortugues(pgn: string): boolean {
  let achou = false;
  nosLances(pgn, (t) => {
    if (/\b[CDT][a-h]?[1-8]?x?[a-h][1-8]|[a-h][18]=?[CDT]\b/.test(t)) achou = true;
    return t;
  });
  return achou;
}

/** Carrega o PGN, aceitando a notação em inglês ou em português. */
function carregarPgn(texto: string): Chess {
  const pt = pgnPtParaEn(texto);
  const tentativas = pareceEmPortugues(texto) ? [pt] : [texto, pt];
  let erro: unknown;
  for (const t of tentativas) {
    try {
      const c = new Chess();
      c.loadPgn(t);
      return c;
    } catch (e) {
      erro = e;
    }
  }
  throw erro;
}

/**
 * Interpreta um texto PGN (lances em inglês ou em português) e devolve os lances em SAN + cabeçalhos. Lança um erro
 * com mensagem amigável (em PT-BR) se o texto não for um PGN válido.
 */
export function lerPgn(texto: string): PartidaPgn {
  const limpo = texto.trim();
  if (!limpo) {
    throw new Error('Cole um PGN para importar.');
  }

  let chess: Chess;
  try {
    chess = carregarPgn(limpo);
  } catch {
    throw new Error('PGN inválido — verifique se os lances estão corretos.');
  }

  const sans = chess.history();
  if (sans.length === 0) {
    throw new Error('Nenhum lance encontrado no PGN.');
  }

  // O chess.js devolve TODAS as tags possíveis, a maioria como null. Ficamos só
  // com as preenchidas.
  const brutos = chess.header() as Record<string, string | null>;
  const cabecalhos: CabecalhosPgn = {};
  for (const [k, v] of Object.entries(brutos)) {
    if (v != null && v !== '' && v !== '?' && v !== '????.??.??') cabecalhos[k] = v;
  }
  return { sans, cabecalhos };
}
