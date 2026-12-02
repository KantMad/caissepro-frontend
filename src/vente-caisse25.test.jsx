// @vitest-environment jsdom
//
// CAISSE-25 (02/12/2026) : fonctions de vente remises ou clarifiées.
// - Note sur la vente (envoyée au serveur, imprimée) ; - Article divers à prix libre (épicerie) ;
// - TPE sans réponse : vraie fenêtre « accepté / non passé » au lieu du confirm du navigateur.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { SalesScreen } from "./screens/index.js";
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
import { TpeQuestionModal } from "./App.jsx";

let ctx;
function Harness() { ctx = useApp(); return null; }
const prod = { id: "p1", name: "Robe", sku: "R1", price: 120, costPrice: 50, taxRate: 0.20, category: "Robes" };
const variant = { id: "v1", color: "Noir", size: "M", ean: "" };
const VENTE = { seq: 1, hash: "h", grandTotal: "120", ticket_number: "TK-1", totalHT: 100, totalTVA: 20, totalTTC: 120, items: [], payments: [] };

beforeEach(() => { cleanup(); ctx = undefined; vi.clearAllMocks(); sessionStorage.clear();
  sessionStorage.setItem("caissepro_user", JSON.stringify({ id: "u1", name: "Fred", role: "cashier" })); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("Vente — CAISSE-25", () => {
  it("note sur la vente : saisie depuis le panier et envoyée avec la vente", async () => {
    API.sales.checkout.mockResolvedValue(VENTE);
    const r = render(<AppProvider><Harness /><SalesScreen /></AppProvider>);
    act(() => { ctx.addToCart(prod, variant); });
    fireEvent.click(r.getByTestId("bouton-note"));
    fireEvent.change(r.getByTestId("saisie-note"), { target: { value: " À récupérer samedi " } });
    fireEvent.click(r.getByTestId("valider-note"));
    expect(ctx.saleNote).toBe("À récupérer samedi");
    expect(r.getByTestId("bouton-note").textContent).toMatch(/Note ✓/);
    await act(async () => { await ctx.checkout([{ method: "cash", amount: 120 }], "Fred"); });
    expect(API.sales.checkout.mock.calls[0][0].saleNote).toBe("À récupérer samedi");
  });

  it("article divers : ajouté au panier à prix libre, avec sa TVA, et journalisé", () => {
    const r = render(<AppProvider><Harness /><SalesScreen /></AppProvider>);
    fireEvent.click(r.getByTestId("bouton-divers"));
    fireEvent.click(r.getByTestId("valider-divers"));                       // pas de prix -> rien
    expect(ctx.cart).toHaveLength(0);
    fireEvent.change(r.getByTestId("divers-nom"), { target: { value: "Sachet cadeau" } });
    fireEvent.change(r.getByTestId("divers-prix"), { target: { value: "2.5" } });
    fireEvent.change(r.getByTestId("divers-tva"), { target: { value: "0.055" } });
    fireEvent.click(r.getByTestId("valider-divers"));
    expect(ctx.cart).toHaveLength(1);
    expect(ctx.cart[0]).toMatchObject({ isCustom: true, quantity: 1, product: { name: "Sachet cadeau", price: 2.5, taxRate: 0.055, sku: "DIVERS" } });
    expect(ctx.audit.find(a => a.action === "ARTICLE_DIVERS")?.detail).toMatch(/Sachet cadeau — 2\.50€/);
  });

  it("TPE sans réponse : vraie fenêtre ; « Paiement non passé » abandonne la vente et garde le panier", async () => {
    API.sales.checkout.mockResolvedValue(VENTE);
    const conf = vi.spyOn(window, "confirm");
    hardwareManager.charge.mockReturnValue(new Promise(() => {}));        // TPE muet
    const r = render(<AppProvider><Harness /><TpeQuestionModal /></AppProvider>);
    act(() => { ctx.addToCart(prod, variant); });
    // le caissier déclare « le TPE ne répond pas » depuis la fenêtre d'attente
    const attente = new Promise(res => { const h = (e) => { if (e.detail) { window.removeEventListener("caissepro:tpe-wait", h); res(e.detail); } };
      window.addEventListener("caissepro:tpe-wait", h); });
    let p;
    act(() => { p = ctx.checkout([{ method: "card", amount: 120 }], "Fred"); });
    const att = await attente;
    act(() => { att.abort(); });
    await waitFor(() => expect(r.getByTestId("tpe-question")).toBeTruthy());
    expect(r.getByTestId("tpe-question").textContent).toMatch(/Le TPE ne répond pas.*120\.00 €/);
    fireEvent.click(r.getByTestId("tpe-non-passe"));
    let tk; await act(async () => { tk = await p; });
    expect(tk).toBeNull();
    expect(API.sales.checkout).not.toHaveBeenCalled();
    expect(ctx.cart).toHaveLength(1);                                       // panier gardé pour réessayer
    expect(conf).not.toHaveBeenCalled();
    expect(ctx.audit.find(a => a.action === "TPE_TIMEOUT")?.detail).toMatch(/non passé/);
  });
});
