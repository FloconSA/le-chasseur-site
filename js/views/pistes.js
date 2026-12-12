// Écran « Pistes » : 10 entreprises par secteur, fiche d'une piste, historique des anciennes pistes.
import { el, vider, sens, lienSur } from '../dom.js';
import { etat, abonner, suivreCours, serieDe } from '../store.js';
import { couvrePlage } from '../calc.js';
import { euros, pct, heure, dateCourte, montantCompact } from '../format.js';
import { courbe, majTexte, etatVide, chargement } from '../ui.js';
import { proprietaires, badges, articleNews } from './news.js';
import * as api from '../api.js';

const SECTEURS = [['sante', 'Santé'], ['ia', 'IA'], ['tech', 'Tech'], ['biologie', 'Biologie'], ['energie', 'Énergie']];
const nomSecteur = Object.fromEntries(SECTEURS);
const SEPT_JOURS = 7 * 86400000;
const MENTION = 'Ceci n\'est pas un conseil d\'investissement. Ces informations sont rassemblées automatiquement.';

const ouiNon = (v, oui = 'Oui', non = 'Non') => (v === true ? oui : v === false ? non : 'non vérifié');
const estNouvelle = p => p.entree_le && Date.now() - new Date(p.entree_le) <= SEPT_JOURS;
const mention = () => el('p', { class: 'mention' }, MENTION);
const dateValide = d => Boolean(d) && !Number.isNaN(Date.parse(d));

function majPistes(meta) {
  const quand = meta?.pistes_maj;
  if (!quand || Number.isNaN(Date.parse(quand))) return null;
  return `Pistes mises à jour le ${dateCourte(quand)} à ${heure(quand)}`;
}

// Évolution sur 1 an d'après les cours du marché (jamais d'après le texte de la routine).
async function evolution1an(symbole) {
  if (!symbole) return null;
  const pts = await serieDe(symbole, '1A');
  if (pts.length < 2) return null;
  const v = (pts[pts.length - 1][1] / pts[0][1] - 1) * 100;
  return { pct: v, points: pts, complet: couvrePlage(pts, '1A', new Date()) };
}

export function rendre(vue, { piste }) {
  if (piste === 'historique') return historique(vue);
  if (piste) return fiche(vue, piste);
  return liste(vue);
}

// --- Liste ----------------------------------------------------------------------------------
function liste(vue) {
  vider(vue, el('h1', { class: 'cache' }, 'Pistes'), chargement(6));
  let annule = false;
  let desabonner = null;
  let suivi = null;

  Promise.all([api.lirePistes('active'), api.lireMeta()]).then(([pistes, meta]) => {
    if (annule) return;
    const entete = majPistes(meta);
    const lienHistorique = el('a', { class: 'bouton large', href: '#/pistes/historique' }, 'Anciennes pistes →');
    if (!pistes.length) {
      vider(vue, el('h1', { class: 'cache' }, 'Pistes'),
        etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Les premières pistes arrivent lundi matin.')),
        el('div', { class: 'actions' }, lienHistorique), mention());
      return;
    }
    const parIsin = proprietaires();
    const prix = new Map();   // isin → nœud du cours
    const evol = new Map();   // isin → nœud de l'évolution

    vider(vue,
      el('h1', { class: 'cache' }, 'Pistes'),
      el('p', { class: 'texte-courant intro-pistes' }, '10 entreprises prometteuses, 2 par secteur, renouvelées chaque lundi.'),
      SECTEURS.map(([code, nom]) => {
        const dans = pistes.filter(p => p.secteur === code);
        if (!dans.length) return null;
        return el('section', { 'aria-label': nom },
          el('div', { class: 'titre-section' }, el('span', { class: 'etiquette' }, nom)),
          el('ul', { class: 'liste-lignes' }, dans.map(p => {
            const nCours = el('span', { class: 'valeur' }, '—');
            const nEvol = el('span', { class: 'gain neutre' }, '');
            prix.set(p.isin, nCours);
            evol.set(p.isin, nEvol);
            return el('li', { class: 'ligne' },
              el('a', { href: `#/pistes/${p.id}` },
                el('span', { class: 'nom' }, el('span', { class: 'nom-texte' }, p.nom),
                  estNouvelle(p) ? el('span', { class: 'tag vert' }, 'Nouveau') : null, badges(p.isin, parIsin, new Set())),
                nCours,
                el('span', { class: 'detail' }, p.isin),
                nEvol));
          })));
      }),
      entete ? el('p', { class: 'discret maj' }, entete) : null,
      el('div', { class: 'actions' }, lienHistorique),
      mention());

    let coursRecus = false;
    const majPrix = () => {
      for (const p of pistes) {
        const c = etat.cours[p.symbole];
        if (c) majTexte(prix.get(p.isin), euros(c.prix_eur), 'valeur');
        else if (coursRecus || !p.symbole) majTexte(prix.get(p.isin), 'non disponible', 'valeur discret');
      }
    };
    majPrix();
    desabonner = abonner(quoi => { if (quoi === 'cours') majPrix(); });
    suivi = suivreCours(pistes.map(p => p.symbole));
    suivi.pret.then(() => { coursRecus = true; if (!annule) majPrix(); });
    for (const p of pistes) {
      evolution1an(p.symbole).then(e => {
        if (annule) return;
        const n = evol.get(p.isin);
        n.textContent = e ? `${pct(e.pct)}${e.complet ? ' sur 1 an' : ' depuis l\'intro.'}` : '1 an : non disponible';
        n.className = `gain ${e ? sens(e.pct) : 'neutre'}`;
      });
    }
  }).catch(() => {
    if (annule) return;
    vider(vue, etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Pistes indisponibles pour l\'instant.'),
      el('button', { class: 'bouton', type: 'button', onclick: () => location.reload() }, 'Réessayer')));
  });

  return () => { annule = true; desabonner?.(); suivi?.arreter(); };
}

// --- Fiche d'une piste ----------------------------------------------------------------------
function fiche(vue, id) {
  vider(vue, el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'), chargement(6));
  let annule = false;
  let desabonner = null;
  let suivi = null;

  Promise.all([api.lirePistes('active'), api.lirePistes('sortie')]).then(([actives, sorties]) => {
    if (annule) return;
    const p = [...actives, ...sorties].find(x => String(x.id) === id);
    if (!p) {
      vider(vue, el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'),
        etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Cette piste n\'existe plus.')));
      return;
    }
    const parIsin = proprietaires();
    const qui = parIsin.get(p.isin) ?? [];
    const nCours = el('span', { class: 'v' }, '—');
    const nCoursEtiquette = el('span', { class: 'etiquette' }, 'Cours');
    const nEvol = el('span', { class: 'v' }, '…');
    const nEvolEtiquette = el('span', { class: 'etiquette' }, '1 an');
    const zoneCourbe = el('div', { class: 'graphique' }, el('div', { class: 'squelette', style: 'height:76px' }));
    const legende = el('span', { class: 'discret' });
    const newsZone = el('div', {}, chargement(2));
    const case_ = (etiquette, valeur, classe = '') => el('div', {},
      typeof etiquette === 'string' ? el('span', { class: 'etiquette' }, etiquette) : etiquette,
      valeur instanceof Node ? valeur : el('span', { class: `v ${classe}` }, valeur));
    const r = p.resultats;
    const croissance = p.croissance_ventes_pct;

    vider(vue,
      el('a', { class: 'retour', href: p.statut === 'active' ? '#/pistes' : '#/pistes/historique' }, '← ', p.statut === 'active' ? 'Pistes' : 'Anciennes pistes'),
      el('section', { class: 'apparait' },
        el('h1', { class: 'fiche-titre' }, p.nom, estNouvelle(p) && p.statut === 'active' ? el('span', { class: 'tag vert' }, 'Nouveau') : null),
        el('p', { class: 'discret', style: 'margin:0' }, p.isin),
        p.resume ? el('p', { class: 'texte-courant fiche-resume' }, p.resume) : null,
        el('p', { class: 'etiquette', style: 'margin:10px 0 0' }, nomSecteur[p.secteur] ?? p.secteur,
          p.statut !== 'active' ? (dateValide(p.sortie_le) ? ` · sortie le ${dateCourte(p.sortie_le)}` : ' · sortie') : ''),
        el('div', { class: 'grille-chiffres' },
          case_(nCoursEtiquette, nCours),
          case_(nEvolEtiquette, nEvol),
          case_('Croissance des ventes', croissance === null || croissance === undefined ? 'non disponible' : pct(croissance), sens(croissance)),
          case_('Rentable', ouiNon(p.rentable, 'Oui', 'Pas encore'))),
        zoneCourbe,
        el('div', { class: 'plages' }, legende)),

      el('section', { class: 'encadre-pour-contre', 'aria-label': 'Raisons et risques' },
        el('h2', { class: 'etiquette pour' }, 'Pourquoi elle est suivie'),
        el('ul', { class: 'points' }, (p.raisons ?? []).map(t => el('li', {}, t))),
        el('h2', { class: 'etiquette contre' }, 'Ce qui peut mal tourner'),
        el('ul', { class: 'points' }, (p.risques ?? []).map(t => el('li', {}, t)))),

      el('div', { class: 'titre-section' }, el('span', { class: 'etiquette' }, 'Derniers résultats')),
      blocResultats(r),

      el('div', { class: 'titre-section' }, el('span', { class: 'etiquette' }, 'Repères')),
      el('dl', { class: 'reperes' },
        el('dt', {}, 'Prochaine date'),
        el('dd', {}, p.prochaine_date?.date ? `${dateCourte(p.prochaine_date.date)} · ${p.prochaine_date.quoi}` : 'non disponible'),
        el('dt', {}, 'Sur Trade Republic'), el('dd', {}, ouiNon(p.trade_republic)),
        el('dt', {}, 'Éligible au PEA'), el('dd', {}, ouiNon(p.eligible_pea)),
        el('dt', {}, 'Qui en a'), el('dd', {}, qui.length ? qui.join(', ') : 'Personne')),

      el('div', { class: 'titre-section' }, el('span', { class: 'etiquette' }, 'Dernières news')),
      newsZone,

      p.sources?.length ? el('details', { class: 'sources' },
        el('summary', { class: 'etiquette' }, `Sources (${p.sources.length})`),
        el('ul', {}, p.sources.map(s => el('li', {}, lienSur(s.url, s.titre), el('span', { class: 'discret' }, ` · ${dateCourte(s.date)}`))))) : null,
      mention());

    let coursRecus = false;
    const majCours = () => {
      const c = etat.cours[p.symbole];
      if (c) majTexte(nCours, euros(c.prix_eur));
      else if (coursRecus || !p.symbole) majTexte(nCours, 'non disponible');
      nCoursEtiquette.textContent = c?.maj_cours ? `Cours · ${heure(c.maj_cours)}` : 'Cours';
    };
    majCours();
    desabonner = abonner(quoi => { if (quoi === 'cours') majCours(); });
    suivi = suivreCours([p.symbole]);
    suivi.pret.then(() => { coursRecus = true; if (!annule) majCours(); });

    evolution1an(p.symbole).then(e => {
      if (annule) return;
      nEvol.textContent = e ? pct(e.pct) : 'non disponible';
      nEvol.className = `v ${e ? sens(e.pct) : ''}`;
      if (e && !e.complet) nEvolEtiquette.textContent = 'Depuis l’intro en bourse';
      if (!e) { vider(zoneCourbe); return; }
      vider(zoneCourbe, courbe(e.points.map(x => x[1]), { couleur: e.pct >= 0 ? 'var(--vert)' : 'var(--rouge)' }));
      legende.replaceChildren(el('span', { class: sens(e.pct) }, pct(e.pct)), e.complet ? ' sur 1 an' : ' depuis l\'introduction en bourse');
    });

    api.lireNews({ isin: p.isin, limite: 3 }).then(items => {
      if (annule) return;
      vider(newsZone, items.length
        ? el('ul', { class: 'liste-news' }, items.map(n => articleNews(n, parIsin, new Set())))
        : el('p', { class: 'discret' }, 'Aucune news récente sur cette entreprise.'));
    }).catch(() => { if (!annule) vider(newsZone, el('p', { class: 'discret' }, 'News indisponibles pour l\'instant.')); });
  }).catch(() => {
    if (annule) return;
    vider(vue, el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'),
      etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Piste indisponible pour l\'instant.')));
  });

  return () => { annule = true; desabonner?.(); suivi?.arreter(); };
}

function blocResultats(r) {
  if (!r || (r.ca_montant === null && !r.phrase)) {
    return el('p', { class: 'discret' }, 'Résultats non disponibles.');
  }
  const reference = r.variation_pct ?? r.variation_montant ?? null;
  const hausse = reference === null ? null : reference >= 0;
  const attentes = { mieux: 'mieux que prévu', moins_bien: 'moins bien que prévu', conforme: 'conforme aux prévisions' }[r.vs_attentes];
  const variation = [
    r.variation_montant !== null && r.variation_montant !== undefined ? montantCompact(r.variation_montant, r.ca_devise, true) : null,
    r.variation_pct !== null && r.variation_pct !== undefined ? pct(r.variation_pct) : null,
  ].filter(Boolean).join(' · ');
  return el('div', { class: 'resultats' },
    el('div', { class: 'resultats-haut' },
      hausse === null ? null : el('span', { class: `fleche ${hausse ? 'hausse' : 'baisse'}`, 'aria-hidden': 'true' }, hausse ? '▲' : '▼'),
      montantCompact(r.ca_montant, r.ca_devise)
        ? el('span', { class: 'resultats-montant' }, montantCompact(r.ca_montant, r.ca_devise))
        : el('span', { class: 'discret' }, 'Montant non disponible'),
      r.periode ? el('span', { class: 'discret' }, r.periode) : null),
    variation ? el('p', { class: `resultats-variation ${hausse === null ? 'neutre' : hausse ? 'hausse' : 'baisse'}` },
      `${variation} sur un an`) : null,
    r.phrase ? el('p', { class: 'texte-courant', style: 'margin:8px 0 0' }, r.phrase) : null,
    attentes ? el('span', { class: `tag ${r.vs_attentes === 'mieux' ? 'vert' : r.vs_attentes === 'moins_bien' ? 'rouge' : ''}`, style: 'margin:10px 0 0' }, attentes) : null);
}

// --- Historique -----------------------------------------------------------------------------
function historique(vue) {
  vider(vue, el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'), chargement(4));
  let annule = false;
  let desabonner = null;
  let suivi = null;

  api.lirePistes('sortie').then(anciennes => {
    if (annule) return;
    if (!anciennes.length) {
      vider(vue, el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'), el('h1', { class: 'fiche-titre' }, 'Anciennes pistes'),
        etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Aucune ancienne piste pour l\'instant.')));
      return;
    }
    const noeuds = new Map();
    vider(vue,
      el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'),
      el('h1', { class: 'fiche-titre' }, 'Anciennes pistes'),
      el('p', { class: 'discret', style: 'margin:0 0 8px' }, 'Ce que le cours a fait depuis l\'entrée de chaque piste.'),
      el('ul', { class: 'liste-lignes apparait' }, anciennes.map(p => {
        const n = el('span', { class: 'gain neutre' }, '—');
        noeuds.set(p.id, n);
        return el('li', { class: 'ligne' },
          el('a', { href: `#/pistes/${p.id}` },
            el('span', { class: 'nom' }, el('span', { class: 'nom-texte' }, p.nom)),
            n,
            el('span', { class: 'detail' }, `entrée ${dateValide(p.entree_le) ? dateCourte(p.entree_le) : '—'} · sortie ${dateValide(p.sortie_le) ? dateCourte(p.sortie_le) : '—'}`),
            el('span', { class: 'detail', style: 'text-align:right' }, nomSecteur[p.secteur] ?? '')));
      })),
      mention());
    let coursRecus = false;
    const maj = () => {
      for (const p of anciennes) {
        const c = etat.cours[p.symbole];
        const n = noeuds.get(p.id);
        if (!c || !(p.cours_entree_eur > 0)) {
          majTexte(n, coursRecus || !p.symbole || !(p.cours_entree_eur > 0) ? 'non disponible' : '—', 'gain neutre');
          continue;
        }
        const v = (c.prix_eur / p.cours_entree_eur - 1) * 100;
        majTexte(n, pct(v), `gain ${sens(v)}`);
      }
    };
    maj();
    desabonner = abonner(quoi => { if (quoi === 'cours') maj(); });
    suivi = suivreCours(anciennes.map(p => p.symbole));
    suivi.pret.then(() => { coursRecus = true; if (!annule) maj(); });
  }).catch(() => {
    if (annule) return;
    vider(vue, el('a', { class: 'retour', href: '#/pistes' }, '← Pistes'),
      etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Historique indisponible pour l\'instant.')));
  });

  return () => { annule = true; desabonner?.(); suivi?.arreter(); };
}
