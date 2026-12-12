// Éléments d'interface partagés : feuille du bas, bandeau « Annuler », petite courbe.
import { el, svg, vider } from './dom.js';
import { cheminSparkline } from './sparkline.js';

// --- Feuille du bas -----------------------------------------------------------------------
let fermerCourante = null;

export function ouvrirFeuille(titre, ...contenu) {
  fermerCourante?.();
  const couche = document.getElementById('couche-feuille');
  const precedent = document.activeElement;
  const voile = el('div', { class: 'voile' });
  const feuille = el('section', { class: 'feuille', role: 'dialog', 'aria-modal': 'true', 'aria-label': titre },
    el('div', { class: 'feuille-dedans' }, el('div', { class: 'poignee', 'aria-hidden': 'true' }), el('h2', {}, titre), ...contenu));
  const fermer = () => {
    if (fermerCourante !== fermer) return;
    fermerCourante = null;
    voile.classList.remove('ouvert');
    feuille.classList.remove('ouverte');
    document.removeEventListener('keydown', touche);
    setTimeout(() => { voile.remove(); feuille.remove(); }, 260);
    precedent?.focus?.();
  };
  const touche = e => { if (e.key === 'Escape') fermer(); };
  voile.addEventListener('click', fermer);
  document.addEventListener('keydown', touche);
  couche.append(voile, feuille);
  requestAnimationFrame(() => {
    voile.classList.add('ouvert');
    feuille.classList.add('ouverte');
    feuille.querySelector('input, button:not(.poignee)')?.focus({ preventScroll: true });
  });
  fermerCourante = fermer;
  return fermer;
}

export const fermerFeuille = () => fermerCourante?.();

// --- Bandeau « Annuler » (10 secondes) ----------------------------------------------------------
let minuteurBandeau = null;
export function bandeau(texte, annuler) {
  const b = document.getElementById('bandeau');
  const bouton = document.getElementById('bandeau-annuler');
  document.getElementById('bandeau-texte').textContent = texte;
  bouton.hidden = !annuler;
  bouton.onclick = async () => {
    cacher();
    if (annuler) await annuler();
  };
  b.classList.add('visible');
  b.inert = false;
  clearTimeout(minuteurBandeau);
  minuteurBandeau = setTimeout(cacher, 10000);
  function cacher() { clearTimeout(minuteurBandeau); b.classList.remove('visible'); b.inert = true; }
}

// --- Petite courbe ------------------------------------------------------------------------
const L = 320;
const H = 76;
export function courbe(valeurs, { couleur = 'var(--vert)', anime = true } = {}) {
  const d = cheminSparkline(valeurs, L, H);
  if (!d) return null;
  const id = `degrade-${Math.random().toString(36).slice(2, 8)}`;
  const ligne = svg('path', { class: `ligne${anime ? ' trace' : ''}`, d, stroke: couleur, pathLength: '1000', style: '--longueur: 1000' });
  return svg('svg', { viewBox: `0 0 ${L} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-hidden': 'true' },
    svg('defs', {}, svg('linearGradient', { id, x1: '0', x2: '0', y1: '0', y2: '1' },
      svg('stop', { offset: '0%', 'stop-color': couleur, 'stop-opacity': '0.18' }),
      svg('stop', { offset: '100%', 'stop-color': couleur, 'stop-opacity': '0' }))),
    svg('path', { class: 'aire', d: `${d} L${L},${H} L0,${H} Z`, fill: `url(#${id})` }),
    ligne);
}

// Met à jour un texte en le faisant « respirer » s'il change.
export function majTexte(n, texte, classe) {
  if (classe !== undefined) n.className = classe;
  if (n.textContent === texte) return;
  const avait = n.textContent !== '';
  n.textContent = texte;
  if (avait) { n.classList.remove('change'); void n.offsetWidth; n.classList.add('change'); }
}

export function etatVide(...contenu) {
  return el('div', { class: 'vide-etat apparait' }, ...contenu);
}

export function chargement(lignes = 3) {
  return el('div', { 'aria-busy': 'true', 'aria-label': 'Chargement' },
    Array.from({ length: lignes }, () => el('div', { class: 'squelette', style: 'height:18px;margin:16px 0' })));
}

export { vider };
