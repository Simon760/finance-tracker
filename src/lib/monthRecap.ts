import { Month, Poste, RevenuEntry } from './types';
import { sumEur, toAed, monthRevenuConfirmedEur, monthRevenuConfirmedAed } from './utils';
import { monthLabel } from './labels';

/** Une ligne du récap mensuel du Dashboard, dans la devise affichée. */
export interface MonthRecapRow {
  id: string;
  /** « Novembre 2026 » */
  label: string;
  /** Rang chronologique (position du mois dans la liste fournie). */
  order: number;
  depenses: number;
  revenus: number;
  /** Revenus − dépenses. */
  delta: number;
  /** Taux d'épargne = delta ÷ revenus. null sans revenu (division impossible). */
  rate: number | null;
}

export type RecapKey = 'month' | 'depenses' | 'revenus' | 'delta' | 'rate';
export interface RecapSort { key: RecapKey; dir: 'asc' | 'desc' }

/** Colonnes du récap, dans l'ordre d'affichage (desktop : en-têtes ; mobile : pastilles). */
export const RECAP_COLS: { key: RecapKey; label: string; short: string }[] = [
  { key: 'month', label: 'Mois', short: 'Mois' },
  { key: 'depenses', label: 'Dépenses', short: 'Dépenses' },
  { key: 'revenus', label: 'Revenus', short: 'Revenus' },
  { key: 'delta', label: 'Delta', short: 'Delta' },
  { key: 'rate', label: 'Taux d’épargne', short: 'Épargne' },
];

/** Tri par défaut : chronologique, le plus récent en haut. */
export const RECAP_DEFAULT_SORT: RecapSort = { key: 'month', dir: 'desc' };

/**
 * Récap mois par mois : mêmes valeurs que la courbe « Dépenses & Revenus » du Dashboard
 * (qui en est dérivée) — dépenses réelles (`sumEur`, converties au taux du mois en devise
 * locale) et revenus du tracker (`monthRevenuConfirmed*`). Les mois sans aucun réel
 * (budget seul) sont écartés. `months` = la liste déjà filtrée par la page
 * (`dashboardMonths`), avec `_year` à jour.
 */
export function buildMonthRecap(
  months: Month[], postes: Poste[],
  revenusMonths: Record<string, RevenuEntry[]> | undefined,
  cur: 'EUR' | 'AED', liveRate: number,
): MonthRecapRow[] {
  return (months || []).map((m, order) => {
    const spentEur = sumEur(m, postes, m.extraActual);
    const depenses = cur === 'EUR' ? spentEur : toAed(spentEur, m.rate);
    const revenus = cur === 'EUR'
      ? monthRevenuConfirmedEur(m, revenusMonths)
      : monthRevenuConfirmedAed(m, revenusMonths, liveRate);
    const delta = revenus - depenses;
    return { id: m.id, label: monthLabel(m), order, depenses, revenus, delta, rate: revenus > 0 ? delta / revenus : null };
  }).filter(r => r.depenses > 0 || r.revenus > 0);
}

/**
 * Trie sans modifier la liste d'origine. Une valeur absente (taux d'épargne d'un mois
 * sans revenu) reste EN BAS dans les deux sens ; à égalité, le mois le plus récent d'abord.
 */
export function sortRecap(rows: MonthRecapRow[], sort: RecapSort): MonthRecapRow[] {
  const val = (r: MonthRecapRow) => (sort.key === 'month' ? r.order : r[sort.key]);
  return [...rows].sort((a, b) => {
    const va = val(a); const vb = val(b);
    if (va == null || vb == null) {
      if (va == null && vb == null) return b.order - a.order;
      return va == null ? 1 : -1;
    }
    const d = sort.dir === 'asc' ? va - vb : vb - va;
    return d !== 0 ? d : b.order - a.order;
  });
}

/** Clic sur une colonne : la même → sens inversé ; une autre → du plus grand au plus petit. */
export function nextRecapSort(cur: RecapSort, key: RecapKey): RecapSort {
  if (cur.key === key) return { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' };
  return { key, dir: 'desc' };
}

/** Totaux du récap ; le taux d'épargne est celui de l'ensemble (pas une moyenne de taux). */
export function recapTotals(rows: MonthRecapRow[]): { count: number; depenses: number; revenus: number; delta: number; rate: number | null } {
  const depenses = rows.reduce((s, r) => s + r.depenses, 0);
  const revenus = rows.reduce((s, r) => s + r.revenus, 0);
  const delta = revenus - depenses;
  return { count: rows.length, depenses, revenus, delta, rate: revenus > 0 ? delta / revenus : null };
}
