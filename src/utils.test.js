import { describe, it, expect, beforeAll } from "vitest";

// localStorage minimal (norm.product / getSizeRank y accèdent)
beforeAll(() => {
  if (typeof globalThis.localStorage === "undefined") {
    const store = {};
    globalThis.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    };
  }
});

import {
  escapeHtml, getPriceHT, getPriceTTC, catIcon, variantKey,
  getSizeRank, generateEAN13, norm, hashPin, verifyPin,
  ean13SvgHtml, autoImportSizesFromProducts,
  sha256, getVariantOrderMap, loadVariantOrderFromSettings, ean13Bits, ean13Rects, isValidEAN13, buildLabelsHtml, labelSize } from "./utils.jsx";

describe("escapeHtml", () => {
  it("échappe les caractères dangereux", () => {
    expect(escapeHtml('<script>"x"&\'y\'</script>'))
      .toBe("&lt;script&gt;&quot;x&quot;&amp;&#039;y&#039;&lt;/script&gt;");
  });
  it("renvoie '' pour falsy", () => {
    expect(escapeHtml("")).toBe("");
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
  });
});

describe("getPriceHT / getPriceTTC", () => {
  it("mode TTC : HT = prix / (1+taux)", () => {
    expect(getPriceHT(120, 0.20, "TTC")).toBeCloseTo(100, 5);
    expect(getPriceTTC(120, 0.20, "TTC")).toBe(120);
  });
  it("mode HT : prix inchangé en HT, TTC = prix × (1+taux)", () => {
    expect(getPriceHT(100, 0.20, "HT")).toBe(100);
    expect(getPriceTTC(100, 0.20, "HT")).toBeCloseTo(120, 5);
  });
  it("taux par défaut 20%", () => {
    expect(getPriceHT(120, undefined, "TTC")).toBeCloseTo(100, 5);
  });
});

describe("catIcon", () => {
  it("renvoie l'icône par défaut connue", () => {
    expect(catIcon("Jeans")).toBe("👖");
  });
  it("fallback 📦 si inconnue", () => {
    expect(catIcon("Inexistant")).toBe("📦");
  });
  it("surcharge par les réglages", () => {
    expect(catIcon("Jeans", { Jeans: "🧵" })).toBe("🧵");
  });
});

describe("variantKey", () => {
  it("clé normalisée couleur|taille en minuscule", () => {
    expect(variantKey({ color: "Bleu", size: "M" })).toBe("bleu|m");
  });
  it("valeurs par défaut si manquantes", () => {
    expect(variantKey({})).toBe("défaut|tu");
  });
});

describe("getSizeRank", () => {
  it("ordonne les tailles standard", () => {
    expect(getSizeRank("XS")).toBeLessThan(getSizeRank("M"));
    expect(getSizeRank("M")).toBeLessThan(getSizeRank("XL"));
    expect(getSizeRank("XL")).toBeLessThan(getSizeRank("3XL"));
  });
});

describe("generateEAN13", () => {
  const checkValid = (code) => {
    expect(code).toHaveLength(13);
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += parseInt(code[i], 10) * (i % 2 === 0 ? 1 : 3);
    return sum % 10 === 0; // EAN-13 valide si la somme pondérée (clé incluse) ≡ 0 mod 10
  };
  it("produit un EAN-13 valide (clé de contrôle correcte)", () => {
    expect(checkValid(generateEAN13("204", 42))).toBe(true);
    expect(checkValid(generateEAN13("200", 1))).toBe(true);
    expect(checkValid(generateEAN13("203", 999999))).toBe(true);
  });
  it("commence par le préfixe et fait 13 chiffres", () => {
    const code = generateEAN13("204", 7);
    expect(code.startsWith("204")).toBe(true);
    expect(/^\d{13}$/.test(code)).toBe(true);
  });
});

describe("norm.customer", () => {
  it("mappe snake_case → camelCase + parse nombres", () => {
    const c = norm.customer({ first_name: "Jean", last_name: "Martin", total_spent: "150.5", points: "12" });
    expect(c.firstName).toBe("Jean");
    expect(c.lastName).toBe("Martin");
    expect(c.totalSpent).toBe(150.5);
    expect(c.points).toBe(12);
  });
});

describe("norm.avoir", () => {
  it("mappe barcode + items (sku/ean/colorCode)", () => {
    const a = norm.avoir({
      avoir_number: "AV-2026-000001", total_ttc: "95", barcode: "2010000000017",
      items: [{ product_id: "p1", product_name: "Chemise", variant_color: "Bleu", variant_size: "M", ean: "123", color_code: "752", line_ttc: "95", qty: 1 }],
    });
    expect(a.avoirNumber).toBe("AV-2026-000001");
    expect(a.totalTTC).toBe(95);
    expect(a.barcode).toBe("2010000000017");
    expect(a.items[0].variant.colorCode).toBe("752");
    expect(a.items[0].product.name).toBe("Chemise");
    expect(a.items[0].quantity).toBe(1);
  });
});

describe("norm.sale", () => {
  it("mappe la forme API (snake_case) → camelCase", () => {
    const s = norm.sale({
      ticket_number: "2026-000042", total_ht: "100.5", total_tva: "20.1", total_ttc: "120.6",
      created_at: "2026-07-16T12:00:00Z", user_name: "Sova", seller_name: "Sova",
      payment_method: "card", customer_name: "Jean Martin", global_discount: "5",
      items: [{ product_name: "Chemise", variant_color: "Bleu", variant_size: "M", qty: 2, line_ttc: "60.3", ean: "123" }],
    });
    expect(s.ticketNumber).toBe("2026-000042");
    expect(s.totalTTC).toBe(120.6);
    expect(s.totalHT).toBe(100.5);
    expect(s.userName).toBe("Sova");
    expect(s.sellerName).toBe("Sova");
    expect(s.paymentMethod).toBe("card");
    expect(s.customerName).toBe("Jean Martin");
    expect(s.globalDiscount).toBe(5);
    expect(s.date).toBe("2026-07-16T12:00:00Z");
    expect(s.items[0].product.name).toBe("Chemise");
    expect(s.items[0].variant.color).toBe("Bleu");
    expect(s.items[0].quantity).toBe(2);
    expect(s.items[0].lineTTC).toBe(60.3);
  });
  it("préserve la forme checkout (camelCase) — idempotent", () => {
    const camel = norm.sale({ ticketNumber: "TK-1", totalTTC: 50, paymentMethod: "cash", date: "2026-01-01", items: [], payments: [{ method: "cash", amount: 50 }] });
    const again = norm.sale(camel);
    expect(again.ticketNumber).toBe("TK-1");
    expect(again.totalTTC).toBe(50);
    expect(again.paymentMethod).toBe("cash");
    expect(again.payments[0].amount).toBe(50);
  });
});

describe("norm.priceHistory", () => {
  it("forme API (snake, NUMERIC string) → camelCase numérique (corrige le crash toFixed)", () => {
    const e = norm.priceHistory({ id: 1, old_price: "29.90", new_price: "34.50", product_name: "T-shirt", user_name: "Sova", created_at: "2026-07-16T10:00:00Z" });
    expect(e.oldPrice).toBe(29.9);
    expect(e.newPrice).toBe(34.5);
    expect(typeof e.oldPrice).toBe("number");
    expect(e.productName).toBe("T-shirt");
    expect(e.user).toBe("Sova");
    expect(e.date).toBe("2026-07-16T10:00:00Z");
  });
  it("forme locale (camelCase) préservée — idempotent", () => {
    const e = norm.priceHistory({ oldPrice: 10, newPrice: 12, productName: "X", user: "Y", date: "d" });
    expect(e.oldPrice).toBe(10);
    expect(e.productName).toBe("X");
  });
  it("valeurs manquantes → 0/— (pas de crash)", () => {
    const e = norm.priceHistory({});
    expect(e.oldPrice).toBe(0);
    expect(() => e.oldPrice.toFixed(2)).not.toThrow();
    expect(e.productName).toBe("—");
  });
});

describe("norm.product", () => {
  it("parse price/cost/tax et conserve les variantes", () => {
    const p = norm.product({ sku: "SKU1", name: "T-shirt", price: "19.9", cost_price: "8", tax_rate: "0.055",
      variants: [{ id: "v1", color: "Noir", size: "M", stock: "5" }] });
    expect(p.price).toBe(19.9);
    expect(p.costPrice).toBe(8);
    expect(p.taxRate).toBe(0.055);
    expect(p.variants).toHaveLength(1);
    expect(p.variants[0].stock).toBe(5);
  });
});

describe("ean13SvgHtml", () => {
  it("renvoie '' pour un code invalide", () => {
    expect(ean13SvgHtml("")).toBe("");
    expect(ean13SvgHtml("123")).toBe("");
    expect(ean13SvgHtml(null)).toBe("");
  });
  it("génère un SVG contenant des barres et le code pour un EAN-13 valide", () => {
    const code = generateEAN13("204", 42); // 13 chiffres valides
    const html = ean13SvgHtml(code);
    expect(html).toContain("<svg");
    expect(html).toContain("<rect");
    expect(html).toContain(code);
  });
});

describe("autoImportSizesFromProducts", () => {
  it("attribue le rang numérique à une taille chiffrée", () => {
    autoImportSizesFromProducts([{ variants: [{ size: "42" }] }]);
    expect(getSizeRank("42")).toBe(42);
  });
  it("ne plante pas sur une liste vide / nulle", () => {
    expect(() => autoImportSizesFromProducts([])).not.toThrow();
    expect(() => autoImportSizesFromProducts(null)).not.toThrow();
  });
});

describe("sha256", () => {
  it("hash hex déterministe de 64 caractères", async () => {
    const h = await sha256("caissepro");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256("caissepro")).toBe(h);
    expect(await sha256("autre")).not.toBe(h);
  });
});

describe("loadVariantOrderFromSettings / getVariantOrderMap", () => {
  it("charge l'ordre des variantes depuis les settings", () => {
    loadVariantOrderFromSettings({ variantOrderMap: { SKU9: ["bleu|m", "bleu|l"] } });
    expect(getVariantOrderMap().SKU9).toEqual(["bleu|m", "bleu|l"]);
  });
});

describe("hashPin / verifyPin", () => {
  it("hash déterministe et vérifiable", async () => {
    const h = await hashPin("1234");
    expect(h).toHaveLength(64); // SHA-256 hex
    expect(await verifyPin("1234", h)).toBe(true);
    expect(await verifyPin("0000", h)).toBe(false);
  });
  it("rejette un hash vide ou ****", async () => {
    expect(await verifyPin("1234", "")).toBe(false);
    expect(await verifyPin("1234", "****")).toBe(false);
  });
});

describe("norm.sale — champs necessaires aux exports", () => {
  const apiSale = {
    ticket_number: "2026-000145", total_ht: "100.00", total_tva: "20.00", total_ttc: "120.00",
    grand_total: "9999.99", global_discount: "10.00", created_at: "2026-09-22T13:02:49Z",
    items: [{ product_id: "p1", variant_id: "v1", product_name: "Pull", sku: "PU01", ean: "2000000000017",
      category: "Pulls", collection: "Hiver", variant_color: "Noir", variant_size: "L",
      quantity: 2, unit_price: "50.00", line_ht: "80.00", line_tva: "16.00", line_ttc: "96.00" }],
  };
  it("expose grandTotal (cumul fiscal de l'archive NF525)", () => {
    expect(norm.sale(apiSale).grandTotal).toBe(9999.99);
  });
  it("expose SKU, EAN, categorie et collection de la ligne", () => {
    const i = norm.sale(apiSale).items[0];
    expect(i.product.sku).toBe("PU01");
    expect(i.variant.ean).toBe("2000000000017");
    expect(i.product.category).toBe("Pulls");
    expect(i.product.collection).toBe("Hiver");
  });
  it("calcule la remise de ligne en euros HT (brut - net), remises % ET €", () => {
    // 2 x 50 HT = 100 brut, ligne nette 80 HT => 20 EUR de remise
    expect(norm.sale(apiSale).items[0].lineDiscountHT).toBe(20);
  });
  it("ne renvoie jamais de remise negative", () => {
    const s = norm.sale({ items: [{ quantity: 1, unit_price: "10.00", line_ht: "15.00" }] });
    expect(s.items[0].lineDiscountHT).toBe(0);
  });
});

describe("EAN-13 — encodage des etiquettes", () => {
  // 2996000000028 = EAN genere par la caisse (seed demo)
  const EAN = "2996000000028";

  it("valide la cle de controle", () => {
    expect(isValidEAN13(EAN)).toBe(true);
    expect(isValidEAN13("2996000000029")).toBe(false);  // cle fausse
    expect(isValidEAN13("123")).toBe(false);
    expect(isValidEAN13(null)).toBe(false);
  });

  it("produit 95 modules avec les gardes aux bons endroits", () => {
    const bits = ean13Bits(EAN);
    expect(bits.length).toBe(95);
    expect(bits.slice(0, 3)).toBe("101");          // garde depart
    expect(bits.slice(45, 50)).toBe("01010");      // garde centrale
    expect(bits.slice(-3)).toBe("101");            // garde fin
  });

  it("le motif differe d'un code a l'autre (pas de barres factices)", () => {
    expect(ean13Bits("2996000000028")).not.toBe(ean13Bits("2996000000011"));
  });

  it("refuse un code invalide plutot que de dessiner n'importe quoi", () => {
    expect(ean13Bits("abc")).toBe("");
    expect(ean13Rects("abc", 100, 30)).toBe("");
  });
});

describe("Planche d'etiquettes", () => {
  const ligne = (over = {}) => ({ productName: "Pull col rond", sku: "PU01", color: "Noir",
    size: "L", ean: "2996000000028", price: 59.9, qty: 1, ...over });

  it("repete l'etiquette autant de fois que la quantite demandee", () => {
    const r = buildLabelsHtml([ligne({ qty: 3 })], { format: "40x30" });
    expect(r.count).toBe(3);
    expect(r.ignorees).toBe(0);
  });

  it("ignore les declinaisons sans code-barres valide et le signale", () => {
    const r = buildLabelsHtml([ligne(), ligne({ ean: "", qty: 2 }), ligne({ ean: "1234567890123" })], {});
    expect(r.count).toBe(1);
    expect(r.ignorees).toBe(3);
    expect(r.html).toContain("ignorée(s)");
  });

  it("n'affiche que ce qui est demande", () => {
    const avecPrix = buildLabelsHtml([ligne()], { price: true, colorSize: true, sku: true }).html;
    expect(avecPrix).toContain("59.90€");
    expect(avecPrix).toContain("Noir / L");
    expect(avecPrix).toContain("PU01");
    const sansPrix = buildLabelsHtml([ligne()], { colorSize: true }).html;
    expect(sansPrix).not.toContain("59.90€");
    expect(sansPrix).not.toContain("PU01");
  });

  it("respecte le format choisi", () => {
    expect(buildLabelsHtml([ligne()], { format: "60x40" }).html).toContain("width:60mm;height:40mm");
    expect(buildLabelsHtml([ligne()], { format: "30x20" }).html).toContain("width:30mm;height:20mm");
  });
});

// Preuve de scannabilite : on DECODE le motif produit et on doit retrouver le code.
// (Un motif "joli mais faux", comme l'ancien generateur d'etiquettes, echoue ici.)
describe("EAN-13 — relecture du motif", () => {
  const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
  const G = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
  const R = ["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
  const PARITY = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];

  const decode = (bits) => {
    if (bits.length !== 95 || bits.slice(0,3) !== "101" || bits.slice(45,50) !== "01010" || bits.slice(-3) !== "101") return null;
    let parity = "", left = [];
    for (let i = 0; i < 6; i++) {
      const chunk = bits.substr(3 + i*7, 7);
      const li = L.indexOf(chunk), gi = G.indexOf(chunk);
      if (li >= 0) { parity += "L"; left.push(li); }
      else if (gi >= 0) { parity += "G"; left.push(gi); }
      else return null;
    }
    const first = PARITY.indexOf(parity);
    if (first < 0) return null;
    const right = [];
    for (let i = 0; i < 6; i++) {
      const ri = R.indexOf(bits.substr(50 + i*7, 7));
      if (ri < 0) return null;
      right.push(ri);
    }
    return String(first) + left.join("") + right.join("");
  };

  it("un lecteur retrouve exactement le code encode", () => {
    for (const code of ["2996000000028", "2996000000011", "3665249278022", "0123456789012"]) {
      expect(decode(ean13Bits(code)), code).toBe(code);
    }
  });

  it("le motif de l'etiquette est celui du ticket (meme source)", () => {
    const code = "3665249468805";
    const rects = ean13Rects(code, 100, 30);
    // autant de rectangles que de groupes de barres noires dans le motif
    const noires = (ean13Bits(code).match(/1+/g) || []).reduce((n, g) => n + g.length, 0);
    expect((rects.match(/<rect/g) || []).length).toBe(noires);
  });
});

describe("Etiquettes — format et mode d'impression", () => {
  const ligne = { productName: "Pull", sku: "PU01", color: "Noir", size: "L", ean: "2996000000028", price: 59.9, qty: 2 };

  it("mode rouleau : la page fait la taille de l'etiquette et chaque etiquette est une page", () => {
    const r = buildLabelsHtml([ligne], { format: "57x32", mode: "roll" });
    expect(r.html).toContain("@page{size:57mm 32mm;margin:0}");
    expect(r.html).toContain("page-break-after:always");
    expect(r.mode).toBe("roll");
  });

  it("mode planche : page A4, plusieurs etiquettes cote a cote", () => {
    const r = buildLabelsHtml([ligne], { format: "40x30", mode: "sheet" });
    expect(r.html).toContain("@page{size:A4");
    expect(r.html).not.toContain("page-break-after:always");
    expect(r.html).toContain("flex-wrap:wrap");
  });

  it("format personnalise en millimetres", () => {
    const r = buildLabelsHtml([ligne], { format: "custom", width: 45, height: 18, mode: "roll" });
    expect(r.width).toBe(45); expect(r.height).toBe(18);
    expect(r.html).toContain("@page{size:45mm 18mm;margin:0}");
  });

  it("dimensions personnalisees hors limites : ramenees dans le raisonnable", () => {
    expect(labelSize({ format: "custom", width: 0, height: 9999 })).toEqual({ w: 10, h: 297, l: "10 x 297 mm" });
    expect(labelSize({ format: "inconnu" }).id).toBe("40x30");   // repli sur le format standard
  });

  it("le mode rouleau est le defaut (cas le plus courant des etiqueteuses)", () => {
    expect(buildLabelsHtml([ligne], { format: "40x30" }).mode).toBe("roll");
  });
});

// Garde-fou : le prix d'un produit doit PARTIR au serveur (bug du 29/09/2026 — il ne
// changeait qu'a l'ecran et revenait a l'ancienne valeur au rechargement).
describe("Mise a jour du prix produit", () => {
  it("le contexte appelle bien PUT /api/products/:id avec le prix", async () => {
    const source = await import("fs").then(fs => fs.readFileSync("src/context.jsx", "utf8"));
    const bloc = source.slice(source.indexOf("const updateProductPrice"), source.indexOf("// ══ P2: Reorder suggestions"));
    expect(bloc).toContain("API.products.update(productId,{price:newPrice})");
  });
});

import { libelleCloture } from "./lib/formatters.js";
describe("libelleCloture (5 canaux d'impression + écran)", () => {
  it("Z journalier / mensuel / annuel : type et période lisibles", () => {
    expect(libelleCloture({ type: "daily", period: "2026-10-26" })).toEqual({ titre: "Z JOURNALIER", periode: "26/10/2026", detail: "" });
    expect(libelleCloture({ closure_type: "monthly", period: "2026-10" }).periode).toBe("10/2026");
    expect(libelleCloture({ type: "annual", period: "2026" }).titre).toBe("Z ANNUEL");
  });
  it("Z mensuel complémentaire : numéro et borne des ventes couvertes, en ASCII", () => {
    const l = libelleCloture({ closure_type: "monthly", period: "2026-10", complement_index: 1,
      covers_from: new Date(2026, 9, 8, 18, 37).toISOString() });
    expect(l.titre).toBe("Z MENSUEL COMPLEMENTAIRE 1");
    expect(l.detail).toBe("Ventes apres le 08/10/2026 18:37");
    expect(/^[\x20-\x7E]*$/.test(l.titre + l.detail)).toBe(true);   // imprimantes thermiques
    expect(l.detail.length).toBeLessThanOrEqual(32);                 // tient sur 58 mm
  });
});

import { tauxMarque, prixVenteHT } from "./lib/formatters.js";
describe("tauxMarque (prix d'achat HT)", () => {
  it("compare le prix de vente HT au coût HT", () => {
    const p = { price: 120, costPrice: 50, taxRate: 0.2 };
    expect(prixVenteHT(p, "TTC")).toBe(100);
    expect(tauxMarque(p, "TTC")).toBe(50);          // et non (120-50)/120 = 58 %
    expect(tauxMarque({ price: 100, costPrice: 50, taxRate: 0.2 }, "HT")).toBe(50);
    expect(tauxMarque({ price: 100, costPrice: 0 }, "TTC")).toBeNull();
  });
});

import { getAvoirRemaining, ratioRemiseGlobale } from "./lib/formatters.js";
describe("Avoirs : remboursement espèces/carte et remise globale", () => {
  it("un retour remboursé en espèces ou carte n'a aucun solde utilisable", () => {
    expect(getAvoirRemaining({ refundMethod: "cash", remaining: 50 })).toBe(0);
    expect(getAvoirRemaining({ refund_method: "card", total_ttc: 50 })).toBe(0);
    expect(getAvoirRemaining({ refundMethod: "avoir", remaining: 50 })).toBe(50);
  });
  it("prorata de la remise globale (HT) pour le prix payé d'une ligne", () => {
    // 2 x 100 € TTC (83,33 HT chacun), remise panier 33,33 € HT -> 20 %
    const t = { global_discount: 33.33, items: [{ line_ht: 83.33 }, { line_ht: 83.33 }] };
    expect(Math.round(ratioRemiseGlobale(t) * 100)).toBe(20);
  });
  it("ticket gardé en local sans la remise panier : déduite du total payé (MCS 11/12/2026)", () => {
    // Parka 239 € remisée de 50 % sur le panier : payé 119,50 €
    const t = { totalTTC: 119.5, items: [{ lineTTC: 239, lineHT: 199.17, quantity: 1 }] };
    expect(Math.round(239 * (1 - ratioRemiseGlobale(t)) * 100) / 100).toBe(119.5);
    expect(ratioRemiseGlobale({ totalTTC: 239, items: [{ lineTTC: 239 }] })).toBe(0);
    expect(ratioRemiseGlobale({ globalDiscount: 0, totalTTC: 100, items: [{ lineTTC: 239, lineHT: 199 }] })).toBe(0);
  });
});

import { computeTotals } from "./lib/totals.js";
describe("Ordre des remises : promos, puis remise panier %, puis €", () => {
  it("code -50 % puis remise panier -50 % = -75 % (et non gratuit)", () => {
    const lignes = [{ price: 100, quantity: 1, taxRate: 0.2 }];
    const t = computeTotals(lignes, { pricingMode: "TTC", promoDisc: 100 / 1.2 * 0.5, gDiscPct: 50 });
    expect(t.tTTC).toBe(25);
  });
});

import { csvNum } from "./screens/CSVImportWizard.jsx";
describe("Import CSV : nombres au format français", () => {
  it("virgule décimale, espaces, euros, séparateur de milliers", () => {
    expect(csvNum("29,90")).toBe(29.9);
    expect(csvNum("1 299,00")).toBe(1299);
    expect(csvNum("1.299,00")).toBe(1299);
    expect(csvNum("29.90")).toBe(29.9);
    expect(csvNum("29,90 €")).toBe(29.9);
    expect(csvNum("5,5")).toBe(5.5);
    expect(Number.isNaN(csvNum(""))).toBe(true);
  });
});

import { ligneDepuisAttente } from "./context.jsx";
describe("Panier en attente relu du serveur", () => {
  it("reconstruit une ligne complète (prix d'attente, remises, TVA) et une ligne « divers »", () => {
    const catalogue = [{ id: "p1", name: "Jean", price: 99, taxRate: 0.2, variants: [{ id: "v1", color: "Bleu", size: "38", ean: "123" }] }];
    const l = ligneDepuisAttente({ productId: "p1", variantId: "v1", productName: "Jean", quantity: 2, price: 89, discountPercent: 10, discountAmount: 5, taxRate: 0.2 }, catalogue);
    expect(l.product.id).toBe("p1"); expect(l.product.price).toBe(89); expect(l.variant.size).toBe("38");
    expect(l.quantity).toBe(2); expect(l.discountPercent).toBe(10); expect(l.discountAmount).toBe(5);
    const d = ligneDepuisAttente({ productName: "Retouche: ourlet", quantity: 1, price: 15, taxRate: 0.2, isCustom: true }, catalogue);
    expect(d.isCustom).toBe(true); expect(d.product.name).toBe("Retouche: ourlet"); expect(d.product.price).toBe(15);
  });
});

describe("TVA 0 % (retouche exonérée)", () => {
  it("une ligne à 0 % reste à 0 % : HT = TTC, TVA nulle", () => {
    const t = computeTotals([{ price: 15, quantity: 1, taxRate: 0 }], { pricingMode: "TTC" });
    expect(t.tTTC).toBe(15); expect(t.tHT).toBe(15); expect(t.tTVA).toBe(0);
  });
});
