import { NIVEIS } from '../../core/engine';
import { useHistorico, type PartidaJogada, type Resultado } from '../../core/historico';
import '../../components/Configuracoes.css';
import './Historico.css';

// Lista das partidas já jogadas. Tocar numa delas abre a partida na aba Análise.

const ROTULO: Record<Resultado, string> = {
  vitoria: 'Vitória',
  derrota: 'Derrota',
  empate: 'Empate',
  interrompida: 'Não terminada',
};

const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function Historico({
  onAbrir,
  onFechar,
}: {
  onAbrir: (p: PartidaJogada) => void;
  onFechar: () => void;
}) {
  const partidas = useHistorico();
  const n = (r: Resultado) => partidas.filter((p) => p.resultado === r).length;

  return (
    <div className="cfg-overlay" role="dialog" aria-modal="true" aria-label="Minhas partidas">
      <div className="cfg-modal">
        <header className="cfg-head">
          <h2>Minhas partidas</h2>
          <button className="cfg-x" onClick={onFechar} aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="cfg-corpo hist-corpo">
          {partidas.length === 0 ? (
            <p className="hist-vazio">
              As partidas que você jogar a partir de agora ficam guardadas aqui, neste aparelho,
              para rever e analisar quando quiser.
            </p>
          ) : (
            <>
              <p className="hist-placar">
                {conta(n('vitoria'), 'vitória', 'vitórias')} · {conta(n('derrota'), 'derrota', 'derrotas')}{' '}
                · {conta(n('empate'), 'empate', 'empates')}
              </p>
              <p className="cfg-hint hist-dica">Toque numa partida para abri-la na Análise.</p>
              <ul className="hist-lista">
                {partidas.map((p) => (
                  <li key={p.id}>
                    <button className={'hist-item r-' + p.resultado} onClick={() => onAbrir(p)}>
                      <span className="hist-res">{ROTULO[p.resultado]}</span>
                      <span className="hist-quando">
                        {new Date(p.quando).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="hist-det">
                        {NIVEIS[p.nivel]?.rotulo ?? p.nivel} · de{' '}
                        {p.lado === 'white' ? 'brancas' : 'pretas'} ·{' '}
                        {conta(Math.ceil(p.sans.length / 2), 'lance', 'lances')}
                        {p.precisao !== undefined && <> · precisão {Math.round(p.precisao)}%</>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
