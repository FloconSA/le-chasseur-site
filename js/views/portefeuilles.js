// Écran « Portefeuilles » : sélecteur de personnes, résumé, courbe, lignes par compte, fiche d'une ligne.
import { el, vider, sens, lienSur } from '../dom.js';
import { etat, abonner, lignesDe, personne, serieDe } from '../store.js';
import { resumerPortefeuille, valoriserLigne, courbePortefeuille, couvrePlage } from '../calc.js';
import { euros, pct, heure, parts, dateCourte } from '../format.js';
import { courbe, majTexte, etatVide, chargement } from '../ui.js';
import { moi, aller } from '../app.js';
import { ouvrirAjout, ouvrirModification, confirmerSuppression, ouvrirRenommage } from './edition.js';
import * as api from '../api.js';

const QUINZE_MIN = 15 * 60 * 1000;
const PLAGES = [['1S', '1 SEMAINE'], ['1M', '1 MOIS'], ['1A', '1 AN']];
let plageChoisie = '1M';

const libelleGain = (e, p) => (e === null ? '—' : `${euros(e, true)}${p === null || p === undefined ? '' : ` · ${pct(p)}`}`);

export function rendre(vue, { personneId, ligneId }) {
  if (!personne(personneId)) { aller(`/portefeuilles/${moi()}`); return null; }
  if (ligneId) return ficheLigne(vue, personneId, ligneId);
  return ecranPortefeuille(vue, personneId);
}

// --- Écran principal ------------------------------------------------------------------------
function ecranPortefeuille(vue, personneId) {
  const selecteur = el('nav', { class: 'personnes', 'aria-label': 'Choisir un portefeuille' });
  const valeur = el('div', { class: 'valeur-totale' });
  const gainMontant = el('span', { class: 'montant' });
  const gainPct = el('span', { class: 'pct' });
  const jourMontant = el('div', { class: 'montant' });
  const noteCours = el('p', { class: 'note-cours discret', hidden: true });
  const zoneCourbe = el('div', { class: 'graphique' });
  const legendeCourbe = el('span', { class: 'discret' });
  const boutonsPlage = PLAGES.map(([code, texte]) => el('button', {
    type: 'button', 'aria-pressed': String(code === plageChoisie),
    onclick: () => { plageChoisie = code; boutonsPlage.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.plage === code))); dessinerCourbe(); },
    dataset: { plage: code },
  }, texte));
  const lignesZone = el('div');
  const zonePlages = el('div', { class: 'plages' }, legendeCourbe,
    el('div', { class: 'plages-boutons', role: 'group', 'aria-label': 'Période de la courbe' }, boutonsPlage));
  const blocJour = el('div', { class: 'chiffre-jour' }, el('p', { class: 'etiquette', style: 'margin:0 0 4px' }, 'Aujourd’hui'), jourMontant);

  vider(vue,
    selecteur,
    el('section', { class: 'resume apparait', 'aria-label': 'Résumé du portefeuille' },
      el('p', { class: 'etiquette', style: 'margin:0' }, 'Valeur totale'),
      valeur,
      el('div', { class: 'chiffres-cle' },
        el('div', { class: 'chiffre-gain' }, el('p', { class: 'etiquette', style: 'margin:0 0 4px' }, 'Gain depuis l\'achat'), el('div', {}, gainMontant, gainPct)),
        blocJour),
      noteCours,
      zoneCourbe,
      zonePlages),
    lignesZone,
    el('div', { class: 'actions', style: 'flex-direction:column' },
      el('button', { class: 'bouton principal large', type: 'button', onclick: () => ouvrirAjout(personneId) }, '+ Ajouter une ligne'),
      el('button', { class: 'bouton large', type: 'button', style: 'border-color:transparent;color:var(--texte-3)', onclick: () => ouvrirRenommage(personneId) },
        `Modifier le prénom de ${personne(personneId).prenom}`)),
  );

  let signatureCourbe = '';
  async function dessinerCourbe(force = false) {
    const lignes = lignesDe(personneId);
    const cotees = lignes.filter(l => l.symbole && l.parts > 0);
    const signature = `${plageChoisie}|${cotees.map(l => `${l.symbole}:${l.parts}`).join(',')}|${lignes.length}`;
    if (!force && signature === signatureCourbe) return;
    signatureCourbe = signature;
    if (!cotees.length) { vider(zoneCourbe); legendeCourbe.textContent = ''; return; }
    vider(zoneCourbe, el('div', { class: 'squelette', style: 'height:76px' }));
    const plage = plageChoisie;
    const symboles = [...new Set(cotees.map(l => l.symbole))];
    const listes = await Promise.all(symboles.map(s => serieDe(s, plage)));
    if (signature !== signatureCourbe) return; // l'utilisateur a changé de période entre-temps
    const series = Object.fromEntries(symboles.map((s, i) => [s, listes[i]]));
    const points = courbePortefeuille(lignes, series);
    const recentes = cotees.filter(l => series[l.symbole]?.length && !couvrePlage(series[l.symbole], plage, new Date()));
    if (points.length < 2) {
      vider(zoneCourbe, el('div', { class: 'vide discret' }, 'Courbe indisponible pour l\'instant'));
      legendeCourbe.textContent = '';
      return;
    }
    const valeurs = points.map(p => p[1]);
    const monte = valeurs[valeurs.length - 1] >= valeurs[0];
    vider(zoneCourbe, courbe(valeurs, { couleur: monte ? 'var(--vert)' : 'var(--rouge)' }));
    const variation = (valeurs[valeurs.length - 1] / valeurs[0] - 1) * 100;
    legendeCourbe.replaceChildren(
      el('span', { class: sens(variation) }, pct(variation)),
      ' valeur des lignes actuelles',
      recentes.length ? ` · ${[...new Set(recentes.map(l => l.libelle))].join(', ')} : depuis l'introduction en bourse` : '');
  }

  function maj() {
    const maintenant = new Date();
    // Sélecteur : soi d'abord, puis les autres dans l'ordre.
    const ordre = [...etat.personnes].sort((a, b) => (a.id === moi() ? -1 : b.id === moi() ? 1 : a.ordre - b.ordre));
    vider(selecteur, ordre.map(p => {
      const r = resumerPortefeuille(lignesDe(p.id), etat.cours, maintenant);
      return el('button', {
        type: 'button', class: 'personne', 'aria-current': String(p.id === personneId),
        onclick: () => aller(`/portefeuilles/${p.id}`),
      }, el('span', { class: 'nom' }, p.prenom),
      el('span', { class: `perf ${r.gain_pct === null ? 'neutre' : sens(r.gain_pct)}` }, r.gain_pct === null ? '—' : pct(r.gain_pct)));
    }));

    const r = resumerPortefeuille(lignesDe(personneId), etat.cours, maintenant);
    majTexte(valeur, euros(r.total_eur));
    majTexte(gainMontant, euros(r.gain_eur, true), `montant ${sens(r.gain_eur)}`);
    majTexte(gainPct, r.gain_pct === null ? '' : pct(r.gain_pct), `pct ${sens(r.gain_pct)}`);
    majTexte(jourMontant, `${euros(r.jour_eur, true)}${r.jour_pct === null ? '' : ` · ${pct(r.jour_pct)}`}`, `montant ${sens(r.jour_eur)}`);

    const vieux = r.maj_plus_ancienne && maintenant - new Date(r.maj_plus_ancienne) > QUINZE_MIN;
    noteCours.hidden = !vieux;
    if (vieux) noteCours.textContent = `Bourse fermée ou en pause pour certaines lignes : cours à ${heure(r.maj_plus_ancienne)} (Paris).`;

    const vide = !r.groupes.length;
    zonePlages.hidden = vide;
    zoneCourbe.hidden = vide;
    blocJour.hidden = vide;
    if (vide) {
      vider(lignesZone, etatVide(
        el('p', { class: 'texte-courant', style: 'margin:0' }, 'Aucune ligne pour l\'instant.'),
        el('p', { class: 'discret', style: 'margin:0' }, 'Ajoute les actions, ETF ou cryptos de ce portefeuille avec le bouton ci-dessous.')));
    } else {
      vider(lignesZone,
        r.groupes.map(g => el('section', { 'aria-label': g.libelle_compte },
          el('div', { class: 'titre-section' },
            el('span', { class: 'etiquette' }, g.libelle_compte),
            el('span', { class: 'groupe-total' },
              el('span', { class: 'montant' }, euros(g.sous_total_eur)), ' ',
              el('span', { class: `discret ${sens(g.gain_eur)}` }, euros(g.gain_eur, true)))),
          el('ul', { class: 'liste-lignes' }, g.lignes.map(l => ligneListe(personneId, l))))),
        r.exclues ? el('p', { class: 'alerte' },
          `${r.exclues} ligne${r.exclues > 1 ? 's ne sont' : ' n\'est'} pas comptée${r.exclues > 1 ? 's' : ''} dans le total : à compléter ou cours indisponible.`) : null);
    }
    dessinerCourbe();
  }

  maj();
  const desabonner = abonner(quoi => { if (quoi === 'cours' || quoi === 'lignes') maj(); });
  return desabonner;
}

function ligneListe(personneId, l) {
  let detail;
  if (l.compte === 'LIQUIDITES') detail = 'liquidités';
  else if (l.etat === 'a_completer') detail = 'à compléter';
  else if (l.etat === 'sans_cours') detail = 'cours indisponible';
  else detail = `${parts(l.parts)} part${l.parts > 1 ? 's' : ''}${l.perime ? ` · cours ${heure(l.maj_cours)}` : ''}`;
  const gain = l.compte === 'LIQUIDITES' || l.etat !== 'ok' ? '' : libelleGain(l.gain_eur, l.gain_pct);
  return el('li', { class: 'ligne' },
    el('a', { href: `#/portefeuilles/${personneId}/${l.id}` },
      el('span', { class: 'nom' }, el('span', { class: 'nom-texte' }, l.libelle), l.estime ? el('span', { class: 'tag' }, 'estimé') : null),
      el('span', { class: 'valeur' }, l.etat === 'ok' ? euros(l.valeur_eur) : '—'),
      el('span', { class: `detail${l.etat === 'ok' ? '' : ' baisse'}` }, detail),
      el('span', { class: `gain ${sens(l.gain_eur)}` }, gain)));
}

// --- Fiche d'une ligne ----------------------------------------------------------------------------
function ficheLigne(vue, personneId, ligneId) {
  const ligne = () => etat.lignes.find(l => l.id === ligneId);
  if (!ligne()) {
    vider(vue, etatVide(el('p', { class: 'texte-courant', style: 'margin:0' }, 'Cette ligne n\'existe plus.'),
      el('a', { class: 'bouton', href: `#/portefeuilles/${personneId}` }, 'Retour au portefeuille')));
    return null;
  }
  const chiffres = el('div', { class: 'grille-chiffres' });
  const zoneCourbe = el('div', { class: 'graphique' });
  const legende = el('span', { class: 'discret' });
  const newsZone = el('div', {}, chargement(2));
  const titre = el('h1', { class: 'fiche-titre' });
  const sousTitre = el('p', { class: 'discret', style: 'margin:0' });

  vider(vue,
    el('a', { class: 'retour', href: `#/portefeuilles/${personneId}` }, '← ', personne(personneId).prenom),
    el('section', { class: 'apparait' }, titre, sousTitre, chiffres, zoneCourbe, el('div', { class: 'plages' }, legende)),
    el('div', { class: 'titre-section' }, el('span', { class: 'etiquette' }, 'Dernières news')),
    newsZone,
    el('div', { class: 'actions' },
      el('button', { class: 'bouton', type: 'button', onclick: () => ouvrirModification(ligne()) }, 'Modifier'),
      el('button', { class: 'bouton danger', type: 'button', onclick: () => confirmerSuppression(ligne()) }, 'Supprimer')));

  const case_ = (etiquette, valeur, classe = '') => el('div', {}, el('span', { class: 'etiquette' }, etiquette), el('span', { class: `v ${classe}` }, valeur));

  function maj() {
    const l = ligne();
    if (!l) { aller(`/portefeuilles/${personneId}`); return; }
    const c = etat.cours[l.symbole];
    const v = valoriserLigne(l, c, new Date());
    titre.textContent = l.libelle;
    sousTitre.textContent = [l.isin, { CTO: 'Compte-titres', PEA: 'PEA', CRYPTO: 'Crypto', LIQUIDITES: 'Liquidités' }[l.compte], l.estime ? 'montant estimé' : null]
      .filter(Boolean).join(' · ');
    const pru = l.parts > 0 && l.investi_eur !== null ? l.investi_eur / l.parts : null;
    vider(chiffres,
      case_('Valeur', v.valeur_eur === null ? '—' : euros(v.valeur_eur)),
      case_('Gain depuis l\'achat', libelleGain(v.gain_eur, v.gain_pct), sens(v.gain_eur)),
      l.compte === 'LIQUIDITES' ? null : case_('Parts', l.parts ? parts(l.parts) : 'à compléter'),
      l.compte === 'LIQUIDITES' ? null : case_('Prix d\'achat moyen', pru === null ? '—' : euros(pru)),
      l.compte === 'LIQUIDITES' ? null : case_(c?.maj_cours ? `Cours · ${heure(c.maj_cours)}` : 'Cours', c ? euros(c.prix_eur) : 'indisponible'),
      l.compte === 'LIQUIDITES' ? null : case_('Aujourd\'hui', v.jour_eur === null ? '—' : euros(v.jour_eur, true), sens(v.jour_eur)));
  }

  async function courbeLigne() {
    const l = ligne();
    if (!l?.symbole) return;
    vider(zoneCourbe, el('div', { class: 'squelette', style: 'height:76px' }));
    const pts = await serieDe(l.symbole, '1A');
    if (pts.length < 2) { vider(zoneCourbe); return; }
    const valeurs = pts.map(p => p[1]);
    const variation = (valeurs[valeurs.length - 1] / valeurs[0] - 1) * 100;
    vider(zoneCourbe, courbe(valeurs, { couleur: variation >= 0 ? 'var(--vert)' : 'var(--rouge)' }));
    legende.replaceChildren(el('span', { class: sens(variation) }, pct(variation)),
      couvrePlage(pts, '1A', new Date()) ? ' sur 1 an' : ' depuis l\'introduction en bourse');
  }

  async function newsLigne() {
    const l = ligne();
    if (!l?.isin) { vider(newsZone, el('p', { class: 'discret' }, 'Pas de news : cette ligne n\'a pas de code ISIN.')); return; }
    try {
      const items = await api.lireNews({ isin: l.isin, limite: 3 });
      vider(newsZone, items.length
        ? el('ul', { class: 'liste-lignes' }, items.map(n => el('li', { class: 'ligne', style: 'padding:12px 0' },
          el('p', { style: 'margin:0 0 4px;font-family:var(--sans);font-size:15px' }, lienSur(n.source_url, n.titre)),
          el('p', { class: 'discret', style: 'margin:0' }, `${n.source_nom} · ${dateCourte(n.publie_le)}`))))
        : el('p', { class: 'discret' }, 'Aucune news récente sur cette ligne.'));
    } catch { vider(newsZone, el('p', { class: 'discret' }, 'News indisponibles pour l\'instant.')); }
  }

  maj();
  courbeLigne();
  newsLigne();
  return abonner(quoi => { if (quoi === 'cours' || quoi === 'lignes') maj(); });
}
