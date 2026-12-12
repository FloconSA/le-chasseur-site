// Démarrage, « Qui es-tu ? », navigation et aide.
import { el, vider } from './dom.js';
import { etat, chargerTout, demarrerRafraichissement, abonner, symbolesSuivis } from './store.js';
import { ouvrirFeuille, chargement } from './ui.js';
import { heure } from './format.js';
import * as portefeuilles from './views/portefeuilles.js';
import * as news from './views/news.js';
import * as pistes from './views/pistes.js';

const CLE_MOI = 'chasseur.moi';
const vue = document.getElementById('vue');

export const moi = () => localStorage.getItem(CLE_MOI);
export function choisirMoi(id) { localStorage.setItem(CLE_MOI, id); }

export function aller(chemin) {
  if (location.hash === `#${chemin}`) route();
  else location.hash = chemin;
}

function morceaux() {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(m => {
    try { return decodeURIComponent(m); } catch { return m; } // lien tronqué : on garde le morceau tel quel
  });
}

let nettoyerVue = null;
function afficher(module, params) {
  nettoyerVue?.();
  nettoyerVue = null;
  vider(vue);
  nettoyerVue = module.rendre(vue, params) ?? null;
}

function accueil() {
  nettoyerVue?.();
  nettoyerVue = null;
  document.querySelectorAll('.nav a').forEach(a => a.removeAttribute('aria-current'));
  vider(vue, el('section', { class: 'accueil apparait' },
    el('div', {},
      el('p', { class: 'etiquette' }, 'Bienvenue'),
      el('h1', {}, 'QUI ES-TU ?')),
    el('p', { class: 'texte-courant' }, 'Ton choix est gardé sur ce téléphone. Tu pourras voir les portefeuilles des autres à tout moment.'),
    el('div', { class: 'choix-personnes' },
      etat.personnes.map(p => el('button', {
        type: 'button',
        onclick: () => { choisirMoi(p.id); aller(`/portefeuilles/${p.id}`); },
      }, el('span', {}, p.prenom), el('span', { class: 'fleche', 'aria-hidden': 'true' }, '→'))))));
}

function route() {
  if (!etat.charge) {
    vider(vue, etat.erreur
      ? el('div', { class: 'vide-etat' }, el('p', { class: 'texte-courant' }, etat.erreur),
        el('button', { class: 'bouton', type: 'button', onclick: () => location.reload() }, 'Réessayer'))
      : chargement(5));
    return;
  }
  const [section, a, b] = morceaux();
  if (!moi() || !etat.personnes.some(p => p.id === moi())) { accueil(); return; }

  const nom = ['portefeuilles', 'news', 'pistes'].includes(section) ? section : 'portefeuilles';
  document.querySelectorAll('.nav a').forEach(lien =>
    lien.dataset.vue === nom ? lien.setAttribute('aria-current', 'page') : lien.removeAttribute('aria-current'));

  if (nom === 'portefeuilles') afficher(portefeuilles, { personneId: a ?? moi(), ligneId: b ?? null });
  else if (nom === 'news') afficher(news, { filtre: a ?? null });
  else afficher(pistes, { piste: a ?? null });
  if (document.activeElement !== document.body) vue.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function aide() {
  const p = texte => el('p', { class: 'texte-courant', style: 'margin:12px 0 0' }, texte);
  const t = texte => el('p', { class: 'etiquette', style: 'margin:22px 0 0' }, texte);
  ouvrirFeuille('Aide',
    t('Les montants'),
    p('Les cours viennent des marchés et sont mis à jour toutes les 5 minutes. Les montants peuvent différer un peu de Trade Republic : les bourses européennes ferment à 17 h 30, alors que Trade Republic continue jusqu\'à 23 h. Le soir, les lignes européennes restent donc au cours de clôture.'),
    p('« estimé » : le montant investi a été calculé à partir d\'une capture, il peut être faux de quelques centimes. « à compléter » : il manque le nombre de parts ou le montant investi ; la ligne n\'est pas comptée dans le total.'),
    t('Ajouter une ligne'),
    p('Dans ton portefeuille, touche « Ajouter une ligne ». Tape le nom ou le code ISIN (dans Trade Republic : touche la ligne, puis « À propos »). Le nombre exact de parts est dans Trade Republic : touche la ligne, puis « Position ».'),
    t('Sur l\'écran d\'accueil'),
    p('Sur iPhone : bouton Partager, puis « Sur l\'écran d\'accueil ». Sur Android : menu ⋮, puis « Ajouter à l\'écran d\'accueil ».'),
    p('Ceci n\'est pas un conseil d\'investissement.'),
    el('div', { class: 'actions' }, el('button', { class: 'bouton', type: 'button', onclick: () => {
      localStorage.removeItem(CLE_MOI); document.querySelector('.voile')?.click(); aller('/');
    } }, 'Changer de personne')));
}

function etatCours() {
  const n = document.getElementById('etat-cours');
  if (etat.avertissement) { n.textContent = 'cours en cache'; n.title = 'Une source de cours n\'a pas répondu : derniers cours connus.'; return; }
  const majs = symbolesSuivis().map(s => etat.cours[s]?.maj_cours).filter(Boolean).sort();
  n.textContent = majs.length ? `cours ${heure(majs[majs.length - 1])}` : '';
  n.title = '';
}

document.getElementById('bouton-aide').addEventListener('click', aide);
window.addEventListener('hashchange', route);
abonner(quoi => { if (quoi === 'erreur') route(); if (quoi === 'cours') etatCours(); });

route();
chargerTout().then(() => { route(); demarrerRafraichissement(); });
