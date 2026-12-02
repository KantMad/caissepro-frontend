// @vitest-environment jsdom
// Ventes en ligne (liaison site <-> caisse, Happy Blue Tea 02/12/2026) : commandes du site, non fiscal.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, waitFor, fireEvent } from "@testing-library/react";
import React from "react";

const ventesEnLigne = vi.fn();
vi.mock("../api.js", () => ({ ventesEnLigne: (...a) => ventesEnLigne(...a) }));
import VentesEnLigneScreen from "./VentesEnLigneScreen.jsx";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const DONNEES = {
  actif: true,
  resume: { commandes: 2, ca_ttc: 33.5, ca_ht: 31.75, port_ttc: 4.9, panier_moyen: 16.75, remboursees: 1, montant_rembourse: 14 },
  par_jour: [{ jour: "2026-12-01", commandes: 2, ca_ttc: 33.5 }],
  top: [{ name: "Thé des Lords 100 g", qty: 3, grams: 300, ca_ttc: 21 }, { name: "Boîte — vide", qty: 1, grams: 0, ca_ttc: 12.5 }],
  dernieres: [{ site_ref: "2001", status: "remboursee", placed_at: "2026-12-01T10:00:00Z", total_ttc: 14, nb_lignes: 1, client: "Alice Martin" }],
};

describe("Écran Ventes en ligne", () => {
  it("affiche le résumé, les meilleures ventes au poids et les commandes", async () => {
    ventesEnLigne.mockResolvedValue(DONNEES);
    const r = render(<VentesEnLigneScreen />);
    await waitFor(() => expect(r.container.textContent).toMatch(/33,50/));
    expect(ventesEnLigne).toHaveBeenCalledWith(expect.objectContaining({ from: expect.stringMatching(/^\d{4}-\d{2}-01$/) }));
    expect(r.container.textContent).toMatch(/300 g/);
    expect(r.container.textContent).toMatch(/× 1/);
    expect(r.container.textContent).toMatch(/Alice Martin/);
    expect(r.container.textContent).toMatch(/Remboursée/);
    expect(r.queryByTestId("vel-inactif")).toBeNull();
  });

  it("sépare particuliers et professionnels, et filtre sur un canal", async () => {
    ventesEnLigne.mockResolvedValue({ ...DONNEES,
      par_canal: [{ canal: "site", commandes: 2, ca_ttc: 33.5, ca_ht: 31.75 }, { canal: "pro", commandes: 1, ca_ttc: 105.5, ca_ht: 100 }],
      dernieres: [...DONNEES.dernieres, { site_ref: "PRO-000001", canal: "pro", status: "payee", placed_at: "2026-12-02T10:00:00Z", total_ttc: 105.5, nb_lignes: 2, client: "Boutique Test" }] });
    const r = render(<VentesEnLigneScreen />);
    await waitFor(() => expect(r.getByTestId("vel-canaux").textContent).toMatch(/Professionnels : 1 commande/));
    expect(r.container.textContent).toMatch(/PRO-000001PRO/);
    fireEvent.change(r.getByTestId("vel-canal"), { target: { value: "pro" } });
    await waitFor(() => expect(ventesEnLigne).toHaveBeenLastCalledWith(expect.objectContaining({ canal: "pro" })));
  });

  it("prévient quand la liaison n'est pas activée", async () => {
    ventesEnLigne.mockResolvedValue({ ...DONNEES, actif: false });
    const r = render(<VentesEnLigneScreen />);
    await waitFor(() => expect(r.getByTestId("vel-inactif")).toBeTruthy());
  });
});
