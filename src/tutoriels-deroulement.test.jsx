// @vitest-environment jsdom
//
// Chaque tutoriel guidé se déroule jusqu'au bout dans la VRAIE application (écrans de caisse et de
// gestion montés, données d'API simulées), sans plantage ni avertissement React (02/12/2026 :
// la fin d'un tutoriel déclenchait « Cannot update a component while rendering a different component »).
import { describe, it, expect, vi } from "vitest";
import { render, cleanup, fireEvent, act } from "@testing-library/react";
import React from "react";
vi.mock("./printer.js", () => ({ default: { connect: vi.fn(), isConnected: () => false, disconnect: vi.fn(), on: () => () => {} } }));
vi.mock("./hardware.js", () => ({
  // impression navigateur : toute methode (printReceipt, printAvoir…) reussit
  BrowserPrintAdapter: class { constructor() { return new Proxy(this, { get: (t, k) => (k === "then" ? undefined : () => Promise.resolve(true)) }); } },
  default: { init: () => "browser", currentProfile: { id: "browser" }, setHardware: vi.fn(), getActiveAdapter: () => null, detect: vi.fn(), on: () => () => {}, charge: vi.fn() },
}));
// Simulacre d'API avec des donnees REALISTES, au format exact du serveur :
// snake_case, montants NUMERIC renvoyes en CHAINES par PostgreSQL, champs parfois nuls.
// C'est la forme qui fait planter un ecran, pas le tableau vide.
vi.mock("./api.js", () => {
  const STORE = "s1";
  const VENTE = {
    id: "sale1", ticket_number: "2026-000045", seq: 45, store_id: STORE,
    total_ht: "282.91", total_tva: "56.59", total_ttc: "339.50", margin: "155.59",
    global_discount: "10.00", grand_total: "8990.25", created_at: "2026-10-20T09:24:43.000Z",
    user_name: "Sophie", seller_name: "Sophie", customer_id: "c1", customer_name: "Inès Démo",
    payment_method: "card", sale_note: null, fingerprint: "DA2A575D393BC816", ticket_hash: "a".repeat(64),
    is_training: false,
    items: [{ id: "i1", product_id: "p1", variant_id: "v1", product_name: "Jean droit coupe mom",
      variant_color: "Bleu", variant_size: "38", quantity: 2, unit_price: "62.42", cost_price: "20.00",
      tax_rate: "0.2000", discount_percent: "10.00", line_ht: "112.35", line_tva: "22.47", line_ttc: "134.82",
      is_custom: false, sku: "DEMO-JN02", ean: "2996000000028", category: "Jeans", collection: "Femme", color_code: "001" },
      { id: "i2", product_id: null, variant_id: null, product_name: "Retouche: ourlet", variant_color: null,
        variant_size: null, quantity: 1, unit_price: "16.67", cost_price: "0", tax_rate: "0.2000",
        discount_percent: "0", line_ht: "16.67", line_tva: "3.33", line_ttc: "20.00", is_custom: true }],
    payments: [{ method: "card", amount: "339.50" }],
  };
  const AVOIR = { id: "a1", avoir_number: "AV-2026-000001", original_ticket: "2026-000045",
    amount: "59.90", total_ht: "49.92", total_tva: "9.98", total_ttc: "59.90", remaining: "59.90",
    refund_method: "avoir", reason: "Taille", user_name: "Sophie", customer_name: null,
    is_exchange: false, used_in_ticket: null, created_at: "2026-10-20T10:00:00.000Z", fingerprint: "ABCD1234",
    items: [{ product_id: "p1", variant_id: "v1", product_name: "Jean droit", variant_color: "Bleu",
      variant_size: "38", quantity: 1, unit_price: "59.90", line_ht: "49.92", line_tva: "9.98", line_ttc: "59.90",
      sku: "DEMO-JN02", ean: "2996000000028" }] };
  const PRODUIT = { id: "p1", name: "Jean droit coupe mom", sku: "DEMO-JN02", price: "74.90",
    cost_price: "30.00", tax_rate: "0.2000", category: "Jeans", collection: "Femme", active: true,
    store_id: STORE, created_at: "2026-09-01T00:00:00.000Z",
    variants: [{ id: "v1", color: "Bleu", color_code: "001", size: "38", ean: "2996000000028", stock: 4, stock_alert: 3 },
               { id: "v2", color: "Écru", color_code: "", size: "40", ean: null, stock: 0, stock_alert: 3 }] };
  const CLIENT = { id: "c1", first_name: "Inès", last_name: "Démo", email: "ines@example.com",
    phone: "0600000003", city: "Bordeaux", points: 310, total_spent: "806.09", notes: null };
  // Colonnes REELLES de la table closures (RETURNING *) : NUMERIC en chaines
  const CLOTURE = { id: "z1", closure_type: "daily", period: "2026-10-19", ticket_count: 45,
    total_ht: "7491.88", total_tva: "1498.37", total_ttc: "8990.25", total_margin: "3100.00",
    grand_total: "8990.25", expected_cash: "1200.00", actual_cash: "1198.50", actual_card: "5230.40",
    cash_diff: "-1.50", fingerprint: "ZZZ123", hash: "f".repeat(64), store_id: STORE, user_id: "u1",
    complement_index: 0, covers_from: null, created_at: "2026-10-19T19:00:00.000Z", user_name: "Admin" };
  // Reponse de POST /api/fiscal/closure : la ligne + les details calcules
  const Z_CREE = { ...CLOTURE, id: "z9", period: "2026-10-27", cashIn: 0, cashOut: 0, openingFloat: 200,
    byPayment: { cash: 420.5, card: 1456.6 }, byPaymentCount: { cash: 3, card: 4 },
    tvaByRate: [{ rate: 0.2, ht: 1564.25, tva: 312.85, ttc: 1877.1 }], bySeller: { Sophie: 1877.1 },
    byCategory: [{ category: "Jeans", qty: 3, ttc: 600 }], discounts: { count: 1, amount: 10 },
    cancellations: { count: 0, amount: 0 }, returns: { count: 0, amount: 0 } };
  // Z de la VEILLE fait ce matin (fermeture le lendemain / Z tardif) : cree aujourd'hui, periode = hier.
  const hier = (() => { const d = new Date(); d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const Z_HIER = { id: "z2", closure_type: "daily", period: hier, total_ht: "100.00", total_tva: "20.00",
    total_ttc: "120.00", ticket_count: 2, created_at: new Date().toISOString(), grand_total: "9110.25", fingerprint: "ZH" };
  const MOUVEMENT = { id: "m1", movement_number: "MV-2026-000003", kind: "in", direction: "in",
    amount: "150.00", reason: "Apport", user_name: "Admin", created_at: "2026-10-20T08:00:00.000Z" };
  const SESSION = { id: "r1", opened_at: "2026-10-20T08:00:00.000Z", closed_at: null,
    opening_amount: "200.00", closing_amount: null, user_name: "Sophie" };
  const liste = (v) => () => Promise.resolve(v);
  const ns = (fixes = {}, defaut = []) => new Proxy(fixes, {
    get: (t, k) => (k in t ? t[k] : (k === "then" ? undefined : () => Promise.resolve(defaut))),
  });
  const mod = {
    setOnAuthExpired: () => {}, setStoreId: () => {}, clearStoreId: () => {},
    setToken: () => {}, getToken: () => "t", clearToken: () => {}, getStoreId: () => STORE,
    sales: ns({ list: liste([VENTE]), stats: liste({ totalTTC: "339.50", count: 1 }),
      period: liste({ sales: [VENTE], truncated: false }), lookup: liste([{ ...VENTE, id: "old1", ticket_number: "2025-000999", created_at: "2025-03-02T10:00:00.000Z" }]), lastSold: liste([{ product_id: "p1", last_sold_at: "2026-10-20T09:24:43.000Z" }]) }),
    products: ns({ list: liste([PRODUIT]), exportCSV: () => "http://x" }),
    customers: ns({ list: liste([CLIENT]) }),
    returns: ns({ list: liste([AVOIR]), counter: liste({ seq: 1 }) }),
    fiscal: ns({ closures: liste([Z_HIER, CLOTURE]), closure: liste(Z_CREE), tvaSummary: liste([{ rate: "20%", ventesHT: 100, ventesTVA: 20, avoirsHT: 10, avoirsTVA: 2, baseHT: 90, tva: 18 }]), counter: liste({ grand_total: "8990.25", seq: 45 }),
      // Veille non cloturee (cas Fred) + une tres ancienne journee oubliee (cas du 12 mai).
      pendingClosures: liste((() => { const k = (n) => { const d = new Date(); d.setDate(d.getDate() - n);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
        return { today: k(0), timezone: "Europe/Paris", days: [
          { day: k(167), ticket_count: 13, total_ttc: "1240.00" },
          { day: k(1), ticket_count: 7, total_ttc: "555.60" }] }; })()) }),
    cashMovements: ns({ list: liste([MOUVEMENT]), exportUrl: () => "http://x" }),
    settings: ns({ get: liste({ name: "Boutique", pricingMode: "TTC", gestlogEnabled: true }) }),
    stores: ns({ list: liste([{ id: STORE, name: "Boutique" }]) }),
    exports: ns({ url: () => "http://x", salesDetailUrl: () => "http://x" }),
    integrations: ns({ gestlogDeliveries: liste([]), gestlogCatalogImports: liste([]) }),
    // Vendeurs au panier : admins compris, servis a tout role (le caissier n'a pas /auth/users)
    auth: ns({ vendeurs: liste([{ id: "u1", name: "Admin", role: "admin" }, { id: "ua", name: "Quentin", role: "admin" },
                                { id: "um", name: "Lina", role: "manager" }, { id: "uc", name: "Sophie", role: "cashier" }]) }),
    audit: ns({ list: liste([{ id: "au1", action: "VENTE", detail: "Ticket", user_name: "Sophie", created_at: "2026-10-20T09:00:00.000Z" }]) }),
  };
  for (const n of ["auth", "stock", "giftcards", "parked", "pricehistory", "favorites",
                   "footfall", "retouches", "tenues", "barcodes", "customerDisplay", "backup",
                   "productPhotos", "health", "prestataires"]) if (!mod[n]) mod[n] = ns();
  mod.settings = ns({ get: liste({ name: "Boutique", pricingMode: "TTC", gestlogEnabled: true }),
                      registerSessions: liste([SESSION]) });
  return mod;
});
import AppProvider, { useApp } from "./context.jsx";
import { AppContent } from "./nav.jsx";
import { GuideProvider, useGuide } from "./guide/Guide.jsx";
import { TUTORIELS } from "./guide/tutoriels.js";

if (typeof globalThis.ResizeObserver === "undefined") globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
// jsdom : pas de mise en page → on donne une taille à tout élément pour que le guide le « voie »
Element.prototype.getBoundingClientRect = function () { return { top: 10, left: 10, width: 50, height: 20, right: 60, bottom: 30, x: 10, y: 10 }; };
Element.prototype.getClientRects = function () { return [this.getBoundingClientRect()]; };
Element.prototype.scrollIntoView = function () {};

let guide;
const Prise = () => { guide = useGuide(); return null; };

describe("Tous les tutoriels se déroulent sans plantage", () => {
  for (const mode of ["dashboard", "cashier"]) {
    it(`mode ${mode}`, async () => {
      const errs = [];
      vi.spyOn(console, "error").mockImplementation((...a) => errs.push(a.map(String).join(" ")));
      const echecs = [];
      for (const t of TUTORIELS.filter(t => (t.mode === "gestion") === (mode === "dashboard"))) {
        sessionStorage.setItem("caissepro_user", JSON.stringify({ id: "u1", name: "Admin", role: "admin" }));
        sessionStorage.setItem("caissepro_store", JSON.stringify({ id: "s1", name: "Boutique" }));
        sessionStorage.setItem("caissepro_mode", mode);
        errs.length = 0;
        const r = render(<AppProvider><GuideProvider><Prise /><AppContent /></GuideProvider></AppProvider>);
        await act(async () => { await new Promise(res => setTimeout(res, 20)); });
        try {
          act(() => guide.demarrer(t));
          for (let i = 0; i < t.etapes.length + 2; i++) {
            const b = r.queryByTestId("guide-suivant") || r.queryByTestId("guide-changer-mode");
            if (!b) break;
            await act(async () => { fireEvent.click(b); await new Promise(res => setTimeout(res, 5)); });
          }
        } catch (e) { echecs.push(`${t.id}: THROW ${e.message}`); }
        const grave = errs.filter(e => /BOUNDARY|Error:|is not|Cannot|Maximum update|Warning:/.test(e));
        if (grave.length) echecs.push(`${t.id}: ${grave[0].slice(0, 300)}`);
        r.unmount(); cleanup();
      }
      expect(echecs).toEqual([]);
    }, 120000);
  }
});
