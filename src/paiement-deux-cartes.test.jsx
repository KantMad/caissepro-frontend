// @vitest-environment jsdom
//
// Paiement fractionné avec DEUX cartes bancaires (24/12/2026) : deux passages au TPE, une seule vente.
// Si la 2e carte est refusée, la 1re est déjà débitée : réessayer sans la redébiter, ou la rembourser.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

vi.mock("./printer.js", () => ({ default: { connect: vi.fn(), isConnected: () => false, disconnect: vi.fn(), on: () => () => {} } }));
vi.mock("./hardware.js", () => ({
  default: { init: () => "browser", currentProfile: { id: "browser" }, setHardware: vi.fn(), getActiveAdapter: () => null, detect: vi.fn(), on: () => () => {}, charge: vi.fn(), refund: vi.fn() },
}));
vi.mock("./api.js", () => {
  const ns = (fixes = {}) => new Proxy(fixes, { get: (t, k) => (k in t ? t[k] : (k === "then" ? undefined : () => Promise.resolve([]))) });
  return new Proxy({
    setOnAuthExpired: () => {}, setStoreId: () => {}, clearStoreId: () => {},
    setToken: () => {}, getToken: () => null, clearToken: () => {}, getStoreId: () => null,
    sales: ns({ checkout: vi.fn() }), audit: ns({ create: vi.fn(() => Promise.resolve()) }),
  }, { get: (t, k) => (k in t ? t[k] : (k === "then" || k === "__esModule" ? undefined : ns())) });
});

import * as API from "./api.js";
import hardwareManager from "./hardware.js";
import AppProvider, { useApp } from "./context.jsx";
import { SalesScreen } from "./screens/index.js";
import { TpeQuestionModal } from "./App.jsx";

let ctx;
function Harness() { ctx = useApp(); return null; }
const prod = { id: "p1", name: "Robe", sku: "R1", price: 120, costPrice: 50, taxRate: 0.20, category: "Robes" };
const variant = { id: "v1", color: "Noir", size: "M", ean: "" };
const VENTE = { seq: 1, hash: "h", grandTotal: "120", ticket_number: "TK-1", totalHT: 100, totalTVA: 20, totalTTC: 120, items: [] };
const ok = (n) => ({ success: true, authCode: `A${n}`, transactionId: `T${n}` });
const REFUS = { success: false, error: "Paiement refuse" };
const cartes = () => [{ method: "card", amount: 80 }, { method: "card", amount: 40 }];

beforeEach(() => { cleanup(); ctx = undefined; vi.resetAllMocks(); sessionStorage.clear();
  API.audit.create.mockResolvedValue(undefined);
  sessionStorage.setItem("caissepro_user", JSON.stringify({ id: "u1", name: "Fred", role: "cashier" })); });
afterEach(() => { vi.restoreAllMocks(); });

const ouvrir = () => {
  const r = render(<AppProvider><Harness /><TpeQuestionModal /></AppProvider>);
  act(() => { ctx.addToCart(prod, variant); });
  return r;
};

describe("Paiement avec deux cartes bancaires", () => {
  it("écran : 2e carte préremplie avec le reste, deux passages au TPE, une seule vente", async () => {
    API.sales.checkout.mockResolvedValue(VENTE);
    hardwareManager.charge.mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(ok(2));
    const r = render(<AppProvider><Harness /><SalesScreen /></AppProvider>);
    act(() => { ctx.addToCart(prod, variant); });
    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.change(await r.findByTestId("montant-carte1"), { target: { value: "80" } });
    fireEvent.click(r.getByTestId("ajouter-carte2"));
    expect(r.getByTestId("montant-carte2").value).toBe("40.00");
    fireEvent.change(r.getByTestId("montant-carte2"), { target: { value: "90" } });   // plafonné au reste
    expect(r.getByTestId("montant-carte2").value).toBe("40.00");
    await act(async () => { fireEvent.click(r.container.ownerDocument.querySelector('[data-tour="vente-fractionne-valider"]')); });
    await waitFor(() => expect(API.sales.checkout).toHaveBeenCalledTimes(1));
    expect(hardwareManager.charge.mock.calls.map(c => c[0])).toEqual([80, 40]);
    expect(API.sales.checkout.mock.calls[0][0].payments).toMatchObject([
      { method: "card", amount: 80, authCode: "A1" }, { method: "card", amount: 40, authCode: "A2" }]);
  });

  it("2e carte refusée puis réessayée : la 1re n'est débitée qu'une fois", async () => {
    API.sales.checkout.mockResolvedValue(VENTE);
    hardwareManager.charge.mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(REFUS).mockResolvedValueOnce(ok(3));
    const r = ouvrir();
    let p; act(() => { p = ctx.checkout(cartes(), "Fred"); });
    const f = await r.findByTestId("carte-suivante");
    expect(f.textContent).toMatch(/80\.00 € sont déjà payés/);
    await act(async () => { fireEvent.click(r.getByTestId("carte-reessayer")); await p; });
    expect(hardwareManager.charge.mock.calls.map(c => c[0])).toEqual([80, 40, 40]);
    expect(hardwareManager.refund).not.toHaveBeenCalled();
    expect(API.sales.checkout).toHaveBeenCalledTimes(1);
  });

  it("2e carte refusée puis vente annulée : la 1re est remboursée, rien n'est enregistré, le panier reste", async () => {
    hardwareManager.charge.mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(REFUS);
    hardwareManager.refund.mockResolvedValue({ success: true });
    const r = ouvrir();
    let p; act(() => { p = ctx.checkout(cartes(), "Fred"); });
    await r.findByTestId("carte-suivante");
    let tk; await act(async () => { fireEvent.click(r.getByTestId("carte-annuler")); tk = await p; });
    expect(tk).toBeNull();
    expect(hardwareManager.refund).toHaveBeenCalledTimes(1);
    expect(hardwareManager.refund.mock.calls[0]).toMatchObject([80, { originalTransactionId: "T1" }]);
    expect(API.sales.checkout).not.toHaveBeenCalled();
    expect(ctx.cart).toHaveLength(1);
  });

  it("1re carte refusée : aucune question, rien à rembourser", async () => {
    hardwareManager.charge.mockResolvedValueOnce(REFUS);
    const r = ouvrir();
    let tk; await act(async () => { tk = await ctx.checkout(cartes(), "Fred"); });
    expect(tk).toBeNull();
    expect(r.queryByTestId("carte-suivante")).toBeNull();
    expect(hardwareManager.charge).toHaveBeenCalledTimes(1);
    expect(hardwareManager.refund).not.toHaveBeenCalled();
  });

  describe("déjà passées au TPE (vente à rattraper)", () => {
    beforeEach(() => { sessionStorage.setItem("caissepro_user", JSON.stringify({ id: "u2", name: "Gérant", role: "admin" }));
      API.sales.checkout.mockResolvedValue(VENTE); });
    const ATTENDU = [{ method: "card", amount: 80, alreadyCharged: true, authCode: "111111" }, { method: "card", amount: 40, alreadyCharged: true, authCode: "222222" }];
    const ecran = () => { const r = render(<AppProvider><Harness /><SalesScreen /></AppProvider>); act(() => { ctx.addToCart(prod, variant); }); return r; };
    const verifier = async () => {
      await waitFor(() => expect(API.sales.checkout).toHaveBeenCalledTimes(1));
      expect(hardwareManager.charge).not.toHaveBeenCalled();
      expect(API.sales.checkout.mock.calls[0][0].payments).toMatchObject(ATTENDU);
      expect(ctx.audit.filter(a => a.action === "TPE_DEJA_ENCAISSE")).toHaveLength(2);
    };

    it("bouton orange > 2 cartes : rien n'est envoyé au TPE, un n° d'autorisation par carte exigé", async () => {
      const r = ecran();
      fireEvent.click(r.getByTestId("bouton-cb-deja"));
      const clicSansEffet = async () => { await act(async () => { fireEvent.click(r.getByTestId("valider-cb-deja")); }); expect(API.sales.checkout).not.toHaveBeenCalled(); };
      fireEvent.click(r.getByTestId("cb-deja-deux"));
      fireEvent.change(r.getByTestId("cb-deja-montant1"), { target: { value: "120" } });
      fireEvent.change(document.querySelector('[data-tour="vente-cbdeja-auto"]'), { target: { value: "111111" } });
      fireEvent.change(r.getByTestId("cb-deja-auto2"), { target: { value: "222222" } });
      await clicSansEffet();                       // 1re carte = total
      fireEvent.change(r.getByTestId("cb-deja-montant1"), { target: { value: "80" } });
      expect(r.getByTestId("cb-deja-montant2").textContent).toMatch(/40\.00€/);
      fireEvent.change(r.getByTestId("cb-deja-auto2"), { target: { value: "" } });
      await clicSansEffet();                       // n° manquant
      fireEvent.change(r.getByTestId("cb-deja-auto2"), { target: { value: "222222" } });
      await act(async () => { fireEvent.click(r.getByTestId("valider-cb-deja")); });
      await verifier();
    });

    it("paiement fractionné : les deux cases « déjà encaissée » cochées, aucun débit", async () => {
      const r = ecran();
      fireEvent.keyDown(window, { key: "F4" });
      fireEvent.change(await r.findByTestId("montant-carte1"), { target: { value: "80" } });
      fireEvent.click(r.getByTestId("ajouter-carte2"));
      fireEvent.click(r.getByLabelText(/^CB déjà encaissée sur le TPE/));
      fireEvent.change(r.getByPlaceholderText("N° d'autorisation (ticket TPE)"), { target: { value: "111111" } });
      fireEvent.click(r.getByTestId("cb-deja-2"));
      const valider = document.querySelector('[data-tour="vente-fractionne-valider"]');
      await act(async () => { fireEvent.click(valider); });
      expect(API.sales.checkout).not.toHaveBeenCalled();                                  // n° de la 2e manquant
      fireEvent.change(r.getByTestId("cb-auto-2"), { target: { value: "222222" } });
      await act(async () => { fireEvent.click(valider); });
      await verifier();
    });
  });
});
