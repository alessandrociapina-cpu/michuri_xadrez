import { useCallback, useEffect, useState } from 'react';
import { Play } from './features/play/Play';
import { Trainer } from './features/openings/Trainer';
import { Analise, type PgnEnviado } from './features/analysis/Analise';
import { Puzzles } from './features/puzzles/Puzzles';
import { Michuri } from './components/Michuri';
import { Splash } from './components/Splash';
import { Configuracoes } from './components/Configuracoes';
import { Progresso } from './components/Progresso';
import {
  ehRetornoOAuth,
  estaLogado,
  iniciarLogin,
  logout,
  tratarRedirect,
} from './core/lichessAuth';
import { carregarErros, salvarErros, type Puzzle } from './core/puzzles';
import './App.css';

type Aba = 'jogar' | 'aberturas' | 'analise' | 'puzzles';

export function App() {
  const [aba, setAba] = useState<Aba>('jogar');
  // Pula a splash quando estamos voltando do login do Lichess (mostra o resultado).
  const [splash, setSplash] = useState(() => !ehRetornoOAuth());
  // PGN enviado da aba Jogar para a aba Análise.
  const [pgnAnalise, setPgnAnalise] = useState<PgnEnviado | undefined>();

  // Estado de login no Lichess.
  const [lichessLogado, setLichessLogado] = useState(estaLogado());
  const [lichessErro, setLichessErro] = useState<string | undefined>();

  const [cfgAberta, setCfgAberta] = useState(false);
  const [progAberta, setProgAberta] = useState(false);

  // Puzzles gerados a partir dos erros da última partida analisada (guardados no
  // aparelho, para não sumirem ao recarregar).
  const [errosPuzzles, setErrosPuzzles] = useState<Puzzle[]>(carregarErros);
  const [abrirErros, setAbrirErros] = useState(0);

  const receberErros = useCallback((p: Puzzle[]) => {
    if (p.length === 0) return; // partida limpa: mantém os erros anteriores para treino
    setErrosPuzzles(p);
    salvarErros(p);
  }, []);
  const treinarErros = useCallback(
    (p: Puzzle[]) => {
      receberErros(p);
      setAba('puzzles');
      setAbrirErros((n) => n + 1);
    },
    [receberErros],
  );

  // No boot: se a URL for um retorno do OAuth, conclui o login e abre a Análise.
  useEffect(() => {
    let cancel = false;
    void tratarRedirect().then((res) => {
      if (cancel || !res) return;
      setAba('analise');
      if (res.ok) {
        setLichessLogado(true);
        setLichessErro(undefined);
      } else {
        setLichessErro(res.erro);
      }
    });
    return () => {
      cancel = true;
    };
  }, []);

  const entrarLichess = useCallback(() => {
    setLichessErro(undefined);
    void iniciarLogin();
  }, []);

  const sairLichess = useCallback(() => {
    logout();
    setLichessLogado(false);
  }, []);

  const enviarParaAnalise = useCallback((pgn: string) => {
    setPgnAnalise((a) => ({ pgn, n: (a?.n ?? 0) + 1 }));
    setAba('analise');
  }, []);

  return (
    <div className="app-wrap">
      {splash && <Splash onDone={() => setSplash(false)} />}
      <header className="app-top">
        <div className="brand">
          <Michuri className="brand-cat" />
          <div>
            <div className="eyebrow">Xadrez do Michuri</div>
            <h1 className="app-title">
              Jogue & <em>estude</em>
            </h1>
          </div>
        </div>
        <nav className="app-nav" aria-label="Módulos">
          <button
            className={'navbtn' + (aba === 'jogar' ? ' on' : '')}
            onClick={() => setAba('jogar')}
            aria-pressed={aba === 'jogar'}
          >
            Jogar
          </button>
          <button
            className={'navbtn' + (aba === 'aberturas' ? ' on' : '')}
            onClick={() => setAba('aberturas')}
            aria-pressed={aba === 'aberturas'}
          >
            Aberturas
          </button>
          <button
            className={'navbtn' + (aba === 'analise' ? ' on' : '')}
            onClick={() => setAba('analise')}
            aria-pressed={aba === 'analise'}
          >
            Análise
          </button>
          <button
            className={'navbtn' + (aba === 'puzzles' ? ' on' : '')}
            onClick={() => setAba('puzzles')}
            aria-pressed={aba === 'puzzles'}
          >
            Puzzles
          </button>
        </nav>
        <div className="hdr-acoes">
          <button
            className="cfg-btn icone"
            onClick={() => setProgAberta(true)}
            aria-label="Progresso e conquistas"
            title="Progresso e conquistas"
          >
            <span aria-hidden="true">🏆</span>
          </button>
          <button
            className="cfg-btn"
            onClick={() => setCfgAberta(true)}
            aria-label="Abrir configurações"
            title="Configurações: nível, lado, tabuleiro, peças e som"
          >
            <span aria-hidden="true">⚙</span>
            <span className="cfg-btn-tx">Configurações</span>
          </button>
        </div>
      </header>

      {cfgAberta && <Configuracoes onFechar={() => setCfgAberta(false)} />}
      {progAberta && <Progresso onFechar={() => setProgAberta(false)} />}

      <main className="app-main">
        {/* Mantemos as telas montadas para preservar o estado (partida em
            andamento, posição estudada, análise) ao alternar entre os módulos. */}
        <section hidden={aba !== 'jogar'} aria-hidden={aba !== 'jogar'}>
          <Play ativo={aba === 'jogar'} onAnalisar={enviarParaAnalise} />
        </section>
        <section hidden={aba !== 'aberturas'} aria-hidden={aba !== 'aberturas'}>
          <Trainer ativo={aba === 'aberturas'} />
        </section>
        <section hidden={aba !== 'analise'} aria-hidden={aba !== 'analise'}>
          <Analise
            ativo={aba === 'analise'}
            pgnInicial={pgnAnalise}
            lichessLogado={lichessLogado}
            lichessErro={lichessErro}
            onEntrarLichess={entrarLichess}
            onSairLichess={sairLichess}
            onErrosPuzzles={receberErros}
            onTreinarErros={treinarErros}
          />
        </section>
        <section hidden={aba !== 'puzzles'} aria-hidden={aba !== 'puzzles'}>
          <Puzzles ativo={aba === 'puzzles'} errosPuzzles={errosPuzzles} abrirErros={abrirErros} />
        </section>
      </main>
    </div>
  );
}
