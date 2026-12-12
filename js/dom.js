// Petit utilitaire de construction du DOM. Le texte passe toujours par textContent (jamais innerHTML).
export function el(tag, attrs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  ajouter(n, enfants);
  return n;
}

function ajouter(n, enfants) {
  for (const e of enfants.flat(Infinity)) {
    if (e === null || e === undefined || e === false) continue;
    n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
}

export function vider(n, ...enfants) {
  n.replaceChildren();
  ajouter(n, enfants);
  return n;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...enfants) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v);
  for (const e of enfants.flat()) if (e) n.append(e);
  return n;
}

// Classe de couleur selon le signe d'un nombre.
export const sens = n => (n === null || n === undefined || Math.abs(n) < 0.005 ? 'neutre' : n > 0 ? 'hausse' : 'baisse');

// Lien externe sûr : seulement https.
export function lienSur(url, texte) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return el('span', {}, texte);
    return el('a', { href: u.href, target: '_blank', rel: 'noopener noreferrer' }, texte);
  } catch { return el('span', {}, texte); }
}
