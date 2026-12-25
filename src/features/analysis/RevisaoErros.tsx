import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import { Board } from '../../components/Board';
import { EvalBarra, formatAval, sinalAval } from '../../components/EvalBar';
import { Icone } from '../../components/Icone';
import { Chess, destinosLegais } from '../../core/chess';
import type { Engine } from '../../core/engine';
import { ROTULO_CLASSE, paraCp, type LanceAnalisado } from '../../core/analysis';
import { lanceUci } from '../../core/puzzles';
import {
  julgarTentativa,
  quadrosDaLinha,
  situacao,
  textoDaLinha,
  type Quadro,
} from '../../core/revisao';
import { registrarPuzzle } from '../../core/progresso';
import { miar } from '../../core/meow';
import { sanParaPtBr } from '../../core/notation';
import './RevisaoErros.css';

// Revisão de erros DENTRO da partida: para em cada erro, na posição em que ele
// aconteceu, deixa o jogador tentar de novo (qualquer lance bom vale, não só o do
// motor) e depois mostra a continuação do melhor lance e a do lance jogado.

// ms de cálculo por posição. O melhor lance e a tentativa recebem o MESMO tempo: a nota
// da análise rápida é otimista demais e reprovaria lances bons, sobretudo num celular lento.
const TEMPO_CALCULO = 1000;
const TEMPO_QUADRO = 950; // ms por lance ao mostrar uma linha no tabuleiro

type Cor = 'white' | 'black';
type Fase = 'tentar' | 'avaliando' | 'resolvido' | 'revelado';
type Nota = 'primeira' | 'depois' | 'visto';
type Linha = 'melhor' | 'jogada';
type Tentativa = { quadro: Quadro; avalBrancas: number };
type Mensagem = { tipo: 'ok' | 'quase' | 'erro'; txt: string };

/** O lance da partida em UCI, a partir do SAN. */
function uciDe(l: LanceAnalisado): string {
  const m = new Chess(l.fenAntes).move(l.san);
  return m.from + m.to + (m.promotion ?? '');
}

export function RevisaoErros({
  erros,
  lances,
  voce,
  obterMotor,
  onSair,
}: {
  erros: LanceAnalisado[];
  /** A partida inteira, para voltar lances e ver como se chegou ao erro. */
  lances: LanceAnalisado[];
  voce?: Cor;
  obterMotor: () => Engine;
  /** Volta para a análise, no lance indicado. */
  onSair: (ply: number) => void;
}) {
  const [fila, setFila] = useState(erros);
  const [i, setI] = useState(0);
  const [notas, setNotas] = useState<Nota[]>([]);

  const [fase, setFase] = useState<Fase>('tentar');
  const [tentativa, setTentativa] = useState<Tentativa | null>(null);
  const [msg, setMsg] = useState<Mensagem | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [dica, setDica] = useState(false);
  const [recuo, setRecuo] = useState(0); // quantos lances antes do erro estamos vendo
  // Linha em demonstração: guarda os próprios quadros, para não mudar no meio.
  const [demo, setDemo] = useState<{
    linha: Linha;
    quadros: Quadro[];
    k: number;
    auto: boolean;
  } | null>(null);
  // Continuações (UCI) e notas calculadas com mais tempo que na análise da partida.
  const [aprofundada, setAprofundada] = useState<
    Partial<Record<Linha, { pv: string[]; avalBrancas?: number }>>
  >({});
  const [sync, setSync] = useState(0);

  const raizRef = useRef<HTMLDivElement | null>(null);
  const pedidoRef = useRef(0); // descarta avaliações de uma posição já abandonada
  useEffect(
    () => () => {
      pedidoRef.current++;
    },
    [],
  );

  const erro = fila[i];
  const acabou = i >= fila.length;

  // Traz o tabuleiro para o topo da tela ao entrar e a cada novo erro.
  useEffect(() => {
    raizRef.current?.scrollIntoView({ block: 'start' });
  }, [i, fila]);

  const linhas = useMemo(() => {
    if (!erro) return null;
    const { melhor, jogada } = aprofundada;
    return {
      melhor: quadrosDaLinha(erro.fenAntes, melhor ? [erro.melhorUci!, ...melhor.pv] : erro.pvMelhor),
      jogada: quadrosDaLinha(erro.fenAntes, [uciDe(erro), ...(jogada?.pv ?? erro.pvDepois)]),
    };
  }, [erro, aprofundada]);

  // Calcula uma posição com vez do ADVERSÁRIO (depois de um lance do jogador).
  const calcular = useCallback(
    async (fen: string): Promise<{ pv: string[]; avalBrancas?: number }> => {
      if (new Chess(fen).isGameOver()) return { pv: [] };
      const r = await obterMotor().analyze(fen, TEMPO_CALCULO);
      const doAdversario = paraCp(r.cp, r.mate);
      return { pv: r.pv, avalBrancas: fen.split(' ')[1] === 'w' ? doAdversario : -doAdversario };
    },
    [obterMotor],
  );
  const fenDoMelhor = useMemo(
    () => (erro ? lanceUci(erro.fenAntes, erro.melhorUci!)?.fen : undefined),
    [erro],
  );

  // Enquanto o jogador pensa, o motor aprofunda as duas linhas — a análise rápida
  // costuma dar continuações curtas demais para mostrar POR QUE foi erro. A do melhor
  // lance vem primeiro: é a referência para julgar as tentativas. Uma tentativa tem
  // prioridade: ela cancela este cálculo, que recomeça depois.
  useEffect(() => {
    if (!erro || !fenDoMelhor || fase === 'avaliando') return;
    const linha: Linha | null = !aprofundada.melhor ? 'melhor' : !aprofundada.jogada ? 'jogada' : null;
    if (!linha) return;
    let vale = true;
    calcular(linha === 'melhor' ? fenDoMelhor : erro.fenDepois)
      .then((r) => {
        if (vale) setAprofundada((a) => ({ ...a, [linha]: r }));
      })
      .catch(() => {
        /* cancelado ou motor indisponível: ficam as linhas da análise */
      });
    return () => {
      vale = false;
    };
  }, [erro, fenDoMelhor, fase, aprofundada, calcular]);

  // Vai para o erro `n` da fila, com tudo zerado.
  const irParaErro = useCallback((n: number) => {
    pedidoRef.current++;
    setI(n);
    setFase('tentar');
    setTentativa(null);
    setMsg(null);
    setFalhou(false);
    setDica(false);
    setRecuo(0);
    setDemo(null);
    setAprofundada({});
  }, []);

  const anotar = useCallback((nota: Nota) => setNotas((ns) => [...ns, nota]), []);

  const resolver = useCallback(
    (t: Tentativa, txt: string) => {
      setTentativa(t);
      setFase('resolvido');
      setDica(false);
      setMsg({ tipo: 'ok', txt });
      anotar(falhou ? 'depois' : 'primeira');
      registrarPuzzle(true, !falhou);
      miar(falhou ? 1 : 2);
    },
    [falhou, anotar],
  );

  const recusar = useCallback(
    (tipo: 'quase' | 'erro', txt: string) => {
      setTentativa(null);
      setFase('tentar');
      setMsg({ tipo, txt });
      setSync((s) => s + 1); // devolve a peça à posição do erro
      if (!falhou) registrarPuzzle(false, false); // zera a sequência sem errar
      setFalhou(true);
    },
    [falhou],
  );

  const aoMover = useCallback(
    async (orig: Key, dest: Key) => {
      if (!erro?.melhorUci || fase !== 'tentar') return;
      const deAte = `${orig}${dest}`;
      const melhor = erro.melhorUci;
      // Promoção: a mesma peça do melhor lance, se for ele; senão, dama.
      const uci = melhor.slice(0, 4) === deAte
        ? melhor
        : lanceUci(erro.fenAntes, deAte)
          ? deAte
          : deAte + 'q';
      const m = lanceUci(erro.fenAntes, uci);
      if (!m) return;
      const nome = sanParaPtBr(m.san);
      const quadro: Quadro = { fen: m.fen, lance: [m.from, m.to], san: m.san };

      if (uci === uciDe(erro)) {
        setMsg({ tipo: 'quase', txt: `${nome} foi o lance da partida. Ache outro.` });
        setSync((s) => s + 1);
        return;
      }
      if (uci === melhor || m.mate) {
        const aval = m.mate ? (erro.cor === 'white' ? 100000 : -100000) : erro.avalAntesBrancas;
        resolver(
          { quadro, avalBrancas: aval },
          m.mate ? `✓ ${nome} é xeque-mate!` : `✓ Isso! ${nome} é o melhor lance.`,
        );
        return;
      }

      // Outro lance: quem decide se é bom é o motor.
      const meu = ++pedidoRef.current;
      setTentativa({ quadro, avalBrancas: erro.avalAntesBrancas });
      setFase('avaliando');
      setDica(false);
      setMsg(null);
      try {
        let referencia = aprofundada.melhor;
        if (!referencia && fenDoMelhor) {
          // Tentou antes de a referência ficar pronta: calcula-a agora.
          referencia = await calcular(fenDoMelhor);
          if (meu !== pedidoRef.current) return;
          const melhor = referencia;
          setAprofundada((a) => ({ ...a, melhor }));
        }
        const r = await calcular(m.fen);
        if (meu !== pedidoRef.current) return;
        const avalBrancas = r.avalBrancas ?? 0; // sem nota = empate (o mate já foi tratado)
        const julgamento = julgarTentativa(erro, uci, avalBrancas, referencia?.avalBrancas);
        const aval = formatAval(avalBrancas);
        if (julgamento === 'bom' || julgamento === 'melhor') {
          resolver(
            { quadro, avalBrancas },
            `✓ ${nome} também resolve (${aval}). O motor prefere ${erro.melhorPtbr}.`,
          );
        } else if (julgamento === 'fraco') {
          recusar('quase', `${nome} é melhor que o da partida, mas ainda perde terreno (${aval}). Há um mais forte.`);
        } else {
          recusar('erro', `✗ ${nome} também é erro (${aval}). Tente outro.`);
        }
      } catch {
        if (meu !== pedidoRef.current) return;
        // Falha do motor não é erro do jogador: devolve a vez sem penalizar.
        setTentativa(null);
        setFase('tentar');
        setMsg({ tipo: 'quase', txt: `Não consegui conferir ${nome} agora. Tente de novo ou veja o melhor lance.` });
        setSync((s) => s + 1);
      }
    },
    [erro, fase, aprofundada, fenDoMelhor, calcular, resolver, recusar],
  );

  const revelar = useCallback(() => {
    if (!erro) return;
    pedidoRef.current++;
    setTentativa(null);
    setFase('revelado');
    setDica(false);
    setRecuo(0);
    setMsg({ tipo: 'quase', txt: `O melhor era ${erro.melhorPtbr} (seta verde).` });
    anotar('visto');
    registrarPuzzle(false, false);
  }, [erro, anotar]);

  const mostrarLinha = useCallback(
    (linha: Linha) => {
      if (!linhas) return;
      setRecuo(0);
      if (demo?.linha === linha) {
        setDemo(null);
        return;
      }
      setDemo({ linha, quadros: linhas[linha], k: 0, auto: true });
      // No celular o botão fica abaixo do tabuleiro: traz o tabuleiro de volta à vista.
      raizRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
    [linhas, demo],
  );

  // Reproduz a linha escolhida, um lance por vez, e para no último.
  const totalDemo = demo?.quadros.length ?? 0;
  useEffect(() => {
    if (!demo?.auto || demo.k >= totalDemo - 1) return;
    const t = setTimeout(() => setDemo((d) => (d ? { ...d, k: d.k + 1 } : d)), TEMPO_QUADRO);
    return () => clearTimeout(t);
  }, [demo, totalDemo]);

  const resolvidoOuVisto = fase === 'resolvido' || fase === 'revelado';
  const naPosicao = !demo && recuo === 0;

  // O que o tabuleiro mostra: linha em demonstração > lances anteriores > tentativa
  // > a posição do erro.
  const quadro = useMemo<Quadro | null>(() => {
    if (!erro || !linhas) return null;
    if (demo) return demo.quadros[demo.k];
    if (recuo === 0 && tentativa) return tentativa.quadro;
    const p = erro.ply - recuo; // lances já jogados na posição mostrada
    if (p <= 0) return { fen: lances[0].fenAntes };
    const ant = lances[p - 1];
    const uci = uciDe(ant);
    return { fen: ant.fenDepois, lance: [uci.slice(0, 2), uci.slice(2, 4)] };
  }, [erro, linhas, demo, recuo, tentativa, lances]);

  const podeMover = !!erro && naPosicao && fase === 'tentar';
  const dests = useMemo(
    () => (podeMover && erro ? destinosLegais(new Chess(erro.fenAntes)) : new Map<Key, Key[]>()),
    [podeMover, erro],
  );
  const lastMove = useMemo(() => quadro?.lance as [Key, Key] | undefined, [quadro]);
  const shapes = useMemo<DrawShape[]>(() => {
    if (!erro?.melhorUci || !naPosicao || tentativa) return [];
    const seta = (uci: string, brush: string): DrawShape => ({
      orig: uci.slice(0, 2) as Key,
      dest: uci.slice(2, 4) as Key,
      brush,
    });
    const s = [seta(uciDe(erro), 'red')];
    if (dica) s.push({ orig: erro.melhorUci.slice(0, 2) as Key, brush: 'blue' });
    if (fase === 'revelado') s.push(seta(erro.melhorUci, 'green'));
    return s;
  }, [erro, naPosicao, tentativa, dica, fase]);

  if (acabou || !erro || !linhas || !quadro) {
    return (
      <div ref={raizRef}>
        <Conclusao
          notas={notas}
          onRefazer={() => {
            setFila((f) => f.filter((_, k) => notas[k] !== 'primeira'));
            setNotas([]);
            irParaErro(0);
          }}
          onSair={() => onSair(fila.length > 0 ? fila[fila.length - 1].ply + 1 : 0)}
        />
      </div>
    );
  }

  const quem =
    erro.cor === voce ? 'Você jogou' : erro.cor === 'white' ? 'As brancas jogaram' : 'As pretas jogaram';
  const lado = erro.cor === 'white' ? 'as brancas' : 'as pretas';
  const avalBarra = demo
    ? demo.linha === 'melhor'
      ? erro.avalAntesBrancas
      : erro.avalDepoisBrancas
    : (tentativa?.avalBrancas ?? erro.avalAntesBrancas);

  const voltar = () => {
    if (demo) setDemo({ ...demo, k: Math.max(0, demo.k - 1), auto: false });
    else setRecuo((r) => Math.min(erro.ply, r + 1));
  };
  const avancar = () => {
    if (demo) setDemo({ ...demo, k: Math.min(totalDemo - 1, demo.k + 1), auto: false });
    else setRecuo((r) => Math.max(0, r - 1));
  };

  return (
    <div className="rev" ref={raizRef}>
      <div className="rev-esq">
        <div className="rev-topo">
          <span className="rev-cont">
            Erro {i + 1} de {fila.length}
          </span>
          <button className="btn mini" onClick={() => onSair(erro.ply + 1)}>
            ✕ Sair
          </button>
        </div>

        <div className="ana-board-wrap">
          <EvalBarra cpBrancas={avalBarra} orient={erro.cor} />
          <Board
            fen={quadro.fen}
            orientation={erro.cor}
            movableColor={podeMover ? erro.cor : undefined}
            dests={dests}
            lastMove={lastMove}
            check={new Chess(quadro.fen).inCheck()}
            shapes={shapes}
            syncSignal={sync}
            onMove={aoMover}
          />
        </div>

        <div className="rev-nav">
          <button
            className="btn mini"
            onClick={voltar}
            disabled={fase === 'avaliando' || (demo ? demo.k === 0 : recuo >= erro.ply)}
            aria-label="Voltar um lance"
          >
            <Icone nome="anterior" />
          </button>
          <span className="rev-onde">
            {demo
              ? demo.linha === 'melhor'
                ? 'Linha do melhor lance'
                : 'Linha do lance jogado'
              : recuo > 0
                ? `${recuo} ${recuo === 1 ? 'lance' : 'lances'} antes do erro`
                : tentativa
                  ? 'Depois do seu lance'
                  : 'Posição do erro'}
          </span>
          <button
            className="btn mini"
            onClick={avancar}
            disabled={fase === 'avaliando' || (demo ? demo.k >= totalDemo - 1 : recuo === 0)}
            aria-label="Avançar um lance"
          >
            <Icone nome="proximo" />
          </button>
        </div>
      </div>

      <div className="rev-dir">
        <div className={'rev-cartao ' + (msg?.tipo ?? '')}>
          <p>
            {quem}{' '}
            <strong className="rev-ruim">
              {erro.numero}
              {erro.cor === 'black' ? '...' : '.'} {erro.ptbr}
            </strong>{' '}
            — {ROTULO_CLASSE[erro.classe].toLowerCase()}.
          </p>
          <dl className="rev-antes-depois">
            <dt>Antes</dt>
            <dd>
              <b className={'eval-num ' + sinalAval(erro.avalAntesBrancas)}>
                {formatAval(erro.avalAntesBrancas)}
              </b>{' '}
              {situacao(erro.avalAntesBrancas)}
            </dd>
            <dt>Depois</dt>
            <dd>
              <b className={'eval-num ' + sinalAval(erro.avalDepoisBrancas)}>
                {formatAval(erro.avalDepoisBrancas)}
              </b>{' '}
              {situacao(erro.avalDepoisBrancas)}
            </dd>
          </dl>
          <p className="rev-msg" aria-live="polite">
            {fase === 'avaliando'
              ? 'Conferindo o seu lance…'
              : (msg?.txt ?? `Ache um lance melhor para ${lado}.`)}
          </p>
        </div>

        {resolvidoOuVisto ? (
          <>
            <LinhaExplicada
              titulo="Com o melhor lance"
              classe="boa"
              quadros={linhas.melhor}
              ativa={demo?.linha === 'melhor'}
              onVer={() => mostrarLinha('melhor')}
            />
            <LinhaExplicada
              titulo={erro.cor === voce ? 'Com o lance que você jogou' : 'Com o lance da partida'}
              classe="ruim"
              quadros={linhas.jogada}
              ativa={demo?.linha === 'jogada'}
              onVer={() => mostrarLinha('jogada')}
            />
            <button className="btn primary rev-prox" onClick={() => irParaErro(i + 1)}>
              {i + 1 < fila.length ? 'Próximo erro ➜' : 'Concluir'}
            </button>
          </>
        ) : (
          <div className="rev-acoes">
            <button className="btn" onClick={() => setDica(true)} disabled={dica || fase === 'avaliando'}>
              💡 Dica
            </button>
            <button className="btn" onClick={revelar}>
              👁 Ver o melhor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function LinhaExplicada({
  titulo,
  classe,
  quadros,
  ativa,
  onVer,
}: {
  titulo: string;
  classe: 'boa' | 'ruim';
  quadros: Quadro[];
  ativa: boolean;
  onVer: () => void;
}) {
  return (
    <div className={`rev-linha ${classe}${ativa ? ' on' : ''}`}>
      <span className="lbl">{titulo}</span>
      <span className="rev-lances">{textoDaLinha(quadros, sanParaPtBr)}</span>
      <button className="btn mini" onClick={onVer} aria-pressed={ativa}>
        {ativa ? 'Voltar à posição' : '▶ Ver no tabuleiro'}
      </button>
    </div>
  );
}

function Conclusao({
  notas,
  onRefazer,
  onSair,
}: {
  notas: Nota[];
  onRefazer: () => void;
  onSair: () => void;
}) {
  const n = (x: Nota) => notas.filter((k) => k === x).length;
  const pendentes = notas.length - n('primeira');
  return (
    <div className="rev-fim">
      <h2 className="ana-h2">{pendentes === 0 ? 'Tudo de primeira! 🏆' : 'Revisão concluída'}</h2>
      <ul>
        <li>
          <b>{n('primeira')}</b> de primeira
        </li>
        <li>
          <b>{n('depois')}</b> depois de tentar de novo
        </li>
        <li>
          <b>{n('visto')}</b> com a resposta mostrada
        </li>
      </ul>
      <div className="rev-acoes">
        {pendentes > 0 && (
          <button className="btn primary" onClick={onRefazer}>
            Rever {pendentes === 1 ? 'o que faltou' : `os ${pendentes} que faltaram`}
          </button>
        )}
        <button className={'btn' + (pendentes === 0 ? ' primary' : '')} onClick={onSair}>
          Voltar à análise
        </button>
      </div>
    </div>
  );
}
