// Statistiques > « N-1 jour par jour » (MCS 05/12/2026 : « implanter les chiffres d'affaires des
// années précédentes [...] un tableau où je pourrais écrire les chiffres [...] via le N-1 pour voir
// au jour le jour les écarts »). Un mois à la fois : CA de la caisse face au CA du même jour l'an
// dernier. Avant la mise en service, le gérant saisit le CA N-1 (table ca_reference, API
// /api/ca-n1, non fiscale). Après, la caisse le fournit toute seule.
import React, { useState, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import * as API from "../api.js";
import { C } from "../constants.jsx";
import { useApp } from "../context.jsx";

const eur = (v) => v == null ? "" : (Number(v) || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const jourCourt = (k) => new Date(`${k}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" });
const moisLong = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const decaler = (m, n) => { const [y, mo] = m.split("-").map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const moisCourant = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const ecart = (a, b) => (a == null || b == null) ? null : { eur: a - b, pct: b > 0 ? ((a - b) / b) * 100 : null };
const couleurEcart = (e) => !e ? C.textMuted : e.eur > 0.004 ? "#047857" : e.eur < -0.004 ? "#B91C1C" : C.textMuted;
const signe = (v) => (v > 0.004 ? "+" : "") ;

// Totaux du mois jusqu'à aujourd'hui : seuls les jours qui ont un CA N-1 comptent des deux côtés,
// sinon l'écart compare des périodes différentes.
export function cumulN1(jours) {
  let ca = 0, n1 = 0, nb = 0;
  for (const j of jours || []) {
    if (j.ca == null || j.caN1 == null) continue;
    ca += Number(j.ca); n1 += Number(j.caN1); nb++;
  }
  return { ca, n1, nb, ecart: nb ? ecart(ca, n1) : null };
}

function CelluleN1({ j, peutSaisir, onSaisi, notify }) {
  const [val, setVal] = useState(j.caN1 == null ? "" : String(j.caN1).replace(".", ","));
  const [etat, setEtat] = useState("");
  // Valeur du serveur changee : on la reprend, pendant le rendu et non dans un useEffect (qui passait
  // aussi juste apres le premier affichage et pouvait effacer une saisie deja commencee).
  const [recu, setRecu] = useState(j.caN1);
  if (recu !== j.caN1) { setRecu(j.caN1); setVal(j.caN1 == null ? "" : String(j.caN1).replace(".", ",")); }
  if (!peutSaisir) return <>{eur(j.caN1)}</>;
  const enregistrer = async () => {
    const avant = j.caN1 == null ? "" : String(j.caN1).replace(".", ",");
    if (val.trim() === avant) return;
    setEtat("…");
    try {
      const r = await API.caN1.saisir(j.jourN1, val.trim() === "" ? null : val.trim());
      setEtat("✓"); onSaisi(j.jourN1, r.montant);
    } catch (e) { setEtat(""); setVal(avant); notify(e.message || "Enregistrement impossible", "error"); }
  };
  return (<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
    <input data-testid={`n1-saisie-${j.jour}`} inputMode="decimal" value={val} placeholder="—"
      onChange={e => { setVal(e.target.value); setEtat(""); }} onBlur={enregistrer}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
      style={{ width: 96, height: 30, textAlign: "right", padding: "0 8px", borderRadius: 7, fontSize: 12, fontFamily: "inherit",
        border: `1.5px solid ${j.origineN1 === "saisie" ? C.primary : C.border}`, background: C.surface, color: C.text }} />
    <span style={{ width: 10, fontSize: 11, color: "#047857" }}>{etat}</span>
  </span>);
}

export default function ComparaisonN1() {
  const { perm, notify } = useApp();
  const peutSaisir = !!perm?.().canViewMargin;
  const [mois, setMois] = useState(moisCourant);
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState("");
  useEffect(() => {
    let ok = true; setData(null); setErreur("");
    API.caN1.mois(mois).then(r => { if (ok) setData({ ...(r || {}), jours: Array.isArray(r?.jours) ? r.jours : [] }); }).catch(e => { if (ok) setErreur(e.message || "Chargement impossible"); });
    return () => { ok = false; };
  }, [mois]);
  const onSaisi = useCallback((jourN1, montant) => setData(d => d && ({ ...d,
    jours: d.jours.map(j => j.jourN1 === jourN1 ? { ...j, caN1: montant, origineN1: montant == null ? null : "saisie" } : j) })), []);

  const an = Number(mois.slice(0, 4));
  const tot = cumulN1(data?.jours);
  const th = { padding: "8px 10px", fontSize: 10, fontWeight: 700, color: C.textMuted, borderBottom: `1.5px solid ${C.border}`, background: C.surface, position: "sticky", top: 0, whiteSpace: "nowrap" };
  const td = { padding: "5px 10px", borderTop: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const fleche = { width: 34, height: 34, borderRadius: 8, border: `1.5px solid ${C.border}`, background: C.surface, color: C.text, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" };

  return (<div data-testid="comparaison-n1" style={{ background: C.surface, borderRadius: 14, padding: 16, border: `1.5px solid ${C.border}` }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
      <div style={{ fontSize: 14, fontWeight: 800, flex: 1 }}>CA jour par jour face à l'an dernier</div>
      <button aria-label="Mois précédent" onClick={() => setMois(m => decaler(m, -1))} style={fleche}><ChevronLeft size={16} /></button>
      <div data-testid="n1-mois" style={{ minWidth: 130, textAlign: "center", fontWeight: 700, textTransform: "capitalize" }}>{moisLong(mois)}</div>
      <button aria-label="Mois suivant" onClick={() => setMois(m => decaler(m, 1))} style={fleche}><ChevronRight size={16} /></button>
    </div>
    <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 12 }}>
      CA TTC, retours déduits. Chaque jour est comparé à la même date l'an dernier.
      {peutSaisir ? " Tapez le CA N-1 dans la colonne correspondante (Entrée pour valider) ; un champ vide efface la saisie." : ""}
    </div>

    {erreur && <div role="alert" style={{ padding: 12, borderRadius: 10, background: "#FEF2F2", color: "#B91C1C", fontSize: 12 }}>{erreur}</div>}
    {!data && !erreur && <div style={{ padding: 24, textAlign: "center", color: C.textMuted, fontSize: 12 }}>Chargement…</div>}
    {data && <>
      <div data-testid="n1-total" style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12, marginBottom: 10 }}>
        <span>Cumul {an} : <b>{eur(tot.ca)}</b></span>
        <span>Cumul {an - 1} : <b>{eur(tot.n1)}</b></span>
        <span style={{ color: couleurEcart(tot.ecart), fontWeight: 700 }}>Écart : {tot.ecart ? `${signe(tot.ecart.eur)}${eur(tot.ecart.eur)}${tot.ecart.pct != null ? ` (${signe(tot.ecart.pct)}${tot.ecart.pct.toFixed(1).replace(".", ",")} %)` : ""}` : "—"}</span>
        <span style={{ color: C.textMuted }}>sur {tot.nb} jour(s) renseigné(s)</span>
      </div>
      <div style={{ overflow: "auto", maxHeight: "calc(100vh - 330px)", border: `1px solid ${C.border}`, borderRadius: 10 }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 12 }}>
          <thead><tr>
            <th style={{ ...th, textAlign: "left" }}>Jour</th>
            <th style={{ ...th, textAlign: "right" }}>CA {an}</th>
            <th style={{ ...th, textAlign: "right" }}>CA {an - 1}</th>
            <th style={{ ...th, textAlign: "right" }}>Écart €</th>
            <th style={{ ...th, textAlign: "right" }}>Écart %</th>
          </tr></thead>
          <tbody>
            {data.jours.map(j => {
              const e = ecart(j.ca, j.caN1);
              const dimanche = new Date(`${j.jour}T12:00:00`).getDay() === 0;
              return (<tr key={j.jour} data-testid={`n1-ligne-${j.jour}`} style={{ background: j.jour === data.aujourdhui ? `${C.primary}10` : dimanche ? C.surfaceAlt : "transparent" }}>
                <td style={td}><b style={{ textTransform: "capitalize" }}>{jourCourt(j.jour)}</b>
                  <span style={{ fontSize: 10, color: C.textMuted }}> · N-1 {jourCourt(j.jourN1)}</span></td>
                <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{j.ca == null ? <span style={{ color: C.border }}>—</span> : eur(j.ca)}</td>
                <td style={{ ...td, textAlign: "right" }}><CelluleN1 j={j} peutSaisir={peutSaisir} onSaisi={onSaisi} notify={notify} /></td>
                <td data-testid={`n1-ecart-${j.jour}`} style={{ ...td, textAlign: "right", fontWeight: 700, color: couleurEcart(e) }}>{e ? `${signe(e.eur)}${eur(e.eur)}` : ""}</td>
                <td style={{ ...td, textAlign: "right", color: couleurEcart(e) }}>{e && e.pct != null ? `${signe(e.pct)}${e.pct.toFixed(1).replace(".", ",")} %` : ""}</td>
              </tr>);
            })}
          </tbody>
        </table>
      </div>
    </>}
  </div>);
}
