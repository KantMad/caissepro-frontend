// Import CSV du stock : retrouver la variante (couleur/taille) visée par une ligne du fichier.
//
// La référence (SKU) est portée par le PRODUIT, pas par la variante : une même référence
// couvre toutes ses tailles/couleurs. Avant, le mode « Référence / SKU » prenait la 1re variante
// du produit -> toute la quantité allait sur une seule taille. Désormais :
//   - le produit n'a qu'une variante -> elle est prise ;
//   - sinon, les colonnes Couleur / Taille (si associées) départagent ;
//   - s'il reste plusieurs variantes -> « ambiguous » : rien n'est importé pour cette ligne.

const bas = (s) => String(s ?? "").toLowerCase().trim();
const cleNcs = (n, c, t) => `${bas(n)}|${bas(c)}|${bas(t)}`;

// Index construit UNE fois (catalogue ~50 000 variantes) : clé -> [{ product, variant }]
export function indexerVariantes(products, matchField) {
  const index = new Map();
  for (const p of products || []) for (const v of p.variants || []) {
    const k = matchField === "ean" ? bas(v.ean) : matchField === "sku" ? bas(p.sku) : cleNcs(p.name, v.color, v.size);
    if (!k) continue;
    if (!index.has(k)) index.set(k, []);
    index.get(k).push({ product: p, variant: v });
  }
  return index;
}

// ligne = { ean, sku, name, color, size } (valeurs du CSV, vides si colonne non associée)
// -> { match: {product, variant} | null, ambigu: nombre de variantes possibles si > 1 }
export function trouverVariante(index, matchField, ligne) {
  const cle = matchField === "ean" ? bas(ligne.ean) : matchField === "sku" ? bas(ligne.sku)
    : (ligne.name && ligne.color && ligne.size ? cleNcs(ligne.name, ligne.color, ligne.size) : "");
  let cands = (cle && index.get(cle)) || [];
  if (matchField === "sku" && cands.length > 1) {
    if (ligne.color) cands = cands.filter(c => bas(c.variant.color) === bas(ligne.color));
    if (ligne.size) cands = cands.filter(c => bas(c.variant.size) === bas(ligne.size));
  }
  if (cands.length === 1 || (matchField !== "sku" && cands.length)) return { match: cands[0], ambigu: 0 };
  return { match: null, ambigu: cands.length > 1 ? cands.length : 0 };
}
