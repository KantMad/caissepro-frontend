// Deuxième écran : remises détaillées (MCS 11/12/2026).
import { describe, it, expect } from "vitest";
import { donneesEcranClient, libelleRemise } from "./ecranClient.js";
import { computeTotals } from "./totals.js";

const art = (price, extra = {}) => ({ product: { name: "Pull", price, taxRate: 0.2 }, variant: { color: "Noir", size: "M" }, quantity: 1, ...extra });
const totaux = (cart, o = {}) => ({ ...computeTotals(cart.map(i => ({ price: i.product.price, quantity: i.quantity, taxRate: 0.2,
  discount: i.discountPercent || 0, discountType: "percent", discountPercent: i.discountPercent || 0, discountAmount: i.discountAmount || 0 })), o),
  promoDisc: o.promoDisc || 0, applied: o.applied || [] });

describe("donneesEcranClient", () => {
  it("article remisé : prix barré, libellé de la remise, total économisé", () => {
    const cart = [art(100, { discountPercent: 20 }), art(50)];
    const d = donneesEcranClient({ cart, totals: totaux(cart) });
    expect(d.items[0]).toMatchObject({ price: "80.00EUR", orig: "100.00EUR", remise: "-20 %" });
    expect(d.items[1].orig).toBeUndefined();
    expect(d).toMatchObject({ sousTotal: "150.00EUR", economie: "20.00EUR", total: "130.00EUR" });
  });
  it("remise sur le panier et remise en euros", () => {
    const cart = [art(100, { discountAmount: 10 })];
    const d = donneesEcranClient({ cart, totals: totaux(cart, { gDiscPct: 10 }) });
    expect(d.items[0].remise).toBe("-10,00 €");
    expect(d.remises).toEqual([{ label: "Remise sur le panier", amount: "-9.00EUR" }]);
    // Pourcentage saisi sur le panier : affiché (MCS 15/12/2026)
    const d2 = donneesEcranClient({ cart, totals: totaux(cart, { gDiscPct: 10 }), remisePanier: { pct: 10 } });
    expect(d2.remises[0].label).toBe("Remise sur le panier -10 %");
    expect(d2._pageV).toBeGreaterThanOrEqual(2);
    expect(d.economie).toBe("19.00EUR");
    expect(d.total).toBe("81.00EUR");
  });
  it("sans remise : pas de récapitulatif", () => {
    const cart = [art(30)];
    const d = donneesEcranClient({ cart, totals: totaux(cart) });
    expect(d.economie).toBeUndefined();
    expect(d.remises).toEqual([]);
  });
  it("libellé : % et euros cumulés", () => {
    expect(libelleRemise(art(100, { discountPercent: 15, discountAmount: 5 }))).toBe("-15 % -5,00 €");
  });
});

import { readFileSync } from "node:fs";
import { ECRAN_PAGE_V } from "./ecranClient.js";
it("la page de l'écran client a la même version que la caisse", () => {
  const page = readFileSync(new URL("../../public/customer-display.html", import.meta.url), "utf8");
  expect(page).toContain(`var PAGE_V=${ECRAN_PAGE_V};`);
});
