import { describe, it, expect } from 'vitest';
import { revAnnualStats, revOverallStats, sortRevMonths, nextRevRankSort, REV_RANK_DEFAULT_SORT } from '../revenusStats';
import { revYearView, isFutureRevMonth } from '../utils';
import { entry } from './helpers';

// Deux années de revenus (données synthétiques) ; « aujourd'hui » = 15 septembre 2026.
const TODAY = '2026-09-15';
const NOW = new Date(`${TODAY}T12:00:00`);
const table = {
  'JANVIER 25': [
    entry({ date: '2025-01-10', client: 'Jean Dupont', cat: 'A', cashed: 6000, contracted: 6000 }),
    entry({ date: '2025-01-20', client: 'Zed', cat: 'B', cashed: 1000, contracted: 2000 }),
  ],
  'MARS 25': [entry({ date: '2025-03-05', client: 'Zed', cat: 'B', cashed: 2000, contracted: 2000 })],
  'SEPTEMBRE 25': [
    entry({ date: '2025-09-03', client: 'Jean Dupont', cat: 'A', cashed: 3000, contracted: 3000 }),
    entry({ date: '2025-09-28', client: 'Zed', cat: 'B', cashed: 500, contracted: 500 }), // après le 15/09
  ],
  'DÉCEMBRE 25': [entry({ date: '2025-12-11', client: 'Noël', cat: 'A', cashed: 4000, contracted: 4000 })],
  JANVIER: [entry({ date: '2026-01-08', client: 'JEAN DUPONT', cat: 'A', cashed: 9000, contracted: 9000 })],
  MARS: [
    entry({ date: '2026-03-12', client: 'Zed', cat: 'B', cashed: 1500, contracted: 1500 }),
    entry({ date: '2026-03-20', client: 'Zed', cat: 'B', cashed: 700, contracted: 700, status: 'pending' }),
  ],
  SEPTEMBRE: [
    entry({ date: '2026-09-02', client: 'Zed', cat: 'B', cashed: 2500, contracted: 2500 }),
    entry({ date: '2026-09-25', client: 'Zed', cat: 'B', cashed: 800, contracted: 800 }), // daté après aujourd'hui
  ],
  OCTOBRE: [entry({ date: '2026-10-05', client: 'Zed', cat: 'B', cashed: 5000, contracted: 5000, status: 'preview' })],
  'JANVIER 27': [entry({ date: '2027-01-05', client: 'Zed', cat: 'B', cashed: 5000, status: 'preview' })],
};
const objOf = (y: number) => (y === 2025 ? 5000 : 8000);
const O = revOverallStats(table, objOf, TODAY);
const year = (y: number) => O.years.find(r => r.year === y)!;

describe('récap toutes années des revenus', () => {
  it('ne liste que les années qui ont des revenus, jusqu’à l’année en cours', () => {
    expect(O.yearList).toEqual([2025, 2026]);
    expect(O.cmp).toEqual([2025, 2026]);
    expect(year(2026).current).toBe(true);
    expect(year(2025).current).toBe(false);
  });

  it('chaque année a exactement les chiffres de sa vue « Année »', () => {
    [2025, 2026].forEach(y => {
      const A = revAnnualStats(revYearView(table, y), n => isFutureRevMonth(n, y, NOW), objOf(y), TODAY);
      expect(year(y).cashed).toBe(A.yearCashed);
      expect(year(y).contracted).toBe(A.yearContracted);
      expect(year(y).yearObj).toBe(A.yearObj);
      expect(year(y).avg).toBe(A.avg);
    });
    expect(year(2025).cashed).toBe(16500);
    expect(year(2025).yearObj).toBe(60000);
    // 2026 : ni l'entrée en attente, ni celle datée après aujourd'hui, ni octobre (pas commencé)
    expect(year(2026).cashed).toBe(9000 + 1500 + 2500);
    expect(year(2026).yearObj).toBe(96000);
  });

  it('objectif atteint, meilleur mois, nombre d’encaissements et de clients par année', () => {
    expect(year(2025).monthsHit).toBe(1);                       // janvier (7 000 ≥ 5 000)
    expect(year(2025).best).toEqual({ name: 'JANVIER', cashed: 7000 });
    expect(year(2025).count).toBe(6);
    expect(year(2025).clients).toBe(3);
    expect(year(2026).monthsHit).toBe(1);                       // janvier (9 000 ≥ 8 000)
    expect(year(2026).count).toBe(3);
  });

  it('année en cours comparée à l’an dernier À LA MÊME DATE, année terminée à l’année entière', () => {
    // 2025 jusqu'au 15 septembre : janvier 7 000 + mars 2 000 + 3 000 (le 28/09 est après)
    expect(year(2026).prev).toBe(12000);
    expect(year(2026).vsPrev).toBe(13000 - 12000);
    expect(year(2026).vsPrevPct).toBeCloseTo(100 / 12, 6);
    expect(year(2025).prev).toBeNull();                         // pas de 2024
    expect(year(2025).vsPrev).toBeNull();
    // Une fois 2026 terminée, elle est comparée à 2025 ENTIÈRE
    const later = revOverallStats(table, objOf, '2027-02-01');
    expect(later.years.find(r => r.year === 2026)!.prev).toBe(16500);
    expect(later.yearList).toEqual([2025, 2026, 2027]);       // 2027 a commencé
    expect(later.years.find(r => r.year === 2027)!.cashed).toBe(0); // sa seule entrée est une prévision
  });

  it('tableau mois par mois : écart sur les mois complets seulement', () => {
    const row = (n: string) => O.matrix.find(m => m.name === n)!;
    expect(row('JANVIER').cells[2025].cashed).toBe(7000);
    expect(row('JANVIER').cells[2026].cashed).toBe(9000);
    expect(row('JANVIER').delta).toBe(2000);
    expect(row('MARS').delta).toBe(1500 - 2000);
    expect(row('SEPTEMBRE').cells[2026].partial).toBe(true);
    expect(row('SEPTEMBRE').delta).toBeNull();                  // mois en cours
    expect(row('OCTOBRE').cells[2026].future).toBe(true);
    expect(row('OCTOBRE').delta).toBeNull();
    expect(row('DÉCEMBRE').delta).toBeNull();                   // pas de décembre 2026
    expect(row('FÉVRIER').cells[2025].hasData).toBe(false);
  });

  it('cumul : s’arrête au mois en cours pour l’année en cours', () => {
    expect(O.cumul[0]).toMatchObject({ name: 'JAN', '2025': 7000, '2026': 9000 });
    expect(O.cumul[2]).toMatchObject({ '2025': 9000, '2026': 10500 });
    expect(O.cumul[8]).toMatchObject({ '2025': 12500, '2026': 13000 });
    expect(O.cumul[9]['2026']).toBeNull();                      // octobre 2026 pas commencé
    expect(O.cumul[11]['2025']).toBe(16500);
    expect(O.bars[9]['2026']).toBeNull();
    expect(O.bars[1]['2025']).toBe(0);
  });

  it('totaux, catégories et clients se réconcilient', () => {
    expect(O.total.cashed).toBe(16500 + 13000);
    expect(O.total.activeMonths).toBe(4 + 3);
    expect(O.total.avg).toBeCloseTo(29500 / 7, 6);
    expect(O.total.best).toEqual({ name: 'JANVIER', year: 2026, cashed: 9000 });
    expect(O.total.since).toEqual({ name: 'JANVIER', year: 2025 });
    expect(O.sources.reduce((s, c) => s + c.total, 0)).toBe(O.total.cashed);
    expect(O.clients.reduce((s, c) => s + c.total, 0)).toBe(O.total.cashed);
    expect(O.clients.reduce((s, c) => s + c.count, 0)).toBe(O.total.count);
    expect(O.sources[0]).toMatchObject({ cat: 'A', total: 22000, byYear: { 2025: 13000, 2026: 9000 } });
  });

  it('un même client écrit avec une autre casse d’une année à l’autre n’en fait qu’un', () => {
    const jean = O.clients.filter(c => c.client.toLowerCase() === 'jean dupont');
    expect(jean).toHaveLength(1);
    expect(jean[0]).toMatchObject({
      client: 'JEAN DUPONT',                                    // sa dernière écriture
      total: 18000, count: 3, byYear: { 2025: 9000, 2026: 9000 },
      firstDate: '2025-01-10', lastDate: '2026-01-08', topCat: 'A',
    });
    expect(O.total.clients).toBe(3);
  });

  it('classement des mois : une ligne par mois commencé ayant des revenus, toutes années', () => {
    const ids = O.monthRows.map(r => r.id);
    expect(ids).toEqual(['2025-01', '2025-03', '2025-09', '2025-12', '2026-01', '2026-03', '2026-09']);
    expect(O.monthRows.reduce((s, r) => s + r.cashed, 0)).toBe(O.total.cashed);
    const row = (id: string) => O.monthRows.find(r => r.id === id)!;
    // Chaque mois est comparé à l'objectif de SON année (5 000 en 2025, 8 000 en 2026)
    expect(row('2025-01')).toMatchObject({ label: 'Janvier 2025', name: 'JANVIER', year: 2025, cashed: 7000, delta: 2000, pct: 140 });
    expect(row('2026-01')).toMatchObject({ label: 'Janvier 2026', cashed: 9000, delta: 1000, pct: 112.5 });
    expect(row('2025-12').label).toBe('Décembre 2025');
    // Écart avec le même mois de l'année d'avant — mêmes valeurs que le tableau par année
    expect(row('2026-01')).toMatchObject({ prev: 7000, vsPrev: 2000 });
    expect(row('2026-03')).toMatchObject({ prev: 2000, vsPrev: -500 });
    expect(row('2026-03').vsPrev).toBe(O.matrix.find(m => m.name === 'MARS')!.delta);
    expect(row('2025-01')).toMatchObject({ prev: null, vsPrev: null });   // pas de 2024
    // Mois en cours : pas d'écart (15 jours face à un mois entier)
    expect(row('2026-09')).toMatchObject({ partial: true, cashed: 2500, prev: 3500, vsPrev: null });
  });

  it('classement : par défaut les meilleurs mois en haut, puis au choix', () => {
    const ids = (key: Parameters<typeof nextRevRankSort>[1], dir: 'asc' | 'desc') =>
      sortRevMonths(O.monthRows, { key, dir }).map(r => r.id);
    const best = sortRevMonths(O.monthRows, REV_RANK_DEFAULT_SORT);
    expect(best.map(r => r.id)).toEqual(['2026-01', '2025-01', '2025-12', '2025-09', '2026-09', '2025-03', '2026-03']);
    expect(best[0]).toMatchObject({ name: O.total.best!.name, year: O.total.best!.year, cashed: O.total.best!.cashed });
    expect(ids('cashed', 'asc')[0]).toBe('2026-03');
    expect(ids('month', 'desc')).toEqual(['2026-09', '2026-03', '2026-01', '2025-12', '2025-09', '2025-03', '2025-01']);
    // Écart en € et % : chacun face à l'objectif de l'année du mois
    expect(ids('delta', 'desc')).toEqual(['2025-01', '2026-01', '2025-12', '2025-09', '2025-03', '2026-09', '2026-03']);
    expect(ids('pct', 'desc')).toEqual(['2025-01', '2026-01', '2025-12', '2025-09', '2025-03', '2026-09', '2026-03']);
    // Sans point de comparaison : en bas dans les deux sens, du plus récent au plus ancien
    expect(ids('vsPrev', 'desc')).toEqual(['2026-01', '2026-03', '2026-09', '2025-12', '2025-09', '2025-03', '2025-01']);
    expect(ids('vsPrev', 'asc')).toEqual(['2026-03', '2026-01', '2026-09', '2025-12', '2025-09', '2025-03', '2025-01']);
    expect(O.monthRows.map(r => r.id)[0]).toBe('2025-01');      // liste d'origine intacte
  });

  it('classement : même colonne → sens inversé, autre colonne → du plus grand au plus petit', () => {
    expect(nextRevRankSort({ key: 'cashed', dir: 'desc' }, 'cashed')).toEqual({ key: 'cashed', dir: 'asc' });
    expect(nextRevRankSort({ key: 'cashed', dir: 'asc' }, 'pct')).toEqual({ key: 'pct', dir: 'desc' });
  });

  it('table vide : rien à afficher, pas d’erreur', () => {
    const E = revOverallStats({}, objOf, TODAY);
    expect(E.years).toEqual([]);
    expect(E.total.cashed).toBe(0);
    expect(E.total.best).toBeNull();
    expect(E.cmp).toEqual([null, null]);
    expect(E.monthRows).toEqual([]);
    expect(revOverallStats(undefined, objOf, TODAY).clients).toEqual([]);
  });
});
