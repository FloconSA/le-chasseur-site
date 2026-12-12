// Vérification de ce qu'on tape dans le formulaire d'une ligne. Fonctions pures, testées.

// Clé de contrôle d'un code ISIN (lettres → nombres, puis algorithme de Luhn).
export function isinValide(isin) {
  const s = String(isin ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(s)) return false;
  const chiffres = s.split('').map(c => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c)).join('');
  let somme = 0;
  for (let i = 0; i < chiffres.length; i++) {
    let n = Number(chiffres[chiffres.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    somme += n;
  }
  return somme % 10 === 0;
}

// « 1 802,06 € » → 1802.06 ; vide ou illisible → null.
export function lireNombre(texte) {
  if (texte === null || texte === undefined) return null;
  if (typeof texte === 'number') return Number.isFinite(texte) ? texte : null;
  const s = String(texte).replace(/[\s  €]/g, '').replace(',', '.');
  if (!s || !/^-?\d*\.?\d+$/.test(s)) return null;
  return Number(s);
}

const arrondi2 = n => Math.round(n * 100) / 100;

export function validerSaisie(champs) {
  const erreurs = {};

  if (champs.compte === 'LIQUIDITES') {
    const montant = lireNombre(champs.investi);
    if (montant === null || montant < 0) erreurs.investi = 'Indique le montant des liquidités.';
    const compte = champs.compte_liquidites === 'CTO' ? 'CTO' : 'PEA';
    if (Object.keys(erreurs).length) return { ok: false, erreurs };
    return { ok: true, ligne: { compte: 'LIQUIDITES', libelle: `Liquidités (${compte})`, isin: null, symbole: null, devise: 'EUR', parts: null, investi_eur: arrondi2(montant), estime: false } };
  }

  if (!['CTO', 'PEA', 'CRYPTO'].includes(champs.compte)) erreurs.compte = 'Choisis le compte.';
  const libelle = String(champs.libelle ?? '').trim();
  if (!libelle || libelle.length > 80) erreurs.libelle = 'Le nom doit faire entre 1 et 80 caractères.';
  const isin = String(champs.isin ?? '').trim().toUpperCase() || null;
  if (isin && !isinValide(isin)) erreurs.isin = 'Code ISIN invalide';
  const symbole = String(champs.symbole ?? '').trim();
  if (!symbole) erreurs.symbole = 'Choisis la valeur dans la liste.';

  const p = lireNombre(champs.parts);
  if (p === null || p <= 0) erreurs.parts = 'Indique le nombre de parts (plus que 0).';
  const prixAchat = lireNombre(champs.prix_achat);
  const investiSaisi = lireNombre(champs.investi);
  let investi = null;
  if (investiSaisi !== null) investi = investiSaisi;
  else if (prixAchat !== null && p !== null) investi = arrondi2(p * prixAchat);
  if (investi === null || investi < 0 || (prixAchat !== null && prixAchat < 0)) {
    erreurs.investi = 'Indique le prix d\'achat moyen par part, ou le montant investi total.';
  }

  if (Object.keys(erreurs).length) return { ok: false, erreurs };
  return {
    ok: true,
    ligne: { compte: champs.compte, libelle, isin, symbole, devise: champs.devise === 'USD' ? 'USD' : 'EUR', parts: p, investi_eur: arrondi2(investi), estime: false },
  };
}
