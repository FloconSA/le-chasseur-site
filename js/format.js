// Formats français (fr-FR) pour l'affichage. Fonctions pures, testées.
const MOINS = '\u2212';
const INSECABLE = '\u00a0';

const nb2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nb1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nbParts = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });
const fmtHeure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
const fmtDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });

function signe(n, avecPlus) {
  if (n < 0) return MOINS;
  return avecPlus && n > 0 ? '+' : '';
}

// Arrondit d'abord, pour ne jamais afficher « −0,00 ».
function arrondi(n, dec) {
  const f = 10 ** dec;
  const r = Math.round(Math.abs(n) * f) / f;
  return r === 0 ? 0 : Math.sign(n) * r;
}

export function euros(n, avecPlus = false) {
  const r = arrondi(n, 2);
  return signe(r, avecPlus) + nb2.format(Math.abs(r)) + INSECABLE + '€';
}

export function pct(n, avecSigne = true) {
  const r = arrondi(n, 1);
  return signe(r, avecSigne) + nb1.format(Math.abs(r)) + INSECABLE + '%';
}

export function heure(iso) {
  return fmtHeure.format(new Date(iso));
}

export function parts(n) {
  return nbParts.format(n);
}

export function dateCourte(iso) {
  return fmtDate.format(new Date(iso));
}

// Âge d'une news : « à l'instant », « il y a 12 min », « il y a 3 h », « il y a 2 j », puis la date.
export function depuis(iso, maintenant = new Date()) {
  const s = (maintenant - new Date(iso)) / 1000;
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `il y a ${Math.floor(s / 86400)} j`;
  return dateCourte(iso);
}

// Grand montant lisible (chiffre d'affaires) : « 35,1 Md$ », « 850 M€ », « 3,4 Md CHF ».
const SYMBOLES = { EUR: '€', USD: '$', GBP: '£' };
const nbCompact = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export function montantCompact(n, devise = 'EUR', avecPlus = false) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const a = Math.abs(n);
  const [diviseur, unite] = a >= 1e9 ? [1e9, 'Md'] : a >= 1e6 ? [1e6, 'M'] : [1, ''];
  const r = arrondi(n / diviseur, 1);
  const symbole = SYMBOLES[devise];
  const monnaie = symbole ?? (devise ? (unite ? INSECABLE : '') + devise : '');
  return signe(r, avecPlus) + nbCompact.format(Math.abs(r)) + INSECABLE + unite + monnaie;
}
