import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Plus, Trash2, Send, Download, ArrowLeft, Camera, Minus, Pencil, ScanLine, AlertTriangle } from "lucide-react";
import * as API from "../api.js";
import { C } from "../constants.jsx";
import { Btn, Input, Modal, ConfirmDialog } from "../ui.jsx";
import { useApp } from "../context.jsx";
import { detailVariante } from "../lib/formatters.js";
import { CameraScanner, cameraScanDisponible } from "../CameraScanner.jsx";

// Retours au depot (MCS 20/12/2026) : le gerant scanne les articles qu'il renvoie au depot,
// valide, et un fichier Excel « EAN / Quantite » part par e-mail a l'adresse saisie.
// Ce n'est PAS un inventaire : a la VALIDATION (envoi), les articles sortent du stock boutique ;
// un brouillon ne touche pas le stock. Retour envoye modifie / supprime : le serveur corrige le
// stock de la difference. Tout est enregistre par le serveur (/api/retours-depot) au fil des
// scans ; le fichier n'est pas conserve, il est regenere.

const dateHeure = (d) => d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const totalQte = (lignes) => lignes.reduce((t, l) => t + (Number(l.quantity) || 0), 0);
const modifieApresEnvoi = (r) => r.status === "envoye" && r.sent_at && r.updated_at && new Date(r.updated_at) - new Date(r.sent_at) > 2000;

// Stock insuffisant : le serveur retire ce qui reste (jamais sous 0) et liste le manque
const texteManquants = (m) => (m || []).map(x => `${x.ean} (${x.manque} manquant${x.manque > 1 ? "s" : ""})`).join(", ");

// Plusieurs adresses possibles dans le champ : virgule, point-virgule ou espace (meme regle que l'API)
const EMAIL_RE = /^[^\s@"<>,;]+@[^\s@"<>,;]+\.[^\s@"<>,;]{2,}$/;
const lireAdresses = (s) => String(s || "").split(/[\s,;]+/).filter(Boolean);

const carte = { background: C.surface, borderRadius: 14, padding: 16, border: `1.5px solid ${C.border}`, marginBottom: 14 };
const th = { padding: "8px 10px", fontSize: 10, fontWeight: 700, color: C.textMuted, whiteSpace: "nowrap", borderBottom: `1.5px solid ${C.border}`, textAlign: "left" };
const td = { padding: "8px 10px", borderBottom: `1px solid ${C.border}`, fontSize: 12, verticalAlign: "middle" };
const num = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
const petitBtn = { width: 34, height: 34, borderRadius: 9, border: `1.5px solid ${C.border}`, background: C.surface, color: C.text, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: "inherit" };

// Cadre defilant (meme rendu dans la caisse et dans le dashboard)
const Cadre = ({ children }) => <div style={{ height: "100%", overflowY: "auto", padding: 20, background: C.bg, boxSizing: "border-box" }}>{children}</div>;

export default function RetoursDepotScreen() {
  const { notify, refreshProducts } = useApp();
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ouvert, setOuvert] = useState(null);      // retour en cours d'edition ({} = nouveau)
  const [suppr, setSuppr] = useState(null);

  const charger = useCallback(() => API.retoursDepot.list().then(l => { setListe(l || []); setErreur(""); })
    .catch(e => { setListe([]); setErreur(e.message || "Chargement impossible"); }), []);
  useEffect(() => { charger(); }, [charger]);
  const derniereAdresse = useMemo(() => (liste || []).find(r => r.recipient_email)?.recipient_email || "", [liste]);

  const ouvrir = async (r) => {
    try { setOuvert(await API.retoursDepot.get(r.id)); }
    catch (e) { notify("Ouverture impossible : " + e.message, "error"); }
  };
  const supprimer = async (r) => {
    try {
      const d = await API.retoursDepot.remove(r.id);
      notify(`Retour ${r.numero} supprimé${d?.remis ? ` — ${d.remis} article(s) remis en stock` : ""}`, "info");
      if (d?.remis) refreshProducts?.();
      charger();
    }
    catch (e) { notify("Suppression impossible : " + e.message, "error"); }
  };

  if (ouvert) return <Cadre><EditeurRetour retour={ouvert} derniereAdresse={derniereAdresse} onFermer={(stockModifie) => { setOuvert(null); charger(); if (stockModifie) refreshProducts?.(); }} /></Cadre>;

  return (<Cadre><div data-testid="retours-depot-ecran" style={{ maxWidth: 1100 }}>
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
      <p style={{ fontSize: 12, color: C.textMuted, margin: 0, flex: 1, minWidth: 240, lineHeight: 1.5 }}>
        Scannez les articles renvoyés au dépôt, puis validez : un fichier Excel (EAN et quantité) part par e-mail.
        À la validation, les articles sont retirés du stock de la boutique.</p>
      <Btn data-testid="nouveau-retour-depot" onClick={() => setOuvert({})} style={{ height: 40 }}><Plus size={15} /> Nouveau retour</Btn>
    </div>
    {erreur && <div style={{ ...carte, background: C.dangerLight, borderColor: C.danger + "44", color: C.danger, fontSize: 12 }}>{erreur}</div>}
    <div style={{ ...carte, padding: 0, overflowX: "auto" }}>
      {liste === null ? <div style={{ padding: 30, textAlign: "center", color: C.textMuted, fontSize: 13 }}>Chargement…</div>
        : !liste.length ? <div style={{ padding: 30, textAlign: "center", color: C.textMuted, fontSize: 13 }}>Aucun retour dépôt pour l'instant.</div>
        : <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>N°</th><th style={th}>Créé le</th><th style={th}>Par</th><th style={{ ...th, textAlign: "right" }}>Références</th>
            <th style={{ ...th, textAlign: "right" }}>Articles</th><th style={th}>État</th><th style={th}></th></tr></thead>
          <tbody>{liste.map(r => (<tr key={r.id} data-testid="ligne-retour-depot">
            <td style={{ ...td, fontWeight: 700 }}>{r.numero}{r.note && <div style={{ fontSize: 11, fontWeight: 400, color: C.textMuted }}>{r.note}</div>}</td>
            <td style={td}>{dateHeure(r.created_at)}</td>
            <td style={td}>{r.user_name || "—"}</td>
            <td style={num}>{r.line_count}</td>
            <td style={num}>{r.total_qty}</td>
            <td style={td}>{r.status === "envoye"
              ? <span style={{ color: C.primary, fontWeight: 600 }}>Envoyé le {dateHeure(r.sent_at)}<div style={{ fontSize: 11, color: C.textMuted, fontWeight: 400 }}>à {r.recipient_email}{r.sent_count > 1 ? ` (${r.sent_count} envois)` : ""}</div>
                {modifieApresEnvoi(r) && <div style={{ fontSize: 11, color: C.warn, fontWeight: 600 }}>Modifié depuis l'envoi</div>}</span>
              : <span style={{ color: C.warn, fontWeight: 600 }}>Brouillon (pas envoyé)</span>}</td>
            <td style={{ ...td, whiteSpace: "nowrap", textAlign: "right" }}>
              <span style={{ display: "inline-flex", gap: 6 }}>
                <button title="Ouvrir / modifier" aria-label="Ouvrir" onClick={() => ouvrir(r)} style={petitBtn}><Pencil size={14} /></button>
                <a title="Télécharger l'Excel" aria-label="Télécharger l'Excel" href={API.retoursDepot.xlsxUrl(r.id)} target="_blank" rel="noopener noreferrer"
                  style={{ ...petitBtn, textDecoration: "none", opacity: r.line_count ? 1 : 0.4, pointerEvents: r.line_count ? "auto" : "none" }}><Download size={14} /></a>
                <button title="Supprimer" aria-label="Supprimer" onClick={() => setSuppr(r)} style={{ ...petitBtn, color: C.danger }}><Trash2 size={14} /></button>
              </span></td>
          </tr>))}</tbody>
        </table>}
    </div>
    <ConfirmDialog open={!!suppr} onClose={() => setSuppr(null)} onConfirm={() => supprimer(suppr)} title={`Supprimer le retour ${suppr?.numero || ""} ?`}
      message={`${suppr?.line_count || 0} référence(s), ${suppr?.total_qty || 0} article(s). Il disparaîtra de l'historique.${suppr?.status === "envoye" ? " Les articles retirés du stock à la validation y seront remis." : " Brouillon : le stock n'est pas concerné."}`} />
  </div></Cadre>);
}

// ══ Saisie d'un retour : scan (douchette, appareil photo ou saisie), quantites, validation ══
function EditeurRetour({ retour, derniereAdresse, onFermer }) {
  const { notify, findByEAN, setScanOverride, clearScanOverride } = useApp();
  const [id, setId] = useState(retour.id || null);
  const [numero, setNumero] = useState(retour.numero || "");
  const [note, setNote] = useState(retour.note || "");
  const [lignes, setLignes] = useState(() => (retour.lignes || []).map(l => ({ ...l, quantity: Number(l.quantity) })));
  const [dernier, setDernier] = useState(null);
  const [etat, setEtat] = useState("ok");          // ok | modifie | enregistrement | erreur
  const [envoi, setEnvoi] = useState(null);        // { email, enCours }
  const [camera, setCamera] = useState(false);
  const [aVider, setAVider] = useState(false);
  const saisie = useRef(null);
  const file = useRef(Promise.resolve());          // enregistrements l'un apres l'autre (jamais 2 creations)
  const idRef = useRef(retour.id || null);
  const premier = useRef(true);
  const stockModifie = useRef(false);
  const dernierManque = useRef("");
  const dejaEnvoye = retour.status === "envoye";
  const cameraPossible = cameraScanDisponible();

  // Enregistrement serveur. Nouveau retour : cree au premier article (rien en base sinon).
  const enregistrer = useCallback((donnees) => {
    const tache = file.current.then(async () => {
      if (!idRef.current && !donnees.lignes.length && !donnees.note) return null;
      setEtat("enregistrement");
      const corps = { note: donnees.note, lignes: donnees.lignes.map(l => ({ ean: l.ean, quantity: l.quantity, product_name: l.product_name, variant_label: l.variant_label })) };
      const r = idRef.current ? await API.retoursDepot.update(idRef.current, corps) : await API.retoursDepot.create(corps);
      if (!idRef.current) { idRef.current = r.id; setId(r.id); setNumero(r.numero); }
      // Retour deja envoye : le serveur a corrige le stock de la difference
      if (r?.stock) {
        if (r.stock.retirees) stockModifie.current = true;
        const m = texteManquants(r.stock.manquants);
        if (m && m !== dernierManque.current) notify(`Stock insuffisant, retiré ce qui restait : ${m}`, "warn");
        dernierManque.current = m;
      }
      setEtat("ok");
      return r;
    });
    file.current = tache.catch(e => { setEtat("erreur"); notify("Retour non enregistré : " + e.message, "error"); });
    return tache;
  }, [notify]);

  // Enregistrement automatique 0,8 s apres le dernier changement
  useEffect(() => {
    if (premier.current) { premier.current = false; return undefined; }
    setEtat("modifie");
    const t = setTimeout(() => { enregistrer({ note, lignes }).catch(() => { /* message deja affiche */ }); }, 800);
    return () => clearTimeout(t);
  }, [lignes, note, enregistrer]);

  const ajouter = useCallback((brut) => {
    const ean = String(brut || "").trim();
    if (!ean) return;
    if (!/^[0-9A-Za-z._-]{1,64}$/.test(ean)) { notify(`Code-barres illisible : « ${ean.slice(0, 30)} »`, "warn"); return; }
    const f = findByEAN?.(ean);
    setLignes(prev => {
      const i = prev.findIndex(l => l.ean === ean);
      if (i >= 0) { const l = { ...prev[i], quantity: prev[i].quantity + 1 }; return [l, ...prev.slice(0, i), ...prev.slice(i + 1)]; }
      return [{ ean, quantity: 1, product_name: f ? f.product.name : null, variant_label: f ? detailVariante(f.variant.color, f.variant.size, " / ") || null : null }, ...prev];
    });
    setDernier(ean);
    if (!f) notify(`EAN ${ean} inconnu de la caisse : ajouté quand même`, "warn");
  }, [findByEAN, notify]);

  // Douchette / lecteur integre (Sunmi) : les scans viennent ici, pas dans le panier
  useEffect(() => { setScanOverride?.(ajouter); return () => clearScanOverride?.(); }, [ajouter, setScanOverride, clearScanOverride]);
  useEffect(() => { saisie.current?.focus(); }, []);

  const changerQte = (ean, q) => setLignes(prev => prev.map(l => l.ean === ean ? { ...l, quantity: q } : l));
  const retirer = (ean) => setLignes(prev => prev.filter(l => l.ean !== ean));
  const lignesValides = lignes.every(l => Number.isInteger(l.quantity) && l.quantity >= 1);
  const total = totalQte(lignes);

  const fermer = async () => {
    if (!lignesValides) { notify("Corrigez les quantités vides avant de quitter", "warn"); return; }
    try { await enregistrer({ note, lignes }); onFermer(stockModifie.current); } catch (e) { /* message deja affiche */ }
  };

  const envoyer = async () => {
    const adresses = lireAdresses(envoi?.email);
    if (!adresses.length) { notify("Saisissez au moins une adresse e-mail", "warn"); return; }
    const mauvaises = adresses.filter(a => !EMAIL_RE.test(a));
    if (mauvaises.length) { notify(`Adresse e-mail invalide : ${mauvaises.join(", ")}`, "warn"); return; }
    const email = adresses.join(", ");
    setEnvoi(e => ({ ...e, enCours: true }));
    try {
      const r = await enregistrer({ note, lignes });
      const rid = idRef.current || r?.id;
      const ok = await API.retoursDepot.envoyer(rid, email);
      const retirees = ok?.stock?.retirees || 0;
      notify(`Retour ${ok?.numero || numero || ""} envoyé à ${email}${retirees ? ` — ${retirees} article(s) retiré(s) du stock` : ""}`, "success");
      const m = texteManquants(ok?.stock?.manquants);
      if (m) notify(`Stock insuffisant, retiré ce qui restait : ${m}`, "warn");
      if (ok?.refusees?.length) notify(`Adresse refusée par le serveur mail, non reçue : ${ok.refusees.join(", ")}`, "warn");
      setEnvoi(null);
      onFermer(stockModifie.current || retirees !== 0);
    } catch (e) {
      notify("Envoi impossible : " + e.message, "error");
      setEnvoi(x => x && { ...x, enCours: false });
    }
  };

  const libelleEtat = { ok: id ? "Enregistré" : "", modifie: "Modifications en cours…", enregistrement: "Enregistrement…", erreur: "Non enregistré — vérifiez la connexion" }[etat];

  return (<div data-testid="retour-depot-editeur" style={{ maxWidth: 900 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
      <Btn variant="outline" onClick={fermer} style={{ height: 38 }}><ArrowLeft size={14} /> Historique</Btn>
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: C.text }}>{numero ? `Retour ${numero}` : "Nouveau retour dépôt"}</div>
        <div data-testid="etat-enregistrement" style={{ fontSize: 11, color: etat === "erreur" ? C.danger : C.textMuted }}>{libelleEtat}
          {dejaEnvoye && <span style={{ color: C.warn, fontWeight: 600 }}> · déjà envoyé le {dateHeure(retour.sent_at)} à {retour.recipient_email}</span>}</div>
      </div>
    </div>
    {dejaEnvoye && <div data-testid="avis-stock-envoye" style={{ ...carte, background: C.warnLight, borderColor: C.warn + "55", color: C.text, fontSize: 12, lineHeight: 1.5 }}>
      Ce retour est déjà validé : ses articles ont été retirés du stock. Chaque modification corrige le stock automatiquement
      (un article ajouté sort du stock, un article enlevé y revient). Pensez à renvoyer le fichier au dépôt.</div>}

    <div style={carte}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <ScanLine size={16} color={C.textMuted} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <Input ref={saisie} data-testid="scan-retour-depot" placeholder="Scannez un article (ou tapez l'EAN puis Entrée)" inputMode="numeric" autoComplete="off"
            style={{ paddingLeft: 36, height: 46, fontSize: 15 }}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); const v = e.target.value; e.target.value = ""; ajouter(v); } }} />
        </div>
        {cameraPossible && <Btn variant="outline" onClick={() => setCamera(true)} style={{ height: 46 }} title="Scanner avec l'appareil photo"><Camera size={16} /></Btn>}
      </div>
      <div style={{ display: "flex", gap: 18, marginTop: 12, fontSize: 13 }}>
        <span><b data-testid="total-references">{lignes.length}</b> référence(s)</span>
        <span><b data-testid="total-articles">{total}</b> article(s)</span>
      </div>
    </div>

    <div style={{ ...carte, padding: 0, overflowX: "auto" }}>
      {!lignes.length ? <div style={{ padding: 30, textAlign: "center", color: C.textMuted, fontSize: 13 }}>Aucun article scanné.</div>
        : <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>EAN</th><th style={th}>Article</th><th style={{ ...th, textAlign: "center" }}>Quantité</th><th style={th}></th></tr></thead>
          <tbody>{lignes.map(l => (<tr key={l.ean} data-testid="ligne-scan" style={{ background: l.ean === dernier ? C.primaryLight : undefined }}>
            <td style={{ ...td, fontFamily: "ui-monospace,monospace" }}>{l.ean}</td>
            <td style={td}>{l.product_name ? <>{l.product_name}{l.variant_label && <span style={{ color: C.textMuted }}> · {l.variant_label}</span>}</>
              : <span style={{ color: C.warn, display: "inline-flex", alignItems: "center", gap: 4 }}><AlertTriangle size={12} /> Inconnu de la caisse</span>}</td>
            <td style={{ ...td, textAlign: "center", whiteSpace: "nowrap" }}>
              <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                <button aria-label="Moins" onClick={() => l.quantity > 1 ? changerQte(l.ean, l.quantity - 1) : retirer(l.ean)} style={petitBtn}><Minus size={14} /></button>
                <input aria-label={`Quantité ${l.ean}`} value={Number.isInteger(l.quantity) ? l.quantity : ""} inputMode="numeric"
                  onChange={e => { const v = e.target.value.replace(/\D/g, "").slice(0, 5); changerQte(l.ean, v === "" ? NaN : parseInt(v, 10)); }}
                  style={{ width: 56, height: 34, textAlign: "center", borderRadius: 9, border: `1.5px solid ${Number.isInteger(l.quantity) && l.quantity >= 1 ? C.border : C.danger}`, fontSize: 14, fontWeight: 700, fontFamily: "inherit", color: C.text, background: C.surface }} />
                <button aria-label="Plus" onClick={() => changerQte(l.ean, (l.quantity || 0) + 1)} style={petitBtn}><Plus size={14} /></button>
              </span></td>
            <td style={{ ...td, textAlign: "right" }}><button aria-label="Retirer" title="Retirer la ligne" onClick={() => retirer(l.ean)} style={{ ...petitBtn, color: C.danger }}><Trash2 size={14} /></button></td>
          </tr>))}</tbody>
        </table>}
    </div>

    <div style={carte}>
      <label style={{ fontSize: 10, fontWeight: 700, color: C.textMuted, display: "block", marginBottom: 4 }}>Note (facultatif, reprise dans l'e-mail)</label>
      <Input value={note} onChange={e => setNote(e.target.value.slice(0, 500))} placeholder="Ex. : carton 1/2, défauts, référence du bon de retour…" />
    </div>

    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
      {lignes.length > 0 && <Btn variant="outline" onClick={() => setAVider(true)} style={{ height: 44, color: C.danger }}><Trash2 size={14} /> Tout effacer</Btn>}
      <Btn variant="outline" onClick={fermer} style={{ height: 44 }}>Enregistrer et revenir</Btn>
      <Btn data-testid="valider-retour-depot" disabled={!lignes.length || !lignesValides}
        onClick={() => setEnvoi({ email: retour.recipient_email || derniereAdresse || "", enCours: false })} style={{ height: 44 }}><Send size={14} /> Valider et envoyer</Btn>
    </div>

    <Modal open={!!envoi} onClose={() => !envoi?.enCours && setEnvoi(null)} title="Envoyer le fichier du retour" sub={`${lignes.length} référence(s), ${total} article(s) — Excel EAN / Quantité`}>
      <p style={{ fontSize: 12, color: C.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>{dejaEnvoye
        ? "Renvoi du fichier : le stock a déjà été mis à jour."
        : "En validant, ces articles sont retirés du stock de la boutique (sauf les articles inconnus de la caisse)."}</p>
      <label style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, display: "block", marginBottom: 4 }}>Adresse(s) e-mail</label>
      <Input data-testid="email-retour-depot" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" autoFocus value={envoi?.email || ""} placeholder="depot@fournisseur.fr"
        onChange={e => setEnvoi(x => ({ ...x, email: e.target.value }))} onKeyDown={e => { if (e.key === "Enter" && !envoi?.enCours) envoyer(); }} />
      <p style={{ fontSize: 11, color: C.textMuted, margin: "6px 0 0" }}>Plusieurs destinataires : séparez les adresses par une virgule. Chacun verra les autres adresses.</p>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
        <Btn variant="outline" disabled={envoi?.enCours} onClick={() => setEnvoi(null)}>Annuler</Btn>
        <Btn data-testid="envoyer-retour-depot" disabled={envoi?.enCours} onClick={envoyer}><Send size={14} /> {envoi?.enCours ? "Envoi…" : "Envoyer"}</Btn>
      </div>
    </Modal>
    <ConfirmDialog open={aVider} onClose={() => setAVider(false)} onConfirm={() => setLignes([])} title="Effacer tous les articles ?" message="La liste scannée de ce retour sera vidée." />
    {cameraPossible && <CameraScanner open={camera} onClose={() => { setCamera(false); saisie.current?.focus(); }} onCode={ajouter} />}
  </div>);
}
