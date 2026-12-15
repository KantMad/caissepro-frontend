// @vitest-environment jsdom
//
// Attente TPE (MCS 09/11/2026 : TPE wifi muet, 3 min d'attente puis deplacement) : apres 20 s, le
// caissier peut declarer « le TPE ne repond pas » sans attendre la fin du delai de 3 min.
import { describe, it, expect, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import React from "react";

vi.mock("./context.jsx", () => ({ default: ({ children }) => children }));
vi.mock("./nav.jsx", () => ({ AppContent: () => null }));
vi.mock("./ui.jsx", () => ({ ErrorBoundary: ({ children }) => children, ToastContainer: () => null }));
import { TpeWaitModal } from "./App.jsx";

describe("Fenetre d'attente TPE", () => {
  // MCS 15/12/2026 : liaison caisse-TPE qui saute, paiement passé mais la caisse tourne
  it("après 5 s : « Paiement déjà passé sur le TPE » ou « Paiement non passé », sans autre question", () => {
    vi.useFakeTimers();
    const abort = vi.fn();
    render(<TpeWaitModal/>);
    act(() => { window.dispatchEvent(new CustomEvent("caissepro:tpe-wait", { detail: { amount: 42.5, startedAt: Date.now(), abort } })); });
    expect(screen.getByText("42.50 EUR")).toBeTruthy();
    expect(screen.queryByTestId("tpe-deja-passe")).toBeNull();
    act(() => { vi.advanceTimersByTime(6000); });
    fireEvent.click(screen.getByText("Paiement déjà passé sur le TPE"));
    expect(abort).toHaveBeenLastCalledWith("accepte");
    fireEvent.click(screen.getByText("Paiement non passé"));
    expect(abort).toHaveBeenLastCalledWith("refuse");
    act(() => { window.dispatchEvent(new CustomEvent("caissepro:tpe-wait", { detail: null })); });
    expect(screen.queryByText("Paiement sur le TPE")).toBeNull();
    vi.useRealTimers();
  });
});
