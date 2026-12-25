// Wrapper do Stockfish (build single-thread, stockfish.js 10) rodando em Web Worker
// e conversando via protocolo UCI. Os arquivos são auto-hospedados em /engine/
// (ver CLAUDE.md): nada de CDN, para não depender de rede nem de COOP/COEP.

import { Chess } from './chess';

export type Nivel = 'iniciante' | 'basico' | 'intermediario' | 'profissional';

/** Atualização da análise contínua (ao vivo). Score na perspectiva da vez. */
export type LiveInfo = {
  depth: number;
  cp?: number;
  mate?: number;
  /** Variante principal em UCI (pv[0] é o melhor lance). */
  pv: string[];
};

type ConfigNivel = {
  /** Rótulo amigável para a UI. */
  rotulo: string;
  /**
   * Força via "Skill Level" (0–20). ESTA build do Stockfish (Multi-Variant,
   * 2019) NÃO expõe UCI_Elo/UCI_LimitStrength — só Skill Level. Quanto menor,
   * mais o motor "erra" de propósito.
   */
  skill: number;
  /** Elo aproximado correspondente, só para exibir ao usuário. */
  eloAprox?: number;
  /** Tempo de cálculo por lance, em ms. */
  movetimeMs: number;
  /** Limita quantos lances o motor olha à frente (em vez do tempo). */
  profundidade?: number;
  /** Fração dos lances jogados ao acaso, como quem se distrai (0 a 1). */
  distracao?: number;
};

export const NIVEIS: Record<Nivel, ConfigNivel> = {
  // Nem Skill 0 é fácil para quem começa. Medido em 46 partidas contra um jogador
  // simulado que só enxerga capturas de um lance e se distrai em 1 a cada 5: este
  // ajuste faz 50% dos pontos; o Básico ganhou todas.
  iniciante: { rotulo: 'Iniciante', skill: 0, movetimeMs: 300, profundidade: 1, distracao: 0.25 },
  basico: { rotulo: 'Básico', skill: 3, eloAprox: 1350, movetimeMs: 300 },
  intermediario: { rotulo: 'Intermediário', skill: 11, eloAprox: 1900, movetimeMs: 700 },
  profissional: { rotulo: 'Profissional', skill: 20, eloAprox: 2700, movetimeMs: 2000 },
};

/** Explica o nível em palavras, para a tela de jogo e as Configurações. */
export function descricaoNivel(n: Nivel): string {
  const c = NIVEIS[n];
  if (c.distracao) return 'para quem está começando: se distrai e deixa peças soltas';
  const forca = c.skill >= 20 ? 'força máxima' : `Elo ≈ ${c.eloAprox}`;
  return `${forca} · habilidade ${c.skill}/20 · ${c.movetimeMs} ms por lance`;
}

/** Um lance legal qualquer, em UCI. */
function lanceAoAcaso(fen: string): string | undefined {
  const lances = new Chess(fen).moves({ verbose: true });
  const m = lances[Math.floor(Math.random() * lances.length)];
  return m && m.from + m.to + (m.promotion ?? '');
}

function suportaWasm(): boolean {
  try {
    if (typeof WebAssembly !== 'object') return false;
    // Módulo wasm mínimo válido — se o navegador o aceita, há suporte.
    const modulo = Uint8Array.of(0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00);
    return WebAssembly.validate(modulo);
  } catch {
    return false;
  }
}

/** Rejeição de um pedido que foi substituído por outro mais novo (não é falha). */
export class BuscaCancelada extends Error {
  constructor() {
    super('Cálculo substituído por um pedido mais novo.');
    this.name = 'BuscaCancelada';
  }
}

export class Engine {
  private w: Worker;
  private movetime = 700;
  private skill = 11;
  private profundidade?: number;
  private distracao = 0;

  /** Resolve quando o motor terminou o handshake UCI e está pronto. */
  readonly pronto: Promise<void>;
  private resolvePronto!: () => void;
  private rejeitarPronto!: (e: Error) => void;
  private prontoConcluido = false;

  /** Resolução/rejeição do bestMove em andamento (se houver). */
  private resolveLance?: (uci: string) => void;
  private rejeitaLance?: (e: Error) => void;

  /** Última avaliação reportada pelo motor (perspectiva de quem tem a vez). */
  private ultimoCp?: number;
  private ultimoMate?: number;
  /** Última variante (UCI) reportada na busca atual para cada primeiro lance. */
  private pvPorLance = new Map<string, string[]>();

  /** Análise contínua (ao vivo): callback de atualização e estado. */
  private liveOnUpdate?: (u: LiveInfo) => void;
  private aoVivo = false;

  /**
   * Controle de buscas. Se mandarmos um "go" enquanto o motor ainda calcula, esta
   * build responde DOIS "bestmove" — e o segundo seria atribuído à posição
   * seguinte. Por isso só há uma busca por vez: paramos a atual, esperamos o
   * "bestmove" dela e só então começamos a próxima. Vale sempre o último pedido.
   */
  private buscando = false;
  private pedido = 0;
  private pedidoVivo = -1;
  private esperandoOcioso: Array<() => void> = [];

  /** Mensagem do último erro do worker, para diagnóstico na UI. */
  erro?: string;

  constructor() {
    // BASE_URL termina com "/" (ex.: "/michuri_xadrez/" em produção, "/" em dev).
    // Usar caminho relativo ao base garante que o worker — e o stockfish.wasm que
    // ele carrega ao lado — sejam encontrados também quando o app está numa subpasta.
    const base = import.meta.env.BASE_URL;
    const arquivo = suportaWasm() ? 'engine/stockfish.wasm.js' : 'engine/stockfish.js';
    const urlWorker = base + arquivo;
    try {
      this.w = new Worker(urlWorker);
    } catch (e) {
      // Falha imediata ao criar o worker (ex.: caminho/MIME inválido).
      this.w = undefined as unknown as Worker;
      this.erro = `Não foi possível iniciar o worker do motor (${urlWorker}): ${(e as Error).message}`;
      this.pronto = Promise.reject(new Error(this.erro));
      // Evita "unhandled rejection" caso ninguém aguarde de imediato.
      this.pronto.catch(() => {});
      return;
    }

    this.pronto = new Promise<void>((res, rej) => {
      this.resolvePronto = () => {
        this.prontoConcluido = true;
        res();
      };
      this.rejeitarPronto = rej;
    });
    // Evita "unhandled rejection" se o handshake falhar antes de alguém aguardar.
    this.pronto.catch(() => {});

    // Erros do worker (falha ao carregar o .wasm, exceção interna, etc.) não
    // podem ficar silenciosos — senão a UI fica "pensando" para sempre.
    this.w.onerror = (ev: ErrorEvent) => {
      const msg = ev.message || 'erro desconhecido no worker do motor';
      this.erro = `Falha no motor (${urlWorker}): ${msg}`;
      // Eslint/console: ajuda a diagnosticar no DevTools.
      console.error('[engine]', this.erro, ev);
      if (!this.prontoConcluido) this.rejeitarPronto?.(new Error(this.erro));
      const rej = this.rejeitaLance;
      this.resolveLance = undefined;
      this.rejeitaLance = undefined;
      rej?.(new Error(this.erro));
    };
    this.w.onmessageerror = () => {
      this.erro = 'Mensagem inválida recebida do worker do motor.';
      console.error('[engine]', this.erro);
    };

    this.w.onmessage = (e: MessageEvent) => {
      const raw: string = typeof e.data === 'string' ? e.data : (e.data?.data ?? '');
      const line = raw.trim();
      if (!line) return;
      if (line === 'uciok') {
        // NÃO enviar "setoption name Threads": apesar de a build anunciar
        // Threads (min 1, max 1), recebê-lo trava este worker single-thread e o
        // motor nunca mais responde (nem readyok). A força vem de setNivel.
        this.send('isready');
      } else if (line === 'readyok') {
        this.resolvePronto();
      } else if (line.startsWith('info') && line.includes('score')) {
        // Ex.: "info depth 12 ... score cp 34 ... pv e2e4 e7e5 ...".
        const mPv = line.match(/ pv (.+)$/);
        const pv = mPv ? mPv[1].trim().split(/\s+/) : [];
        // Linhas "lowerbound"/"upperbound" são provisórias: a nota é só um limite.
        // Só valem se ainda não houver nada melhor.
        const provisoria = / (lower|upper)bound/.test(line);
        // Quando o tempo acaba, a última variante costuma vir cortada em um ou dois
        // lances: fica a completa que chegou antes (com mate, a curta é a correta).
        const anterior = this.pvPorLance.get(pv[0])?.length ?? 0;
        const cortada = pv.length < 6 && pv.length < anterior && !line.includes('score mate');
        if (pv.length > 0 && !cortada) this.pvPorLance.set(pv[0], pv);
        if (provisoria && (this.ultimoCp !== undefined || this.ultimoMate !== undefined)) return;
        const mCp = line.match(/score cp (-?\d+)/);
        const mMate = line.match(/score mate (-?\d+)/);
        if (mCp) {
          this.ultimoCp = parseInt(mCp[1], 10);
          this.ultimoMate = undefined;
        } else if (mMate) {
          this.ultimoMate = parseInt(mMate[1], 10);
          this.ultimoCp = undefined;
        }
        // Na análise ao vivo, repassamos cada atualização (profundidade, score, pv).
        if (this.aoVivo && this.liveOnUpdate && pv.length > 0) {
          const mDepth = line.match(/depth (\d+)/);
          this.liveOnUpdate({
            depth: mDepth ? parseInt(mDepth[1], 10) : 0,
            cp: mCp ? parseInt(mCp[1], 10) : undefined,
            mate: mMate ? parseInt(mMate[1], 10) : undefined,
            pv,
          });
        }
      } else if (line.startsWith('bestmove')) {
        const uci = line.split(' ')[1];
        this.ficouOcioso();
        const resolve = this.resolveLance;
        this.resolveLance = undefined;
        this.rejeitaLance = undefined;
        resolve?.(uci);
      }
    };

    this.send('uci');
  }

  /** Ajusta a força do motor para o nível escolhido. */
  setNivel(n: Nivel): void {
    const c = NIVEIS[n];
    this.movetime = c.movetimeMs;
    this.skill = c.skill;
    this.profundidade = c.profundidade;
    this.distracao = c.distracao ?? 0;
    // Esta build usa "Skill Level" (0–20) para regular a força.
    this.send(`setoption name Skill Level value ${c.skill}`);
  }

  /**
   * Melhor lance para a posição (FEN), em UCI. Garante que o motor já fez o
   * handshake antes de pedir o cálculo.
   */
  async bestMove(fen: string): Promise<string> {
    await this.reservarBusca();
    if (Math.random() < this.distracao) {
      const uci = lanceAoAcaso(fen);
      if (uci) return uci;
    }
    return this.go(fen, this.movetime, this.profundidade);
  }

  /**
   * Avalia uma posição: devolve o melhor lance (UCI) e a avaliação. A pontuação
   * `cp` vem em centésimos de peão, e `mate` em número de lances até o mate —
   * ambas na perspectiva de QUEM TEM A VEZ na posição dada. `pv` é a sequência que
   * o motor espera (UCI), começando pelo melhor lance.
   */
  async analyze(
    fen: string,
    movetimeMs = 900,
  ): Promise<{ best: string; cp?: number; mate?: number; pv: string[] }> {
    await this.reservarBusca();
    const best = await this.go(fen, movetimeMs);
    return {
      best,
      cp: this.ultimoCp,
      mate: this.ultimoMate,
      pv: this.pvPorLance.get(best) ?? [best],
    };
  }

  /**
   * Análise CONTÍNUA da posição (Módulo 1 do roteiro): o motor calcula sem parar
   * (ou até a profundidade dada) e chama `onUpdate` a cada melhora. Use `stopLive`
   * antes de trocar de posição. Força máxima (Skill 20) para avaliação fiel.
   */
  async startLive(
    fen: string,
    opts: { depth?: number; onUpdate: (u: LiveInfo) => void },
  ): Promise<void> {
    try {
      await this.reservarBusca(true);
    } catch (e) {
      if (e instanceof BuscaCancelada) return; // outra posição já tomou a vez
      throw e;
    }
    this.send('setoption name Skill Level value 20');
    this.aoVivo = true;
    this.liveOnUpdate = opts.onUpdate;
    this.buscando = true;
    this.send(`position fen ${fen}`);
    if (opts.depth && opts.depth > 0) this.send(`go depth ${opts.depth}`);
    else this.send('go infinite');
  }

  /**
   * Interrompe a análise contínua, se houver (inclusive uma que ainda esteja
   * esperando a vez). Não mexe num cálculo comum pedido depois dela.
   */
  stopLive(): void {
    if (this.pedidoVivo !== this.pedido) return;
    this.pedido++;
    this.aoVivo = false;
    this.liveOnUpdate = undefined;
    if (this.buscando) this.send('stop');
  }

  /**
   * Garante o motor livre para uma nova busca. Se já houver outra em andamento,
   * ela é interrompida e esperamos o "bestmove" dela. Lança BuscaCancelada se um
   * pedido ainda mais novo chegar nesse meio-tempo.
   */
  private async reservarBusca(aoVivo = false): Promise<void> {
    const meu = ++this.pedido;
    if (aoVivo) this.pedidoVivo = meu;
    this.aoVivo = false;
    this.liveOnUpdate = undefined;
    const rejeitarAnterior = this.rejeitaLance;
    this.resolveLance = undefined;
    this.rejeitaLance = undefined;
    rejeitarAnterior?.(new BuscaCancelada());

    await this.pronto;
    if (meu === this.pedido && this.buscando) {
      this.send('stop');
      await this.esperarOcioso();
    }
    if (meu !== this.pedido) throw new BuscaCancelada();
    // Busca nova: nada da anterior pode sobrar na avaliação.
    this.ultimoCp = undefined;
    this.ultimoMate = undefined;
    this.pvPorLance.clear();
  }

  private ficouOcioso(): void {
    this.buscando = false;
    const lista = this.esperandoOcioso;
    this.esperandoOcioso = [];
    lista.forEach((f) => f());
  }

  /** Espera o fim da busca atual; se o motor não acusar, segue após 2 s. */
  private esperarOcioso(): Promise<void> {
    return new Promise((res) => {
      const t = setTimeout(() => this.ficouOcioso(), 2000);
      this.esperandoOcioso.push(() => {
        clearTimeout(t);
        res();
      });
    });
  }

  private go(fen: string, movetimeMs: number, profundidade?: number): Promise<string> {
    return new Promise<string>((res, rej) => {
      // Watchdog: se o motor não responder em tempo hábil (ex.: worker travado
      // ou .wasm que não carregou), rejeitamos em vez de deixar a UI "pensando"
      // para sempre. Folga generosa por causa da 1ª compilação do wasm.
      const limite = movetimeMs + 15000;
      const timer = setTimeout(() => {
        if (this.resolveLance === envolver) {
          this.resolveLance = undefined;
          this.rejeitaLance = undefined;
          rej(
            new Error(
              this.erro ??
                `O motor não respondeu em ${Math.round(limite / 1000)}s. ` +
                  'Verifique se os arquivos em /engine/ estão acessíveis.',
            ),
          );
        }
      }, limite);

      const envolver = (uci: string) => {
        clearTimeout(timer);
        res(uci);
      };
      const envolverErro = (e: Error) => {
        clearTimeout(timer);
        rej(e);
      };
      this.resolveLance = envolver;
      this.rejeitaLance = envolverErro;
      this.buscando = true;
      this.send(`position fen ${fen}`);
      this.send(profundidade ? `go depth ${profundidade}` : `go movetime ${movetimeMs}`);
    });
  }

  /** Interrompe o cálculo em andamento (ex.: o jogador desistiu da vez). */
  stop(): void {
    this.send('stop');
  }

  /** Encerra o worker e libera recursos. */
  dispose(): void {
    try {
      this.send('quit');
    } catch {
      /* worker já pode estar encerrado */
    }
    this.w?.terminate();
  }

  /** Snapshot da configuração atual, para a UI. */
  get configAtual(): { movetimeMs: number; skill: number } {
    return { movetimeMs: this.movetime, skill: this.skill };
  }

  private send(cmd: string): void {
    this.w?.postMessage(cmd);
  }
}
