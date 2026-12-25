import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BuscaCancelada, Engine } from './engine';

// Imita o comportamento medido na build real do Stockfish: um "go" enviado
// enquanto outra busca roda faz o motor responder DOIS "bestmove" da nova posição.
class WorkerFalso {
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: unknown;
  onmessageerror: unknown;
  static goSobreposto = 0;
  private fen = '';
  private timer?: ReturnType<typeof setTimeout>;
  private devendo = 0;
  private diz(l: string) {
    this.onmessage?.({ data: l });
  }
  private termina = () => {
    this.timer = undefined;
    const n = this.devendo;
    this.devendo = 0;
    for (let i = 0; i < n; i++) this.diz(`bestmove ${this.fen}`);
  };
  postMessage(m: string) {
    setTimeout(() => {
      if (m === 'uci') this.diz('uciok');
      else if (m === 'isready') this.diz('readyok');
      else if (m.startsWith('position fen ')) this.fen = m.slice(13);
      else if (m === 'stop') {
        if (this.timer) {
          clearTimeout(this.timer);
          this.termina();
        }
      } else if (m.startsWith('go')) {
        if (this.timer) {
          WorkerFalso.goSobreposto++;
          clearTimeout(this.timer);
        }
        this.devendo++;
        const ms = m.startsWith('go movetime') ? Number(m.split(' ')[2]) : 60_000;
        this.timer = setTimeout(this.termina, ms);
      }
    }, 0);
  }
  terminate() {}
}

beforeEach(() => {
  WorkerFalso.goSobreposto = 0;
  vi.stubGlobal('Worker', WorkerFalso);
});

describe('Engine', () => {
  it('cada posição recebe a própria resposta, mesmo com a análise ao vivo ligada antes', async () => {
    const e = new Engine();
    void e.startLive('viva', { onUpdate: () => {} });
    await new Promise((r) => setTimeout(r, 30));
    e.stopLive();
    const r: string[] = [];
    for (const p of ['A', 'B', 'C', 'D']) r.push((await e.analyze(p, 20)).best);
    expect(r).toEqual(['A', 'B', 'C', 'D']);
    expect(WorkerFalso.goSobreposto).toBe(0);
  });

  it('um pedido novo cancela o anterior e recebe a resposta certa', async () => {
    const e = new Engine();
    const velho = e.analyze('velha', 5000);
    velho.catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    const novo = e.analyze('nova', 20);
    await expect(velho).rejects.toBeInstanceOf(BuscaCancelada);
    expect((await novo).best).toBe('nova');
    expect(WorkerFalso.goSobreposto).toBe(0);
  });

  it('desligar o "ao vivo" não derruba um cálculo pedido depois dele', async () => {
    const e = new Engine();
    void e.startLive('viva', { onUpdate: () => {} });
    await new Promise((r) => setTimeout(r, 20));
    const p = e.analyze('A', 30);
    e.stopLive();
    expect((await p).best).toBe('A');
  });
});
