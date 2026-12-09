/**
 * Tableaux classables (récap par mois du Dashboard, classement des mois de Revenus) :
 * une seule règle de tri et de clic, pour que les deux se comportent pareil.
 */
export type SortDir = 'asc' | 'desc';
export interface RankSort<K extends string> { key: K; dir: SortDir }

/**
 * Trie sans modifier la liste d'origine. `order` = rang chronologique de la ligne.
 * Une valeur absente reste EN BAS dans les deux sens ; à égalité, la plus récente d'abord.
 */
export function sortRanked<T extends { order: number }>(rows: T[], dir: SortDir, val: (r: T) => number | null): T[] {
  return [...rows].sort((a, b) => {
    const va = val(a); const vb = val(b);
    if (va == null || vb == null) {
      if (va == null && vb == null) return b.order - a.order;
      return va == null ? 1 : -1;
    }
    const d = dir === 'asc' ? va - vb : vb - va;
    return d !== 0 ? d : b.order - a.order;
  });
}

/** Clic sur une colonne : la même → sens inversé ; une autre → du plus grand au plus petit. */
export function nextRankSort<K extends string>(cur: RankSort<K>, key: K): RankSort<K> {
  if (cur.key === key) return { key, dir: cur.dir === 'desc' ? 'asc' : 'desc' };
  return { key, dir: 'desc' };
}
