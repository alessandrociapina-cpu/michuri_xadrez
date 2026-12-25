import { classificarLance, paraCp, winPct, type LanceAnalisado } from './analysis';
import { lanceUci } from './puzzles';

// Regras da revisão de erros dentro da partida: julgar a nova tentativa do jogador
// e montar, quadro a quadro, as linhas mostradas no tabuleiro.

/** melhor/bom = resolvido; fraco = melhorou, mas ainda perde terreno; ruim = erro. */
export type Julgamento = 'melhor' | 'bom' | 'fraco' | 'ruim';

/**
 * Julga uma tentativa na posição do erro. `depois` é a avaliação do motor após o
 * lance tentado, na perspectiva do ADVERSÁRIO (é a vez dele). `melhorBrancas` é a
 * nota do melhor lance; passe a mais aprofundada que houver.
 */
export function julgarTentativa(
  erro: LanceAnalisado,
  uci: string,
  depois: { cp?: number; mate?: number },
  melhorBrancas: number = erro.avalAntesBrancas,
): { julgamento: Julgamento; avalBrancas: number } {
  const real = -paraCp(depois.cp, depois.mate);
  const avalBrancas = erro.cor === 'white' ? real : -real;
  if (uci === erro.melhorUci) return { julgamento: 'melhor', avalBrancas };
  const melhor = erro.cor === 'white' ? melhorBrancas : -melhorBrancas;
  const classe = classificarLance(Math.max(0, melhor - real), winPct(melhor) - winPct(real));
  if (classe === 'erro' || classe === 'errograve') return { julgamento: 'ruim', avalBrancas };
  return { julgamento: classe === 'impreciso' ? 'fraco' : 'bom', avalBrancas };
}

/** Quem está melhor, em palavras (avaliação em cp, perspectiva das brancas). */
export function situacao(cpBrancas: number): string {
  const v = Math.abs(cpBrancas);
  if (v < 50) return 'posição igual';
  const lado = cpBrancas > 0 ? 'brancas' : 'pretas';
  if (v >= 20000) return `${lado} com mate forçado`;
  if (v < 150) return `${lado} um pouco melhor`;
  if (v < 300) return `${lado} melhor`;
  return `${lado} ganhando`;
}

export type Quadro = { fen: string; lance?: [string, string]; san?: string };

/** Posições sucessivas de uma sequência UCI, a começar pela própria posição inicial. */
export function quadrosDaLinha(fen: string, ucis: string[], max = 7): Quadro[] {
  const quadros: Quadro[] = [{ fen }];
  for (const uci of ucis.slice(0, max)) {
    const m = lanceUci(quadros[quadros.length - 1].fen, uci);
    if (!m) break;
    quadros.push({ fen: m.fen, lance: [m.from, m.to], san: m.san });
  }
  return quadros;
}

/** Texto numerado da linha em notação PT-BR (ex.: "10... Db4+ 11. Cc3 Dxb3"). */
export function textoDaLinha(quadros: Quadro[], paraPt: (san: string) => string): string {
  const out: string[] = [];
  quadros.forEach((q, i) => {
    if (i === 0 || !q.san) return;
    const [, vez, , , , numero] = quadros[i - 1].fen.split(' ');
    if (vez === 'w') out.push(`${numero}.`);
    else if (i === 1) out.push(`${numero}...`);
    out.push(paraPt(q.san));
  });
  return out.join(' ');
}
