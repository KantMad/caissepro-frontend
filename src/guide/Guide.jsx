// ══════════ AIDE GUIDÉE : moteur des tutoriels pas à pas + recherche ══════════
// Voir le format des tutoriels dans ./tutoriels.js. Le moteur :
//  - cherche à l'écran l'élément [data-tour="<cible>"] de l'étape (toutes les 200 ms : il peut
//    apparaître plus tard — écran chargé à la demande, fenêtre ouverte, menu téléphone…) ;
//  - l'entoure d'un halo (le reste de l'écran est assombri MAIS reste cliquable) ;
//  - affiche une bulle à côté avec la consigne ; passe à l'étape suivante au clic sur l'élément
//    (action "clic"), à l'apparition d'une autre cible ("attendre") ou au bouton « Suivant ».
// Rien n'est enregistré : c'est de l'affichage pur (pas de localStorage, pas d'API).
import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { Search, Play, X, ChevronLeft, ChevronRight, ChevronDown, BookOpen, Sparkles, HelpCircle } from "lucide-react";
import { C } from "../constants.jsx";
import { useApp } from "../context.jsx";
import { TUTORIELS, FICHES, THEMES, chercherTutoriels, chercherArticles, tutorielDuMode, pourInstance } from "./tutoriels.js";

const GuideCtx = createContext({ demarrer: () => {}, arreter: () => {}, actif: null });
export const useGuide = () => useContext(GuideCtx);

// Cibles que « Suivant » peut cliquer à la place de l'utilisateur : elles ne font qu'afficher (onglet,
// choix d'un mode de retour, fenêtre « nouveau / modifier » qui s'ouvre vide, fiche, liste). Tout le
// reste (valider, encaisser, créer, supprimer, imprimer, importer…) attend le vrai clic.
export const OUVRE_SANS_RISQUE = /(^|-)onglet-|-nouveau$|-nouvelle$|-modifier$|-fiche$|-mode-|-supprimes$|-photos$|^vente-client(-nouveau)?$|^vente-paniers-attente$|^clients-points$/;

const modeEcranDe = (mode) => (mode === "dashboard" ? "gestion" : "caisse");
const LIBELLE_MODE = { caisse: "Caisse", gestion: "Gestion (Dashboard)" };

function visible(el) {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && el.getClientRects().length > 0;
}
// L'élément est-il recouvert (fenêtre ouverte par-dessus, ex. « Choisir une variante ») ?
// On regarde ce qui est réellement au premier plan à son centre. Le halo est ignoré (pointer-events
// none) ; la bulle du guide aussi. Sans elementFromPoint (tests jsdom) : jamais recouvert.
export function estRecouvert(el, bulle) {
  if (!el || typeof document === "undefined" || typeof document.elementFromPoint !== "function") return false;
  const r = el.getBoundingClientRect();
  const points = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + Math.min(10, r.width / 2), r.top + Math.min(10, r.height / 2)]];
  let vu = 0, cache = 0;
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
    const t = document.elementFromPoint(x, y);
    if (!t) continue;
    if (el.contains(t) || t.contains(el) || (bulle && bulle.contains(t))) vu++; else cache++;
  }
  return cache > 0 && vu === 0;
}

export function trouverCible(nom) {
  if (!nom || typeof document === "undefined") return null;
  const els = document.querySelectorAll(`[data-tour="${nom}"]`);
  for (const el of els) if (visible(el)) return el;
  return null;
}

export function GuideProvider({ children }) {
  const [actif, setActif] = useState(null); // { tuto, idx } — idx -1 = étape « changer de mode »
  const { mode } = useApp();
  const demarrer = useCallback((tuto) => {
    setActif({ tuto, idx: tutorielDuMode(tuto, modeEcranDe(mode)) ? 0 : -1 });
  }, [mode]);
  const arreter = useCallback(() => setActif(null), []);
  const valeur = useMemo(() => ({ demarrer, arreter, actif }), [demarrer, arreter, actif]);
  return (<GuideCtx.Provider value={valeur}>{children}{actif && <GardeGuide key={actif.tuto.id} onErreur={arreter}><Visite actif={actif} setActif={setActif} /></GardeGuide>}</GuideCtx.Provider>);
}

// Garde-fou : si le guide plante, on ferme le tutoriel ; la caisse continue (pas d'écran « Erreur détectée »).
class GardeGuide extends React.Component {
  constructor(p) { super(p); this.state = { erreur: false }; }
  static getDerivedStateFromError() { return { erreur: true }; }
  componentDidCatch(e) { console.error("GUIDE_ERREUR:", e && e.message); try { this.props.onErreur?.(); } catch (x) { /* rien */ } }
  render() { return this.state.erreur ? null : this.props.children; }
}

// ══════════ La visite guidée (halo + bulle) ══════════
function Visite({ actif, setActif }) {
  const { mode, setMode, perm, notify } = useApp();
  const { tuto, idx } = actif;
  const etape = idx >= 0 ? tuto.etapes[idx] : null;
  const nomCible = etape ? (etape.nav ? `nav-${etape.nav}` : etape.cible) : null;
  const [vue, setVue] = useState({ rect: null, repli: false, masque: false });
  const elRef = useRef(null);
  const derniereEtapeDefilee = useRef(null);
  const bulleRef = useRef(null);
  const [hBulle, setHBulle] = useState(180);
  const [taille, setTaille] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));

  const fermer = useCallback(() => setActif(null), [setActif]);
  // Fin du tutoriel : la notification part APRÈS la mise à jour (pas dans la fonction de mise à jour
  // d'état : React refusait « mise à jour d'un composant pendant le rendu d'un autre »).
  const actifRef = useRef(actif);
  actifRef.current = actif;
  const aller = useCallback((n) => {
    const a = actifRef.current;
    if (!a) return;
    if (n >= a.tuto.etapes.length) {
      actifRef.current = null; // évite une 2e notification si l'étape est validée deux fois
      setActif(null);
      try { notify?.(`Tutoriel « ${a.tuto.titre} » terminé`, "success"); } catch (e) { /* notification facultative */ }
      return;
    }
    setActif(x => (x && x.tuto.id === a.tuto.id ? { ...x, idx: Math.max(0, n) } : x));
  }, [setActif, notify]);
  // « Suivant » MÈNE au bon endroit (demande de Quentin, 03/12/2026) : sur « ouvrez l'écran X », il
  // ouvre l'écran (en dépliant le menu « Plus » / ☰ si besoin) ; sur un onglet ou un bouton qui ouvre
  // une fenêtre de saisie (OUVRE_SANS_RISQUE), il le clique. Le clic fait passer l'étape comme si
  // l'utilisateur l'avait fait. Un bouton qui AGIT (encaisser, créer, supprimer, sortir…) n'est
  // jamais cliqué à sa place : « Suivant » passe simplement à l'étape d'après.
  const suivant = useCallback(() => {
    const cur = elRef.current;
    if (etape?.nav) {
      if (cur && !cur.repli) { cur.el.click(); return; }
      if (cur?.repli) {
        cur.el.click(); // déplie le menu, puis ouvre l'écran dès qu'il apparaît
        let n = 0;
        const t = setInterval(() => {
          const el = trouverCible(`nav-${etape.nav}`);
          if (el || ++n > 10) { clearInterval(t); if (el) el.click(); else aller(idx + 1); }
        }, 150);
        return;
      }
    } else if (etape?.action === "clic" && cur && !cur.repli && !vue.masque && OUVRE_SANS_RISQUE.test(etape.cible || "")) {
      cur.el.click(); return;
    }
    aller(idx + 1);
  }, [aller, idx, etape, vue.masque]);

  // Recherche de l'élément à l'écran (polling : les écrans et fenêtres apparaissent à tout moment)
  useEffect(() => {
    if (!etape) { elRef.current = null; setVue({ rect: null, repli: false, masque: false }); return; }
    let fini = false;
    const tick = () => {
      if (fini) return;
      if (etape.attendre && trouverCible(etape.attendre)) { aller(idx + 1); return; }
      let el = trouverCible(nomCible), repli = false;
      if (el && etape.nav && el.dataset.actif === "1") { aller(idx + 1); return; } // écran déjà ouvert
      if (!el && etape.nav) { el = trouverCible("nav-plus") || trouverCible("nav-menu"); repli = !!el; }
      const masque = !!el && estRecouvert(el, bulleRef.current);
      elRef.current = el ? { el, repli } : null;
      if (el && !masque && derniereEtapeDefilee.current !== `${tuto.id}:${idx}:${repli}`) {
        derniereEtapeDefilee.current = `${tuto.id}:${idx}:${repli}`;
        try { el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); } catch (e) { /* vieux navigateur */ }
      }
      const r = el ? el.getBoundingClientRect() : null;
      setVue(v => {
        const nr = r ? { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) } : null;
        const meme = v.repli === repli && v.masque === masque && ((!nr && !v.rect) || (nr && v.rect && nr.top === v.rect.top && nr.left === v.rect.left && nr.width === v.rect.width && nr.height === v.rect.height));
        return meme ? v : { rect: nr, repli, masque };
      });
    };
    tick();
    const t = setInterval(tick, 200);
    return () => { fini = true; clearInterval(t); };
  }, [tuto.id, idx, etape, nomCible, aller]);

  // Clic sur l'élément en surbrillance → étape suivante (laisse l'appli réagir d'abord)
  useEffect(() => {
    if (!etape || !(etape.action === "clic" || etape.nav)) return;
    const auClic = (e) => {
      const cur = elRef.current;
      if (cur && !cur.repli && cur.el.contains(e.target)) setTimeout(() => aller(idx + 1), 250);
    };
    document.addEventListener("click", auClic, true);
    return () => document.removeEventListener("click", auClic, true);
  }, [etape, idx, aller]);

  useEffect(() => {
    const auClavier = (e) => { if (e.key === "Escape") fermer(); };
    const auRedim = () => setTaille({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("keydown", auClavier);
    window.addEventListener("resize", auRedim);
    return () => { window.removeEventListener("keydown", auClavier); window.removeEventListener("resize", auRedim); };
  }, [fermer]);

  // Étape « ouvrez l'écran … » la plus proche avant celle-ci : point de reprise si on s'est égaré
  let idxReprise = -1;
  if (etape) for (let i = idx - 1; i >= 0; i--) if (tuto.etapes[i].nav) { idxReprise = i; break; }

  // ── Texte de la bulle ──
  const modeCible = tuto.mode === "gestion" ? "gestion" : "caisse";
  let texte, consigneClic = false;
  if (!etape) texte = `Ce guide se fait dans le mode ${LIBELLE_MODE[modeCible]}.${modeCible === "caisse" ? " Si l'écran d'ouverture de caisse apparaît, ouvrez la caisse : le guide continuera ensuite." : ""}`;
  else if (vue.masque) texte = `${etape.texte}\n\nUne fenêtre est ouverte par-dessus. Terminez ce que vous y faites ou fermez-la (✕) : le guide reprendra ici tout seul.`;
  else if (vue.repli) { texte = "Ouvrez le menu en touchant ce bouton."; consigneClic = true; }
  else if (!vue.rect && etape.nav) texte = `${etape.texte} (Changement d'écran en cours…)`;
  else if (!vue.rect && etape.cible) texte = `${etape.texte}\n\nL'élément à montrer n'est pas encore à l'écran : faites d'abord ce qui est indiqué (ou l'étape précédente), il apparaîtra et le guide le montrera. S'il ne vient pas (autre écran ouvert, panier vide, fonction réservée)${idxReprise >= 0 ? ", « Reprendre » vous ramène au bon endroit" : ""}, ou passez à la suite.`;
  else { texte = etape.texte; consigneClic = !!(etape.action === "clic" || etape.nav); }
  const sansDroit = tuto.droit && !(perm?.() || {})[tuto.droit];

  // Hauteur de la bulle, pour la placer. Mesurée seulement quand son contenu change, et un écart
  // de 1-2 px est ignoré : sur la Sunmi, l'arrondi d'écran faisait varier la hauteur d'1 px selon
  // la position, la position dépendait de la hauteur → boucle infinie (erreur React #185, appli plantée).
  useLayoutEffect(() => {
    const h = bulleRef.current ? bulleRef.current.offsetHeight : 0;
    if (h) setHBulle(v => (Math.abs(v - h) > 2 ? h : v));
  }, [texte, idx, consigneClic, sansDroit, vue.repli, vue.masque, taille.w]);

  // ── Placement de la bulle ──
  const vw = taille.w, vh = taille.h, M = 12, GAP = 14;
  const W = Math.min(330, vw - 2 * M);
  const rect = vue.masque ? null : vue.rect;
  const enCoin = vue.masque; // fenêtre ouverte : bulle dans un coin, sans assombrir
  let pos = enCoin ? (vw < 640 ? { left: (vw - W) / 2, top: M } : { left: vw - W - M, top: vh - hBulle - M }) : { left: (vw - W) / 2, top: vh - hBulle - 24 }, fleche = null;
  if (rect) {
    const cx = rect.left + rect.width / 2;
    const clampL = (l) => Math.max(M, Math.min(vw - W - M, l));
    const clampT = (t) => Math.max(M, Math.min(vh - hBulle - M, t));
    const place = [];
    if ((nomCible || "").startsWith("nav-") && rect.left < vw / 3) place.push("droite");
    place.push("bas", "haut", "droite", "gauche");
    const ok = { bas: vh - rect.bottom - 6 >= hBulle + GAP + M, haut: rect.top - 6 >= hBulle + GAP + M,
      droite: vw - (rect.left + rect.width) - 6 >= W + GAP + M, gauche: rect.left - 6 >= W + GAP + M };
    const p = place.find(x => ok[x]);
    if (p === "bas") { pos = { left: clampL(cx - W / 2), top: rect.top + rect.height + 6 + GAP }; fleche = { cote: "haut", x: cx }; }
    else if (p === "haut") { pos = { left: clampL(cx - W / 2), top: rect.top - 6 - GAP - hBulle }; fleche = { cote: "bas", x: cx }; }
    else if (p === "droite") { pos = { left: rect.left + rect.width + 6 + GAP, top: clampT(rect.top + rect.height / 2 - hBulle / 2) }; fleche = { cote: "gauche", y: rect.top + rect.height / 2 }; }
    else if (p === "gauche") { pos = { left: rect.left - 6 - GAP - W, top: clampT(rect.top + rect.height / 2 - hBulle / 2) }; fleche = { cote: "droite", y: rect.top + rect.height / 2 }; }
    // sinon : bulle en bas de l'écran (élément très grand)
  }

  const total = tuto.etapes.length;
  const dernier = idx === total - 1;
  const accent = C.accent || "#F59E0B";
  const btn = (primaire) => ({ display: "inline-flex", alignItems: "center", gap: 4, border: primaire ? "none" : `1.5px solid ${C.border}`, borderRadius: 9,
    padding: "0 12px", minHeight: 34, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
    background: primaire ? C.primary : C.surface, color: primaire ? "#fff" : C.text });

  return (<>
    <style>{`@keyframes guideHalo{0%,100%{box-shadow:0 0 0 9999px rgba(15,23,42,0.5),0 0 0 0 ${accent}aa}50%{box-shadow:0 0 0 9999px rgba(15,23,42,0.5),0 0 0 8px ${accent}00}}
      @keyframes guideBulle{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}`}</style>
    {rect
      ? <div data-testid="guide-halo" aria-hidden="true" style={{ position: "fixed", top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12,
          borderRadius: 12, border: `3px solid ${accent}`, pointerEvents: "none", zIndex: 99990, animation: "guideHalo 1.6s ease-in-out infinite",
          transition: "top .2s, left .2s, width .2s, height .2s" }} />
      : !enCoin && <div aria-hidden="true" style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.35)", pointerEvents: "none", zIndex: 99990 }} />}
    <div ref={bulleRef} role="dialog" aria-label={`Tutoriel : ${tuto.titre}`} data-testid="guide-bulle"
      style={{ position: "fixed", left: Math.round(pos.left), top: Math.round(Math.max(M, pos.top)), width: W, boxSizing: "border-box", zIndex: 99991, background: C.surface, color: C.text,
        borderRadius: 14, boxShadow: "0 12px 40px rgba(15,23,42,0.35)", border: `2px solid ${accent}`, padding: "12px 14px",
        fontFamily: "'DM Sans',system-ui,sans-serif", animation: "guideBulle .2s ease" }} key={`${idx}:${vue.repli}:${vue.masque}`}>
      {fleche && <div aria-hidden="true" style={{ position: "fixed", width: 14, height: 14, background: C.surface, transform: "rotate(45deg)",
        ...(fleche.cote === "haut" ? { left: fleche.x - 7, top: Math.max(M, pos.top) - 8, borderLeft: `2px solid ${accent}`, borderTop: `2px solid ${accent}` } : {}),
        ...(fleche.cote === "bas" ? { left: fleche.x - 7, top: Math.max(M, pos.top) + hBulle - 7, borderRight: `2px solid ${accent}`, borderBottom: `2px solid ${accent}` } : {}),
        ...(fleche.cote === "gauche" ? { left: pos.left - 8, top: fleche.y - 7, borderLeft: `2px solid ${accent}`, borderBottom: `2px solid ${accent}` } : {}),
        ...(fleche.cote === "droite" ? { left: pos.left + W - 7, top: fleche.y - 7, borderRight: `2px solid ${accent}`, borderTop: `2px solid ${accent}` } : {}) }} />}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
        <span style={{ fontSize: 16 }}>{tuto.icone}</span>
        <span style={{ flex: 1, fontSize: 11, fontWeight: 800, color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.03em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tuto.titre}</span>
        <button onClick={fermer} aria-label="Quitter le tutoriel" title="Quitter (Échap)" style={{ border: "none", background: "transparent", cursor: "pointer", color: C.textMuted, padding: 4, display: "flex" }}><X size={16} /></button>
      </div>
      {idx >= 0 && <div style={{ display: "flex", gap: 3, marginBottom: 8 }}>{tuto.etapes.map((_, i) => (
        <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= idx ? accent : C.border }} />))}</div>}
      <div style={{ fontSize: 13.5, lineHeight: 1.45, whiteSpace: "pre-line" }}>{texte}</div>
      {consigneClic && <div style={{ marginTop: 8, fontSize: 11.5, fontWeight: 700, color: C.primary }}>👆 Touchez l'élément entouré</div>}
      {sansDroit && idx <= 0 && <div style={{ marginTop: 8, fontSize: 11, color: C.danger, fontWeight: 600 }}>Votre compte n'a peut-être pas accès à cette fonction : demandez à un gérant.</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 12 }}>
        {idx >= 0 && <span style={{ fontSize: 11, color: C.textMuted, fontWeight: 600 }}>Étape {idx + 1}/{total}</span>}
        <div style={{ flex: 1 }} />
        {etape && !vue.rect && !etape.nav && idxReprise >= 0 && <button data-testid="guide-reprendre" onClick={() => aller(idxReprise)} style={btn(false)}>↺ Reprendre</button>}
        {idx > 0 && !tuto.etapes[idx - 1].nav && <button onClick={() => aller(idx - 1)} style={btn(false)}><ChevronLeft size={14} /> Retour</button>}
        {!etape
          ? <button data-testid="guide-changer-mode" onClick={() => { setMode(modeCible === "gestion" ? "dashboard" : "cashier"); setActif(a => a && { ...a, idx: 0 }); }} style={btn(true)}>Passer en mode {modeCible === "gestion" ? "Gestion" : "Caisse"}</button>
          : <button data-testid="guide-suivant" onClick={suivant} style={btn(true)}>{dernier ? "Terminer" : <>Suivant <ChevronRight size={14} /></>}</button>}
      </div>
    </div>
  </>);
}

// ══════════ Écran d'aide (caisse et gestion) : recherche + tutoriels + fiches par thème ══════════
const titreSection = (txt, Icone) => (<div style={{ display: "flex", alignItems: "center", gap: 6, margin: "14px 0 8px", fontSize: 11, fontWeight: 800,
  color: C.textMuted, textTransform: "uppercase", letterSpacing: "0.04em" }}>{Icone && <Icone size={13} />} {txt}</div>);

function CarteTuto({ t, modeEcran, droits }) {
  const { demarrer } = useGuide();
  const autreMode = !tutorielDuMode(t, modeEcran);
  return (<button data-testid={`tuto-${t.id}`} onClick={() => demarrer(t)}
    style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px", borderRadius: 12, border: `1.5px solid ${C.border}`,
      background: C.surface, cursor: "pointer", textAlign: "left", fontFamily: "inherit", width: "100%" }}>
    <span style={{ fontSize: 22 }}>{t.icone}</span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{t.titre}</div>
      <div style={{ fontSize: 11, color: C.textMuted }}>{t.resume}</div>
      {(autreMode || (t.droit && !droits[t.droit])) && <div style={{ display: "flex", gap: 4, marginTop: 4, flexWrap: "wrap" }}>
        {autreMode && <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 6px", borderRadius: 5, background: C.surfaceAlt, color: C.textMuted }}>Mode {t.mode === "gestion" ? "Gestion" : "Caisse"}</span>}
        {t.droit && !droits[t.droit] && <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 6px", borderRadius: 5, background: C.dangerLight, color: C.danger }}>Réservé au gérant</span>}
      </div>}
    </div>
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, color: "#fff", background: C.primary, borderRadius: 8, padding: "6px 10px", whiteSpace: "nowrap" }}>
      <Play size={11} /> Me montrer</span>
  </button>);
}

// Une fiche de l'aide classique, dépliable. Lignes « ⚠️ » = avertissement, « ✅ » = bon à savoir, « • » = sous-point.
export function Fiche({ f, ouverte, onBascule, modeEcran }) {
  const { demarrer } = useGuide();
  const { settings } = useApp();
  const tuto = f.tutoriel ? pourInstance(TUTORIELS.filter(t => t.id === f.tutoriel), settings)[0] || null : null;
  let n = 0;
  return (<div id={`aide-fiche-${f.id}`} data-testid={`fiche-${f.id}`} style={{ background: C.surface, borderRadius: 16, border: `1.5px solid ${ouverte ? C.primary : C.border}`,
    boxShadow: `0 1px 4px ${C.shadow}`, overflow: "hidden" }}>
    <button onClick={onBascule} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
      <span style={{ fontSize: 24 }}>{f.icon}</span>
      <div style={{ flex: 1 }}><div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{f.title}
        {modeEcran && f.mode !== "tous" && f.mode !== modeEcran && <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 700, padding: "2px 6px", borderRadius: 5, background: C.surfaceAlt, color: C.textMuted, verticalAlign: "middle" }}>Mode {f.mode === "gestion" ? "Gestion" : "Caisse"}</span>}</div>
        <div style={{ fontSize: 11, color: C.textMuted }}>{f.desc}</div></div>
      <ChevronDown size={18} color={C.textMuted} style={{ transform: ouverte ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} /></button>
    {ouverte && <div style={{ padding: "0 16px 14px", borderTop: `1px solid ${C.border}` }}>
      {tuto && <button onClick={() => demarrer(tuto)} data-testid={`fiche-tuto-${f.id}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 12, border: "none",
        borderRadius: 9, padding: "8px 12px", background: C.primary, color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}><Play size={12} /> Me montrer à l'écran</button>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 12 }}>
        {f.steps.map((step, i) => {
          const sous = /^\s+•/.test(step), alerte = step.startsWith("⚠️"), astuce = step.startsWith("✅");
          const num = !sous && !alerte && !astuce ? ++n : null;
          return (<div key={i} style={{ display: "flex", alignItems: "start", gap: 10, fontSize: 12.5, lineHeight: 1.5,
            ...(alerte || astuce ? { background: alerte ? "#FEF3C7" : C.primaryLight, borderRadius: 8, padding: "6px 10px" } : {}) }}>
            {num ? <span style={{ minWidth: 22, height: 22, borderRadius: 11, background: `${C.primary}15`, color: C.primary, fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>{num}</span>
              : !alerte && !astuce && <span style={{ minWidth: 22 }} />}
            <span style={{ fontWeight: alerte ? 600 : 400, color: alerte ? "#92400E" : sous ? C.textMuted : C.text }}>{step.trim()}</span></div>);
        })}</div></div>}
  </div>);
}

// Barre « Comment faire… ? » : tutoriels guidés + fiches correspondantes (toutes, y compris l'autre mode)
export function RechercheAide() {
  const { mode, perm, settings } = useApp();
  const [q, setQ] = useState("");
  const [ouverte, setOuverte] = useState(null);
  const [tout, setTout] = useState(false);
  const modeEcran = modeEcranDe(mode);
  // Éléments de l'instance (métier, options), textes adaptés au métier (épicerie : rien de textile)
  const mesTutos = useMemo(() => pourInstance(TUTORIELS, settings), [settings]);
  const mesFiches = useMemo(() => pourInstance(FICHES, settings), [settings]);
  const tutos = useMemo(() => (q.trim() ? chercherTutoriels(q, mesTutos)
    : mesTutos.filter(t => tutorielDuMode(t, modeEcran))), [q, modeEcran, mesTutos]);
  const fiches = useMemo(() => (q.trim() ? chercherArticles(q, mesFiches).slice(0, 6).map(x => x.s) : []), [q, mesFiches]);
  const droits = perm?.() || {};
  const LIMITE = 8;
  const visibles = q.trim() || tout ? tutos : tutos.slice(0, LIMITE);

  return (<div style={{ background: C.surface, borderRadius: 16, border: `1.5px solid ${C.border}`, padding: 16, marginBottom: 18, boxShadow: `0 1px 4px ${C.shadow}` }}>
    <div style={{ position: "relative" }}>
      <Search size={18} color={C.textMuted} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)" }} />
      <input data-testid="recherche-aide" value={q} onChange={e => { setQ(e.target.value); setOuverte(null); }} placeholder="Comment faire… ? (ex. : comment faire un inventaire)"
        style={{ width: "100%", boxSizing: "border-box", height: 48, padding: "0 40px 0 42px", borderRadius: 12, border: `2px solid ${C.primary}55`,
          fontSize: 15, fontFamily: "inherit", outline: "none", background: C.surface, color: C.text }} />
      {q && <button onClick={() => setQ("")} aria-label="Effacer la recherche" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "transparent", cursor: "pointer", color: C.textMuted, padding: 6, display: "flex" }}><X size={16} /></button>}
    </div>
    {titreSection(q.trim() ? "Tutoriels guidés" : `Tutoriels guidés — je vous montre où cliquer (${tutos.length})`, Sparkles)}
    {visibles.length
      ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 8 }}>{visibles.map(t => <CarteTuto key={t.id} t={t} modeEcran={modeEcran} droits={droits} />)}</div>
      : <div style={{ fontSize: 12, color: C.textMuted, padding: "4px 2px" }}>Aucun tutoriel pour « {q} ».{fiches.length ? " Voyez les fiches ci-dessous." : " Essayez avec un autre mot (ex. : stock, retour, clôture, remise)."}</div>}
    {!q.trim() && tutos.length > LIMITE && <button data-testid="voir-tous-tutos" onClick={() => setTout(v => !v)} style={{ marginTop: 8, border: "none", background: "transparent", color: C.primary, fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
      {tout ? "Voir moins" : `Voir les ${tutos.length} tutoriels`}</button>}
    {fiches.length > 0 && <>
      {titreSection("Dans le guide", BookOpen)}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{fiches.map(f => (
        <Fiche key={f.id} f={f} modeEcran={modeEcran} ouverte={ouverte === f.id} onBascule={() => setOuverte(o => (o === f.id ? null : f.id))} />))}</div>
    </>}
  </div>);
}

export function EcranAide({ titre }) {
  const { mode, settings } = useApp();
  const modeEcran = modeEcranDe(mode);
  const [ouverte, setOuverte] = useState(null);
  const groupes = THEMES.map(th => ({ th, fiches: pourInstance(FICHES, settings).filter(f => f.theme === th.id && (f.mode === "tous" || f.mode === modeEcran)) }))
    .filter(g => g.fiches.length);
  return (<div style={{ height: "100%", overflowY: "auto", padding: 20, background: C.bg }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
      <div style={{ width: 44, height: 44, borderRadius: 14, background: C.primary, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <HelpCircle size={22} color="#fff" /></div>
      <div><h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{titre}</h2>
        <p style={{ fontSize: 12, color: C.textMuted, margin: 0 }}>Cherchez « comment faire… », suivez un tutoriel guidé, ou ouvrez une fiche du guide complet</p></div></div>
    <RechercheAide />
    {groupes.map(({ th, fiches }) => (<div key={th.id} style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: C.text, margin: "0 0 8px", display: "flex", alignItems: "center", gap: 6 }}>
        <span>{th.icone}</span> {th.titre} <span style={{ fontSize: 11, fontWeight: 600, color: C.textMuted }}>({fiches.length})</span></div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{fiches.map(f => (
        <Fiche key={f.id} f={f} ouverte={ouverte === f.id} onBascule={() => setOuverte(o => (o === f.id ? null : f.id))} />))}</div>
    </div>))}
  </div>);
}
