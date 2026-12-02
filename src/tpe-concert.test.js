// @vitest-environment jsdom
//
// TPE en IP (Concert) qui « se déconnecte souvent » (MCS 02/12/2026, wifi) :
// - avant d'envoyer un paiement, la caisse vérifie que le TPE répond, avec plusieurs essais ;
// - injoignable : AUCUN montant envoyé, saisie manuelle avec un message clair ;
// - surveillance : état + heures des coupures (voyant « TPE injoignable »).
import { describe, it, expect, vi, beforeEach } from "vitest";
import hardwareManager from "./hardware.js";

// Stockage simple : selon la version de Node, le localStorage de l'environnement de test n'a pas de méthodes
const memoire = new Map();
vi.stubGlobal("localStorage", { getItem: k => (memoire.has(k) ? memoire.get(k) : null), setItem: (k, v) => memoire.set(k, String(v)),
  removeItem: k => memoire.delete(k), clear: () => memoire.clear() });
const plugin = { ping: vi.fn(), sale: vi.fn(), refund: vi.fn() };
let manuel;
beforeEach(async () => {
  vi.useRealTimers(); vi.clearAllMocks(); memoire.clear();
  window.Capacitor = { Plugins: { ConcertProtocol: plugin } };
  hardwareManager.init();
  plugin.ping.mockResolvedValue({ success: true });
  hardwareManager.setPayment("concert", { tpeHost: "10.0.0.5", tpePort: "8888", protocol: "concert_v3" });
  await new Promise(r => setTimeout(r, 0));   // vérification lancée par le changement de TPE (TPE joignable)
  plugin.ping.mockReset();
  manuel = null;
  window.addEventListener("caissepro:payment-manual", (e) => { manuel = e.detail; e.detail.resolve({ success: false, status: "cancelled" }); }, { once: true });
});

describe("TPE Concert : coupures wifi", () => {
  it("TPE qui se réveille au 2e essai : le paiement part normalement", async () => {
    plugin.ping.mockResolvedValueOnce({ success: false, error: "timeout" }).mockResolvedValue({ success: true });
    plugin.sale.mockResolvedValue({ success: true, authCode: "A1" });
    vi.useFakeTimers();
    const p = hardwareManager.charge(42);
    await vi.advanceTimersByTimeAsync(2000);
    const r = await p;
    expect(plugin.ping).toHaveBeenCalledTimes(2);
    expect(plugin.sale).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ success: true, authCode: "A1" });
    expect(hardwareManager.tpeEtat.joignable).toBe(true);
  });

  it("TPE injoignable : rien n'est envoyé au TPE, saisie manuelle expliquée, coupure notée", async () => {
    plugin.ping.mockResolvedValue({ success: false, error: "No route to host" });
    vi.useFakeTimers();
    const p = hardwareManager.charge(42);
    await vi.advanceTimersByTimeAsync(5000);
    await p;
    expect(plugin.ping).toHaveBeenCalledTimes(3);
    expect(plugin.sale).not.toHaveBeenCalled();
    expect(manuel.raison).toBe("injoignable");
    expect(manuel.message).toMatch(/n'arrive pas à joindre le TPE.*Rien n'a été envoyé/);
    const etat = hardwareManager.tpeEtat;
    expect(etat).toMatchObject({ suivi: true, joignable: false });
    expect(etat.coupures).toHaveLength(1);
    expect(etat.coupures[0].fin).toBeNull();
  });

  it("surveillance : la coupure se referme quand le TPE répond de nouveau", async () => {
    plugin.ping.mockResolvedValue({ success: false });
    vi.useFakeTimers();
    const v1 = hardwareManager.verifierTpe(); await vi.advanceTimersByTimeAsync(3000); expect(await v1).toBe(false);
    plugin.ping.mockResolvedValue({ success: true });
    expect(await hardwareManager.verifierTpe()).toBe(true);
    const { coupures, joignable } = hardwareManager.tpeEtat;
    expect(joignable).toBe(true);
    expect(coupures).toHaveLength(1);
    expect(coupures[0].fin).toBeGreaterThanOrEqual(coupures[0].debut);
  });

  it("pas de surveillance sans TPE réseau (profil manuel ou application dans le navigateur)", async () => {
    hardwareManager.setPayment("manual", {});
    expect(await hardwareManager.verifierTpe()).toBeNull();
    delete window.Capacitor;
    hardwareManager.setPayment("concert", { tpeHost: "10.0.0.5" });
    expect(await hardwareManager.verifierTpe()).toBeNull();
    expect(hardwareManager.tpeEtat.suivi).toBe(false);
  });
});
