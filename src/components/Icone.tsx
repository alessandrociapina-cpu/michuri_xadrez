// Ícones dos controles de partida. Desenhados em SVG porque os caracteres ▶ e ⏮ mudam
// de aparência de um aparelho para outro — e "avançar um lance" (seta fina) precisa
// ser bem diferente de "assistir" (triângulo cheio).

const TRACOS = {
  inicio: 'M18 5l-7 7 7 7M7 5v14',
  anterior: 'M15 5l-7 7 7 7',
  proximo: 'M9 5l7 7-7 7',
  fim: 'M6 5l7 7-7 7M17 5v14',
  girar: 'M8 20V4M4.5 7.5L8 4l3.5 3.5M16 4v16M12.5 16.5L16 20l3.5-3.5',
} as const;

const CHEIOS = {
  assistir: 'M7 4.5v15l12.5-7.5z',
  pausar: 'M6.5 5h4v14h-4zM13.5 5h4v14h-4z',
} as const;

export type NomeIcone = keyof typeof TRACOS | keyof typeof CHEIOS;

export function Icone({ nome }: { nome: NomeIcone }) {
  const cheio = nome in CHEIOS;
  return (
    <svg className="icone" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      {cheio ? (
        <path d={CHEIOS[nome as keyof typeof CHEIOS]} fill="currentColor" />
      ) : (
        <path
          d={TRACOS[nome as keyof typeof TRACOS]}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
