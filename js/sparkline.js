// Tracé SVG (attribut « d ») d'une petite courbe. Fonction pure, testée.
export function cheminSparkline(points, largeur, hauteur) {
  if (!Array.isArray(points) || points.length < 2) return '';
  const min = Math.min(...points);
  const max = Math.max(...points);
  const pas = largeur / (points.length - 1);
  const y = v => (max === min ? hauteur / 2 : hauteur - ((v - min) / (max - min)) * hauteur);
  return points
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * pas).toFixed(2)},${y(v).toFixed(2)}`)
    .join(' ');
}
