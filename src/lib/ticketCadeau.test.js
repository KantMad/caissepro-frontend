// Tickets cadeaux séparés (MCS 11/12/2026).
import { describe, it, expect } from "vitest";
import { piecesCadeau, articlesChoisis, unParArticle, ticketCadeau, ticketsCadeauHtml } from "./ticketCadeau.js";

const ITEMS = [
  { product_name: "Écharpe", variant_color: "Bleu marine", variant_size: "TU", quantity: 3, line_ttc: 105 },
  { product_name: "Pull <b>", variant_color: "Noir", variant_size: "M", quantity: 1, line_ttc: 84 },
];
const TK = { ticketNumber: "2026-000123", barcode: "", items: ITEMS, date: "2026-12-11T10:00:00Z" };

describe("tickets cadeaux", () => {
  it("compte les pièces et garde seulement les articles choisis", () => {
    expect(piecesCadeau(ITEMS)).toBe(4);
    const choisis = articlesChoisis(ITEMS, { 0: 2 });
    expect(choisis).toHaveLength(1);
    expect(choisis[0]).toMatchObject({ product_name: "Écharpe", quantity: 2 });
    expect(articlesChoisis(ITEMS, { 0: 9, 1: 1 }).map(i => i.quantity)).toEqual([3, 1]);   // plafonné
  });
  it("un ticket par article : une pièce par ticket", () => {
    const u = unParArticle(ITEMS);
    expect(u).toHaveLength(4);
    expect(u.every(i => i.quantity === 1)).toBe(true);
  });
  it("ticket cadeau = vente marquée cadeau avec ses seuls articles", () => {
    const t = ticketCadeau(TK, [ITEMS[1]], 30);
    expect(t).toMatchObject({ _giftCard: true, _returnDays: 30, ticketNumber: "2026-000123" });
    expect(t.items).toHaveLength(1);
  });
  it("sans imprimante : une page par ticket, textes échappés", () => {
    const html = ticketsCadeauHtml([ticketCadeau(TK, [ITEMS[0]], 30), ticketCadeau(TK, [ITEMS[1]], 30)], { name: "MCS" });
    expect(html.match(/<section>/g)).toHaveLength(2);
    expect(html).toContain("Pull &lt;b&gt;");
    expect(html).not.toContain("Pull <b>");
  });
});
