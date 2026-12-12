// Ajouter, modifier, supprimer une ligne ; changer un prénom. Toujours avec un bandeau « Annuler » de 10 s.
import { el, vider } from '../dom.js';
import { personne, rechargerLignes, rechargerPersonnes } from '../store.js';
import { validerSaisie, lireNombre } from '../saisie.js';
import { ouvrirFeuille, fermerFeuille, bandeau } from '../ui.js';
import { euros, parts as fParts } from '../format.js';
import { aller } from '../app.js';
import * as api from '../api.js';

const COMPTES = [['CTO', 'COMPTE-TITRES'], ['PEA', 'PEA'], ['CRYPTO', 'CRYPTO'], ['LIQUIDITES', 'LIQUIDITÉS']];
const CRYPTOS = [
  { symbole: 'BTC-EUR', nom: 'Bitcoin', place: 'CRYPTO', devise: 'EUR' },
  { symbole: 'ETH-EUR', nom: 'Ethereum', place: 'CRYPTO', devise: 'EUR' },
  { symbole: 'SOL-EUR', nom: 'Solana', place: 'CRYPTO', devise: 'EUR' },
];

function champ(etiquette, controle, { aide, nom } = {}) {
  const erreur = el('span', { class: 'erreur', role: 'alert' });
  const id = `champ-${nom ?? Math.random().toString(36).slice(2, 7)}`;
  controle.id = id;
  const n = el('div', { class: 'champ', dataset: { nom: nom ?? '' } },
    el('label', { class: 'etiquette', for: id }, etiquette), controle, aide ? el('span', { class: 'aide' }, aide) : null, erreur);
  n.erreur = t => { erreur.textContent = t ?? ''; };
  return n;
}

const entree = (attrs = {}) => el('input', { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...attrs });
const nombre = (attrs = {}) => entree({ inputmode: 'decimal', ...attrs });

function segments(options, valeur, auChoix) {
  const boutons = options.map(([code, texte]) => el('button', {
    type: 'button', 'aria-pressed': String(code === valeur), dataset: { code },
    onclick: () => { boutons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.code === code))); auChoix(code); },
  }, texte));
  const colonnes = options.length === 4 ? 2 : options.length;
  return el('div', { class: 'segments', role: 'group', style: `grid-template-columns:repeat(${colonnes},1fr)` }, boutons);
}

const messageErreur = e => (e instanceof api.LigneSupprimee ? e.message : `Enregistrement impossible : ${e.message}`);

// --- Formulaire commun (ajout et modification) -----------------------------------------------------
function formulaire({ titre, personneId, ligne = null, auValider }) {
  const etatForm = {
    compte: ligne?.compte ?? 'CTO',
    compteLiquidites: /\(CTO\)/.test(ligne?.libelle ?? '') ? 'CTO' : 'PEA',
    valeur: ligne?.symbole ? { symbole: ligne.symbole, nom: ligne.libelle, devise: ligne.devise, isin: ligne.isin } : null,
  };

  const recherche = entree({ type: 'search', placeholder: 'ex. Nvidia ou US67066G1040', enterkeyhint: 'search' });
  const listeCandidats = el('ul', { class: 'candidats' });
  const nom = entree({ maxlength: '80', autocapitalize: 'words' });
  const isin = entree({ maxlength: '12', autocapitalize: 'characters', placeholder: 'facultatif' });
  const partsIn = nombre({ placeholder: 'ex. 4,208839' });
  const prixIn = nombre({ placeholder: 'ex. 428,16' });
  const investiIn = nombre({ placeholder: 'ex. 1 802,06' });
  const montantLiq = nombre({ placeholder: 'ex. 5,30' });
  const message = el('p', { class: 'erreur', role: 'alert', style: 'color:var(--rouge);font-size:13px;margin:14px 0 0' });
  const boutonValider = el('button', { class: 'bouton principal', type: 'submit' }, 'Enregistrer');

  if (ligne) {
    nom.value = ligne.libelle;
    isin.value = ligne.isin ?? '';
    partsIn.value = ligne.parts ?? '';
    investiIn.value = ligne.investi_eur ?? '';
    montantLiq.value = ligne.investi_eur ?? '';
  }

  const blocRecherche = champ('Nom ou code ISIN', recherche, {
    nom: 'recherche',
    aide: 'Le code ISIN est dans Trade Republic : touche la ligne, puis « À propos ».',
  });
  blocRecherche.append(listeCandidats);
  const blocNom = champ('Nom affiché', nom, { nom: 'libelle' });
  const blocIsin = champ('Code ISIN', isin, { nom: 'isin', aide: 'Sert à afficher les news de cette valeur.' });
  const blocParts = champ('Nombre de parts', partsIn, {
    nom: 'parts', aide: 'Le nombre exact est dans Trade Republic : touche la ligne, puis « Position ».',
  });
  const blocPrix = champ('Prix d\'achat moyen par part (€)', prixIn, { nom: 'prix_achat' });
  const blocInvesti = champ('… ou montant investi total (€)', investiIn, { nom: 'investi' });
  const blocLiq = el('div', {},
    el('div', { class: 'champ' }, el('span', { class: 'etiquette' }, 'Sur quel compte ?'),
      segments([['PEA', 'PEA'], ['CTO', 'COMPTE-TITRES']], etatForm.compteLiquidites, c => { etatForm.compteLiquidites = c; })),
    champ('Montant (€)', montantLiq, { nom: 'investi-liq' }));

  prixIn.addEventListener('input', () => { if (prixIn.value) investiIn.value = ''; });
  investiIn.addEventListener('input', () => { if (investiIn.value) prixIn.value = ''; });

  function afficherValeur() {
    vider(listeCandidats);
    if (!etatForm.valeur) return;
    listeCandidats.append(el('li', {}, el('button', { type: 'button', 'aria-pressed': 'true' },
      el('span', {}, etatForm.valeur.nom), el('span', { class: 'place' }, `${etatForm.valeur.symbole} · ${etatForm.valeur.place ?? etatForm.valeur.devise ?? ''}`))));
  }

  function choisir(c, isinConnu) {
    etatForm.valeur = c;
    nom.value = nettoyerNom(c.nom);
    if (isinConnu) isin.value = isinConnu;
    afficherValeur();
    blocRecherche.erreur('');
  }

  async function lancerRecherche() {
    const q = recherche.value.trim();
    if (q.length < 2) return;
    vider(listeCandidats, el('li', { class: 'discret' }, 'Recherche…'));
    try {
      const r = await api.chercher(q);
      const estIsin = /^[A-Za-z]{2}[A-Za-z0-9]{9}\d$/.test(q);
      if (r.choix) { choisir(r.candidats.find(c => c.symbole === r.choix), q.toUpperCase()); return; }
      if (!r.candidats.length) { vider(listeCandidats, el('li', { class: 'discret' }, 'Rien trouvé. Essaie le code ISIN.')); return; }
      vider(listeCandidats, r.candidats.slice(0, 6).map(c => el('li', {}, el('button', {
        type: 'button', onclick: () => choisir(c, estIsin ? q.toUpperCase() : null),
      }, el('span', {}, c.nom), el('span', { class: 'place' }, `${c.symbole} · ${c.place}`)))));
    } catch {
      vider(listeCandidats, el('li', { class: 'discret' }, 'Recherche impossible pour l\'instant. Réessaie.'));
    }
  }
  recherche.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); lancerRecherche(); } });
  recherche.addEventListener('search', lancerRecherche);
  const boutonChercher = el('button', { class: 'bouton', type: 'button', style: 'margin-top:8px', onclick: lancerRecherche }, 'Chercher');
  blocRecherche.insertBefore(boutonChercher, listeCandidats);

  const zoneValeur = el('div');
  function afficherCompte() {
    const liq = etatForm.compte === 'LIQUIDITES';
    const crypto = etatForm.compte === 'CRYPTO';
    if (liq) { vider(zoneValeur, blocLiq); return; }
    if (ligne) {
      vider(zoneValeur, el('div', { class: 'champ' }, el('span', { class: 'etiquette' }, 'Valeur'), listeCandidats),
        blocNom, blocIsin, blocParts, blocPrix, blocInvesti);
      afficherValeur();
      return;
    }
    if (crypto) {
      vider(zoneValeur, el('div', { class: 'champ' }, el('span', { class: 'etiquette' }, 'Quelle crypto ?'),
        el('ul', { class: 'candidats' }, CRYPTOS.map(c => el('li', {}, el('button', {
          type: 'button', 'aria-pressed': String(etatForm.valeur?.symbole === c.symbole),
          onclick: ev => {
            etatForm.valeur = c; nom.value = c.nom;
            ev.currentTarget.closest('ul').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
          },
        }, el('span', {}, c.nom), el('span', { class: 'place' }, c.symbole)))))),
      blocParts, blocPrix, blocInvesti);
      return;
    }
    vider(zoneValeur, blocRecherche, blocNom, blocIsin, blocParts, blocPrix, blocInvesti);
    afficherValeur();
  }

  const form = el('form', { novalidate: true },
    el('div', { class: 'champ' }, el('span', { class: 'etiquette' }, 'Compte'),
      segments(COMPTES, etatForm.compte, c => {
        if ((c === 'CRYPTO') !== (etatForm.compte === 'CRYPTO') && !ligne) etatForm.valeur = null;
        etatForm.compte = c; afficherCompte();
      })),
    zoneValeur,
    message,
    el('div', { class: 'actions' },
      el('button', { class: 'bouton', type: 'button', onclick: fermerFeuille }, 'Fermer'),
      boutonValider));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    [blocRecherche, blocNom, blocIsin, blocParts, blocPrix, blocInvesti].forEach(b => b.erreur(''));
    message.textContent = '';
    const r = validerSaisie({
      compte: etatForm.compte,
      compte_liquidites: etatForm.compteLiquidites,
      libelle: nom.value,
      isin: isin.value,
      symbole: etatForm.valeur?.symbole,
      devise: etatForm.valeur?.devise,
      parts: partsIn.value,
      prix_achat: prixIn.value,
      investi: etatForm.compte === 'LIQUIDITES' ? montantLiq.value : investiIn.value,
    });
    if (!r.ok) {
      const ou = { symbole: blocRecherche, libelle: blocNom, isin: blocIsin, parts: blocParts, investi: etatForm.compte === 'LIQUIDITES' ? blocLiq.querySelector('.champ:last-child') : blocInvesti };
      for (const [k, t] of Object.entries(r.erreurs)) (ou[k] ?? { erreur: () => { message.textContent = t; } }).erreur(t);
      if (r.erreurs.symbole && etatForm.compte === 'CRYPTO') message.textContent = 'Choisis la crypto.';
      return;
    }
    boutonValider.disabled = true;
    try {
      await auValider(r.ligne);
    } catch (err) {
      message.textContent = messageErreur(err);
      boutonValider.disabled = false;
    }
  });

  afficherCompte();
  ouvrirFeuille(titre, form);
}

// « NVIDIA Corporation » → « NVIDIA » ; garde les noms courts tels quels.
function nettoyerNom(n) {
  return String(n ?? '').replace(/\s+(Corporation|Corp\.?|Inc\.?|S\.A\.|SA|N\.V\.|PLC|AG|SE|Ltd\.?|Holdings?|Incorporated)$/i, '').trim().slice(0, 80);
}

// --- Actions ---------------------------------------------------------------------------------
export function ouvrirAjout(personneId) {
  formulaire({
    titre: `Ajouter · ${personne(personneId).prenom}`,
    personneId,
    auValider: async ligne => {
      const cree = await api.ajouterLigne({ ...ligne, personne_id: personneId });
      fermerFeuille();
      await rechargerLignes();
      bandeau('Ligne ajoutée', async () => {
        try { await api.supprimerLigne(cree.id); } catch { /* déjà supprimée */ }
        await rechargerLignes();
      });
    },
  });
}

export function ouvrirModification(ligne) {
  const avant = { ...ligne };
  formulaire({
    titre: 'Modifier la ligne',
    personneId: ligne.personne_id,
    ligne,
    auValider: async nouvelle => {
      await api.modifierLigne(ligne.id, nouvelle);
      fermerFeuille();
      await rechargerLignes();
      bandeau('Ligne modifiée', async () => { await api.restaurerLigne(ligne.id, avant); await rechargerLignes(); });
    },
  });
}

export function confirmerSuppression(ligne) {
  const avant = { ...ligne };
  const message = el('p', { class: 'erreur', role: 'alert', style: 'color:var(--rouge);font-size:13px' });
  const resume = ligne.compte === 'LIQUIDITES'
    ? `${ligne.libelle} · ${euros(ligne.investi_eur ?? 0)}`
    : `${ligne.libelle}${ligne.parts ? ` · ${fParts(ligne.parts)} part${ligne.parts > 1 ? 's' : ''}` : ''}`;
  ouvrirFeuille('Supprimer cette ligne ?',
    el('p', { class: 'texte-courant' }, resume),
    el('p', { class: 'discret' }, 'Tu pourras annuler pendant 10 secondes.'),
    message,
    el('div', { class: 'actions' },
      el('button', { class: 'bouton', type: 'button', onclick: fermerFeuille }, 'Non'),
      el('button', {
        class: 'bouton danger', type: 'button',
        onclick: async ev => {
          ev.currentTarget.disabled = true;
          try {
            await api.supprimerLigne(ligne.id);
            fermerFeuille();
            aller(`/portefeuilles/${ligne.personne_id}`);
            await rechargerLignes();
            bandeau('Ligne supprimée', async () => { await api.restaurerLigne(ligne.id, avant); await rechargerLignes(); });
          } catch (e) { message.textContent = messageErreur(e); }
        },
      }, 'Oui, supprimer')));
}

export function ouvrirRenommage(personneId) {
  const p = personne(personneId);
  const ancien = p.prenom;
  const input = entree({ maxlength: '30', autocapitalize: 'words', value: ancien });
  const bloc = champ('Prénom', input, { nom: 'prenom' });
  const form = el('form', { novalidate: true }, bloc,
    el('div', { class: 'actions' },
      el('button', { class: 'bouton', type: 'button', onclick: fermerFeuille }, 'Fermer'),
      el('button', { class: 'bouton principal', type: 'submit' }, 'Enregistrer')));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const prenom = input.value.trim();
    if (!prenom || prenom.length > 30) { bloc.erreur('Entre 1 et 30 caractères.'); return; }
    try {
      await api.renommer(personneId, prenom);
      fermerFeuille();
      await rechargerPersonnes();
      bandeau('Prénom modifié', async () => { await api.renommer(personneId, ancien); await rechargerPersonnes(); });
    } catch (err) { bloc.erreur(`Impossible : ${err.message}`); }
  });
  ouvrirFeuille('Modifier le prénom', form);
}

export { lireNombre };
