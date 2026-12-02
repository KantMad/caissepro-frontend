// ══════════ AIDE GUIDÉE : catalogue des tutoriels + recherche ══════════
//
// Un tutoriel = une suite d'étapes. Chaque étape pointe un élément de l'écran repéré par
// l'attribut HTML data-tour="<cible>" et affiche une bulle à côté.
//
//   { cible: "inv-valider", texte: "…", action: "clic" | "lire", attendre: "<autre cible>" }
//
//   - action "clic"  : l'étape passe toute seule quand l'utilisateur clique sur l'élément.
//   - action "lire"  : (défaut) bouton « Suivant » dans la bulle.
//   - attendre       : l'étape passe toute seule dès que cette autre cible apparaît
//                      (ex. « choisissez un ticket » → passe quand le détail du ticket s'affiche).
//   - nav: "stock"   : raccourci = « cliquez sur Stock dans le menu ». Sautée si l'écran est déjà
//                      ouvert ; sur téléphone, la bulle montre d'abord le bouton « Plus » / menu.
//
// Si l'élément n'est pas à l'écran (panier vide, droit manquant…), la bulle s'affiche au centre
// avec le texte de l'étape et le bouton « Suivant » : le tutoriel ne reste jamais bloqué.
//
// mode : "caisse" (écran de vente), "gestion" (Dashboard) ou "tous" (écran présent dans les deux).
// AJOUTER UN TUTORIEL : une entrée dans contenu/<thème>.js + les data-tour sur les boutons concernés. Les cibles
// existantes sont listées dans caissepro-api/docs/06-frontend.md (section « Aide guidée »).

import * as vente from "./contenu/vente.js";
import * as apresVente from "./contenu/apres-vente.js";
import * as stock from "./contenu/stock.js";
import * as gestion from "./contenu/gestion.js";

// Une fiche (aide classique) : { id, mode, icon, title, desc, steps: [...], si?, tutoriel? }
//   steps : une ligne par étape ; « ⚠️ … » = avertissement ; « ✅ … » = bon à savoir (non numérotées).
//   tutoriel : id d'un tutoriel → bouton « Me montrer » dans la fiche.
// si (tutoriel ou fiche) : "epicerie" | "textile" | "tit" (Tech in touch activé) → masqué sinon.
// ⛔ JAMAIS de fiche ni de tutoriel sur gestlog (outil interne MCS, invisible chez les clients).
const SOURCES = [vente, apresVente, stock, gestion];
export const THEMES = SOURCES.map(m => m.THEME);
export const TUTORIELS = SOURCES.flatMap(m => m.TUTORIELS.map(t => ({ ...t, theme: m.THEME.id })));
export const FICHES = SOURCES.flatMap(m => m.FICHES.map(f => ({ ...f, theme: m.THEME.id })));

// Condition d'affichage selon l'instance (métier, options)
export function disponible(item, settings) {
  if (!item?.si) return true;
  const epicerie = settings?.metier === "epicerie";
  if (item.si === "epicerie") return epicerie;
  if (item.si === "textile") return !epicerie;
  if (item.si === "tit") return !!settings?.titEnabled;
  return true;
}

// Textes du métier épicerie (Happy Blue Tea : « rien qui touche au textile »). Textile : rien ne change.
//   - élément (tutoriel ou fiche) : epicerie: { titre, resume, motsCles, title, desc, steps: { <n° de ligne>: "texte" | null } }
//     remplace ces champs ; steps (fiche) : la ligne n (à partir de 0) est remplacée, null = retirée.
//   - étape de tutoriel : epicerie: "texte" (remplace texte), ou si: "textile" | "epicerie" (étape retirée sinon).
export function selonMetier(item, settings) {
  if (!item || settings?.metier !== "epicerie") return item;
  const { steps, ...champs } = item.epicerie || {};
  const out = { ...item, ...champs };
  if (steps && item.steps) out.steps = item.steps.map((s, i) => (i in steps ? steps[i] : s)).filter(s => s != null);
  if (item.etapes) out.etapes = item.etapes.filter(e => disponible(e, settings)).map(e => (e.epicerie ? { ...e, texte: e.epicerie } : e));
  return out;
}
// Éléments visibles sur cette instance, textes adaptés au métier
export const pourInstance = (liste, settings) => liste.filter(x => disponible(x, settings)).map(x => selonMetier(x, settings));


// ══════════ RECHERCHE ══════════
// « comment faire un inventaire ? » → tutoriel Inventaire. Sans accents, sans mots vides,
// singulier/pluriel et terminaisons de verbes rapprochés (compter / comptage / compté).

const MOTS_VIDES = new Set(("comment faire fait fais faut un une des le la les de du d l je j on pour a au aux et ou en mon ma mes se s ce cet cette " +
  "que qu qui quoi est il elle y peut peux puis veux voudrais dans sur par avec sans tout tous il svp stp aide moi m me est-ce possible quand " +
  "ou-est trouver trouve doit dois").split(/\s+/));

export const normaliser = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();

// Racine grossière : retire pluriel puis terminaisons fréquentes, garde au moins 4 lettres.
export function racine(mot) {
  let m = mot;
  if (m.length > 4 && /[sx]$/.test(m)) m = m.slice(0, -1);
  for (const fin of ["ations", "ation", "ement", "ages", "age", "ions", "ion", "eur", "euse", "ees", "ee", "er", "ez", "e"]) {
    if (m.length - fin.length >= 4 && m.endsWith(fin)) { m = m.slice(0, -fin.length); break; }
  }
  return m;
}

export const motsRecherche = (q) => normaliser(q).split(" ").filter(m => m && !MOTS_VIDES.has(m)).map(racine);

const correspond = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

// Fautes de frappe : « pormo » → promo, « inventiare » → inventaire, « etiqettes » → étiquettes.
// Distance d'édition (lettres inversées comptées 1) ≤ 1 dès 4 lettres, ≤ 2 dès 8 lettres.
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const proche = (q, w) => {
  if (q.length < 4 || w.length < 4) return false;
  const tol = q.length >= 8 ? 2 : 1;
  // compare aussi au début du mot (« promo » dans « promotion »)
  return distance(q, w, tol) <= tol || (w.length > q.length && distance(q, w.slice(0, q.length), tol) <= tol);
};

// Score d'une liste de champs pondérés { texte, poids } pour les mots de la requête.
function scorer(mots, champs) {
  if (!mots.length) return 0;
  const sacs = champs.map(c => ({ poids: c.poids, mots: normaliser(c.texte).split(" ").filter(Boolean).map(racine) }));
  let total = 0, trouves = 0;
  for (const q of mots) {
    let meilleur = 0;
    for (const s of sacs) if (s.poids > meilleur && s.mots.some(w => correspond(q, w))) meilleur = s.poids;
    // Pas trouvé tel quel : on tente avec une faute de frappe (un peu moins de points).
    if (!meilleur) for (const s of sacs) if (s.poids * 0.8 > meilleur && s.mots.some(w => proche(q, w))) meilleur = s.poids * 0.8;
    if (meilleur) { total += meilleur; trouves++; }
  }
  if (!trouves) return 0;
  // Départage des ex æquo (moins d'un point) : titre court qui colle à la question
  // (« Client » devant « CB déjà passée… le client »).
  const titre = normaliser(champs[0].texte).split(" ").filter(w => w && !MOTS_VIDES.has(w)).map(racine);
  const couverture = titre.length ? titre.filter(w => mots.some(q => correspond(q, w))).length / titre.length : 0;
  // Bonus quand TOUS les mots de la question sont trouvés ; pénalité sinon.
  return total * (trouves === mots.length ? 1.5 : trouves / mots.length) + 0.6 * couverture;
}

export function chercherTutoriels(q, tutoriels = TUTORIELS) {
  const mots = motsRecherche(q);
  return tutoriels.map(t => ({ t, score: scorer(mots, [
    { texte: t.titre, poids: 4 }, { texte: t.motsCles.join(" "), poids: 3 },
    { texte: t.resume, poids: 2 }, { texte: t.etapes.map(e => e.texte).join(" "), poids: 1 },
  ]) })).filter(x => x.score >= 2).sort((a, b) => b.score - a.score).map(x => x.t);
}

// Sections de l'aide classique (HelpCashierScreen / HelpDashboardScreen) : { title, desc, steps }
export function chercherArticles(q, sections = []) {
  const mots = motsRecherche(q);
  return sections.map((s, idx) => ({ idx, s, score: scorer(mots, [
    { texte: s.title, poids: 4 }, { texte: s.desc, poids: 2 }, { texte: (s.steps || []).join(" "), poids: 1 },
  ]) })).filter(x => x.score >= 2).sort((a, b) => b.score - a.score);
}

// Le tutoriel est-il faisable dans le mode affiché ? ("caisse" | "gestion")
export const tutorielDuMode = (t, mode) => t.mode === "tous" || t.mode === mode;
