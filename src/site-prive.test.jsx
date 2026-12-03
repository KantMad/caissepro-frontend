// @vitest-environment jsdom
// Site PRIVE (demo) : la caisse ouvre le site avec un lien signe demande a l'API.
import { describe, it, expect, vi } from "vitest";
import { ouvrirSitePrive } from "./nav.jsx";

describe("ouvrirSitePrive", () => {
  it("ouvre une fenetre tout de suite puis l'envoie sur le lien signe", async () => {
    const w = { location: { href: "" }, close: vi.fn() };
    const ouvrir = vi.fn(() => w);
    const demander = vi.fn().mockResolvedValue({ url: "https://site.test/acces?t=1.ab&vers=%2F" });
    await ouvrirSitePrive("admin", ouvrir, demander);
    expect(ouvrir).toHaveBeenCalledWith("about:blank", "_blank");
    expect(demander).toHaveBeenCalledWith("admin");
    expect(w.location.href).toBe("https://site.test/acces?t=1.ab&vers=%2F");
    expect(w.opener).toBeNull();
  });

  it("referme la fenetre si l'API refuse", async () => {
    const w = { location: { href: "" }, close: vi.fn() };
    window.alert = vi.fn();
    await ouvrirSitePrive("site", () => w, vi.fn().mockRejectedValue(new Error("Accès privé au site non activé")));
    expect(w.close).toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalledWith("Accès privé au site non activé");
  });
});
