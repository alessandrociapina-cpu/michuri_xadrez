import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Chess } from './chess';
import { BuscaCancelada, Engine } from './engine';

// Imita o comportamento medido na build real do Stockfish: um "go" enviado
// enquanto outra busca roda faz o motor responder DOIS "bestmove" da nova posição.
class WorkerFalso {
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: unknown;
  onmessageerror: unknown;
  static goSobreposto = 0;
  /** Linhas "info" que o motor emite antes do próximo "bestmove". */
  static infos: string[] = [];
  static enviados: string[] = [];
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
    WorkerFalso.infos.forEach((l) => this.diz(l));
    for (let i = 0; i < n; i++) this.diz(`bestmove ${this.fen}`);
  };
  postMessage(m: string) {
    WorkerFalso.enviados.push(m);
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
        const [, modo, n] = m.split(' ');
        const ms = modo === 'movetime' ? Number(n) : modo === 'depth' ? 1 : 60_000;
        this.timer = setTimeout(this.termina, ms);
      }
    }, 0);
  }
  terminate() {}
}

beforeEach(() => {
  WorkerFalso.goSobreposto = 0;
  WorkerFalso.infos = [];
  WorkerFalso.enviados = [];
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

  it('ignora a última linha provisória (nota-limite e variante cortada)', async () => {
    WorkerFalso.infos = [
      'info depth 10 seldepth 13 multipv 1 score cp 218 nodes 9 pv d2d4 d7d6 f1c4 d8d7',
      'info depth 11 seldepth 16 multipv 1 score cp 164 upperbound nodes 9 pv d2d4 d7d5',
    ];
    const r = await new Engine().analyze('d2d4', 10); // o motor falso devolve o próprio FEN
    expect(r).toEqual({ best: 'd2d4', cp: 218, mate: undefined, pv: ['d2d4', 'd7d6', 'f1c4', 'd8d7'] });
  });

  it('guarda a variante completa quando a última vem cortada, mas aceita um mate curto', async () => {
    WorkerFalso.infos = [
      'info depth 12 score cp 40 nodes 9 pv e2e4 e7e5 g1f3 b8c6 f1b5 a7a6',
      'info depth 13 score cp 42 nodes 9 pv e2e4',
    ];
    const r = await new Engine().analyze('e2e4', 10);
    expect([r.cp, r.pv.length]).toEqual([42, 6]);
    WorkerFalso.infos.push('info depth 14 score mate 1 nodes 9 pv e2e4');
    const m = await new Engine().analyze('e2e4', 10);
    expect([m.mate, m.pv]).toEqual([1, ['e2e4']]);
  });

  it('no nível Iniciante joga raso e, às vezes, um lance legal ao acaso', async () => {
    const e = new Engine();
    e.setNivel('iniciante');
    const fen = new Chess().fen();
    const sorte = vi.spyOn(Math, 'random').mockReturnValue(0.9);
    await e.bestMove(fen);
    expect(WorkerFalso.enviados).toContain('go depth 1');
    WorkerFalso.enviados = [];
    sorte.mockReturnValue(0.1);
    const uci = await e.bestMove(fen);
    expect(WorkerFalso.enviados.filter((m) => m.startsWith('go'))).toEqual([]);
    expect(new Chess().moves({ verbose: true }).map((m) => m.from + m.to)).toContain(uci);
    // Os outros níveis nunca se distraem.
    sorte.mockReturnValue(0);
    e.setNivel('basico');
    await e.bestMove(fen);
    expect(WorkerFalso.enviados).toContain('go movetime 300');
    sorte.mockRestore();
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
