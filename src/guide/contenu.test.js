// Contrôle du contenu de l'aide : chaque cible de tutoriel existe vraiment dans le code (data-tour),
// fiches et tutoriels complets, aucun contenu gestlog (outil interne MCS, invisible chez les clients).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { TUTORIELS, FICHES, THEMES, pourInstance, selonMetier } from "./tutoriels.js";

const SRC = path.resolve(__dirname, "..");
function fichiers(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "guide" ? [] : fichiers(p);
    return /\.(jsx|js)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
}
const code = fichiers(SRC).map(f => fs.readFileSync(f, "utf8")).join("\n");
const lignesTour = code.split("\n").filter(l => l.includes("data-tour"));
const navIds = new Set([...fs.readFileSync(path.join(SRC, "nav.jsx"), "utf8").matchAll(/\{id:"([a-zA-Z]+)",l:"/g)].map(m => m[1]));

// Cible dynamique : data-tour={`prefixe-${...}`} → on vérifie l'id dans la liste correspondante.
function cibleExiste(c) {
  if (c.startsWith("nav-")) return ["plus", "menu"].includes(c.slice(4)) ? lignesTour.some(l => l.includes(`"${c}"`)) : navIds.has(c.slice(4));
  const dyn = lignesTour.map(l => l.match(/data-tour=\{`([a-z0-9-]+)-\$\{/)).filter(Boolean).map(m => m[1] + "-");
  const pref = dyn.find(p => c.startsWith(p));
  if (pref) return code.includes(`id:"${c.slice(pref.length)}"`) || code.includes(`id: "${c.slice(pref.length)}"`);
  return lignesTour.some(l => l.includes(`"${c}"`));
}

describe("contenu de l'aide", () => {
  it("chaque cible de tutoriel existe dans le code (data-tour)", () => {
    const manquantes = [];
    for (const t of TUTORIELS) for (const e of t.etapes) {
      for (const c of [e.nav ? `nav-${e.nav}` : null, e.cible, e.attendre].filter(Boolean))
        if (!cibleExiste(c)) manquantes.push(`${t.id} → ${c}`);
    }
    expect(manquantes).toEqual([]);
  });
  it("tutoriels complets et ids uniques", () => {
    const ids = TUTORIELS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TUTORIELS) {
      expect(t.titre && t.resume && t.icone && t.motsCles?.length && t.etapes?.length, t.id).toBeTruthy();
      expect(["caisse", "gestion", "tous"], t.id).toContain(t.mode);
      for (const e of t.etapes) expect(e.texte, t.id).toBeTruthy();
      if (t.si) expect(["epicerie", "textile", "tit"], t.id).toContain(t.si);
    }
  });
  it("fiches complètes, ids uniques, liens vers des tutoriels existants", () => {
    const ids = FICHES.map(f => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const tutos = new Set(TUTORIELS.map(t => t.id));
    for (const f of FICHES) {
      expect(f.title && f.desc && f.icon && f.steps?.length, f.id).toBeTruthy();
      expect(["caisse", "gestion", "tous"], f.id).toContain(f.mode);
      if (f.tutoriel) expect(tutos.has(f.tutoriel), `${f.id} → ${f.tutoriel}`).toBe(true);
      if (f.si) expect(["epicerie", "textile", "tit"], f.id).toContain(f.si);
    }
    expect(THEMES.length).toBeGreaterThan(0);
  });
  // Happy Blue Tea (épicerie) : « rien qui touche au textile ». Les couleurs de l'interface (thème,
  // écran client, image de marque) ne sont pas du vocabulaire textile.
  it("métier épicerie : aucun vocabulaire textile dans les textes affichés", () => {
    const s = { metier: "epicerie", titEnabled: true };
    const TEXTILE = /(?<!\p{L})(tailles?|couleurs?|coloris|robes?|chinos?|pantalons?|jeans?|t-shirts?|vêtements?|retouches?|tenues?|prestataires?|ourlets?|textile|collections?)(?!\p{L})/iu;
    const INTERFACE = /couleurs? (de l'interface|de la caisse|de l'écran|du thème|de marque|des boutons|principale|d'accent|de fond)|couleur (de l'écran|de fond)|tailles? (des|de vos|d'une) étiquettes?|^Taille, contenu/giu;
    const COULEURS_INTERFACE = new Set(["reglages-ecran2", "ecran-client-ecran-2", "reglages-marque-categories"]); // thème, écran client
    const textes = [...pourInstance(TUTORIELS, s).map(t => [t.id, t.titre, t.resume, ...t.etapes.map(e => e.texte)]),
      ...pourInstance(FICHES, s).map(f => [f.id, f.title, f.desc, ...f.steps])];
    const fautes = textes.filter(([id]) => !COULEURS_INTERFACE.has(id))
      .flatMap(([id, ...l]) => l.filter(x => TEXTILE.test(String(x).replace(INTERFACE, ""))).map(x => `${id} : ${x}`));
    expect(fautes).toEqual([]);
  });
  it("métier textile : textes inchangés (variantes épicerie ignorées)", () => {
    for (const x of [...TUTORIELS, ...FICHES]) expect(selonMetier(x, { metier: "textile" })).toBe(x);
  });
  it("aucune mention de gestlog (outil interne MCS)", () => {
    const tout = JSON.stringify([TUTORIELS, FICHES]).toLowerCase();
    expect(tout).not.toContain("gestlog");
  });
});
