import { dayKey } from "./dates.js";
// ════════════════════════════════════════════════════════════
//  Helpers de formatage & normalisation (purs, testables)
//  Centralisent des patterns dupliqués dans context/screens/print.
// ════════════════════════════════════════════════════════════

// ── Montant ──
export const formatAmount = (v) => {
  const n = Number(v);
  return isNaN(n) ? "0.00" : n.toFixed(2);
};

// ── Libellés des méthodes de paiement ──
export const PAYMENT_LABELS = {
  short: { cash: "ESP", card: "CB", amex: "AMEX", giftcard: "CAD", cheque: "CHQ", transfer: "VIR", avoir: "AVOIR", contactless: "SC" },
  full: { cash: "Espèces", card: "CB", amex: "American Express", contactless: "Sans-contact", giftcard: "Cadeau", cheque: "Chèque", transfer: "Virement", avoir: "Avoir", MIXTE: "Mixte", exchange: "Échange" },
  refund: { cash: "Espèces", card: "Carte bancaire", avoir: "Avoir client", exchange: "Échange" },
};
export const getPaymentLabel = (method, variant = "full") =>
  (PAYMENT_LABELS[variant] || PAYMENT_LABELS.full)[method] || method;

// ── Ventilation des règlements (écran Stats) ──
// Avoir, carte cadeau et échange règlent une vente sans faire entrer d'argent :
// l'argent de la carte cadeau est entré à sa vente, l'avoir solde un retour.
// On les sépare donc de l'« Encaissé réel » (ce qui doit tomber juste avec TPE + caisse).
export const REGLEMENTS_HORS_ENCAISSEMENT = ["avoir", "giftcard", "exchange"];
export const ventilerReglements = (tickets = []) => {
  const m = {};
  (tickets || []).forEach(t => (t.payments || []).forEach(p => {
    const k = p.method || "?";
    if (!m[k]) m[k] = { method: k, count: 0, amount: 0 };
    m[k].count++; m[k].amount += parseFloat(p.amount) || 0;
  }));
  const r2 = v => Math.round(v * 100) / 100;
  const rows = Object.values(m).map(r => ({ ...r, amount: r2(r.amount) })).sort((a, b) => b.amount - a.amount);
  const groupe = liste => ({ rows: liste, count: liste.reduce((s, r) => s + r.count, 0), amount: r2(liste.reduce((s, r) => s + r.amount, 0)) });
  const encaisse = groupe(rows.filter(r => !REGLEMENTS_HORS_ENCAISSEMENT.includes(r.method)));
  const horsCaisse = groupe(rows.filter(r => REGLEMENTS_HORS_ENCAISSEMENT.includes(r.method)));
  return { encaisse, horsCaisse, totalAmount: r2(encaisse.amount + horsCaisse.amount) };
};

// ── Avoirs : solde restant ──
// Solde courant d'un avoir : `remaining` si fourni, sinon le total.
export const getAvoirRemaining = (avoir) => {
  if (avoir == null) return 0;
  // Retour rembourse en especes / carte : rien a depenser (sinon double remboursement)
  if (["cash", "card"].includes(avoir.refundMethod ?? avoir.refund_method)) return 0;
  if (avoir.remaining != null) return Number(avoir.remaining) || 0;
  return Number(avoir.totalTTC ?? avoir.total_ttc ?? avoir.amount ?? 0) || 0;
};
// Vrai si l'avoir a été partiellement consommé (solde < total).
export const isAvoirPartiallyUsed = (avoir) => {
  if (avoir == null) return false;
  const total = Number(avoir.totalTTC ?? avoir.total_ttc ?? 0) || 0;
  const rem = getAvoirRemaining(avoir);
  return rem < total - 0.001;
};

// ── Dates ──
// Journée LOCALE (voir lib/dates.js) : en UTC, les ventes d'après minuit tombaient la veille.
export const getTodayDate = () => dayKey();
export const getDateField = (obj) => (obj && (obj.date || obj.createdAt || obj.created_at)) || "";
export const filterByToday = (items) => {
  const today = getTodayDate();
  return (items || []).filter((i) => dayKey(new Date(getDateField(i))) === today);
};

// ── Clôtures : normalisation snake_case (backend) → camelCase ──
// Le backend renvoie ticket_count/total_ttc/... ; les écrans et l'impression
// attendent du camelCase. Sans ça, le ticket de fermeture affiche 0 partout.
const numOuNull = (v) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));
export const normClosure = (c) => {
  if (!c) return c;
  const num = (...vals) => { for (const v of vals) if (v != null) return Number(v) || 0; return 0; };
  return {
    ...c,
    type: c.type ?? c.closure_type,
    ticketCount: num(c.ticketCount, c.ticket_count),
    totalHT: num(c.totalHT, c.total_ht),
    totalTVA: num(c.totalTVA, c.total_tva),
    totalTTC: num(c.totalTTC, c.total_ttc),
    totalMargin: num(c.totalMargin, c.total_margin),
    grandTotal: num(c.grandTotal, c.grand_total),
    expectedCash: num(c.expectedCash, c.expected_cash),
    // NUMERIC PostgreSQL = chaine ("1198.50") : en nombre, sinon le rapport Z plantait
    // (« actualCash.toFixed is not a function », MCS, 28/10/2026). Non compte = null.
    actualCash: numOuNull(c.actualCash ?? c.actual_cash),
    actualCard: numOuNull(c.actualCard ?? c.actual_card),
    cashIn: num(c.cashIn, c.cash_in),
    cashOut: num(c.cashOut, c.cash_out),
    byPayment: c.byPayment ?? {},
    // Détails du Z (backend) — défauts sûrs pour le chemin hors-ligne
    byPaymentCount: c.byPaymentCount ?? {},
    tvaByRate: c.tvaByRate ?? [],
    bySeller: c.bySeller ?? {},
    byCategory: c.byCategory ?? [],
    discounts: c.discounts ?? null,
    cancellations: c.cancellations ?? null,
    returns: c.returns ?? null,
    // Z complementaire (Z mensuel/annuel fait avant la fin de la periode)
    complementIndex: Number(c.complementIndex ?? c.complement_index) || 0,
    coversFrom: c.coversFrom ?? c.covers_from ?? null,
    itemCount: num(c.itemCount),
    avgItemsPerSale: num(c.avgItemsPerSale),
    avgBasketHT: num(c.avgBasketHT),
    avgBasketTTC: num(c.avgBasketTTC),
    date: c.date ?? c.created_at,
    userName: c.userName ?? c.user_name,
  };
};

// ── Détail monnaie (coupures) → liste ordonnée pour l'affichage/impression ──
// denom = { "50": 2, "20": 3, ... } → [{ label:"50€", count:2, value:50, total:100 }, ...]
export const formatDenominations = (denom) => {
  if (!denom || typeof denom !== "object") return [];
  return Object.entries(denom)
    .filter(([, n]) => (parseInt(n) || 0) > 0)
    .sort((a, b) => parseFloat(b[0]) - parseFloat(a[0]))
    .map(([v, n]) => {
      const value = parseFloat(v), count = parseInt(n) || 0;
      return { value, count, total: Math.round(value * count * 100) / 100, label: value >= 5 ? `${v}€` : `${(value * 100).toFixed(0)}c` };
    });
};

// ── Commission vendeur (sur le HT) bornée par plancher/plafond ──
// raw = baseHT × taux ; commission = clamp(raw, plancher, plafond).
// cap=0 → pas de plafond. floor=0 → pas de plancher.
export const computeCommission = (baseHT, rate, floor = 0, cap = 0) => {
  const raw = (Number(baseHT) || 0) * (Number(rate) || 0);
  const f = Number(floor) || 0, c = Number(cap) || 0;
  let commission = raw;
  if (c > 0) commission = Math.min(commission, c);
  commission = Math.max(commission, f);
  const r2 = (v) => Math.round(v * 100) / 100;
  return { raw: r2(raw), commission: r2(commission), capped: c > 0 && raw > c, floored: raw < f };
};

// ── Indice de vente (UPT) : pièces vendues par ticket ──
// Pièces = quantités des articles catalogue ; les lignes « divers » (retouches,
// articles libres) ne sont pas des pièces et sont exclues.
export const ticketPieces = (t) =>
  ((t && t.items) || []).reduce((s, i) => (i.isCustom || i.is_custom) ? s : s + (parseInt(i.quantity) || 0), 0);
export const salesIndex = (tickets) => {
  const list = tickets || [];
  if (!list.length) return 0;
  return Math.round((list.reduce((s, t) => s + ticketPieces(t), 0) / list.length) * 100) / 100;
};

// ── Remise ligne en euros, pour l'affichage ticket ──
// Dérivée du brut (prix unitaire HT × (1+TVA) × qté) moins le net (lineTTC réellement payé).
// Marche pour remise en % ou en €, sur ticket live ET réimprimé (les données backend
// n'exposent pas le champ `discount`, seulement unit_price HT + line_ttc net).
export const lineDiscountEuro = (item) => {
  if (!item) return 0;
  const qty = Number(item.quantity) || 1;
  const tax = Number(item.tax_rate ?? item.taxRate ?? (item.product && item.product.taxRate) ?? 0.20);
  const unitHT = Number(item.unit_price ?? item.unitPrice ?? 0);
  const net = Number(item.lineTTC ?? item.line_ttc ?? 0);
  if (!unitHT || net <= 0) return 0; // données partielles → pas de fausse remise
  const gross = unitHT * (1 + tax) * qty;
  const d = Math.round((gross - net) * 100) / 100;
  // seuil : 1 centime par piece = arrondi du HT stocke, pas une remise
  return d > 0.011 * qty ? d : 0;
};

// Remise globale du ticket, exprimee en TTC (ce que le client a economise).
// En base, `global_discount` est un montant HT (create_sale la retire du HT) :
// l'afficher tel quel sur un ticket sous-evalue la remise. On la recalcule donc
// depuis les lignes brutes : somme des lignes - (HT + TVA) du ticket.
export const globalDiscountTTC = (ticket) => {
  if (!ticket) return 0;
  const items = ticket.items || [];
  const sum = items.reduce((s, i) => s + (Number(i.lineTTC ?? i.line_ttc) || 0), 0);
  const net = (Number(ticket.totalHT ?? ticket.total_ht) || 0) + (Number(ticket.totalTVA ?? ticket.total_tva) || 0);
  const d = Math.round((sum - net) * 100) / 100;
  if (sum > 0 && d > 0.011) return d;
  // Repli : pas de lignes disponibles -> valeur HT enregistree
  return Math.round((Number(ticket.globalDiscount ?? ticket.global_discount) || 0) * 100) / 100;
};

// ── Ticket de vente : briques communes aux 5 canaux d'impression ──
// Libelle de paiement imprime (ASCII, imprimantes thermiques) : avant, chaque canal avait sa
// propre table et « contactless »/« amex » sortaient en code brut sur certains.
const PAIEMENT_TICKET = { cash: 'ESP', card: 'CB', amex: 'AMEX', contactless: 'SANS CONTACT', giftcard: 'CARTE CADEAU', cheque: 'CHQ', transfer: 'VIREMENT', avoir: 'AVOIR' };
export const libellePaiementTicket = (m) => PAIEMENT_TICKET[m] || String(m || '?').toUpperCase();

// Ventilation de la TVA par taux (mention obligatoire de la note). Les lignes sont nettes de leurs
// remises ; remise panier et promos sont reparties au prorata. Le dernier centime d'arrondi est
// porte par le taux le plus gros, pour que la somme egale TOUJOURS le HT / la TVA du ticket.
export const tvaParTaux = (ticket) => {
  if (!ticket) return [];
  const groupes = new Map();
  for (const i of ticket.items || []) {
    if (!i) continue;
    const r = Number(i.tax_rate ?? i.taxRate ?? (i.product && i.product.taxRate) ?? 0.20);
    groupes.set(r, (groupes.get(r) || 0) + (Number(i.lineTTC ?? i.line_ttc) || 0));
  }
  const totalTTC = Number(ticket.totalTTC ?? ticket.total_ttc) || 0;
  const totalHT = Number(ticket.totalHT ?? ticket.total_ht) || 0;
  const totalTVA = Number(ticket.totalTVA ?? ticket.total_tva) || 0;
  const somme = [...groupes.values()].reduce((s, v) => s + v, 0);
  if (!groupes.size || somme <= 0) return [];
  const k = totalTTC / somme;
  const r2 = (v) => Math.round(v * 100) / 100;
  const out = [...groupes.entries()].sort((a, b) => a[0] - b[0]).map(([rate, ttc]) => {
    const t = ttc * k; const ht = r2(t / (1 + rate));
    return { rate, ht, tva: r2(t - t / (1 + rate)), ttc: r2(t) };
  });
  const gros = out.reduce((m, x) => (x.ttc > m.ttc ? x : m), out[0]);
  gros.ht = r2(gros.ht + totalHT - out.reduce((s, x) => s + x.ht, 0));
  gros.tva = r2(gros.tva + totalTVA - out.reduce((s, x) => s + x.tva, 0));
  return out;
};
export const libelleTaux = (rate) => {
  const p = Math.round(Number(rate) * 10000) / 100;
  return `${Number.isInteger(p) ? p : p.toFixed(1)}%`;
};

// Points de fidelite gagnes : le serveur credite FLOOR(total TTC) (create_sale) — le ticket
// affichait Math.round, soit 1 point de trop une fois sur deux.
export const pointsFidelite = (ticket) => Math.max(0, Math.floor(Number(ticket?.totalTTC ?? ticket?.total_ttc) || 0));

// Ticket d'AVOIR : donnees normalisees pour les 5 canaux (avoir tout juste emis = camelCase,
// avoir recharge du serveur = snake_case). Avant, chaque canal lisait ses propres champs :
// date « Invalid Date » en reimpression ESC/POS, caissier/client absents sur Sunmi, etc.
export const donneesAvoir = (a) => {
  const x = a || {};
  const mode = x.refundMethod ?? x.refund_method ?? 'avoir';
  const total = Number(x.totalTTC ?? x.total_ttc ?? x.amount ?? 0) || 0;
  const utilisable = !['cash', 'card'].includes(mode);
  const rem = x.remaining != null ? Number(x.remaining) : null;
  let date = '';
  try { const d = new Date(x.date || x.createdAt || x.created_at || Date.now()); date = isNaN(d) ? '' : d.toLocaleString('fr-FR'); } catch (e) { /* date illisible */ }
  return {
    numero: x.avoirNumber || x.avoir_number || '?',
    ticketOrigine: x.originalTicket || x.original_ticket || '',
    date,
    caissier: x.userName || x.user_name || '',
    client: x.customerName || x.customer_name || '',
    motif: x.reason || 'Non specifie',
    items: (x.items || []).filter(Boolean).map((i) => ({
      name: i.product?.name || i.product_name || i.productName || i.name || '?',
      color: i.variant?.color || i.variant_color || i.variantColor || i.color || '',
      size: i.variant?.size || i.variant_size || i.variantSize || i.size || '',
      sku: i.product?.sku || i.product_sku || i.sku || '',
      colorCode: i.variant?.colorCode || i.variant_color_code || i.color_code || '',
      ean: i.variant?.ean || i.variant_ean || i.ean || '',
      qty: Number(i.quantity ?? i.qty ?? 1) || 1,
      ttc: Number(i.lineTTC ?? i.line_ttc ?? 0) || 0,
    })),
    total,
    // Solde restant : seulement pour un avoir utilisable deja entame
    restant: utilisable && rem != null && rem < total - 0.001 ? Math.max(0, rem) : null,
    utilisable,
    modeLabel: String(PAYMENT_LABELS.refund[mode] || mode).normalize('NFD').replace(/[\u0300-\u036f]/g, ''), // ASCII : imprimantes thermiques
    fingerprint: x.fingerprint || x.hash || '-',
    barcode: x.barcode || '',
  };
};

// ── Agrégation des paiements par méthode (clôtures, stats) ──
// contactless manquait : les paiements sans contact disparaissaient du bloc « Reglements »
// du Resume mobile et du Z hors ligne (somme des reglements < CA affiche).
export const PAYMENT_METHODS = ["cash", "card", "contactless", "amex", "cheque", "transfer", "giftcard", "avoir"];
export const aggregatePaymentsByMethod = (tickets) => {
  const out = {};
  for (const m of PAYMENT_METHODS) {
    out[m] = (tickets || []).reduce(
      (s, t) => s + ((t.payments || []).filter((p) => p.method === m).reduce((a, p) => a + (Number(p.amount) || 0), 0)),
      0
    );
  }
  return out;
};

// Lignes NETTES de la remise globale du panier : sales.global_discount (HT) n'est pas reporte
// sur les lignes ; sans prorata, CA et marge par produit / collection depassent le CA encaisse.
// Meme prorata que le FEC et les exports (au HT, TTC suivant le meme ratio).
// Part de la remise globale du ticket (0..1) a retirer de chaque ligne
export const ratioRemiseGlobale = (t) => {
  const items = t?.items || [];
  const brutHT = items.reduce((s, i) => s + (parseFloat(i.lineHT ?? i.line_ht) || 0), 0);
  // Ticket sans le champ (copie locale d'une ancienne version) : remise déduite du total payé.
  if (t && t.globalDiscount == null && t.global_discount == null) {
    const brutTTC = items.reduce((s, i) => s + (parseFloat(i.lineTTC ?? i.line_ttc) || 0), 0);
    const paye = parseFloat(t.totalTTC ?? t.total_ttc);
    return brutTTC > 0 && paye > 0 && paye < brutTTC - 0.01 ? Math.min(1 - paye / brutTTC, 1) : 0;
  }
  const gd = parseFloat(t?.globalDiscount ?? t?.global_discount) || 0;
  return gd > 0 && brutHT > 0 ? Math.min(gd / brutHT, 1) : 0;
};
export const lignesNettes = (t) => {
  const items = t?.items || [];
  const r = ratioRemiseGlobale(t);
  return items.map((i) => ({ ...i,
    nTTC: (parseFloat(i.lineTTC ?? i.line_ttc) || 0) * (1 - r),
    nHT: (parseFloat(i.lineHT ?? i.line_ht) || 0) * (1 - r) }));
};

// Libelle d'un Z pour TOUS les canaux d'impression et l'ecran : type, periode, et pour un
// Z complementaire (Z mensuel/annuel fait trop tot, ex. octobre 2026) la borne des ventes
// couvertes. ASCII uniquement (imprimantes thermiques).
export const libelleCloture = (c) => {
  const type = c?.type ?? c?.closure_type;
  const n = Number(c?.complementIndex ?? c?.complement_index) || 0;
  const per = String(c?.period || '');
  const base = type === 'monthly' ? 'Z MENSUEL' : type === 'annual' ? 'Z ANNUEL' : 'Z JOURNALIER';
  const titre = n > 0 ? `${base} COMPLEMENTAIRE ${n}` : base;
  let periode = per;
  if (/^\d{4}-\d{2}-\d{2}$/.test(per)) periode = per.split('-').reverse().join('/');
  else if (/^\d{4}-\d{2}$/.test(per)) periode = `${per.slice(5)}/${per.slice(0, 4)}`;
  const depuis = c?.coversFrom ?? c?.covers_from;
  let detail = '';
  if (n > 0 && depuis) {
    const d = new Date(depuis);
    if (!isNaN(d)) {
      const p2 = (x) => String(x).padStart(2, '0');
      detail = `Ventes apres le ${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    }
  }
  return { titre, periode, detail };
};

// Prix de vente HT et taux de marque d'un produit. Le prix d'achat (costPrice) est saisi HT ;
// le prix de vente est saisi dans le mode de la boutique (TTC par defaut). Comparer un prix TTC a
// un cout HT gonflait le taux de marge affiche.
export const prixVenteHT = (p, pricingMode = "TTC") => {
  const prix = parseFloat(p?.price) || 0;
  return pricingMode === "HT" ? prix : prix / (1 + (parseFloat(p?.taxRate) || 0.20));
};
export const tauxMarque = (p, pricingMode = "TTC") => {
  const ht = prixVenteHT(p, pricingMode), cout = parseFloat(p?.costPrice) || 0;
  return cout && ht ? ((ht - cout) / ht) * 100 : null;
};

// Libelle d'un role (le role « manager » existait cote serveur mais l'ecran ne le proposait pas)
export const libelleRole = (role) => role === "admin" ? "Administrateur" : role === "manager" ? "Gérant(e)" : "Caissier(e)";

// Detail d'une variante sur les tickets et apercus : « Noir/M » en textile, « 250 g » en epicerie.
// En mode epicerie la couleur vaut SANS_COULEUR (« — ») : elle n'est jamais imprimee. Une valeur
// vide est sautee (plus de « /250 g »). Textile avec couleur ET taille : sortie identique a avant.
export const SANS_COULEUR = "—";
export const detailVariante = (color, size, sep = "/") =>
  [color, size].map(v => String(v ?? "").trim()).filter(v => v && v !== SANS_COULEUR).join(sep);
