import { MOIS_LIST, REV_YEAR_COLORS } from './constants';
import { RevenuEntry } from './types';
import { isFutureRevMonth, revKeyPeriod, revYearView } from './revenus';
import { shortMonth } from './utils';
import { nextRankSort, RankSort, sortRanked } from './rankSort';

export interface RevClientStat {
  client: string;
  total: number;
  contracted: number;
  count: number;
  monthsActive: number;
  avgPerActiveMonth: number;
  pctOfYear: number;
  lastDate: string;
  lastMonth: string;
  topCat: string;
}

/**
 * Statistiques ANNUELLES des revenus pour l'année affichée — partagées par la vue
 * « Année » desktop et mobile. `viewMonths` = la table de l'année par nom de mois, déjà
 * au taux du jour pour les entrées non confirmées (cf. useRevenus) ; `isFuture(nom)` dit
 * si le mois n'a pas encore commencé ; `obj` = objectif mensuel ; `todayKey` = aujourd'hui.
 */
export function revAnnualStats(
  viewMonths: Record<string, RevenuEntry[]>,
  isFuture: (month: string) => boolean,
  obj: number,
  todayKey: string,
) {
  // Stats arrêtées à la DATE DU JOUR : dans les mois commencés, une entrée datée après
  // aujourd'hui ne compte pas encore. Les mois à venir gardent leurs entrées (listés
  // estompés, déjà exclus des totaux via `future` ci-dessous).
  const rm: Record<string, RevenuEntry[]> = {};
  Object.entries(viewMonths).forEach(([k, es]) => {
    rm[k] = isFuture(k) ? es : es.filter(e => !e.date || e.date <= todayKey);
  });
  const yearObj = obj * 12;
  let yearContracted = 0, yearCashed = 0;
  let prevCashed: number | null = null;

  // Un mois pas encore commencé (revenus saisis en prévision pour le mois suivant) est
  // exclu de TOUTES les stats annuelles : si on est en septembre, tout se calcule de
  // janvier à septembre inclus. Il reste listé dans le tableau, estompé, hors total.
  const monthData = (MOIS_LIST as readonly string[]).map(m => {
    const me = rm[m] || [];
    const future = isFuture(m);
    const mc = me.reduce((s, e) => s + (e.contracted || 0), 0);
    const mk = me.filter(e => !e.status || e.status === 'confirmed').reduce((s, e) => s + (e.cashed || 0), 0);
    if (!future) {
      yearContracted += mc;
      yearCashed += mk;
    }
    const md = mk - obj;
    const mp = obj > 0 ? (mk / obj * 100) : 0;
    const vsM1 = !future && prevCashed !== null ? (mk - prevCashed) : null;
    const hasData = me.length > 0;
    if (hasData && !future) prevCashed = mk;
    return { name: m, contracted: mc, cashed: mk, delta: md, pct: mp, vsM1, hasData, future };
  });
  const futureWithData = monthData.filter(m => m.future && m.hasData).map(m => m.name);

  const yearPct = yearObj > 0 ? (yearCashed / yearObj * 100) : 0;
  const activeMonths = monthData.filter(m => m.hasData && !m.future).length;
  const avg = activeMonths > 0 ? yearCashed / activeMonths : 0;
  const yearPL = yearCashed - yearObj;

  // Source summary (mois à venir exclus)
  const srcTotals: Record<string, number> = {};
  Object.entries(rm).forEach(([monthName, entries]) => {
    if (isFuture(monthName)) return;
    (entries || []).forEach(e => {
      if (!e.status || e.status === 'confirmed') {
        srcTotals[e.cat || 'Autre'] = (srcTotals[e.cat || 'Autre'] || 0) + (e.cashed || 0);
      }
    });
  });
  const srcEntries = Object.entries(srcTotals).sort((a, b) => b[1] - a[1]);

  // Bar chart data — les mois à venir gardent leur barre, estompée (prévision)
  const evoData = (MOIS_LIST as readonly string[]).map(m => {
    const entries = rm[m] || [];
    return {
      name: m.slice(0, 3),
      Encaissé: entries.filter(e => !e.status || e.status === 'confirmed').reduce((s, e) => s + (e.cashed || 0), 0),
      Contracté: entries.reduce((s, e) => s + (e.contracted || 0), 0),
      future: isFuture(m),
    };
  });

  // Quarterly (mois à venir exclus : un trimestre entamé ne compte que ses mois commencés)
  const quarters = ['Q1', 'Q2', 'Q3', 'Q4'];
  const qData = quarters.map((q, qi) => {
    const ms = (MOIS_LIST as readonly string[]).slice(qi * 3, qi * 3 + 3).filter(m => !isFuture(m));
    const total = ms.reduce((s, m) => s + (rm[m] || []).filter(e => !e.status || e.status === 'confirmed').reduce((s2, e) => s2 + (e.cashed || 0), 0), 0);
    return { name: q, Encaissé: total };
  });
  const qObj = obj * 3;

  // ─── Vue par client ── agrégat sur tous les mois (confirmés uniquement)
  const clientMap = new Map<string, {
    total: number; contracted: number; count: number;
    months: Set<string>; lastDate: string; lastMonth: string;
    catCounts: Record<string, number>;
  }>();
  Object.entries(rm).forEach(([monthName, entries]) => {
    if (isFuture(monthName)) return;
    (entries || []).forEach(e => {
      const isConfirmed = !e.status || e.status === 'confirmed';
      if (!isConfirmed) return;
      const key = (e.client || '').trim() || 'Sans nom';
      let cur = clientMap.get(key);
      if (!cur) {
        cur = { total: 0, contracted: 0, count: 0, months: new Set(), lastDate: '', lastMonth: '', catCounts: {} };
        clientMap.set(key, cur);
      }
      cur.total += e.cashed || 0;
      cur.contracted += e.contracted || 0;
      cur.count += 1;
      cur.months.add(monthName);
      if (e.date && e.date > cur.lastDate) {
        cur.lastDate = e.date;
        cur.lastMonth = monthName;
      } else if (!cur.lastDate) {
        cur.lastMonth = monthName;
      }
      const cat = e.cat || 'Autre';
      cur.catCounts[cat] = (cur.catCounts[cat] || 0) + (e.cashed || 0);
    });
  });
  const clientStats: RevClientStat[] = Array.from(clientMap.entries()).map(([client, c]) => {
    const topCat = Object.entries(c.catCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    return {
      client,
      total: c.total,
      contracted: c.contracted,
      count: c.count,
      monthsActive: c.months.size,
      avgPerActiveMonth: c.months.size > 0 ? c.total / c.months.size : 0,
      pctOfYear: yearCashed > 0 ? (c.total / yearCashed) * 100 : 0,
      lastDate: c.lastDate,
      lastMonth: c.lastMonth,
      topCat,
    };
  }).sort((a, b) => b.total - a.total);
  const topClient = clientStats[0];

  return {
    yearObj, yearContracted, yearCashed, monthData, futureWithData, yearPct, activeMonths, avg, yearPL,
    srcEntries, evoData, qData, qObj, clientStats, topClient,
  };
}

// ─────────────────────────── Récap toutes années ───────────────────────────

export interface RevYearRecap {
  year: number;
  /** Objectif mensuel de CETTE année (cf. revObjectif). */
  obj: number;
  yearObj: number;
  cashed: number;
  contracted: number;
  pct: number;
  /** Encaissé − objectif annuel. */
  delta: number;
  activeMonths: number;
  avg: number;
  best: { name: string; cashed: number } | null;
  /** Mois où l'objectif mensuel est atteint. */
  monthsHit: number;
  /** Nombre d'encaissements comptés. */
  count: number;
  clients: number;
  /** Année en cours : arrêtée à aujourd'hui. */
  current: boolean;
  /**
   * Encaissé de l'année PRÉCÉDENTE sur la même période — année entière pour une année
   * terminée, jusqu'au même jour pour l'année en cours (sinon on comparerait 11 mois et
   * demi à 12). null si l'année précédente n'a pas de revenus.
   */
  prev: number | null;
  vsPrev: number | null;
  vsPrevPct: number | null;
}

export interface RevOverallClient {
  client: string;
  total: number;
  count: number;
  byYear: Record<number, number>;
  firstDate: string;
  lastDate: string;
  topCat: string;
  pct: number;
}

/** Un mois du classement « tous les mois, toutes années » (mois commencés ayant des revenus). */
export interface RevMonthRow {
  /** Clé stable : « 2025-08 ». */
  id: string;
  /** Nom du mois dans la table (« AOÛT ») — sert à ouvrir le mois. */
  name: string;
  year: number;
  /** « Août 2025 » */
  label: string;
  /** Rang chronologique. */
  order: number;
  cashed: number;
  /** Encaissé − objectif mensuel de SON année. */
  delta: number;
  /** % de l'objectif mensuel de son année. */
  pct: number;
  /** Encaissé du même mois l'année précédente ; null si ce mois-là n'a pas de revenus. */
  prev: number | null;
  /** Écart avec ce même mois ; null sans point de comparaison, ou pour le mois en cours. */
  vsPrev: number | null;
  /** Mois calendaire en cours : arrêté à aujourd'hui. */
  partial: boolean;
}

export type RevRankKey = 'month' | 'cashed' | 'delta' | 'pct' | 'vsPrev';
export type RevRankSort = RankSort<RevRankKey>;

/** Colonnes du classement, dans l'ordre d'affichage (desktop : en-têtes ; mobile : pastilles). */
export const REV_RANK_COLS: { key: RevRankKey; label: string; short: string }[] = [
  { key: 'month', label: 'Mois', short: 'Mois' },
  { key: 'cashed', label: 'Encaissé', short: 'Encaissé' },
  { key: 'delta', label: 'vs objectif', short: 'vs objectif' },
  { key: 'pct', label: '% de l’objectif', short: '% objectif' },
  { key: 'vsPrev', label: 'vs an dernier', short: 'vs an dernier' },
];

/** Tri par défaut : les meilleurs mois en haut (le tableau par année, lui, suit le calendrier). */
export const REV_RANK_DEFAULT_SORT: RevRankSort = { key: 'cashed', dir: 'desc' };

/** Même règle que le récap du Dashboard (`lib/rankSort`) : valeur absente en bas, égalité → plus récent. */
export function sortRevMonths(rows: RevMonthRow[], sort: RevRankSort): RevMonthRow[] {
  return sortRanked(rows, sort.dir, r => (sort.key === 'month' ? r.order : r[sort.key]));
}

export function nextRevRankSort(cur: RevRankSort, key: RevRankKey): RevRankSort {
  return nextRankSort(cur, key);
}

/** Couleur de série d'une année : la plus récente en vert, les précédentes en remontant. */
export function revYearColor(yearList: number[], year: number): string {
  const back = yearList.length - 1 - yearList.indexOf(year);
  return REV_YEAR_COLORS[Math.max(0, back) % REV_YEAR_COLORS.length];
}

/** Clé de regroupement d'un client entre années : sans casse ni espaces multiples. */
const clientKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Récap de TOUTES les années de la table Revenus — partagé desktop / mobile. Chaque
 * année est calculée par `revAnnualStats` : ses chiffres sont donc exactement ceux de sa
 * vue « Année » (confirmés seulement, mois pas commencés exclus, arrêté à aujourd'hui).
 * Rien n'est stocké : tout se recalcule à chaque entrée ajoutée, modifiée ou confirmée.
 *
 * `months` = la table entière (déjà au taux du jour pour les non confirmées),
 * `objOf(année)` = objectif mensuel de l'année, `todayKey` = aujourd'hui (YYYY-MM-DD).
 */
export function revOverallStats(
  months: Record<string, RevenuEntry[]> | undefined,
  objOf: (year: number) => number,
  todayKey: string,
) {
  const now = new Date(`${todayKey}T12:00:00`);
  const curYear = now.getFullYear();
  const curIdx = now.getMonth();
  const names = MOIS_LIST as readonly string[];

  // Années qui ont des revenus, jusqu'à l'année en cours (une année à venir ne contient
  // que des prévisions : rien à récapituler).
  const set = new Set<number>();
  Object.entries(months || {}).forEach(([k, es]) => {
    const p = revKeyPeriod(k);
    if (p && (es || []).length > 0 && p.year <= curYear) set.add(p.year);
  });
  const yearList = Array.from(set).sort((a, b) => a - b);
  const per = yearList.map(y => {
    const view = revYearView(months, y);
    const isFuture = (n: string) => isFutureRevMonth(n, y, now);
    return { y, view, isFuture, A: revAnnualStats(view, isFuture, objOf(y), todayKey) };
  });

  /** Encaissé confirmé d'une année jusqu'au jour `mmdd` du mois `lastIdx` inclus. */
  const cashedUntil = (view: Record<string, RevenuEntry[]>, lastIdx: number, mmdd: string) => {
    let s = 0;
    names.forEach((name, idx) => {
      if (idx > lastIdx) return;
      (view[name] || []).forEach(e => {
        if (e.status && e.status !== 'confirmed') return;
        if (idx === lastIdx && e.date && e.date.slice(5) > mmdd) return;
        s += e.cashed || 0;
      });
    });
    return s;
  };

  const years: RevYearRecap[] = per.map(({ y, A }, i) => {
    const started = A.monthData.filter(m => m.hasData && !m.future);
    const best = started.reduce<{ name: string; cashed: number } | null>(
      (b, m) => (!b || m.cashed > b.cashed ? { name: m.name, cashed: m.cashed } : b), null);
    const before = i > 0 && per[i - 1].y === y - 1 ? per[i - 1] : null;
    const prev = !before ? null
      : y === curYear ? cashedUntil(before.view, curIdx, todayKey.slice(5))
      : before.A.yearCashed;
    return {
      year: y, obj: objOf(y), yearObj: A.yearObj, cashed: A.yearCashed, contracted: A.yearContracted,
      pct: A.yearPct, delta: A.yearPL, activeMonths: A.activeMonths, avg: A.avg, best,
      monthsHit: started.filter(m => m.pct >= 100).length,
      count: A.clientStats.reduce((s, c) => s + c.count, 0),
      clients: A.clientStats.length,
      current: y === curYear,
      prev,
      vsPrev: prev == null ? null : A.yearCashed - prev,
      vsPrevPct: prev == null || prev <= 0 ? null : ((A.yearCashed - prev) / prev) * 100,
    };
  });

  // Les deux années les plus récentes : celles que compare le tableau mois par mois.
  const cmp: [number | null, number | null] = [
    yearList.length > 1 ? yearList[yearList.length - 2] : null,
    yearList.length > 0 ? yearList[yearList.length - 1] : null,
  ];

  const matrix = names.map((name, idx) => {
    const cells: Record<number, { cashed: number; hasData: boolean; future: boolean; partial: boolean }> = {};
    per.forEach(({ y, A }) => {
      const m = A.monthData[idx];
      cells[y] = { cashed: m.cashed, hasData: m.hasData, future: m.future, partial: y === curYear && idx === curIdx };
    });
    // Écart entre les deux dernières années, mois COMPLETS uniquement : le mois en cours
    // comparé au mois entier de l'an dernier donnerait un faux recul.
    const a = cmp[0] != null ? cells[cmp[0]] : null;
    const b = cmp[1] != null ? cells[cmp[1]] : null;
    const delta = a && b && a.hasData && b.hasData && !b.future && !b.partial ? b.cashed - a.cashed : null;
    return { name, cells, delta };
  });

  // Classement : une ligne par mois COMMENCÉ ayant des revenus, toutes années confondues.
  // Mêmes chiffres que la matrice ci-dessus (issus de `revAnnualStats`), et même règle
  // pour l'écart avec l'an dernier : jamais sur le mois en cours.
  const monthRows: RevMonthRow[] = [];
  per.forEach(({ y, A }, i) => {
    const before = i > 0 && per[i - 1].y === y - 1 ? per[i - 1] : null;
    A.monthData.forEach((m, idx) => {
      if (!m.hasData || m.future) return;
      const partial = y === curYear && idx === curIdx;
      const p = before ? before.A.monthData[idx] : null;
      const prev = p && p.hasData ? p.cashed : null;
      monthRows.push({
        id: `${y}-${String(idx + 1).padStart(2, '0')}`,
        name: m.name, year: y,
        label: `${m.name.charAt(0)}${m.name.slice(1).toLowerCase()} ${y}`,
        order: y * 12 + idx,
        cashed: m.cashed, delta: m.delta, pct: m.pct,
        prev, vsPrev: prev == null || partial ? null : m.cashed - prev,
        partial,
      });
    });
  });

  // Graphes : une série par année (clé = l'année). Un mois pas commencé n'a pas de point.
  const bars = names.map((name, idx) => {
    const row: Record<string, number | string | null> = { name: shortMonth(name) };
    per.forEach(({ y, A }) => { row[String(y)] = A.monthData[idx].future ? null : A.monthData[idx].cashed; });
    return row;
  });
  const running: Record<number, number> = {};
  const cumul = names.map((name, idx) => {
    const row: Record<string, number | string | null> = { name: shortMonth(name) };
    per.forEach(({ y, A }) => {
      const m = A.monthData[idx];
      if (m.future) { row[String(y)] = null; return; }
      running[y] = (running[y] || 0) + m.cashed;
      row[String(y)] = running[y];
    });
    return row;
  });

  // Totaux toutes années
  const cashed = years.reduce((s, y) => s + y.cashed, 0);
  const contracted = years.reduce((s, y) => s + y.contracted, 0);
  const activeMonths = years.reduce((s, y) => s + y.activeMonths, 0);
  let best: { name: string; year: number; cashed: number } | null = null;
  let since: { name: string; year: number } | null = null;
  per.forEach(({ y, A }) => A.monthData.forEach(m => {
    if (!m.hasData || m.future) return;
    if (!since) since = { name: m.name, year: y };
    if (!best || m.cashed > best.cashed) best = { name: m.name, year: y, cashed: m.cashed };
  }));

  // Par catégorie, toutes années
  const srcMap = new Map<string, { total: number; byYear: Record<number, number> }>();
  per.forEach(({ y, A }) => A.srcEntries.forEach(([cat, v]) => {
    const cur = srcMap.get(cat) || { total: 0, byYear: {} };
    cur.total += v;
    cur.byYear[y] = (cur.byYear[y] || 0) + v;
    srcMap.set(cat, cur);
  }));
  const sources = Array.from(srcMap.entries()).map(([cat, v]) => ({ cat, ...v })).sort((a, b) => b.total - a.total);

  // Par client, toutes années — regroupés sans tenir compte de la casse (« Jean Dupont »
  // saisi une année, « JEAN DUPONT » la suivante = le même client), nom affiché = sa
  // dernière écriture. Mêmes entrées comptées que les totaux ci-dessus.
  const cMap = new Map<string, {
    name: string; total: number; count: number; byYear: Record<number, number>;
    firstDate: string; lastDate: string; cats: Record<string, number>;
  }>();
  per.forEach(({ y, view, isFuture }) => names.forEach(name => {
    if (isFuture(name)) return;
    (view[name] || []).forEach(e => {
      if (e.status && e.status !== 'confirmed') return;
      if (e.date && e.date > todayKey) return;
      const label = (e.client || '').trim() || 'Sans nom';
      const key = clientKey(label);
      let c = cMap.get(key);
      if (!c) { c = { name: label, total: 0, count: 0, byYear: {}, firstDate: '', lastDate: '', cats: {} }; cMap.set(key, c); }
      c.total += e.cashed || 0;
      c.count += 1;
      c.byYear[y] = (c.byYear[y] || 0) + (e.cashed || 0);
      if (e.date && (!c.firstDate || e.date < c.firstDate)) c.firstDate = e.date;
      if (e.date && e.date >= c.lastDate) { c.lastDate = e.date; c.name = label; }
      const cat = e.cat || 'Autre';
      c.cats[cat] = (c.cats[cat] || 0) + (e.cashed || 0);
    });
  }));
  const clients: RevOverallClient[] = Array.from(cMap.values()).map(c => ({
    client: c.name, total: c.total, count: c.count, byYear: c.byYear,
    firstDate: c.firstDate, lastDate: c.lastDate,
    topCat: Object.entries(c.cats).sort((a, b) => b[1] - a[1])[0]?.[0] || '',
    pct: cashed > 0 ? (c.total / cashed) * 100 : 0,
  })).sort((a, b) => b.total - a.total);

  return {
    yearList, years, cmp, matrix, monthRows, bars, cumul, sources, clients,
    total: {
      cashed, contracted, activeMonths,
      avg: activeMonths > 0 ? cashed / activeMonths : 0,
      best: best as { name: string; year: number; cashed: number } | null,
      since: since as { name: string; year: number } | null,
      count: years.reduce((s, y) => s + y.count, 0),
      clients: clients.length,
    },
  };
}
