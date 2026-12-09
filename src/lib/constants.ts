import { Poste } from './types';

export const DEFAULT_POSTES: Poste[] = [
  { name: 'WIFI', cat: 'vital', isAed: true },
  { name: 'FORFAIT MOBILE', cat: 'vital', isAed: true },
  { name: 'COIFFEUR', cat: 'vital', isAed: true },
  { name: 'REPASSAGE', cat: 'vital', isAed: true },
  { name: 'COURSES', cat: 'vital', isAed: true },
  { name: 'MÉNAGE', cat: 'vital', isAed: true },
  { name: 'TAXI', cat: 'vital', isAed: true },
  { name: 'DEWA', cat: 'logement', isAed: true },
  { name: 'CLIMATISATION', cat: 'logement', isAed: true },
  { name: 'LOYER', cat: 'logement', isAed: true },
  { name: 'CHARGES SG', cat: 'finance', isAed: false },
  { name: 'CHARGES REVO', cat: 'finance', isAed: false },
  { name: 'ACTIVITÉS', cat: 'lifestyle', isAed: true },
  { name: 'RESTAURANTS', cat: 'lifestyle', isAed: true },
];

export const MOIS_LIST = [
  'JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN',
  'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE',
] as const;

export const PIE_COLORS = [
  '#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6',
  '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1',
  '#14b8a6', '#f43f5e', '#0ea5e9',
];

/**
 * Couleurs des séries « une par année » (récap Revenus) : la 1re = l'année la plus
 * récente, puis en remontant. Palette de série, lisible sur les deux fonds.
 */
export const REV_YEAR_COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899'];

export const REV_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899',
  '#06b6d4', '#f97316', '#ef4444', '#84cc16', '#6366f1',
];

export const CAT_COLORS: Record<string, string> = {
  vital: '#10b981',
  lifestyle: '#ec4899',
  finance: '#f59e0b',
  logement: '#3b82f6',
};

export const CAT_LABELS: Record<string, string> = {
  vital: 'Vital',
  lifestyle: 'Lifestyle',
  finance: 'Finance',
  logement: 'Logement',
};

export const LEGACY_EARN_MONTHS = ['OCTOBRE', 'NOVEMBRE', 'DECEMBRE', 'JANVIER', 'FEVRIER'];

/**
 * Un mois « legacy » lit son revenu dans Month.earn, PAS dans la table Revenus.
 * Comparaison insensible aux accents : la table peut contenir « FÉVRIER » alors que
 * la constante est « FEVRIER » — sans ça le mois était compté deux fois.
 */
export function isLegacyEarnMonth(id: string): boolean {
  const strip = (v: string) => v.trim().toUpperCase().normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '');
  const n = strip(id || '');
  return LEGACY_EARN_MONTHS.some(m => strip(m) === n);
}

const DIACRITICS_RE = new RegExp('[\\u0300-\\u036f]', 'g');
function stripAccents(v: string): string {
  return v.normalize('NFD').replace(DIACRITICS_RE, '');
}

/**
 * Un même nom de mois (« OCTOBRE ») revient chaque année — l'id du mois porte alors
 * un suffixe année à 2 chiffres (« OCTOBRE 26 ») pour rester unique, ajouté
 * automatiquement par `inferNextMonthYear` (cf. utils.ts) quand une collision est
 * détectée à la création — format choisi pour matcher exactement le contournement
 * manuel que l'utilisateur avait déjà utilisé avant ce fix. Le suffixe à 4 chiffres
 * (« OCTOBRE 2026 ») est accepté en lecture pour rester tolérant si jamais saisi
 * ainsi via le renommage manuel. Ces deux helpers permettent au reste du code de
 * continuer à raisonner sur le NOM du mois sans se soucier de ce suffixe.
 */
export function monthBaseName(id: string): string {
  return (id || '').trim().toUpperCase().replace(/\s+\d{2,4}$/, '');
}

/** Année portée par le suffixe de l'id (ex: 2026 pour « OCTOBRE 26 » ou « OCTOBRE 2026 »), sinon null. */
export function monthYearSuffix(id: string): number | null {
  const m = (id || '').trim().match(/\s+(\d{2,4})$/);
  if (!m) return null;
  const raw = m[1];
  return raw.length === 4 ? parseInt(raw, 10) : 2000 + parseInt(raw, 10);
}

/**
 * Index calendaire (0=Janvier..11=Décembre) du mois désigné par un id — tolérant aux
 * accents et à un éventuel suffixe année. -1 si non reconnu.
 */
export function monthIndexOf(id: string): number {
  const base = stripAccents(monthBaseName(id));
  return MOIS_LIST.findIndex(m => stripAccents(m) === base);
}

/**
 * Capital d'installation : ce que Simon possédait AVANT de s'expatrier (18/10/2025)
 * et qu'il a transféré vers ses comptes UAE en octobre 2025. Reconstitué en croisant
 * les relevés Revolut FR, FAB, WIO perso et WIO Business :
 *
 *   Revolut → FAB (3 virements telex, 20–22/10)      67 622,82
 *   Revolut → retrait cash → dépôt FAB du 24/10       6 500,00
 *   Wise    → WIO Business → FAB du 21/10             6 403,25
 *   ────────────────────────────────────────────────────────────
 *                                                    80 526,07 AED
 *
 * EXCLU volontairement — revenus réalisés APRÈS le 18/10, donc gagnés depuis Dubaï :
 *   COINMENA (cash-out crypto) → WIO, 22–27/10       19 639,71
 *   Wise → WIO perso, 21/10                             500,00
 *   soit 20 139,71 AED = 4 653 € — à 3 € près les 4 650 € du tracker d'octobre.
 *
 * Contrôle : 80 526,07 + 15 225,71 (part crypto arrivée au FAB) + 232 (remboursement
 * Lucas) + 7,56 (remboursement carte) = 95 991,34 = total exact des crédits FAB
 * d'octobre 2025. Chaque dirham du relevé est expliqué.
 *
 * `rate` = EUR/AED au 18/10/2025 (BCE ~4,284 ; encadré par les conversions Revolut
 * réelles du 16/10 à 4,2876 et du 20/10 à 4,2814).
 */
export const INSTALL_CAPITAL: Record<string, { aed: number; rate: number; date: string }> = {
  dubai: { aed: 80526.07, rate: 4.284, date: '18/10/2025' },
};
