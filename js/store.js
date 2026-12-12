// État partagé du site : personnes, lignes de tout le monde, cours. Les vues s'abonnent aux changements.
import * as api from './api.js';

const RAFRAICHIR_MS = 5 * 60 * 1000;

export const etat = {
  personnes: [],
  lignes: [],          // lignes non supprimées de tout le monde
  cours: {},           // symbole → Cours
  avertissement: null, // 'cours_en_cache' si une source n'a pas répondu
  charge: false,
  erreur: null,
};

const abonnes = new Set();
export const abonner = f => { abonnes.add(f); return () => abonnes.delete(f); };
const prevenir = quoi => abonnes.forEach(f => f(quoi));

export const personne = id => etat.personnes.find(p => p.id === id);
export const lignesDe = id => etat.lignes.filter(l => l.personne_id === id);

export function symbolesSuivis() {
  return [...new Set(etat.lignes.map(l => l.symbole).filter(Boolean))];
}

export async function chargerTout() {
  try {
    const [personnes, lignes] = await Promise.all([api.lirePersonnes(), api.lireLignes()]);
    etat.personnes = personnes;
    etat.lignes = lignes;
    etat.charge = true;
    etat.erreur = null;
    prevenir('lignes');
    await rafraichirCours();
  } catch (e) {
    etat.erreur = e.message;
    prevenir('erreur');
  }
}

export async function rechargerLignes() {
  etat.lignes = await api.lireLignes();
  prevenir('lignes');
  const manquants = symbolesSuivis().filter(s => !etat.cours[s]);
  if (manquants.length) await rafraichirCours();
}

export async function rechargerPersonnes() {
  etat.personnes = await api.lirePersonnes();
  prevenir('lignes');
}

// Demande les cours par paquets de 60 (limite de la fonction « cours »).
// portefeuille: false = cours d'autres valeurs (pistes) : ne touche pas à l'indicateur de l'en-tête.
export async function rafraichirCours(symboles = symbolesSuivis(), { portefeuille = true } = {}) {
  if (!symboles.length) return;
  const paquets = [];
  for (let i = 0; i < symboles.length; i += 60) paquets.push(symboles.slice(i, i + 60));
  const reponses = await Promise.allSettled(paquets.map(p => api.prix(p)));
  let avertissement = null;
  for (const r of reponses) {
    if (r.status === 'fulfilled') {
      for (const c of r.value.cours) etat.cours[c.symbole] = c;
      avertissement ??= r.value.avertissement ?? null;
    } else avertissement = 'cours_en_cache';
  }
  if (portefeuille) etat.avertissement = avertissement;
  prevenir('cours');
}

// Cours de valeurs affichées par un écran (pistes) : chargés tout de suite puis toutes les 5 min
// tant que l'écran est ouvert et visible. « pret » se résout après le premier chargement.
export function suivreCours(symboles) {
  const liste = [...new Set(symboles.filter(Boolean))];
  if (!liste.length) return { pret: Promise.resolve(), arreter: () => {} };
  const tirer = () => rafraichirCours(liste, { portefeuille: false });
  const pret = tirer();
  const minuteurVue = setInterval(() => { if (document.visibilityState === 'visible') tirer(); }, RAFRAICHIR_MS);
  return { pret, arreter: () => clearInterval(minuteurVue) };
}

// Courbes gardées en mémoire pendant la visite (la fonction les garde 6 h de son côté).
const series = new Map();
export async function serieDe(symbole, plage) {
  const cle = `${symbole}|${plage}`;
  if (!series.has(cle)) {
    series.set(cle, api.serie(symbole, plage).then(r => r.points ?? []).catch(() => { series.delete(cle); return []; }));
  }
  return series.get(cle);
}

// Relit lignes et prénoms (un autre téléphone a pu les changer), puis les cours.
// Une coupure garde simplement ce qui est déjà affiché.
async function actualiser() {
  try {
    const [personnes, lignes] = await Promise.all([api.lirePersonnes(), api.lireLignes()]);
    etat.personnes = personnes;
    etat.lignes = lignes;
    prevenir('lignes');
  } catch { /* hors ligne : on garde l'écran tel quel */ }
  await rafraichirCours();
}

let minuteur = null;
export function demarrerRafraichissement() {
  const lancer = () => {
    clearInterval(minuteur);
    minuteur = setInterval(() => { if (document.visibilityState === 'visible') actualiser(); }, RAFRAICHIR_MS);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { actualiser(); lancer(); }
  });
  lancer();
}
