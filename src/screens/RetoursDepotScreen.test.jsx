// @vitest-environment jsdom
// Retours au dépôt (MCS 20/12/2026) : scanner les articles, valider, envoyer l'Excel EAN /
// Quantité par e-mail ; historique modifiable et supprimable. La validation retire du stock.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

const R = { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), envoyer: vi.fn(), xlsxUrl: (id) => `/x/${id}` };
vi.mock("../api.js", () => ({ retoursDepot: new Proxy({}, { get: (_, k) => (k === "xlsxUrl" ? R.xlsxUrl : (...a) => R[k](...a)) }) }));
vi.mock("../CameraScanner.jsx", () => ({ CameraScanner: () => null, cameraScanDisponible: () => false }));
const notify = vi.fn();
const refreshProducts = vi.fn();
const etat = { scan: null };
const JEAN = { product: { name: "Jean slim" }, variant: { color: "Bleu", size: "40" } };
vi.mock("../context.jsx", () => ({ useApp: () => ({
  notify, refreshProducts, findByEAN: (e) => (e === "3666000000017" ? JEAN : null),
  setScanOverride: (f) => { etat.scan = f; }, clearScanOverride: () => { etat.scan = null; },
}) }));
import RetoursDepotScreen from "./RetoursDepotScreen.jsx";

const ENVOYE = { id: "r1", numero: "RD-2026-0001", status: "envoye", recipient_email: "depot@fournisseur.fr", sent_at: "2026-12-19T10:00:00Z",
  updated_at: "2026-12-19T10:00:00Z", created_at: "2026-12-19T09:00:00Z", user_name: "Gérant", line_count: 2, total_qty: 5, sent_count: 1 };
afterEach(() => { cleanup(); vi.clearAllMocks(); etat.scan = null; });

const scanner = (r, code) => fireEvent.keyDown(Object.assign(r.getByTestId("scan-retour-depot"), { value: code }), { key: "Enter" });

describe("Écran Retours dépôt", () => {
  it("historique : numéro, quantités, destinataire", async () => {
    R.list.mockResolvedValue([ENVOYE]);
    const r = render(<RetoursDepotScreen />);
    await waitFor(() => expect(r.getAllByTestId("ligne-retour-depot")).toHaveLength(1));
    const t = r.getByTestId("ligne-retour-depot").textContent;
    expect(t).toMatch(/RD-2026-0001/); expect(t).toMatch(/depot@fournisseur\.fr/);
  });

  it("scan : même EAN = quantité +1, EAN inconnu accepté, douchette branchée, enregistré puis envoyé", async () => {
    R.list.mockResolvedValue([ENVOYE]);
    R.create.mockImplementation(async (b) => ({ id: "n1", numero: "RD-2026-0002", ...b }));
    R.update.mockImplementation(async (id, b) => ({ id, numero: "RD-2026-0002", ...b }));
    R.envoyer.mockResolvedValue({ numero: "RD-2026-0002", stock: { retirees: 2, manquants: [{ ean: "3666000000017", manque: 1 }], sans_article: ["9999999999994"] } });
    const r = render(<RetoursDepotScreen />);
    await waitFor(() => r.getByTestId("nouveau-retour-depot"));
    fireEvent.click(r.getByTestId("nouveau-retour-depot"));
    scanner(r, "3666000000017");
    scanner(r, "3666000000017");
    etat.scan("9999999999994");                     // douchette / lecteur Sunmi
    await waitFor(() => expect(r.getByTestId("total-articles").textContent).toBe("3"));
    expect(r.getByTestId("total-references").textContent).toBe("2");
    expect(r.getByTestId("retour-depot-editeur").textContent).toMatch(/Jean slim/);
    expect(r.getByTestId("retour-depot-editeur").textContent).toMatch(/Inconnu de la caisse/);

    // Enregistrement automatique : une seule création
    await waitFor(() => expect(R.create).toHaveBeenCalledTimes(1), { timeout: 2000 });
    const lignes = R.create.mock.calls[0][0].lignes;
    expect(lignes.find(l => l.ean === "3666000000017").quantity).toBe(2);

    // Validation : adresse du dernier envoi proposée, puis envoi
    fireEvent.click(r.getByTestId("valider-retour-depot"));
    expect(r.getByTestId("email-retour-depot").value).toBe("depot@fournisseur.fr");
    fireEvent.click(r.getByTestId("envoyer-retour-depot"));
    await waitFor(() => expect(R.envoyer).toHaveBeenCalledWith("n1", "depot@fournisseur.fr"));
    expect(R.create).toHaveBeenCalledTimes(1);
    // Retour : nombre d'articles sortis du stock, manque signalé, catalogue rechargé
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/2 article\(s\) retiré\(s\) du stock/), "success"));
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/Stock insuffisant.*3666000000017 \(1 manquant\)/), "warn");
    expect(refreshProducts).toHaveBeenCalled();
  });

  it("plusieurs adresses : adresse fausse nommée, puis envoi à toutes, adresse refusée signalée", async () => {
    R.list.mockResolvedValue([ENVOYE]);
    R.create.mockImplementation(async (b) => ({ id: "n1", numero: "RD-2026-0002", ...b }));
    R.update.mockImplementation(async (id, b) => ({ id, numero: "RD-2026-0002", ...b }));
    R.envoyer.mockReset();
    R.envoyer.mockResolvedValue({ numero: "RD-2026-0002", stock: { retirees: 1, manquants: [] }, refusees: ["b@depot.fr"] });
    const r = render(<RetoursDepotScreen />);
    await waitFor(() => r.getByTestId("nouveau-retour-depot"));
    fireEvent.click(r.getByTestId("nouveau-retour-depot"));
    scanner(r, "3666000000017");
    fireEvent.click(r.getByTestId("valider-retour-depot"));
    const champ = r.getByTestId("email-retour-depot");
    fireEvent.change(champ, { target: { value: "a@depot.fr, bidon" } });
    fireEvent.click(r.getByTestId("envoyer-retour-depot"));
    expect(notify).toHaveBeenCalledWith("Adresse e-mail invalide : bidon", "warn");
    expect(R.envoyer).not.toHaveBeenCalled();
    fireEvent.change(champ, { target: { value: "a@depot.fr; b@depot.fr c@depot.fr" } });
    fireEvent.click(r.getByTestId("envoyer-retour-depot"));
    await waitFor(() => expect(R.envoyer).toHaveBeenCalledWith("n1", "a@depot.fr, b@depot.fr, c@depot.fr"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/refusée.*b@depot\.fr/), "warn"));
  });

  it("suppression d'un retour envoyé : articles remis en stock", async () => {
    R.list.mockResolvedValue([ENVOYE]);
    R.remove.mockResolvedValue({ ok: true, remis: 5 });
    const r = render(<RetoursDepotScreen />);
    await waitFor(() => r.getByLabelText("Supprimer"));
    fireEvent.click(r.getByLabelText("Supprimer"));
    expect(r.getByText(/y seront remis/)).toBeTruthy();
    fireEvent.click(r.getByText("Confirmer"));
    await waitFor(() => expect(R.remove).toHaveBeenCalledWith("r1"));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/5 article\(s\) remis en stock/), "info"));
    expect(refreshProducts).toHaveBeenCalled();
  });
});
