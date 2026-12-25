import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Chess } from './chess';
import { analisarPartida, classificarLance, type Relatorio } from './analysis';
import type { Engine } from './engine';
import { gerarPgn, lerPgn, pgnPtParaEn } from './pgn';
import { carregarErros, gerarPuzzlesDeErros, salvarErros } from './puzzles';
import { carregarPartida, desfazerLance, lancesDoJogador, salvarPartida } from './partida';

// localStorage mínimo (os testes rodam em Node).
beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
});

function jogar(...sans: string[]): Chess {
  const c = new Chess();
  sans.forEach((s) => c.move(s));
  return c;
}

/** Motor de mentira: devolve as avaliações dadas, na ordem. */
function motor(evs: { cp?: number; mate?: number; best?: string }[]): Engine {
  let i = 0;
  return {
    pronto: Promise.resolve(),
    analyze: async () => ({ best: 'g1f3', ...evs[i++] }),
  } as unknown as Engine;
}

describe('classificação dos lances', () => {
  const classeDo1o = async (antes: object, depois: object) => {
    const r = await analisarPartida(['h4', 'h5'], motor([antes, depois, {}]), 1);
    return r!.lances[0].classe;
  };
  it('mate mais lento não é erro', async () => {
    expect(await classeDo1o({ mate: 3 }, { mate: -5 })).toBe('ok');
  });
  it('trocar um mate por uma posição ainda ganha não é erro', async () => {
    expect(await classeDo1o({ mate: 5 }, { cp: -1200 })).toBe('ok');
    expect(await classeDo1o({ cp: 1200 }, { cp: -1000 })).toBe('ok');
  });
  it('quem já ia levar mate não "erra" por levá-lo antes', async () => {
    expect(await classeDo1o({ mate: -5 }, { mate: 3 })).toBe('ok');
  });
  it('perder a vantagem de verdade continua sendo erro', async () => {
    expect(await classeDo1o({ mate: 2 }, { cp: 0 })).toBe('errograve');
    expect(await classeDo1o({ cp: 0 }, { cp: 500 })).toBe('errograve');
    expect(await classeDo1o({ cp: 0 }, { cp: 200 })).toBe('erro');
    expect(await classeDo1o({ cp: 0 }, { cp: 120 })).toBe('impreciso');
  });
  it('lances quase perfeitos não mudam', () => {
    expect(classificarLance(0, 0)).toBe('melhor');
    expect(classificarLance(30, 3)).toBe('bom');
  });
});

describe('PGN', () => {
  it('importa o exemplo em português mostrado no próprio app', () => {
    expect(lerPgn('1. e4 e5 2. Cf3 Cc6').sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });
  it('continua lendo inglês, com cabeçalhos e comentários', () => {
    const r = lerPgn('[White "Carlos D4"]\n\n1. e4 {boa Cf3} e5 2. Nf3 Nc6 3. Bb5 *');
    expect(r.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(r.cabecalhos.White).toBe('Carlos D4');
  });
  it('lê rei (R), torre (T), dama (D) e promoção em português', () => {
    const en = ['e4', 'd5', 'exd5', 'Qxd5', 'Ke2', 'Qe4#'];
    expect(lerPgn('1. e4 d5 2. exd5 Dxd5 3. Re2 De4+').sans).toEqual(en);
    // Só rei e bispo: nenhuma letra "denuncia" o português.
    expect(lerPgn('1. e4 e5 2. Re2 Re7').sans).toEqual(['e4', 'e5', 'Ke2', 'Ke7']);
    expect(pgnPtParaEn('Tfe1 C5xd4 T1xd2 e8=D gxh8=C')).toBe('Rfe1 N5xd4 R1xd2 e8=Q gxh8=N');
  });
  it('não mexe em cabeçalhos nem comentários ao traduzir', () => {
    expect(pgnPtParaEn('[Event "Cf3"]\n1. Cf3 {Cf3!}')).toBe('[Event "Cf3"]\n1. Nf3 {Cf3!}');
  });
  it('ida e volta preserva lances e quem é o usuário', () => {
    const r = lerPgn(gerarPgn(['e4', 'e5'], { White: 'Michuri', Black: 'Você' }));
    expect(r.sans).toEqual(['e4', 'e5']);
    expect(r.cabecalhos.Black).toBe('Você');
  });
  it('recusa texto que não é PGN', () => {
    expect(() => lerPgn('1. e4 e5 2. Cz9')).toThrow(/PGN inválido/);
  });
});

describe('puzzles dos erros', () => {
  // 1.e4 (erro grave das brancas) e5 (erro grave das pretas).
  const relatorio = async (): Promise<Relatorio> =>
    (await analisarPartida(
      ['a3', 'a6'],
      motor([
        { cp: 0, best: 'e2e4' },
        { cp: 600, best: 'e7e5' },
        { cp: 600, best: 'e2e4' },
      ]),
      1,
    ))!;
  it('separa os erros por lado e só diz "você" para o usuário', async () => {
    const r = await relatorio();
    expect(gerarPuzzlesDeErros(r, 'ambos').map((p) => p.orientacao)).toEqual(['white', 'black']);
    const meus = gerarPuzzlesDeErros(r, 'black', 'black');
    expect(meus).toHaveLength(1);
    expect(meus[0].contexto).toContain('você jogou a6');
    expect(gerarPuzzlesDeErros(r, 'white', 'black')[0].contexto).toContain('as brancas jogaram a3');
  });
  it('sobrevivem a recarregar e ignoram dados corrompidos', async () => {
    const p = gerarPuzzlesDeErros(await relatorio());
    salvarErros(p);
    expect(carregarErros()).toEqual(p);
    localStorage.setItem('michuri_erros', '[{"fonte":"erro","fen":"x","solucao":["e2e4"]},null]');
    expect(carregarErros()).toEqual([]);
    localStorage.setItem('michuri_erros', '{quebrado');
    expect(carregarErros()).toEqual([]);
  });
});

describe('partida em andamento', () => {
  it('desfaz a resposta do motor e o lance do jogador', () => {
    const c = jogar('e4', 'e5', 'Nf3', 'Nc6');
    expect(desfazerLance(c, 'white')).toBe(2);
    expect(c.history()).toEqual(['e4', 'e5']);
  });
  it('depois de o jogador dar mate, desfaz só o lance dele', () => {
    const c = jogar('e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#');
    expect(desfazerLance(c, 'white')).toBe(1);
    expect(c.turn()).toBe('w');
  });
  it('de pretas, não desfaz a abertura do motor', () => {
    const c = jogar('e4');
    expect(desfazerLance(c, 'black')).toBe(0);
    expect(c.history()).toEqual(['e4']);
    expect(lancesDoJogador(1, 'black')).toBe(0);
    expect(lancesDoJogador(1, 'white')).toBe(1);
  });
  it('é guardada e retomada com o lado certo', () => {
    salvarPartida({ sans: ['e4', 'c5'], lado: 'black', registrada: false });
    const p = carregarPartida()!;
    expect(p.lado).toBe('black');
    expect(p.chess.history()).toEqual(['e4', 'c5']);
  });
  it('ignora partida guardada inválida ou vazia', () => {
    salvarPartida({ sans: ['e4', 'Ke7xx'], lado: 'white', registrada: false });
    expect(carregarPartida()).toBeNull();
    salvarPartida({ sans: [], lado: 'white', registrada: false });
    expect(carregarPartida()).toBeNull();
  });
});
