import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import { Board } from '../../components/Board';
import {
  EvalBarra,
  EvalExterno,
  liveCpBrancas,
  pvParaPtbr,
} from '../../components/EvalBar';
import {
  Chess,
  avaliarFim,
  corDaVez,
  destinosLegais,
  emXeque,
  ultimoLance,
  type Move,
} from '../../core/chess';
import { Engine, NIVEIS, descricaoNivel, type LiveInfo } from '../../core/engine';
import { useSettings } from '../../core/settings';
import {
  carregarPartida,
  desfazerLance,
  lancesDoJogador,
  salvarPartida,
  type LadoPartida,
} from '../../core/partida';
import { registrarPartida } from '../../core/progresso';
import {
  estaNoHistorico,
  guardarNoHistorico,
  resultadoPara,
  useHistorico,
  type PartidaJogada,
} from '../../core/historico';
import { sanParaPtBr } from '../../core/notation';
import { detectarAbertura } from '../../core/openingDetect';
import { pgnDoUsuario } from '../../core/pgn';
import { Historico } from './Historico';
import './Play.css';

type ProfViva = 'd14' | 'd18' | 'inf';

/** Uma partida abandonada só entra no histórico se tiver ao menos estes lances seus. */
const MIN_LANCES_HISTORICO = 5;
/** Tempo mínimo de resposta: os níveis fáceis calculam rápido demais para o olho. */
const PAUSA_MIN = 400;

// Visão já processada da análise ao vivo: a avaliação é guardada na perspectiva
// das BRANCAS (estável entre os lances) junto do FEN a que se refere, para a
// barra não "piscar" ao trocar de posição.
type VivoView = { cpBrancas: number; depth: number; pv: string[]; fen: string };

// Casas de promoção pendentes: guardamos origem/destino enquanto o jogador
// escolhe a peça.
type PromocaoPendente = { from: Key; to: Key };

export function Play({
  ativo,
  onAnalisar,
}: {
  ativo: boolean;
  onAnalisar?: (pgn: string) => void;
}) {
  // Nível e lado preferidos vêm das Configurações globais (fora do painel).
  const { nivel, lado: ladoPreferido } = useSettings();

  // Retoma a partida guardada no aparelho, se houver (lida uma única vez).
  const [salva] = useState(carregarPartida);
  const chessRef = useRef<Chess>(salva?.chess ?? new Chess());
  const engineRef = useRef<Engine | null>(null);
  const fimRegistradoRef = useRef(salva?.registrada ?? false); // 1 registro de progresso por partida
  const idRef = useRef(salva?.id ?? Date.now()); // identifica a partida no histórico
  const pedidoRef = useRef(0); // identifica o último pedido de lance ao motor

  // Lado do jogador NESTA partida: fica fixo até a próxima, mesmo que a
  // preferência mude nas Configurações.
  const [lado, setLado] = useState<LadoPartida>(salva?.lado ?? ladoPreferido);
  const [fen, setFen] = useState<string>(chessRef.current.fen());
  // Histórico em SAN inglês (fonte para notação e detecção de abertura).
  const [sanHist, setSanHist] = useState<string[]>(salva?.sans ?? []);
  const [partidaN, setPartidaN] = useState(0); // muda a cada nova partida
  const [pensando, setPensando] = useState(false);
  const [fimMsg, setFimMsg] = useState<string | undefined>(
    () => avaliarFim(chessRef.current).motivo,
  );
  const [promo, setPromo] = useState<PromocaoPendente | null>(null);
  const [erroMotor, setErroMotor] = useState<string | undefined>();
  const [copiado, setCopiado] = useState(false);
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const totalHistorico = useHistorico().length;

  // --- Análise ao vivo (motor SEPARADO, em força máxima) ---
  const anEngineRef = useRef<Engine | null>(null);
  const [analiseViva, setAnaliseViva] = useState(false);
  const [vivo, setVivo] = useState<VivoView | null>(null);
  const [mostrarLinha, setMostrarLinha] = useState(false);
  const [mostrarLance, setMostrarLance] = useState(false);
  const [profViva, setProfViva] = useState<ProfViva>('d18');

  // Cria o motor uma vez e ajusta o nível inicial.
  useEffect(() => {
    const eng = new Engine();
    eng.setNivel(nivel);
    engineRef.current = eng;
    return () => {
      eng.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O nível de agora, para guardar no histórico sem refazer os callbacks.
  const nivelRef = useRef(nivel);
  nivelRef.current = nivel;

  // Sempre que o nível muda, reconfigura o motor.
  useEffect(() => {
    engineRef.current?.setNivel(nivel);
  }, [nivel]);

  // Motor de ANÁLISE (separado do que joga): criado só quando a análise ao vivo
  // é ligada, em força máxima, para não interferir na partida.
  const garantirAnEngine = useCallback((): Engine => {
    if (!anEngineRef.current) {
      const e = new Engine();
      e.setNivel('profissional');
      anEngineRef.current = e;
    }
    return anEngineRef.current;
  }, []);

  useEffect(() => {
    return () => {
      anEngineRef.current?.dispose();
      anEngineRef.current = null;
    };
  }, []);

  // Avalia continuamente a posição atual quando a análise ao vivo está ligada.
  // NÃO zeramos o resultado anterior ao trocar de posição: a barra mantém o
  // último valor (em ótica das brancas, sempre coerente) e desliza suavemente
  // para o novo quando ele chega — assim ela não pisca a cada lance.
  const fimDeJogo = !!fimMsg;
  useEffect(() => {
    if (!analiseViva || !ativo || fimDeJogo) return;
    const fenAtual = fen;
    const brancasVez = fenAtual.split(' ')[1] === 'w';
    const depth = profViva === 'inf' ? undefined : profViva === 'd14' ? 14 : 18;
    const t = setTimeout(() => {
      const e = garantirAnEngine();
      void e.startLive(fenAtual, {
        depth,
        onUpdate: (u: LiveInfo) =>
          setVivo({ cpBrancas: liveCpBrancas(u, brancasVez), depth: u.depth, pv: u.pv, fen: fenAtual }),
      });
    }, 350);
    return () => {
      clearTimeout(t);
      anEngineRef.current?.stopLive();
    };
  }, [analiseViva, ativo, fen, fimDeJogo, profViva, garantirAnEngine]);

  // Para a análise ao vivo ao sair da aba (poupa CPU/bateria).
  useEffect(() => {
    if (!ativo) anEngineRef.current?.stopLive();
  }, [ativo]);

  const alternarAnaliseViva = useCallback(() => {
    setAnaliseViva((v) => {
      const novo = !v;
      if (!novo) {
        anEngineRef.current?.stopLive();
        setVivo(null);
      }
      return novo;
    });
  }, []);

  const guardarPartida = useCallback(() => {
    const chess = chessRef.current;
    guardarNoHistorico({
      id: idRef.current,
      quando: Date.now(),
      sans: chess.history(),
      lado,
      nivel: nivelRef.current,
      resultado: resultadoPara(chess, lado),
    });
  }, [lado]);

  const sincronizar = useCallback(() => {
    const chess = chessRef.current;
    setFen(chess.fen());
    setSanHist(chess.history());
    const fim = avaliarFim(chess);
    setFimMsg(fim.acabou ? fim.motivo : undefined);
    // Registra a partida no progresso uma única vez, ao terminar.
    if (fim.acabou && !fimRegistradoRef.current) {
      fimRegistradoRef.current = true;
      registrarPartida(fim.vencedor === lado);
    }
    if (fim.acabou) guardarPartida();
    salvarPartida({
      id: idRef.current,
      sans: chess.history(),
      lado,
      registrada: fimRegistradoRef.current,
    });
  }, [lado, guardarPartida]);

  // Pede ao motor o lance da vez e aplica.
  const jogarMotor = useCallback(async () => {
    const chess = chessRef.current;
    const eng = engineRef.current;
    if (!eng || chess.isGameOver()) return;
    const meu = ++pedidoRef.current;
    setPensando(true);
    setErroMotor(undefined);
    try {
      const [uci] = await Promise.all([
        eng.bestMove(chess.fen()),
        new Promise((r) => setTimeout(r, PAUSA_MIN)),
      ]);
      // A partida pode ter sido reiniciada enquanto o motor pensava.
      if (meu !== pedidoRef.current) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci.slice(4) : undefined;
      try {
        chess.move({ from, to, promotion });
      } catch {
        /* lance inválido (não deveria ocorrer) — ignora */
      }
      sincronizar();
    } catch (e) {
      if (meu !== pedidoRef.current) return;
      // Não deixa a UI "pensando" para sempre: mostra o erro real do motor.
      setErroMotor((e as Error).message);
    } finally {
      if (meu === pedidoRef.current) setPensando(false);
    }
  }, [sincronizar]);

  // É a vez do motor? Então ele joga. Uma única regra cobre todos os casos: abrir
  // o app de pretas, nova partida, partida retomada e resposta a cada lance.
  // (Depende do FEN e não de `pensando`, para pedir uma só vez por posição.)
  useEffect(() => {
    const chess = chessRef.current;
    if (corDaVez(chess) !== lado && !chess.isGameOver()) void jogarMotor();
  }, [fen, lado, partidaN, jogarMotor]);

  // Inicia nova partida com as configurações atuais.
  const novaPartida = useCallback(() => {
    // A partida que está saindo da mesa não se perde: vai para o histórico (se já
    // tiver um corpo e ainda não estiver lá).
    const velha = chessRef.current;
    const jogados = lancesDoJogador(velha.history().length, lado);
    if (!estaNoHistorico(idRef.current) && (velha.isGameOver() || jogados >= MIN_LANCES_HISTORICO)) {
      guardarPartida();
    }
    const chess = new Chess();
    chessRef.current = chess;
    idRef.current = Date.now();
    fimRegistradoRef.current = false;
    pedidoRef.current++; // descarta a resposta de um cálculo da partida anterior
    engineRef.current?.setNivel(nivel);
    setLado(ladoPreferido);
    salvarPartida({ id: idRef.current, sans: [], lado: ladoPreferido, registrada: false });
    setFen(chess.fen());
    setSanHist([]);
    setFimMsg(undefined);
    setPromo(null);
    setPensando(false);
    setErroMotor(undefined);
    setPartidaN((n) => n + 1);
  }, [nivel, lado, ladoPreferido, guardarPartida]);

  // Trocar o lado nas Configurações com o tabuleiro ainda sem lances seus vale já;
  // com a partida em andamento, só na próxima.
  useEffect(() => {
    if (ladoPreferido !== lado && lancesDoJogador(chessRef.current.history().length, lado) === 0) {
      novaPartida();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ladoPreferido]);

  // Lance do jogador (vindo do tabuleiro).
  const aoMover = useCallback(
    (orig: Key, dest: Key) => {
      const chess = chessRef.current;
      // Detecta promoção: algum lance legal orig->dest com flag de promoção?
      const candidatos = chess.moves({ square: orig as Move['from'], verbose: true }) as Move[];
      const ehPromocao = candidatos.some((m) => m.to === dest && m.promotion);
      if (ehPromocao) {
        setPromo({ from: orig, to: dest });
        return;
      }
      try {
        chess.move({ from: orig, to: dest });
      } catch {
        return;
      }
      sincronizar();
    },
    [sincronizar],
  );

  // Conclui uma promoção escolhida no overlay.
  const concluirPromocao = useCallback(
    (peca: 'q' | 'r' | 'b' | 'n') => {
      const chess = chessRef.current;
      const p = promo;
      if (!p) return;
      setPromo(null);
      try {
        chess.move({ from: p.from, to: p.to, promotion: peca });
      } catch {
        return;
      }
      sincronizar();
    },
    [promo, sincronizar],
  );

  // Desfaz o último lance do jogador (e a resposta do motor, se houve).
  const desfazer = useCallback(() => {
    if (pensando) return;
    if (desfazerLance(chessRef.current, lado) === 0) return;
    setPromo(null);
    setErroMotor(undefined);
    sincronizar();
  }, [pensando, lado, sincronizar]);

  // Copia o PGN da partida atual para a área de transferência.
  const copiarPgn = useCallback(async () => {
    const pgn = pgnDoUsuario(sanHist, lado);
    try {
      await navigator.clipboard.writeText(pgn);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      /* clipboard indisponível — sem ação */
    }
  }, [sanHist, lado]);

  // Envia a partida atual para a aba de Análise.
  const analisarPartida = useCallback(() => {
    onAnalisar?.(pgnDoUsuario(sanHist, lado));
  }, [sanHist, lado, onAnalisar]);

  const abrirDoHistorico = useCallback(
    (p: PartidaJogada) => {
      setHistoricoAberto(false);
      onAnalisar?.(pgnDoUsuario(p.sans, p.lado, p.quando));
    },
    [onAnalisar],
  );

  // Atalho de teclado: "n" para nova partida quando o módulo está ativo.
  useEffect(() => {
    if (!ativo) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'n' || e.key === 'N') novaPartida();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [ativo, novaPartida]);

  const chess = chessRef.current;
  const vezDoJogador = corDaVez(chess) === lado && !pensando && !fimMsg;
  const dests = useMemo(
    () => (vezDoJogador ? destinosLegais(chess) : new Map<Key, Key[]>()),
    // fen entra como dependência para recomputar a cada lance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fen, vezDoJogador],
  );

  const abertura = useMemo(() => detectarAbertura(sanHist), [sanHist]);
  const ultimo = ultimoLance(chess);
  const numLance = Math.floor(sanHist.length / 2) + (sanHist.length % 2 === 0 ? 0 : 1);

  let statusTexto: string;
  if (erroMotor) statusTexto = `⚠ ${erroMotor}`;
  else if (fimMsg) statusTexto = fimMsg;
  else if (pensando) statusTexto = 'O motor está pensando…';
  else if (vezDoJogador) statusTexto = emXeque(chess) ? 'Sua vez — você está em xeque!' : 'Sua vez de jogar.';
  else statusTexto = 'Aguardando o motor…';

  // Avaliação ao vivo (perspectiva das brancas). A barra fica visível enquanto a
  // análise estiver ligada, mantendo o último valor — sem piscar a cada lance.
  const avalBrancas = analiseViva && vivo ? vivo.cpBrancas : null;
  // A seta e a melhor linha só aparecem quando já se referem à posição ATUAL
  // (evita apontar para casas da posição anterior durante o recálculo).
  const vivoAtual = vivo && vivo.fen === fen ? vivo : null;
  const pvUci = mostrarLance && !fimMsg && vivoAtual?.pv?.length ? vivoAtual.pv[0] : undefined;
  const arrowOrig = pvUci && pvUci.length >= 4 ? pvUci.slice(0, 2) : '';
  const arrowDest = pvUci && pvUci.length >= 4 ? pvUci.slice(2, 4) : '';
  // Memoizado por valor para o tabuleiro só redesenhar a seta quando ela mudar.
  const shapes = useMemo<DrawShape[]>(
    () => (arrowOrig && arrowDest ? [{ orig: arrowOrig as Key, dest: arrowDest as Key, brush: 'green' }] : []),
    [arrowOrig, arrowDest],
  );
  const linhaPv = vivoAtual ? pvParaPtbr(vivoAtual.fen, vivoAtual.pv, 5) : '';

  return (
    <div className="play-layout">
      <div className="board-col">
        {avalBrancas !== null && (
          <EvalExterno cpBrancas={avalBrancas} sub={`ao vivo · prof. ${vivo!.depth}`} />
        )}
        <div className="board-stage">
          <div className="play-board-wrap">
            {avalBrancas !== null && <EvalBarra cpBrancas={avalBrancas} orient={lado} />}
            <Board
              fen={fen}
              orientation={lado}
              movableColor={vezDoJogador ? lado : undefined}
              dests={dests}
              lastMove={ultimo}
              check={emXeque(chess)}
              shapes={shapes}
              onMove={aoMover}
            />
          </div>
          {promo && (
            <PromocaoOverlay cor={lado} onEscolher={concluirPromocao} />
          )}
        </div>

        <div className={'status' + (erroMotor ? ' erro' : fimMsg ? ' fim' : '')}>
          <span className={'dot' + (pensando ? ' think' : vezDoJogador ? ' you' : '')} />
          {statusTexto}
        </div>

        {analiseViva && mostrarLinha && (
          <div className="play-pv">
            {fimMsg ? (
              <span className="pv-calc">fim de jogo</span>
            ) : linhaPv ? (
              <span>
                melhor linha: <strong>{linhaPv}</strong>
              </span>
            ) : (
              <span className="pv-calc">calculando…</span>
            )}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="cfg-resumo">
          <span>
            <strong>{NIVEIS[nivel].rotulo}</strong> · você joga de{' '}
            <strong>{lado === 'white' ? 'brancas' : 'pretas'}</strong>
          </span>
          <span className="cfg-resumo-dica">{descricaoNivel(nivel)} — ajuste em ⚙ Configurações.</span>
        </div>

        <div className="actions">
          <button className="btn primary" onClick={novaPartida}>
            Nova partida
          </button>
          <button className="btn" onClick={desfazer} disabled={pensando || lancesDoJogador(sanHist.length, lado) === 0}>
            Desfazer
          </button>
        </div>

        <div className="actions">
          <button className="btn" onClick={copiarPgn} disabled={sanHist.length === 0}>
            {copiado ? '✓ PGN copiado' : 'Copiar PGN'}
          </button>
          <button className="btn" onClick={analisarPartida} disabled={sanHist.length === 0}>
            Analisar partida
          </button>
        </div>

        <button className="btn" onClick={() => setHistoricoAberto(true)}>
          📜 Minhas partidas{totalHistorico > 0 && ` (${totalHistorico})`}
        </button>
        {historicoAberto && (
          <Historico onAbrir={abrirDoHistorico} onFechar={() => setHistoricoAberto(false)} />
        )}

        <div className="play-viva">
          <div className="play-viva-top">
            <label className="switch">
              <input type="checkbox" checked={analiseViva} onChange={alternarAnaliseViva} />
              <span className="switch-tr" />
              <span className="switch-tx">Análise ao vivo</span>
            </label>
            <select
              className="prof-viva"
              value={profViva}
              onChange={(e) => setProfViva(e.target.value as ProfViva)}
              disabled={!analiseViva}
              aria-label="Profundidade da análise ao vivo"
            >
              <option value="d14">Rápida (prof. 14)</option>
              <option value="d18">Padrão (prof. 18)</option>
              <option value="inf">Contínua (∞)</option>
            </select>
          </div>
          {analiseViva && (
            <div className="play-viva-opts">
              <label className="switch sm">
                <input
                  type="checkbox"
                  checked={mostrarLinha}
                  onChange={() => setMostrarLinha((v) => !v)}
                />
                <span className="switch-tr" />
                <span className="switch-tx">Mostrar a melhor linha</span>
              </label>
              <label className="switch sm">
                <input
                  type="checkbox"
                  checked={mostrarLance}
                  onChange={() => setMostrarLance((v) => !v)}
                />
                <span className="switch-tr" />
                <span className="switch-tx">Indicar o melhor lance (seta)</span>
              </label>
            </div>
          )}
          <p className="play-viva-aviso">
            Avaliação de um motor à parte, em força máxima — uma ajuda de estudo, não influencia o
            adversário.
          </p>
        </div>

        {abertura && (
          <div className="abertura-live">
            <span className="lbl" style={{ marginBottom: 4 }}>
              Abertura reconhecida
            </span>
            <strong>{abertura.name}</strong>
            <span className="abertura-eco">
              ECO {abertura.eco} · {abertura.lancesNaTeoria}/{abertura.totalTeoria} lances na teoria
            </span>
          </div>
        )}

        <div>
          <span className="lbl">Lances</span>
          <Scoresheet sanHist={sanHist} />
        </div>

        <p className="rodape">
          Atual: <strong>{NIVEIS[nivel].rotulo}</strong>
          {numLance > 0 && <> · lance {numLance}</>}
        </p>
      </div>
    </div>
  );
}

// ---- Lista de lances (placar) em notação PT-BR ----
function Scoresheet({ sanHist }: { sanHist: string[] }) {
  if (sanHist.length === 0) {
    return <div className="scoresheet vazio">A partida começa aqui.</div>;
  }
  const linhas: { num: number; brancas?: string; pretas?: string }[] = [];
  for (let i = 0; i < sanHist.length; i += 2) {
    linhas.push({
      num: i / 2 + 1,
      brancas: sanParaPtBr(sanHist[i]),
      pretas: sanHist[i + 1] ? sanParaPtBr(sanHist[i + 1]) : undefined,
    });
  }
  return (
    <div className="scoresheet">
      {linhas.map((l) => (
        <div className="linha" key={l.num}>
          <span className="mvnum">{l.num}.</span>
          <span className="mv">{l.brancas}</span>
          <span className="mv">{l.pretas ?? ''}</span>
        </div>
      ))}
    </div>
  );
}

// ---- Overlay de escolha da peça na promoção ----
const GLIFOS: Record<'q' | 'r' | 'b' | 'n', { w: string; b: string; nome: string }> = {
  q: { w: '♕', b: '♛', nome: 'Dama' },
  r: { w: '♖', b: '♜', nome: 'Torre' },
  b: { w: '♗', b: '♝', nome: 'Bispo' },
  n: { w: '♘', b: '♞', nome: 'Cavalo' },
};

function PromocaoOverlay({
  cor,
  onEscolher,
}: {
  cor: LadoPartida;
  onEscolher: (p: 'q' | 'r' | 'b' | 'n') => void;
}) {
  return (
    <div className="promo-overlay" role="dialog" aria-label="Escolha a peça da promoção">
      <div className="promo-box">
        <span className="lbl">Promover para</span>
        <div className="promo-pecas">
          {(['q', 'r', 'b', 'n'] as const).map((p) => (
            <button
              key={p}
              className="promo-peca"
              onClick={() => onEscolher(p)}
              title={GLIFOS[p].nome}
            >
              {cor === 'white' ? GLIFOS[p].w : GLIFOS[p].b}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
