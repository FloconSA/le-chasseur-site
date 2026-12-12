// Accès aux données : base Supabase (REST) et fonction « cours ». Aucune bibliothèque externe.
import { SUPABASE_URL, CLE_PUBLIQUE } from './config.js';

const REST = `${SUPABASE_URL}/rest/v1`;
const FONCTION_COURS = `${SUPABASE_URL}/functions/v1/cours`;
const ENTETES = { apikey: CLE_PUBLIQUE, 'Content-Type': 'application/json' };

export class LigneSupprimee extends Error {
  constructor() { super('Cette ligne a été supprimée entre-temps.'); this.name = 'LigneSupprimee'; }
}

export class ErreurReseau extends Error {
  constructor(message) { super(message); this.name = 'ErreurReseau'; }
}

async function requete(url, init = {}) {
  let r;
  try {
    r = await fetch(url, { ...init, headers: { ...ENTETES, ...(init.headers ?? {}) } });
  } catch {
    throw new ErreurReseau('Pas de connexion. Réessaie dans un instant.');
  }
  if (!r.ok) {
    let detail = '';
    try { detail = (await r.json()).message ?? ''; } catch { /* rien */ }
    throw new ErreurReseau(detail || `Le serveur a répondu ${r.status}.`);
  }
  if (r.status === 204) return null;
  return r.json();
}

const enc = encodeURIComponent;
const CHAMPS_LIGNE = ['compte', 'libelle', 'isin', 'symbole', 'devise', 'parts', 'investi_eur', 'estime', 'supprime_le'];

// --- Personnes ---------------------------------------------------------------------------
export const lirePersonnes = () => requete(`${REST}/personnes?select=id,prenom,ordre&order=ordre`);

export async function renommer(personneId, prenom) {
  const r = await requete(`${REST}/personnes?id=eq.${enc(personneId)}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ prenom: prenom.trim() }),
  });
  return r[0];
}

// --- Lignes ------------------------------------------------------------------------------
export function lireLignes(personneId) {
  const filtre = personneId ? `&personne_id=eq.${enc(personneId)}` : '';
  return requete(`${REST}/lignes?select=*&supprime_le=is.null${filtre}&order=cree_le`);
}

export async function ajouterLigne(ligne) {
  const r = await requete(`${REST}/lignes`, {
    method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(ligne),
  });
  return r[0];
}

// Modifie une ligne encore présente ; si quelqu'un l'a supprimée entre-temps, lève LigneSupprimee.
export async function modifierLigne(id, champs) {
  const propres = Object.fromEntries(Object.entries(champs).filter(([k]) => CHAMPS_LIGNE.includes(k)));
  const r = await requete(`${REST}/lignes?id=eq.${enc(id)}&supprime_le=is.null`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(propres),
  });
  if (!r.length) throw new LigneSupprimee();
  return r[0];
}

export async function supprimerLigne(id) {
  return modifierLigne(id, { supprime_le: new Date().toISOString() });
}

// Remet une ligne dans l'état « avant » (sert au bouton Annuler), même si elle a été supprimée.
export async function restaurerLigne(id, avant) {
  const propres = Object.fromEntries(CHAMPS_LIGNE.map(k => [k, avant[k] ?? null]));
  propres.estime = Boolean(avant.estime);
  propres.devise = avant.devise ?? 'EUR';
  const r = await requete(`${REST}/lignes?id=eq.${enc(id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(propres),
  });
  return r[0];
}

// --- Fonction « cours » ------------------------------------------------------------------
const fonction = corps => requete(FONCTION_COURS, { method: 'POST', body: JSON.stringify(corps) });

export const prix = symboles => fonction({ action: 'prix', symboles });
export const serie = (symbole, plage) => fonction({ action: 'serie', symbole, plage });
export const chercher = q => fonction({ action: 'chercher', q });

// --- News, pistes, méta -------------------------------------------------------------------
export function lireNews({ isin, limite = 60 } = {}) {
  const filtre = isin ? `&isin=eq.${enc(isin)}` : '';
  return requete(`${REST}/news?select=*${filtre}&order=publie_le.desc&limit=${limite}`);
}

export function lirePistes(statut = 'active') {
  const ordre = statut === 'active' ? 'secteur,entree_le.desc' : 'sortie_le.desc';
  return requete(`${REST}/pistes?select=*&statut=eq.${statut}&order=${ordre}`);
}

export async function lireMeta() {
  const r = await requete(`${REST}/meta?select=cle,valeur`);
  return Object.fromEntries(r.map(x => [x.cle, x.valeur]));
}
