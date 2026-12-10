import { Month, RevenuEntry, Transaction } from './types';
import { isRevConfirmed } from './revenus';

/** Taux local→EUR relevé un jour donné (YYYY-MM-DD). */
export interface DayRate { date: string; rate: number }

/** Au-delà, le taux connu le plus proche n'est plus « celui de la date ». */
const MAX_GAP_DAYS = 10;

const isDay = (d: string | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const dayNumber = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);

/**
 * Taux de change JOUR PAR JOUR, tel que l'app l'a connu. Elle ne garde pas d'historique
 * des cours, mais chaque transaction porte le taux du jour de sa saisie
 * (`Transaction.rate`) et chaque revenu confirmé celui de son encaissement
 * (`RevenuEntry.rate`). Le taux d'un jour = la MÉDIANE des taux de ses opérations : une
 * dépense saisie en retard (elle porte le taux du jour de la saisie, pas de sa date) ne
 * le fausse pas.
 *
 * `Month.rate` ne convient pas pour dater un taux : d'octobre 2025 à mars 2026 tous les
 * mois portent la même valeur par défaut.
 */
export function rateHistory(months: Month[] | undefined, revenusMonths: Record<string, RevenuEntry[]> | undefined): DayRate[] {
  const byDay = new Map<string, number[]>();
  const add = (date: string | undefined, rate: number | undefined) => {
    if (!isDay(date) || typeof rate !== 'number' || !isFinite(rate) || rate <= 0) return;
    const list = byDay.get(date);
    if (list) list.push(rate); else byDay.set(date, [rate]);
  };
  const addTxns = (txns: Transaction[] | undefined) => (txns || []).forEach(t => add(t.date, t.rate));

  (months || []).forEach(m => {
    (m.actual || []).forEach(r => addTxns(r?.txns));
    (m.extraActual || []).forEach(r => addTxns(r?.txns));
  });
  Object.values(revenusMonths || {}).forEach(es => (es || []).filter(isRevConfirmed).forEach(e => add(e.date, e.rate)));

  return Array.from(byDay.entries())
    .map(([date, rates]) => {
      const s = [...rates].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return { date, rate: s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2 };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Taux à une date : celui du jour s'il porte une opération, sinon celui du jour connu
 * le plus proche (à égalité, le plus ancien) — `date` dit lequel a servi. null si aucun
 * taux n'est connu à moins de 10 jours : mieux vaut ne rien afficher qu'un taux d'une
 * autre époque.
 */
export function rateOn(history: DayRate[], date: string): DayRate | null {
  if (!isDay(date) || history.length === 0) return null;
  const target = dayNumber(date);
  let best: DayRate | null = null;
  let bestGap = Infinity;
  for (const h of history) {
    const gap = Math.abs(dayNumber(h.date) - target);
    if (gap < bestGap) { best = h; bestGap = gap; }
    if (h.date >= date) break; // liste triée : au-delà, l'écart ne fait que grandir
  }
  return best && bestGap <= MAX_GAP_DAYS ? best : null;
}
