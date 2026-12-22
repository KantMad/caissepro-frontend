// @vitest-environment jsdom
// Statistiques > N-1 jour par jour (MCS 05/12/2026).
import { it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

const mois = vi.fn(), saisir = vi.fn();
vi.mock("../api.js", () => ({ caN1: { mois: (...a) => mois(...a), saisir: (...a) => saisir(...a) } }));
let peutSaisir = true, renduLent = 0;     // renduLent : ms perdues a chaque rendu (machine lente)
const notify = vi.fn();
vi.mock("../context.jsx", () => ({ useApp: () => ({ perm: () => { const fin = performance.now() + renduLent; while (performance.now() < fin); return { canViewMargin: peutSaisir }; }, notify }) }));
import ComparaisonN1, { cumulN1 } from "./ComparaisonN1.jsx";
afterEach(() => { cleanup(); vi.clearAllMocks(); peutSaisir = true; renduLent = 0; });

const JOURS = [
  { jour: "2026-12-01", ca: 800, jourN1: "2025-12-01", caN1: 1000, origineN1: "saisie" },
  { jour: "2026-12-02", ca: 1200, jourN1: "2025-12-02", caN1: null, origineN1: null },
  { jour: "2026-12-03", ca: null, jourN1: "2025-12-03", caN1: 500, origineN1: "saisie" },
];

// Echec au deploiement du 22/12/2026 (VPS lent) : la saisie faite des l'affichage du tableau etait
// effacee par la remise a la valeur du serveur. Au-dela de 5 ms de rendu, React reporte les useEffect :
// on saisit ici dans cet intervalle, a l'instant ou la ligne apparait.
it("une saisie faite dès l'affichage n'est pas effacée", async () => {
  mois.mockResolvedValue({ mois: "2026-12", aujourdhui: "2026-12-02", jours: JOURS });
  saisir.mockResolvedValue({ jour: "2025-12-02", montant: 950.5 });
  renduLent = 15;
  const act = globalThis.IS_REACT_ACT_ENVIRONMENT;
  const r = render(<ComparaisonN1 />);
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;      // comme dans un vrai navigateur
  try {
    await new Promise((ok) => {
      const obs = new MutationObserver(() => {
        const champ = r.queryByTestId("n1-saisie-2026-12-02");
        if (!champ) return;
        obs.disconnect();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(champ, "950,50");
        champ.dispatchEvent(new Event("input", { bubbles: true }));
        ok();
      });
      obs.observe(r.container, { childList: true, subtree: true });
    });
    await new Promise(ok => setTimeout(ok, 50));
    expect(r.getByTestId("n1-saisie-2026-12-02").value).toBe("950,50");
  } finally { globalThis.IS_REACT_ACT_ENVIRONMENT = act; }
});

it("cumul : seuls les jours renseignés des deux côtés comptent", () => {
  const t = cumulN1(JOURS);
  expect(t).toMatchObject({ ca: 800, n1: 1000, nb: 1 });
  expect(t.ecart.eur).toBe(-200);
  expect(t.ecart.pct).toBe(-20);
});

it("affiche l'écart du jour et enregistre la saisie N-1 sur le serveur", async () => {
  mois.mockResolvedValue({ mois: "2026-12", aujourdhui: "2026-12-02", jours: JOURS });
  saisir.mockResolvedValue({ jour: "2025-12-02", montant: 950.5 });
  const r = render(<ComparaisonN1 />);
  await waitFor(() => expect(r.getByTestId("n1-ecart-2026-12-01").textContent).toMatch(/-200,00/));
  const champ = r.getByTestId("n1-saisie-2026-12-02");
  fireEvent.change(champ, { target: { value: "950,50" } });
  fireEvent.blur(champ);
  await waitFor(() => expect(saisir).toHaveBeenCalledWith("2025-12-02", "950,50"));
  await waitFor(() => expect(r.getByTestId("n1-ecart-2026-12-02").textContent).toMatch(/\+249,50/));
});

it("caissier : lecture seule, pas de champ de saisie", async () => {
  peutSaisir = false;
  mois.mockResolvedValue({ mois: "2026-12", aujourdhui: "2026-12-02", jours: JOURS });
  const r = render(<ComparaisonN1 />);
  await waitFor(() => r.getByTestId("n1-ligne-2026-12-01"));
  expect(r.queryByTestId("n1-saisie-2026-12-01")).toBeNull();
});
