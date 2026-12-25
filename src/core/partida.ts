import { Chess } from './chess';

// Partida em andamento na aba Jogar: guardada no aparelho para não se perder se o
// Android fechar o app ou a página recarregar, e as regras de "Desfazer".

export type LadoPartida = 'white' | 'black';

export type PartidaSalva = {
  /** Identifica a partida no histórico (instante em que começou). */
  id: number;
  /** Lances em SAN inglês, desde a posição inicial. */
  sans: string[];
  /** Lado do jogador NESTA partida (a preferência das Configurações pode mudar). */
  lado: LadoPartida;
  /** O resultado já entrou nas estatísticas? (evita contar duas vezes) */
  registrada: boolean;
};

const CHAVE = 'michuri_partida';

export function salvarPartida(p: PartidaSalva): void {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(p));
  } catch {
    /* storage indisponível — a partida segue só em memória */
  }
}

/** Partida guardada, já reconstruída; null se não houver ou estiver corrompida. */
export function carregarPartida(): (PartidaSalva & { chess: Chess }) | null {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) || 'null') as PartidaSalva | null;
    if (!p || !Array.isArray(p.sans) || p.sans.length === 0) return null;
    if (p.lado !== 'white' && p.lado !== 'black') return null;
    const chess = new Chess();
    for (const s of p.sans) chess.move(s); // lança se algum lance for inválido
    // Partidas guardadas por versões antigas não tinham id.
    const id = typeof p.id === 'number' ? p.id : Date.now();
    return { id, sans: p.sans, lado: p.lado, registrada: !!p.registrada, chess };
  } catch {
    return null;
  }
}

/** Quantos meios-lances o jogador já fez (0 = não há o que desfazer). */
export function lancesDoJogador(totalPlies: number, lado: LadoPartida): number {
  return lado === 'white' ? Math.ceil(totalPlies / 2) : Math.floor(totalPlies / 2);
}

/**
 * Desfaz até o último lance DO JOGADOR, devolvendo a vez a ele: normalmente dois
 * meios-lances (resposta do motor + o dele), mas só um se o motor não respondeu
 * (o jogador deu mate, por exemplo). Devolve quantos foram desfeitos.
 */
export function desfazerLance(chess: Chess, lado: LadoPartida): number {
  if (lancesDoJogador(chess.history().length, lado) === 0) return 0;
  const cor = lado === 'white' ? 'w' : 'b';
  let n = 0;
  for (;;) {
    const m = chess.undo();
    if (!m) return n;
    n++;
    if (m.color === cor) return n;
  }
}
