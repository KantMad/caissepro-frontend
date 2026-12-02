// Ventes en ligne : les commandes du site e-commerce de la boutique (liaison site <-> caisse,
// option SITE_SYNC_SECRET cote API). Lecture seule et NON fiscal : ces ventes ont leur facture
// cote site, elles ne sont jamais melangees au CA de caisse (Z, grand total, Statistiques).
// Deux canaux (API migration 060) : 'site' = particuliers, 'pro' = espace professionnels (B2B).
import React, { useEffect, useState } from "react";
import { C } from "../constants.jsx";
import { Input } from "../ui.jsx";
import * as API from "../api.js";
import { dayKey } from "../lib/dates.js";

const eur = (v) => (Number(v) || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const poids = (g) => g >= 1000 ? `${(g / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} kg` : `${g} g`;
const CANAUX = { site: "Particuliers", pro: "Professionnels" };
const STATUTS = { payee: ["Payée", "#059669"], remboursee: ["Remboursée", "#d97706"], annulee: ["Annulée", "#94a3b8"] };

const carte = { background: C.surface, borderRadius: 14, padding: 16, border: `1.5px solid ${C.border}` };
const petitTitre = { fontSize: 10, fontWeight: 600, color: C.textMuted, marginBottom: 4 };

function debutMois() { const d = new Date(); return dayKey(new Date(d.getFullYear(), d.getMonth(), 1)); }

export function VentesEnLigneScreen() {
  const [from, setFrom] = useState(debutMois);
  const [to, setTo] = useState(() => dayKey());
  const [canal, setCanal] = useState("");
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    let vivant = true;
    setErreur("");
    API.ventesEnLigne(canal ? { from, to, canal } : { from, to })
      .then((d) => { if (vivant) setData(d); })
      .catch((e) => { if (vivant) setErreur(e?.message || "Lecture impossible"); });
    return () => { vivant = false; };
  }, [from, to, canal]);

  const r = data?.resume;
  const maxJour = Math.max(1, ...(data?.par_jour || []).map((j) => j.ca_ttc));

  return (<div style={{ height: "100%", overflowY: "auto", padding: 20, background: C.bg }}>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: 12, marginBottom: 14 }}>
      <div style={{ flex: "1 1 240px" }}>
        <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>Ventes en ligne</h2>
        <div style={{ fontSize: 12, color: C.textMuted }}>Commandes du site internet. Elles ont leur propre facture et ne comptent pas dans le chiffre de la caisse.</div>
      </div>
      <div><div style={petitTitre}>DU</div><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ height: 36 }} /></div>
      <div><div style={petitTitre}>AU</div><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ height: 36 }} /></div>
      <div><div style={petitTitre}>CLIENTS</div>
        <select data-testid="vel-canal" value={canal} onChange={(e) => setCanal(e.target.value)}
          style={{ height: 36, borderRadius: 8, border: `1.5px solid ${C.border}`, padding: "0 8px", background: C.surface, color: C.text }}>
          <option value="">Tous</option><option value="site">Particuliers (site)</option><option value="pro">Professionnels (espace pro)</option>
        </select></div>
    </div>

    {data && !data.actif && <div data-testid="vel-inactif" style={{ ...carte, marginBottom: 14, color: C.textMuted, fontSize: 13 }}>
      La liaison avec le site n'est pas activée sur cette caisse : les chiffres ci-dessous ne se mettront plus à jour.</div>}
    {erreur && <div style={{ ...carte, marginBottom: 14, color: C.danger, fontSize: 13 }}>{erreur}</div>}

    {r && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12, marginBottom: 16 }}>
        {[["COMMANDES", r.commandes, C.primary], ["CHIFFRE TTC", eur(r.ca_ttc), C.info], ["PANIER MOYEN", eur(r.panier_moyen), C.text],
          ["FRAIS DE PORT", eur(r.port_ttc), C.text], ["REMBOURSÉES", `${r.remboursees} · ${eur(r.montant_rembourse)}`, C.warn]]
          .map(([l, v, col]) => <div key={l} style={{ ...carte, textAlign: "center" }}>
            <div style={petitTitre}>{l}</div><div style={{ fontSize: 24, fontWeight: 900, color: col }}>{v}</div></div>)}
      </div>

      {!canal && (data.par_canal || []).length > 1 && <div data-testid="vel-canaux" style={{ ...carte, marginBottom: 16, display: "flex", flexWrap: "wrap", gap: 24, fontSize: 13 }}>
        {data.par_canal.map((c) => <div key={c.canal}><b>{CANAUX[c.canal] || c.canal}</b> : {c.commandes} commande{c.commandes > 1 ? "s" : ""} · {eur(c.ca_ttc)} TTC · {eur(c.ca_ht)} HT</div>)}
      </div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 14, marginBottom: 16 }}>
        <div style={carte}>
          <h3 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 10px" }}>Par jour</h3>
          {data.par_jour.length === 0 ? <div style={{ fontSize: 12, color: C.textMuted }}>Aucune commande sur la période.</div>
            : data.par_jour.map((j) => <div key={j.jour} style={{ display: "grid", gridTemplateColumns: "84px 1fr 90px", alignItems: "center", gap: 8, fontSize: 12, marginBottom: 4 }}>
              <span>{new Date(j.jour + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" })}</span>
              <div style={{ height: 10, borderRadius: 5, background: C.primary, width: `${Math.max(2, (j.ca_ttc / maxJour) * 100)}%` }} />
              <span style={{ textAlign: "right", fontWeight: 600 }}>{eur(j.ca_ttc)} <span style={{ color: C.textMuted, fontWeight: 400 }}>({j.commandes})</span></span>
            </div>)}
        </div>
        <div style={carte}>
          <h3 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 10px" }}>Meilleures ventes</h3>
          {data.top.length === 0 ? <div style={{ fontSize: 12, color: C.textMuted }}>—</div>
            : data.top.map((t) => <div key={t.name} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, padding: "4px 0", borderBottom: `1px solid ${C.border}` }}>
              <span>{t.name}</span>
              <span style={{ whiteSpace: "nowrap" }}>{t.grams > 0 ? poids(t.grams) : `× ${t.qty}`} · <b>{eur(t.ca_ttc)}</b></span>
            </div>)}
        </div>
      </div>

      <div style={carte}>
        <h3 style={{ fontSize: 14, fontWeight: 700, margin: "0 0 10px" }}>Dernières commandes</h3>
        {data.dernieres.length === 0 ? <div style={{ fontSize: 12, color: C.textMuted }}>Aucune commande sur la période.</div>
          : <div style={{ overflowX: "auto" }}><table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
            <thead><tr style={{ color: C.textMuted, textAlign: "left" }}><th>N°</th><th>Date</th><th>Client</th><th>Articles</th><th>Statut</th><th style={{ textAlign: "right" }}>Total</th></tr></thead>
            <tbody>{data.dernieres.map((d) => {
              const [lib, col] = STATUTS[d.status] || [d.status, C.textMuted];
              return <tr key={d.site_ref} style={{ borderTop: `1px solid ${C.border}` }}>
                <td style={{ padding: "6px 4px" }}>{d.site_ref}{d.canal === "pro" && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: C.info }}>PRO</span>}</td>
                <td>{new Date(d.placed_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
                <td>{d.client || "—"}</td><td>{d.nb_lignes}</td>
                <td style={{ color: col, fontWeight: 600 }}>{lib}</td>
                <td style={{ textAlign: "right", fontWeight: 700 }}>{eur(d.total_ttc)}</td></tr>;
            })}</tbody></table></div>}
      </div>
    </>}
  </div>);
}

export default VentesEnLigneScreen;
