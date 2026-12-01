import { describe, it, expect } from 'vitest';
import { buildMonthRecap, sortRecap, nextRecapSort, recapTotals, RECAP_DEFAULT_SORT } from '../monthRecap';
import { detectYears } from '../utils';
import { POSTES, mkMonth, entry } from './helpers';

const spent = (eur: number) => [{ aed: eur * 4, eur }, { aed: 0, eur: null }, { aed: 0, eur: null }];
const months = [
  mkMonth('AOÛT', { actual: spent(1000) }),          // dépenses seules : pas de taux d'épargne
  mkMonth('SEPTEMBRE', { actual: spent(2000) }),
  mkMonth('OCTOBRE 26', { actual: spent(2500) }),
  mkMonth('NOVEMBRE 26', { actual: spent(500) }),
  mkMonth('DÉCEMBRE'),                                // budget seul, aucun réel : écarté
];
detectYears(months);
const rev = {
  SEPTEMBRE: [entry({ cashed: 4000, rate: 4 })],
  OCTOBRE: [entry({ cashed: 6000, rate: 4 })],
  NOVEMBRE: [entry({ cashed: 1000, rate: 4 })],
};
const rows = buildMonthRecap(months, POSTES, rev, 'EUR', 4);
const ids = (list: typeof rows) => list.map(r => r.id);

describe('buildMonthRecap — une ligne par mois avec du réel', () => {
  it('dépenses, revenus, delta et taux d’épargne en EUR', () => {
    expect(ids(rows)).toEqual(['AOÛT', 'SEPTEMBRE', 'OCTOBRE 26', 'NOVEMBRE 26']);
    expect(rows[1]).toMatchObject({ label: 'Septembre 2026', order: 1, depenses: 2000, revenus: 4000, delta: 2000, rate: 0.5 });
    expect(rows[2].delta).toBe(3500);
  });

  it('un mois sans revenu : delta négatif, taux d’épargne absent', () => {
    expect(rows[0]).toMatchObject({ depenses: 1000, revenus: 0, delta: -1000, rate: null });
  });

  it('en devise locale : dépenses au taux du mois, revenus en devise locale', () => {
    const aed = buildMonthRecap(months, POSTES, rev, 'AED', 4);
    expect(aed[1]).toMatchObject({ depenses: 8000, revenus: 16000, delta: 8000, rate: 0.5 });
  });

  it('liste vide ou absente', () => {
    expect(buildMonthRecap([], POSTES, rev, 'EUR', 4)).toEqual([]);
    expect(buildMonthRecap(undefined as never, POSTES, rev, 'EUR', 4)).toEqual([]);
  });
});

describe('sortRecap — classement par indicateur', () => {
  it('par défaut : chronologique, le plus récent en haut', () => {
    expect(ids(sortRecap(rows, RECAP_DEFAULT_SORT))).toEqual(['NOVEMBRE 26', 'OCTOBRE 26', 'SEPTEMBRE', 'AOÛT']);
    expect(ids(sortRecap(rows, { key: 'month', dir: 'asc' }))).toEqual(['AOÛT', 'SEPTEMBRE', 'OCTOBRE 26', 'NOVEMBRE 26']);
  });

  it('par delta, décroissant puis croissant', () => {
    expect(ids(sortRecap(rows, { key: 'delta', dir: 'desc' }))).toEqual(['OCTOBRE 26', 'SEPTEMBRE', 'NOVEMBRE 26', 'AOÛT']);
    expect(ids(sortRecap(rows, { key: 'delta', dir: 'asc' }))).toEqual(['AOÛT', 'NOVEMBRE 26', 'SEPTEMBRE', 'OCTOBRE 26']);
  });

  it('par dépenses et par revenus', () => {
    expect(ids(sortRecap(rows, { key: 'depenses', dir: 'desc' }))).toEqual(['OCTOBRE 26', 'SEPTEMBRE', 'AOÛT', 'NOVEMBRE 26']);
    expect(ids(sortRecap(rows, { key: 'revenus', dir: 'asc' }))).toEqual(['AOÛT', 'NOVEMBRE 26', 'SEPTEMBRE', 'OCTOBRE 26']);
  });

  it('taux d’épargne : le mois sans taux reste en bas dans les deux sens ; égalité → plus récent d’abord', () => {
    expect(ids(sortRecap(rows, { key: 'rate', dir: 'desc' }))).toEqual(['OCTOBRE 26', 'NOVEMBRE 26', 'SEPTEMBRE', 'AOÛT']);
    expect(ids(sortRecap(rows, { key: 'rate', dir: 'asc' }))).toEqual(['NOVEMBRE 26', 'SEPTEMBRE', 'OCTOBRE 26', 'AOÛT']);
  });

  it('ne modifie pas la liste d’origine', () => {
    sortRecap(rows, { key: 'delta', dir: 'asc' });
    expect(ids(rows)).toEqual(['AOÛT', 'SEPTEMBRE', 'OCTOBRE 26', 'NOVEMBRE 26']);
  });
});

describe('nextRecapSort — clic sur une colonne', () => {
  it('même colonne : sens inversé ; autre colonne : décroissant', () => {
    expect(nextRecapSort({ key: 'delta', dir: 'desc' }, 'delta')).toEqual({ key: 'delta', dir: 'asc' });
    expect(nextRecapSort({ key: 'delta', dir: 'asc' }, 'delta')).toEqual({ key: 'delta', dir: 'desc' });
    expect(nextRecapSort({ key: 'delta', dir: 'asc' }, 'revenus')).toEqual({ key: 'revenus', dir: 'desc' });
  });
});

describe('recapTotals', () => {
  it('sommes et taux d’épargne de l’ensemble', () => {
    const t = recapTotals(rows);
    expect(t).toMatchObject({ count: 4, depenses: 6000, revenus: 11000, delta: 5000 });
    expect(t.rate).toBeCloseTo(5000 / 11000, 10);
    expect(recapTotals([])).toEqual({ count: 0, depenses: 0, revenus: 0, delta: 0, rate: null });
  });
});
