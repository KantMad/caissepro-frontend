import { describe, it, expect } from "vitest";
import { ventilerReglements } from "./formatters.js";

describe("ventilerReglements (stats : encaissé réel vs avoirs)", () => {
  // Journée du 08/12 : 1518.33 CB, 121.50 espèces, 279.60 d'avoirs (2 échanges)
  const tickets = [
    { payments: [{ method: "card", amount: 1450.33 }] },
    { payments: [{ method: "card", amount: 68 }, { method: "cash", amount: 50 }] },
    { payments: [{ method: "cash", amount: 71.5 }] },
    { payments: [{ method: "avoir", amount: 99 }, { method: "card", amount: 0 }] },
    { payments: [{ method: "avoir", amount: 180.6 }] },
    { payments: [{ method: "giftcard", amount: 20 }] },
  ];
  it("sépare l'argent réellement entré des avoirs et cartes cadeaux", () => {
    const v = ventilerReglements(tickets);
    expect(v.encaisse.amount).toBe(1639.83);
    expect(v.encaisse.rows.map(r => r.method).sort()).toEqual(["card", "cash"]);
    expect(v.horsCaisse.amount).toBe(299.6);
    expect(v.horsCaisse.rows.find(r => r.method === "avoir")).toMatchObject({ count: 2, amount: 279.6 });
    expect(v.totalAmount).toBe(1939.43);
  });
  it("période vide", () => {
    const v = ventilerReglements([]);
    expect(v.encaisse.rows).toEqual([]);
    expect(v.horsCaisse.rows).toEqual([]);
    expect(v.encaisse.amount).toBe(0);
  });
});
