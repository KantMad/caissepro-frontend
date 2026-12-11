// @vitest-environment jsdom
// Fenêtre « Tickets cadeaux » : un ticket par personne (MCS 11/12/2026).
import { it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";
import TicketCadeauDialog from "./TicketCadeauDialog.jsx";
afterEach(cleanup);

const TK = { ticketNumber: "2026-000123", items: [
  { product_name: "Écharpe", variant_color: "Bleu", variant_size: "TU", quantity: 2 },
  { product_name: "Pull", variant_color: "Noir", variant_size: "M", quantity: 1 },
] };

it("imprime un ticket avec les seuls articles choisis, puis un par article", async () => {
  const thermalPrint = vi.fn().mockResolvedValue(true);
  const r = render(<TicketCadeauDialog ticket={TK} thermalPrint={thermalPrint} settings={{}} onClose={() => {}} />);
  fireEvent.click(r.getByTestId("cadeau-plus-1"));
  fireEvent.click(r.getByTestId("cadeau-imprimer"));
  await waitFor(() => expect(thermalPrint).toHaveBeenCalledTimes(1));
  const [type, t] = thermalPrint.mock.calls[0];
  expect(type).toBe("receipt");
  expect(t._giftCard).toBe(true);
  expect(t.items.map(i => `${i.product_name} x${i.quantity}`)).toEqual(["Pull x1"]);
  await waitFor(() => expect(r.getByTestId("cadeau-ligne-1").textContent).toMatch(/déjà sur un ticket cadeau/));

  thermalPrint.mockClear();
  fireEvent.click(r.getByTestId("cadeau-un-par-article"));
  await waitFor(() => expect(thermalPrint).toHaveBeenCalledTimes(3));     // 2 écharpes + 1 pull
});

it("rien de choisi : le bouton n'imprime pas", () => {
  const thermalPrint = vi.fn();
  const r = render(<TicketCadeauDialog ticket={TK} thermalPrint={thermalPrint} settings={{}} onClose={() => {}} />);
  fireEvent.click(r.getByTestId("cadeau-imprimer"));
  expect(thermalPrint).not.toHaveBeenCalled();
});
