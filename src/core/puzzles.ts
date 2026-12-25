import { Chess } from './chess';
import { sanParaPtBr } from './notation';
import type { LanceAnalisado, Relatorio } from './analysis';

// Modelo unificado de puzzle, usado tanto pelos problemas do Lichess quanto pelos
// gerados a partir dos SEUS erros numa partida analisada.

export type Puzzle = {
  id: string;
  /** Posição inicial (é a vez de quem resolve). */
  fen: string;
  /** Solução em UCI; índices pares = quem resolve, ímpares = resposta forçada. */
  solucao: string[];
  /** Lado de quem resolve (orientação do tabuleiro). */
  orientacao: 'white' | 'black';
  /** Lance que armou o puzzle (para destacar), em [origem, destino]. */
  lance?: [string, string];
  fonte: 'lichess' | 'erro';
  rating?: number;
  temas?: string[];
  titulo?: string;
  contexto?: string;
};

/** De quem são os erros a treinar. */
export type LadoErros = 'white' | 'black' | 'ambos';

/** Aplica um lance UCI a um FEN; null se for ilegal. */
export function lanceUci(fen: string, uci: string) {
  const c = new Chess(fen);
  try {
    const m = c.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4) : undefined,
    });
    return { san: m.san, from: m.from, to: m.to, fen: c.fen(), mate: c.isCheckmate(), fim: c.isGameOver() };
  } catch {
    return null;
  }
}

/** Erros e erros graves da partida (de um lado ou dos dois) que têm um melhor lance válido. */
export function errosDaPartida(relatorio: Relatorio, lado: LadoErros = 'ambos'): LanceAnalisado[] {
  return relatorio.lances.filter(
    (l) =>
      (lado === 'ambos' || l.cor === lado) &&
      (l.classe === 'erro' || l.classe === 'errograve') &&
      !!l.melhorUci &&
      lanceUci(l.fenAntes, l.melhorUci) !== null,
  );
}

/**
 * Gera puzzles a partir dos erros/erros graves de uma partida analisada: a
 * posição é a de ANTES do lance ruim, e a solução é o melhor lance do motor.
 * `lado` escolhe de quem são os erros; `voce` é o lado que o usuário jogou, se
 * soubermos (só então o texto diz "você jogou").
 */
export function gerarPuzzlesDeErros(
  relatorio: Relatorio,
  lado: LadoErros = 'ambos',
  voce?: 'white' | 'black',
): Puzzle[] {
  const puzzles: Puzzle[] = [];
  for (const l of errosDaPartida(relatorio, lado)) {
    const pontos = l.cor === 'black' ? '...' : '.';
    puzzles.push({
      id: `erro-${l.ply}`,
      fen: l.fenAntes,
      solucao: [l.melhorUci!],
      orientacao: l.cor,
      fonte: 'erro',
      titulo: `Lance ${l.numero}${pontos} — ${l.classe === 'errograve' ? 'erro grave' : 'erro'}`,
      contexto:
        l.cor === voce
          ? `Na partida você jogou ${l.ptbr}. Encontre o melhor lance.`
          : `Na partida, as ${l.cor === 'white' ? 'brancas' : 'pretas'} jogaram ${l.ptbr}. Encontre o melhor lance.`,
    });
  }
  return puzzles;
}

/** Converte uma sequência da solução (UCI) em texto PT-BR a partir de uma FEN. */
export function solucaoPtbr(fen: string, solucao: string[], max = 6): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const uci of solucao.slice(0, max)) {
    if (uci.length < 4) break;
    try {
      const m = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci.slice(4) : undefined,
      });
      if (!m) break;
      out.push(sanParaPtBr(m.san));
    } catch {
      break;
    }
  }
  return out.join(' ');
}

// ---- "Meus erros" guardados no aparelho (sobrevivem a recarregar o app) ----
const CHAVE_ERROS = 'michuri_erros';

export function salvarErros(puzzles: Puzzle[]): void {
  try {
    localStorage.setItem(CHAVE_ERROS, JSON.stringify(puzzles));
  } catch {
    /* storage indisponível — segue só em memória */
  }
}

export function carregarErros(): Puzzle[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(CHAVE_ERROS) || '[]');
    if (!Array.isArray(lista)) return [];
    // Descarta itens que não formem um puzzle jogável (dado antigo/corrompido).
    return (lista as Puzzle[]).filter((p) => {
      try {
        return p.fonte === 'erro' && p.solucao.length > 0 && solucaoPtbr(p.fen, p.solucao) !== '';
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}
