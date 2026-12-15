// Données du panier envoyées au deuxième écran (écran client, public/customer-display.html).
// MCS 11/12/2026 : « afficher les remises sur le deuxième écran, les clients nous le réclament ».
// Pour chaque article : prix payé, prix avant remise et libellé de la remise ; puis le sous-total,
// les promotions, la remise sur le panier et le total économisé. Mêmes calculs que la caisse
// (lineNetTTC / computeTotals) : l'écran ne refait aucun calcul.
import { lineNetTTC, lineDiscounts } from "./totals.js";
import { detailVariante } from "./formatters.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const eurEcran = (n) => r2(n).toFixed(2) + "EUR";
const fr = (n) => r2(n).toFixed(2).replace(".", ",");
// Version de public/customer-display.html attendue par la caisse. La page se recharge d'elle-même
// si elle est plus ancienne (le deuxième écran Sunmi peut garder une vieille copie en cache).
// À augmenter à chaque changement de la page.
export const ECRAN_PAGE_V = 2;

// Ligne du panier -> forme attendue par lineNetTTC (même conversion que la caisse)
const ligne = (i, avecRemise = true) => ({
  price: i.product.price, quantity: i.quantity, taxRate: i.product.taxRate,
  discount: avecRemise ? (i.discountPercent || i.discount || 0) : 0, discountType: "percent",
  discountPercent: avecRemise ? (i.discountPercent || 0) : 0, discountAmount: avecRemise ? (i.discountAmount || 0) : 0,
});

export function libelleRemise(i) {
  const { pct, amtTTC } = lineDiscounts(ligne(i));
  const parts = [];
  if (pct > 0) parts.push(`-${String(r2(pct)).replace(".", ",")} %`);
  if (amtTTC > 0) parts.push(`-${fr(amtTTC)} €`);
  return parts.join(" ");
}

export function donneesEcranClient({ cart = [], totals = {}, pricingMode = "TTC", storeName = "", customer = null, promos = [], remisePanier = null }) {
  const items = cart.map((i) => {
    const net = lineNetTTC(ligne(i), pricingMode);
    const brut = lineNetTTC(ligne(i, false), pricingMode);
    const detail = i.variant ? detailVariante(i.variant.color, i.variant.size) : "";
    const remise = brut - net > 0.004;
    return {
      name: i.product.name + (detail ? ` (${detail})` : ""), qty: i.quantity, price: eurEcran(net),
      ...(remise ? { orig: eurEcran(brut), remise: libelleRemise(i) || `-${fr(brut - net)} €` } : {}),
    };
  });
  const sansRemise = r2(cart.reduce((s, i) => s + lineNetTTC(ligne(i, false), pricingMode), 0));
  const apresLignes = r2(cart.reduce((s, i) => s + lineNetTTC(ligne(i), pricingMode), 0));
  // Promotions puis remise panier, comme computeTotals : promos calculées en HT, ramenées en TTC
  const ttcParHT = totals.sHT > 0 ? apresLignes / totals.sHT : 1;
  const promoTTC = Math.min(apresLignes, r2((Number(totals.promoDisc) || 0) * ttcParHT));
  const panierTTC = Math.max(0, r2((Number(totals.gdTTC) || 0) - promoTTC));
  const economie = r2(sansRemise - apresLignes + promoTTC + panierTTC);
  const remises = [];
  if (promoTTC > 0.004) remises.push({ label: (totals.applied || []).length ? `Promotion : ${totals.applied.join(", ")}` : "Promotion", amount: `-${eurEcran(promoTTC)}` });
  // Pourcentage saisi sur le panier affiché (MCS 15/12/2026 : « les pourcentages ne s'affichent pas »)
  const pctPanier = r2(remisePanier?.pct);
  if (panierTTC > 0.004) remises.push({ label: pctPanier > 0 ? `Remise sur le panier -${String(pctPanier).replace(".", ",")} %` : "Remise sur le panier", amount: `-${eurEcran(panierTTC)}` });
  return {
    storeName, customer, promos,
    appliedPromos: totals.applied || [],
    items,
    remises,
    ...(economie > 0.004 ? { sousTotal: eurEcran(sansRemise), economie: eurEcran(economie) } : {}),
    total: cart.length ? eurEcran(totals.tTTC || 0) : "0.00EUR",
    _pageV: ECRAN_PAGE_V,
    _ts: Date.now(),
  };
}
