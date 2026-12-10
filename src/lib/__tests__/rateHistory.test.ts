import { describe, it, expect } from 'vitest';
import { rateHistory, rateOn } from '../rateHistory';
import { mkMonth, tx, entry, extra } from './helpers';

// Données synthétiques : le taux du jour est porté par les opérations saisies ce jour-là.
const months = [
  mkMonth('MARS', {
    rate: 4.5, // taux du mois : volontairement faux, il ne doit jamais servir
    actual: [
      { aed: 0, eur: 0, txns: [tx(100, { date: '2026-03-18', rate: 4.2 }), tx(50, { date: '2026-03-18', rate: 4.2 })] },
      { aed: 0, eur: null },
      { aed: 0, eur: null },
    ],
    extraActual: [extra('RESTO', 80, 20, [tx(80, { date: '2026-03-20', rate: 4.24 })])],
  }),
  mkMonth('MAI', {
    actual: [
      {
        aed: 0, eur: 0, txns: [
          tx(10, { date: '2026-05-15', rate: 4.3 }),
          tx(20, { date: '2026-05-15', rate: 4.3 }),
          tx(30, { date: '2026-05-15', rate: 4.05 }), // saisie en retard : taux d'un autre jour
          tx(40, { date: '2026-05-16', rate: 4.28 }),
          tx(40, { date: '2026-05-16', rate: 4.32 }),
          tx(5, { date: '2026-05-17', rate: 0 }),     // sans taux : ignorée
          tx(5, { date: undefined, rate: 4.9 }),      // sans date : ignorée
        ],
      },
      { aed: 0, eur: null },
      { aed: 0, eur: null },
    ],
  }),
];
const revenus = {
  MAI: [
    entry({ date: '2026-05-22', rate: 4.29 }),
    entry({ date: '2026-05-23', rate: 4.6, status: 'preview' }), // pas encaissé : pas un taux constaté
    entry({ date: '2026-05-24', rate: 0 }),                       // revenu d'avant Dubaï : pas de taux
  ],
};
const H = rateHistory(months, revenus);
const rate = (d: string) => H.find(h => h.date === d)?.rate;

describe('rateHistory — taux du jour relevé sur les opérations', () => {
  it('un taux par jour ayant une opération datée, dans l’ordre des dates', () => {
    expect(H.map(h => h.date)).toEqual(['2026-03-18', '2026-03-20', '2026-05-15', '2026-05-16', '2026-05-22']);
  });

  it('transactions des postes réguliers et ponctuels, revenus confirmés', () => {
    expect(rate('2026-03-18')).toBe(4.2);
    expect(rate('2026-03-20')).toBe(4.24);   // poste ponctuel
    expect(rate('2026-05-22')).toBe(4.29);   // revenu confirmé
    expect(rate('2026-05-23')).toBeUndefined();
    expect(rate('2026-05-24')).toBeUndefined();
    expect(rate('2026-05-17')).toBeUndefined();
  });

  it('médiane du jour : une saisie en retard ne fausse pas le taux', () => {
    expect(rate('2026-05-15')).toBe(4.3);
    expect(rate('2026-05-16')).toBeCloseTo(4.3, 10); // deux valeurs → leur milieu
  });

  it('le taux du mois ne sert jamais', () => {
    expect(H.some(h => h.rate === 4.5)).toBe(false);
  });

  it('rien à lire : liste vide', () => {
    expect(rateHistory(undefined, undefined)).toEqual([]);
    expect(rateHistory([mkMonth('JUIN')], {})).toEqual([]);
  });
});

describe('rateOn — taux à une date', () => {
  it('le jour même s’il a une opération', () => {
    expect(rateOn(H, '2026-05-15')).toEqual({ date: '2026-05-15', rate: 4.3 });
  });

  it('sinon le jour connu le plus proche ; à égalité, le plus ancien', () => {
    expect(rateOn(H, '2026-03-17')!.date).toBe('2026-03-18');
    expect(rateOn(H, '2026-05-20')!.date).toBe('2026-05-22');
    expect(rateOn(H, '2026-03-19')).toEqual({ date: '2026-03-18', rate: 4.2 }); // 18 et 20 à un jour
    expect(rateOn(H, '2026-05-30')!.date).toBe('2026-05-22');                   // après le dernier
    expect(rateOn(H, '2026-03-10')!.date).toBe('2026-03-18');                   // avant le premier
  });

  it('aucun taux à moins de 10 jours : rien, plutôt qu’un taux d’une autre époque', () => {
    expect(rateOn(H, '2026-03-30')!.date).toBe('2026-03-20'); // 10 jours : encore accepté
    expect(rateOn(H, '2026-03-31')).toBeNull();
    expect(rateOn(H, '2026-04-15')).toBeNull();
    expect(rateOn(H, '2026-06-02')).toBeNull();
    expect(rateOn(H, '2026-03-07')).toBeNull();
  });

  it('date invalide ou historique vide', () => {
    expect(rateOn(H, '')).toBeNull();
    expect(rateOn(H, '15/05/2026')).toBeNull();
    expect(rateOn([], '2026-05-15')).toBeNull();
  });
});
