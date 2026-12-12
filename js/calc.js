// Calculs du portefeuille. Fonctions pures, testées (tests/calc.test.js).
export const libelleCompte = { CTO: 'COMPTE-TITRES', PEA: 'PEA', CRYPTO: 'CRYPTO' };
const ORDRE_COMPTES = ['CTO', 'PEA', 'CRYPTO'];
const PERIME_MS = 15 * 60 * 1000;

const estNombre = n => typeof n === 'number' && Number.isFinite(n);

export function valoriserLigne(ligne, cours, maintenant) {
  const vide = { valeur_eur: null, gain_eur: null, gain_pct: null, jour_eur: null, perime: false, maj_cours: null };

  if (ligne.compte === 'LIQUIDITES') {
    const montant = estNombre(ligne.investi_eur) ? ligne.investi_eur : null;
    if (montant === null) return { ...vide, etat: 'a_completer' };
    return { ...vide, valeur_eur: montant, gain_eur: 0, gain_pct: 0, jour_eur: 0, etat: 'ok' };
  }

  if (!estNombre(ligne.parts) || ligne.parts <= 0 || !estNombre(ligne.investi_eur)) {
    return { ...vide, etat: 'a_completer' };
  }
  if (!cours || !estNombre(cours.prix_eur)) {
    return { ...vide, etat: 'sans_cours' };
  }

  const valeur = ligne.parts * cours.prix_eur;
  const gain = valeur - ligne.investi_eur;
  const age = maintenant.getTime() - new Date(cours.maj_cours).getTime();
  return {
    valeur_eur: valeur,
    gain_eur: gain,
    gain_pct: ligne.investi_eur > 0 ? (gain / ligne.investi_eur) * 100 : null,
    jour_eur: estNombre(cours.cloture_veille_eur) ? ligne.parts * (cours.prix_eur - cours.cloture_veille_eur) : null,
    etat: 'ok',
    perime: !(age <= PERIME_MS),
    maj_cours: cours.maj_cours ?? null,
  };
}

function compteDe(ligne) {
  if (ligne.compte !== 'LIQUIDITES') return ligne.compte;
  return /\(CTO\)/i.test(ligne.libelle ?? '') ? 'CTO' : 'PEA';
}

export function resumerPortefeuille(lignes, coursParSymbole, maintenant) {
  const parCompte = new Map();
  let total = 0, investi = 0, jour = 0, exclues = 0, majPlusAncienne = null;

  for (const ligne of lignes) {
    if (ligne.supprime_le) continue;
    const v = valoriserLigne(ligne, coursParSymbole[ligne.symbole], maintenant);
    const compte = compteDe(ligne);
    if (!parCompte.has(compte)) parCompte.set(compte, []);
    parCompte.get(compte).push({ ...ligne, ...v });

    if (v.etat !== 'ok') { exclues++; continue; }
    total += v.valeur_eur;
    investi += ligne.compte === 'LIQUIDITES' ? v.valeur_eur : ligne.investi_eur;
    jour += v.jour_eur ?? 0;
    if (v.maj_cours && (majPlusAncienne === null || v.maj_cours < majPlusAncienne)) majPlusAncienne = v.maj_cours;
  }

  const groupes = ORDRE_COMPTES.filter(c => parCompte.has(c)).map(compte => {
    const ls = parCompte.get(compte);
    const ok = ls.filter(l => l.etat === 'ok');
    return {
      compte,
      libelle_compte: libelleCompte[compte],
      sous_total_eur: ok.reduce((s, l) => s + l.valeur_eur, 0),
      gain_eur: ok.reduce((s, l) => s + l.gain_eur, 0),
      lignes: ls,
    };
  });

  const gain = total - investi;
  const veille = total - jour;
  return {
    total_eur: total,
    investi_eur: investi,
    gain_eur: gain,
    gain_pct: investi > 0 ? (gain / investi) * 100 : null,
    jour_eur: jour,
    jour_pct: veille > 0 ? (jour / veille) * 100 : null,
    groupes,
    exclues,
    maj_plus_ancienne: majPlusAncienne,
  };
}

// Valeur des lignes actuelles dans le temps : Σ parts × cours. Entre deux cotations, le dernier cours
// connu est gardé ; avant son premier cours (introduction récente), une valeur compte pour ce premier cours.
export function courbePortefeuille(lignes, seriesParSymbole) {
  const actives = lignes.filter(l => !l.supprime_le);
  const cotees = actives.filter(l => l.compte !== 'LIQUIDITES' && estNombre(l.parts) && l.parts > 0
    && seriesParSymbole[l.symbole]?.length);
  if (!cotees.length) return [];
  const liquidites = actives.filter(l => l.compte === 'LIQUIDITES' && estNombre(l.investi_eur))
    .reduce((s, l) => s + l.investi_eur, 0);

  const temps = [...new Set(cotees.flatMap(l => seriesParSymbole[l.symbole].map(p => p[0])))].sort((a, b) => a - b);
  const curseurs = cotees.map(l => ({ parts: l.parts, serie: seriesParSymbole[l.symbole], i: -1 }));
  return temps.map(t => {
    let total = liquidites;
    for (const c of curseurs) {
      while (c.i + 1 < c.serie.length && c.serie[c.i + 1][0] <= t) c.i++;
      total += c.parts * c.serie[Math.max(c.i, 0)][1];
    }
    return [t, total];
  });
}

const DUREE_PLAGE_JOURS = { '1S': 7, '1M': 30, '1A': 365 };

// Vrai si la courbe remonte assez loin pour représenter la période demandée.
export function couvrePlage(points, plage, maintenant) {
  if (!points?.length) return false;
  const debut = points[0][0] * 1000;
  return maintenant.getTime() - debut >= DUREE_PLAGE_JOURS[plage] * 0.7 * 86400000;
}
