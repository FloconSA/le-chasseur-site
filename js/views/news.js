// Écran « News » : liste chronologique, filtre par entreprise, badge « X EN A » / « PISTE ».
import { el, vider, lienSur } from '../dom.js';
import { etat } from '../store.js';
import { dateCourte, heure, depuis } from '../format.js';
import { etatVide, chargement } from '../ui.js';
import { aller } from '../app.js';
import * as api from '../api.js';

// Clé d'une entreprise pour le filtre : son ISIN, sinon son nom. Une news sans ISIN est rattachée
// à l'ISIN d'une autre news qui porte le même nom d'entreprise (sinon : deux filtres « NVIDIA »).
function clesNews(items) {
  const isinParNom = new Map();
  for (const n of items) if (n.isin) isinParNom.set(String(n.entreprise).toLowerCase(), n.isin);
  return n => n.isin || isinParNom.get(String(n.entreprise).toLowerCase()) || `nom:${String(n.entreprise).toLowerCase()}`;
}

// Qui possède quelle valeur (ISIN → prénoms), d'après les lignes de tout le monde.
export function proprietaires() {
  const parIsin = new Map();
  for (const l of etat.lignes) {
    if (!l.isin) continue;
    const prenom = etat.personnes.find(p => p.id === l.personne_id)?.prenom;
    if (!prenom) continue;
    const liste = parIsin.get(l.isin) ?? [];
    if (!liste.includes(prenom)) liste.push(prenom);
    parIsin.set(l.isin, liste);
  }
  return parIsin;
}

export function badges(isin, parIsin, isinsPistes) {
  if (!isin) return [];
  const noms = parIsin.get(isin) ?? [];
  const liste = [];
  if (noms.length) liste.push(el('span', { class: 'tag' }, noms.length === 1 ? `${noms[0]} en a` : `${noms.join(' et ')} en ont`));
  if (isinsPistes.has(isin)) liste.push(el('span', { class: 'tag vert' }, 'Piste'));
  return liste;
}

export function majNews(meta) {
  const quand = meta?.news_maj;
  if (!quand || Number.isNaN(Date.parse(quand))) return null;
  return `News mises à jour le ${dateCourte(quand)} à ${heure(quand)}`;
}

export function articleNews(n, parIsin, isinsPistes, maintenant = new Date()) {
  return el('li', { class: 'news' },
    el('article', {},
      el('div', { class: 'news-haut' },
        el('span', { class: 'etiquette' }, n.entreprise),
        badges(n.isin, parIsin, isinsPistes)),
      el('h2', { class: 'news-titre' }, lienSur(n.source_url, n.titre)),
      el('p', { class: 'news-resume' }, n.resume),
      el('p', { class: 'discret news-source' }, lienSur(n.source_url, n.source_nom), ` · ${depuis(n.publie_le, maintenant)}`)));
}

export function rendre(vue, { filtre }) {
  let annule = false;
  charger();
  return () => { annule = true; };

  function charger() {
    vider(vue, el('h1', { class: 'cache' }, 'News'), chargement(5));
    Promise.all([api.lireNews({ limite: 200 }), api.lireMeta(), api.lirePistes('active')])
      .then(([items, meta, pistes]) => {
        if (annule) return;
        const parIsin = proprietaires();
        const isinsPistes = new Set(pistes.map(p => p.isin));
        const entete = majNews(meta);

        if (!items.length) {
          vider(vue, el('h1', { class: 'cache' }, 'News'),
            etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Pas encore de news. La première arrive demain matin vers 7 h.')),
            entete ? el('p', { class: 'discret maj' }, entete) : null);
          return;
        }

        // Puces de filtre : une par entreprise, dans l'ordre de la news la plus récente.
        const cleNews = clesNews(items);
        const entreprises = [];
        const vues = new Set();
        for (const n of items) {
          const k = cleNews(n);
          if (!vues.has(k)) { vues.add(k); entreprises.push({ cle: k, nom: n.entreprise }); }
        }
        const actif = filtre && vues.has(filtre) ? filtre : null;
        const puce = (cle, texte) => el('button', {
          type: 'button', class: 'puce', 'aria-pressed': String(actif === cle),
          onclick: () => aller(cle ? `/news/${encodeURIComponent(cle)}` : '/news'),
        }, texte);
        const affichees = actif ? items.filter(n => cleNews(n) === actif) : items;
        const maintenant = new Date();

        vider(vue,
          el('h1', { class: 'cache' }, 'News'),
          el('nav', { class: 'puces', 'aria-label': 'Filtrer par entreprise' },
            puce(null, 'Toutes'), entreprises.map(e => puce(e.cle, e.nom))),
          entete ? el('p', { class: 'discret maj' }, entete) : null,
          el('ul', { class: 'liste-news apparait' }, affichees.map(n => articleNews(n, parIsin, isinsPistes, maintenant))),
          filtre && !actif ? el('p', { class: 'discret' }, 'Plus de news récente pour cette entreprise : voici toutes les news.') : null);
        vue.querySelector('.puce[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
      })
      .catch(() => {
        if (annule) return;
        vider(vue, etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'News indisponibles pour l\'instant.'),
          el('button', { class: 'bouton', type: 'button', onclick: charger }, 'Réessayer')));
      });
  }
}
