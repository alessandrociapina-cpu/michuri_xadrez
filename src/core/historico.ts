import { useSyncExternalStore } from 'react';
import { avaliarFim, type Chess } from './chess';
import type { Nivel } from './engine';
import type { LadoPartida } from './partida';

// Histórico das partidas jogadas contra o motor, guardado no aparelho. Cada partida
// tem um id (o instante em que começou): se o jogador desfizer lances depois do fim
// e terminar de outro jeito, o registro é atualizado em vez de duplicado.

export type Resultado = 'vitoria' | 'derrota' | 'empate' | 'interrompida';

export type PartidaJogada = {
  id: number;
  /** Quando terminou (ou foi trocada por outra), em ms. */
  quando: number;
  /** Lances em SAN inglês, desde a posição inicial. */
  sans: string[];
  lado: LadoPartida;
  nivel: Nivel;
  resultado: Resultado;
  /** Precisão (%) do jogador, preenchida quando a partida é analisada. */
  precisao?: number;
};

const CHAVE = 'michuri_historico';
const LIMITE = 100;

function valida(p: Partial<PartidaJogada> | null): p is PartidaJogada {
  return (
    !!p &&
    typeof p.id === 'number' &&
    typeof p.quando === 'number' &&
    Array.isArray(p.sans) &&
    (p.lado === 'white' || p.lado === 'black') &&
    typeof p.nivel === 'string' &&
    typeof p.resultado === 'string'
  );
}

export function carregarHistorico(): PartidaJogada[] {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE) || '[]');
    return Array.isArray(l) ? l.filter(valida) : [];
  } catch {
    return [];
  }
}

let atual: PartidaJogada[] = carregarHistorico();
const inscritos = new Set<() => void>();

function gravar(lista: PartidaJogada[]): void {
  atual = lista;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(atual));
  } catch {
    /* storage indisponível — segue só em memória */
  }
  inscritos.forEach((f) => f());
}

export function getHistorico(): PartidaJogada[] {
  return atual;
}

export function estaNoHistorico(id: number): boolean {
  return atual.some((p) => p.id === id);
}

/** Resultado da posição final, do ponto de vista do jogador. */
export function resultadoPara(chess: Chess, lado: LadoPartida): Resultado {
  const fim = avaliarFim(chess);
  if (!fim.acabou) return 'interrompida';
  if (fim.vencedor === lado) return 'vitoria';
  return fim.vencedor === 'white' || fim.vencedor === 'black' ? 'derrota' : 'empate';
}

/** Guarda a partida (ou atualiza a de mesmo id). As mais recentes vêm primeiro. */
export function guardarNoHistorico(p: PartidaJogada): void {
  const outras = atual.filter((x) => x.id !== p.id);
  gravar([p, ...outras].sort((a, b) => b.quando - a.quando).slice(0, LIMITE));
}

/** Anota a precisão numa partida do histórico, quando ela é analisada. */
export function anotarPrecisao(sans: string[], lado: LadoPartida, precisao: number): void {
  const chave = sans.join(' ');
  const mesma = (p: PartidaJogada) => p.lado === lado && p.sans.join(' ') === chave;
  if (!atual.some(mesma)) return;
  gravar(atual.map((p) => (mesma(p) ? { ...p, precisao } : p)));
}

function inscrever(cb: () => void): () => void {
  inscritos.add(cb);
  return () => inscritos.delete(cb);
}

export function useHistorico(): PartidaJogada[] {
  return useSyncExternalStore(inscrever, getHistorico, getHistorico);
}
