// @vitest-environment jsdom
// Aide guidée : recherche « comment faire… ? » et tutoriel pas à pas avec bulle.
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

const app = { mode: "cashier", setMode: vi.fn(), perm: () => ({ canCloseZ: true }), notify: vi.fn() };
vi.mock("../context.jsx", () => ({ useApp: () => app }));
const { TUTORIELS, chercherTutoriels, chercherArticles, motsRecherche } = await import("./tutoriels.js");
const { GuideProvider, RechercheAide, OUVRE_SANS_RISQUE } = await import("./Guide.jsx");

const ids = (q) => chercherTutoriels(q).map((t) => t.id);

describe("recherche dans l'aide", () => {
  it("« comment faire un inventaire ? » → tutoriel Inventaire en premier", () => {
    expect(ids("comment faire un inventaire ?")[0]).toBe("inventaire");
  });
  it("accents, pluriels et verbes rapprochés", () => {
    expect(ids("Clôturer la journée")[0]).toBe("cloture");
    expect(ids("je veux compter le stock")).toContain("inventaire");
    expect(ids("rembourser un client")[0]).toBe("retour");
    expect(ids("imprimer des étiquettes")[0]).toBe("etiquettes");
    expect(ids("réimprimer un ticket")[0]).toBe("reimprimer");
    expect(ids("ajouter une vendeuse")[0]).toBe("utilisateur");
  });
  it("fautes de frappe tolérées (lettres inversées, oubliées, en trop)", () => {
    expect(ids("Comment faire une pormo ?")).toContain("promo");
    expect(ids("inventiare")[0]).toBe("inventaire");
    expect(ids("etiqettes")[0]).toBe("etiquettes");
    expect(ids("remboursser un client")[0]).toBe("retour");
    expect(ids("payer en especes")[0]).toBe("payer-especes");
    expect(ids("xqzt")).toEqual([]);
  });
  it("les mots vides seuls ne trouvent rien", () => {
    expect(motsRecherche("comment je fais pour")).toEqual([]);
    expect(ids("comment faire")).toEqual([]);
    expect(ids("zzzz")).toEqual([]);
  });
  it("cherche aussi dans les fiches de l'aide classique", () => {
    const sections = [{ title: "Mode hors-ligne", desc: "Connexion perdue", steps: ["Synchronisation automatique"] },
      { title: "Vente en détaxe", desc: "Client hors UE", steps: [] }];
    expect(chercherArticles("connexion perdue", sections).map((a) => a.idx)).toEqual([0]);
    expect(chercherArticles("detaxe", sections).map((a) => a.idx)).toEqual([1]);
  });
  it("chaque tutoriel est complet", () => {
    for (const t of TUTORIELS) {
      expect(t.id && t.titre && t.resume && t.motsCles.length && t.etapes.length, t.id).toBeTruthy();
      expect(["caisse", "gestion", "tous"]).toContain(t.mode);
      for (const e of t.etapes) expect(e.texte, t.id).toBeTruthy();
    }
    expect(new Set(TUTORIELS.map((t) => t.id)).size).toBe(TUTORIELS.length);
  });
});

// jsdom ne calcule pas de mise en page : on donne une taille aux éléments repérés.
function rendreVisible(el) {
  el.getBoundingClientRect = () => ({ top: 100, left: 100, width: 120, height: 40, right: 220, bottom: 140 });
  el.getClientRects = () => [1];
  el.scrollIntoView = () => {};
}

describe("tutoriel pas à pas", () => {
  beforeEach(() => { cleanup(); app.mode = "cashier"; app.setMode.mockClear(); vi.useFakeTimers(); });

  it("bulle sur le bouton, passe au clic, puis « Suivant » jusqu'à la fin", async () => {
    function Ecran() {
      const [onglet, setOnglet] = React.useState("matrix");
      return (<div>
        <button data-tour="nav-stock" data-actif="0" ref={(el) => el && rendreVisible(el)}>Stock</button>
        <button data-tour="stock-onglet-inventory" ref={(el) => el && rendreVisible(el)} onClick={() => setOnglet("inventory")}>Inventaire</button>
        {onglet === "inventory" && <input data-tour="inv-recherche" ref={(el) => el && rendreVisible(el)} />}
      </div>);
    }
    render(<GuideProvider><RechercheAide sections={[]} onOuvrirSection={() => {}} /><Ecran /></GuideProvider>);
    fireEvent.change(screen.getByTestId("recherche-aide"), { target: { value: "comment faire un inventaire" } });
    fireEvent.click(screen.getByTestId("tuto-inventaire"));
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("Ouvrez l'écran « Stock »");
    expect(screen.getByTestId("guide-halo")).toBeTruthy();

    fireEvent.click(screen.getByText("Stock"));
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("onglet « Inventaire »");

    fireEvent.click(screen.getByText("Inventaire"));
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("Scannez un article");

    // Étapes suivantes : éléments absents de cet écran de test → bulle centrée, « Suivant » toujours possible
    for (let i = 0; i < 3; i++) { fireEvent.click(screen.getByTestId("guide-suivant")); await act(async () => { vi.advanceTimersByTime(250); }); }
    expect(screen.getByTestId("guide-bulle").textContent).toContain("Valider l'inventaire");
    expect(screen.getByTestId("guide-suivant").textContent).toBe("Terminer");
    fireEvent.click(screen.getByTestId("guide-suivant"));
    expect(screen.queryByTestId("guide-bulle")).toBeNull();
    expect(app.notify).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("écran déjà ouvert : l'étape « ouvrez l'écran » est sautée", async () => {
    render(<GuideProvider><RechercheAide sections={[]} /><button data-tour="nav-stock" data-actif="1" ref={(el) => el && rendreVisible(el)}>Stock</button></GuideProvider>);
    fireEvent.change(screen.getByTestId("recherche-aide"), { target: { value: "inventaire" } });
    fireEvent.click(screen.getByTestId("tuto-inventaire"));
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("onglet « Inventaire »");
    vi.useRealTimers();
  });

  it("tutoriel de l'autre mode : propose de changer de mode", async () => {
    render(<GuideProvider><RechercheAide sections={[]} /></GuideProvider>);
    fireEvent.change(screen.getByTestId("recherche-aide"), { target: { value: "créer un produit" } });
    fireEvent.click(screen.getByTestId("tuto-produit"));
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("mode Gestion");
    fireEvent.click(screen.getByTestId("guide-changer-mode"));
    expect(app.setMode).toHaveBeenCalledWith("dashboard");
    vi.useRealTimers();
  });

  it("fenêtre ouverte par-dessus le bouton : pas de halo, message et reprise automatique", async () => {
    let recouvert = true;
    const voile = document.createElement("div");
    document.elementFromPoint = (x, y) => (recouvert ? voile : document.querySelector('[data-tour="vente-recherche"]'));
    render(<GuideProvider><RechercheAide sections={[]} />
      <button data-tour="nav-sales" data-actif="1" ref={(el) => el && rendreVisible(el)}>Vente</button>
      <input data-tour="vente-recherche" ref={(el) => el && rendreVisible(el)} /></GuideProvider>);
    fireEvent.click(screen.getByTestId("tuto-vente"));
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("Une fenêtre est ouverte par-dessus");
    expect(screen.queryByTestId("guide-halo")).toBeNull();
    recouvert = false; // fenêtre fermée
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(screen.getByTestId("guide-bulle").textContent).not.toContain("par-dessus");
    expect(screen.getByTestId("guide-halo")).toBeTruthy();
    delete document.elementFromPoint;
    vi.useRealTimers();
  });

  it("parti sur un autre écran : « Reprendre » renvoie à l'étape « ouvrez l'écran »", async () => {
    render(<GuideProvider><RechercheAide sections={[]} />
      <button data-tour="nav-stock" data-actif="0" ref={(el) => el && rendreVisible(el)}>Stock</button></GuideProvider>);
    fireEvent.change(screen.getByTestId("recherche-aide"), { target: { value: "inventaire" } });
    fireEvent.click(screen.getByTestId("tuto-inventaire"));
    await act(async () => { vi.advanceTimersByTime(250); });
    fireEvent.click(screen.getByTestId("guide-suivant")); // ouvre « Stock »… mais l'écran de test ne change pas
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("pas encore à l");
    fireEvent.click(screen.getByTestId("guide-reprendre"));
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("Ouvrez l'écran « Stock »");
    vi.useRealTimers();
  });

  // Bug réel (erreur React #185 sur la Sunmi) : la hauteur de la bulle variait d'1 px selon sa position
  // (arrondi d'écran), sa position dépendait de sa hauteur → boucle infinie de rendus, appli plantée.
  it("bulle dont la hauteur change avec sa position : pas de boucle infinie", async () => {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get() {
      if (this.dataset?.testid !== "guide-bulle") return 0;
      return Math.round(parseFloat(this.style.top) || 0) % 2 ? 180 : 181; } });
    const erreurs = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<GuideProvider><RechercheAide sections={[]} /></GuideProvider>);
      fireEvent.click(screen.getByTestId("tuto-vente"));
      await act(async () => { vi.advanceTimersByTime(1000); });
      expect(screen.getByTestId("guide-bulle")).toBeTruthy();
      expect(erreurs.mock.calls.map(c => String(c[0])).join("\n")).not.toMatch(/Maximum update depth/);
    } finally {
      erreurs.mockRestore();
      if (d) Object.defineProperty(HTMLElement.prototype, "offsetHeight", d); else delete HTMLElement.prototype.offsetHeight;
      vi.useRealTimers();
    }
  });

  it("« Suivant » mène au bon endroit : ouvre l'écran puis l'onglet, sans rien valider à la place de l'utilisateur", async () => {
    const ouvert = [];
    function Ecran() {
      const [ecran, setEcran] = React.useState("sales");
      return (<div>
        <button data-tour="nav-stock" data-actif={ecran === "stock" ? "1" : "0"} ref={(el) => el && rendreVisible(el)} onClick={() => { ouvert.push("stock"); setEcran("stock"); }}>Stock</button>
        {ecran === "stock" && <button data-tour="stock-onglet-inventory" ref={(el) => el && rendreVisible(el)} onClick={() => ouvert.push("onglet")}>Inventaire</button>}
      </div>);
    }
    render(<GuideProvider><RechercheAide sections={[]} /><Ecran /></GuideProvider>);
    fireEvent.change(screen.getByTestId("recherche-aide"), { target: { value: "inventaire" } });
    fireEvent.click(screen.getByTestId("tuto-inventaire"));
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(screen.getByTestId("guide-bulle").textContent).toContain("Ouvrez l'écran « Stock »");
    fireEvent.click(screen.getByTestId("guide-suivant"));
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(ouvert).toEqual(["stock"]);
    expect(screen.getByTestId("guide-bulle").textContent).toContain("onglet « Inventaire »");
    fireEvent.click(screen.getByTestId("guide-suivant"));
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(ouvert).toEqual(["stock", "onglet"]);
    vi.useRealTimers();
  });

  it("« Suivant » ne clique que des onglets et des fenêtres qui s'ouvrent, jamais une action", () => {
    for (const c of ["stock-onglet-inventory", "fiscal-onglet-chain", "clients-nouveau", "promos-nouvelle", "users-modifier", "clients-fiche", "retour-mode-ticket", "produits-supprimes", "vente-client"])
      expect(OUVRE_SANS_RISQUE.test(c), c).toBe(true);
    for (const c of ["clients-creer", "users-creer", "vente-reglement", "vente-pay-especes", "vente-annuler", "caisse-sortir", "dash-deconnexion", "stock-import-csv", "exports-facture", "vente-ticket-email", "vente-cb-deja"])
      expect(OUVRE_SANS_RISQUE.test(c), c).toBe(false);
  });

  it("Échap ferme le tutoriel", async () => {
    render(<GuideProvider><RechercheAide sections={[]} /></GuideProvider>);
    fireEvent.click(screen.getByTestId("tuto-vente"));
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(screen.getByTestId("guide-bulle")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("guide-bulle")).toBeNull();
    vi.useRealTimers();
  });
});
