import { describe, expect, it } from 'vitest';
import { Chess } from '../core/chess';
import { sanParaPtBr } from '../core/notation';
import { PARTIDAS_FAMOSAS } from './analysis/famousGames';
import { OPENINGS } from './openings/data';

describe('partidas famosas', () => {
  for (const g of PARTIDAS_FAMOSAS) {
    it(`${g.titulo}: lances legais e notas no lance certo`, () => {
      const c = new Chess();
      g.sans.forEach((s) => c.move(s));
      expect(c.isCheckmate()).toBe(true);
      for (const [k, nota] of Object.entries(g.notas)) {
        const i = Number(k);
        expect(g.sans[i], `nota ${i} fora da partida`).toBeDefined();
        const real = `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}${sanParaPtBr(g.sans[i])}`;
        // A nota começa pelo lance que comenta; a do 1º lance pode ser só texto.
        const citado = nota.match(/^(\d+\.(?:\.\.)?[^\s:!?]+)/)?.[1];
        if (i > 0 || citado) expect(citado, `nota ${i}`).toBe(real);
      }
    });
  }
});

describe('aberturas', () => {
  for (const o of OPENINGS) {
    it(`${o.name}: lances legais e todos comentados`, () => {
      const c = new Chess();
      for (const p of o.plies) {
        c.move(p.san);
        expect(p.note.trim()).not.toBe('');
      }
    });
  }
});
