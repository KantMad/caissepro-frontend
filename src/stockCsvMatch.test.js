// Import CSV du stock : la reference (SKU) est commune a toutes les tailles d'un produit.
import { describe, it, expect } from "vitest";
import { indexerVariantes, trouverVariante } from "./stockCsvMatch.js";

const produits = [
  { id: 1, sku: "TSH-01", name: "Tee-shirt", variants: [
    { id: 11, ean: "111", color: "Noir", size: "S" }, { id: 12, ean: "112", color: "Noir", size: "M" },
    { id: 13, ean: "113", color: "Blanc", size: "M" }] },
  { id: 2, sku: "CAS-01", name: "Casquette", variants: [{ id: 21, ean: "211", color: "Unique", size: "TU" }] },
];
const vid = (r) => r.match?.variant.id ?? null;

describe("import CSV stock : correspondance", () => {
  const sku = indexerVariantes(produits, "sku");
  it("SKU + couleur + taille -> la bonne variante (plus la 1re du produit)", () => {
    expect(vid(trouverVariante(sku, "sku", { sku: "tsh-01", color: "noir", size: "M" }))).toBe(12);
    expect(vid(trouverVariante(sku, "sku", { sku: "TSH-01", color: "Blanc", size: "M" }))).toBe(13);
  });
  it("SKU seul sur un produit a plusieurs tailles -> a preciser, rien d'importe", () => {
    expect(trouverVariante(sku, "sku", { sku: "TSH-01" })).toEqual({ match: null, ambigu: 3 });
    expect(trouverVariante(sku, "sku", { sku: "TSH-01", size: "M" })).toEqual({ match: null, ambigu: 2 });
  });
  it("SKU seul sur un produit a une seule variante -> trouve", () => {
    expect(vid(trouverVariante(sku, "sku", { sku: "CAS-01" }))).toBe(21);
  });
  it("taille inexistante ou SKU inconnu -> non trouve", () => {
    expect(trouverVariante(sku, "sku", { sku: "TSH-01", color: "Noir", size: "XL" })).toEqual({ match: null, ambigu: 0 });
    expect(trouverVariante(sku, "sku", { sku: "ZZZ" })).toEqual({ match: null, ambigu: 0 });
  });
  it("EAN et Nom+Couleur+Taille inchanges", () => {
    expect(vid(trouverVariante(indexerVariantes(produits, "ean"), "ean", { ean: "113" }))).toBe(13);
    expect(vid(trouverVariante(indexerVariantes(produits, "name_color_size"), "name_color_size", { name: "tee-shirt", color: "NOIR", size: "s" }))).toBe(11);
  });
});
