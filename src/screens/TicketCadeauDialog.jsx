// Fenêtre « Tickets cadeaux » : répartir les articles d'une vente entre plusieurs tickets cadeaux
// (un par personne). Voir src/lib/ticketCadeau.js.
import React, { useState, useMemo } from "react";
import { Gift, Minus, Plus, Printer } from "lucide-react";
import { C, CO } from "../constants.jsx";
import { Modal, Btn } from "../ui.jsx";
import { nomArticle, detailArticle, qteArticle, articlesChoisis, unParArticle, ticketCadeau, imprimerTicketsCadeau } from "../lib/ticketCadeau.js";

export default function TicketCadeauDialog({ ticket, onClose, thermalPrint, settings }) {
  const items = useMemo(() => ticket?.items || [], [ticket]);
  const jours = settings?.returnPolicy?.days || 30;
  const [imprime, setImprime] = useState({});            // quantités déjà imprimées par ligne
  const reste = (k) => qteArticle(items[k]) - (imprime[k] || 0);
  const [choix, setChoix] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const nbChoisis = Object.values(choix).reduce((s, q) => s + (q || 0), 0);
  const changer = (k, d) => setChoix(c => ({ ...c, [k]: Math.min(qteArticle(items[k]), Math.max(0, (c[k] || 0) + d)) }));
  const imprimer = async (tickets, apres) => {
    setEnvoi(true);
    try { await imprimerTicketsCadeau(tickets, { thermalPrint, settings, co: CO }); apres?.(); }
    finally { setEnvoi(false); }
  };
  const imprimerChoix = () => imprimer([ticketCadeau(ticket, articlesChoisis(items, choix), jours)], () => {
    setImprime(p => { const n = { ...p }; for (const [k, q] of Object.entries(choix)) n[k] = Math.min(qteArticle(items[k]), (n[k] || 0) + (q || 0)); return n; });
    setChoix({});
  });
  if (!ticket) return null;
  const btnQ = { width: 34, height: 34, borderRadius: 8, border: `1.5px solid ${C.border}`, background: C.surface, color: C.text, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" };
  return (<Modal open onClose={onClose} title="Tickets cadeaux">
    <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10 }}>
      Choisissez les articles du premier ticket, imprimez, puis recommencez pour la personne suivante.
    </div>
    <div data-testid="cadeau-articles" style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", marginBottom: 12 }}>
      {items.map((i, k) => (<div key={k} data-testid={`cadeau-ligne-${k}`} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderTop: k ? `1px solid ${C.border}` : "none", opacity: reste(k) <= 0 && !choix[k] ? 0.55 : 1 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{nomArticle(i)}</div>
          <div style={{ fontSize: 11, color: C.textMuted }}>{[detailArticle(i), `${qteArticle(i)} acheté(s)`, imprime[k] ? `${imprime[k]} déjà sur un ticket cadeau` : ""].filter(Boolean).join(" · ")}</div>
        </div>
        <button aria-label="Moins" onClick={() => changer(k, -1)} style={btnQ}><Minus size={14} /></button>
        <span data-testid={`cadeau-qte-${k}`} style={{ width: 22, textAlign: "center", fontWeight: 800 }}>{choix[k] || 0}</span>
        <button aria-label="Plus" data-testid={`cadeau-plus-${k}`} onClick={() => changer(k, 1)} style={btnQ}><Plus size={14} /></button>
      </div>))}
    </div>
    <Btn data-testid="cadeau-imprimer" onClick={imprimerChoix} disabled={!nbChoisis || envoi}
      style={{ width: "100%", height: 44, marginBottom: 8 }}><Gift size={16} /> Imprimer ce ticket cadeau ({nbChoisis} article{nbChoisis > 1 ? "s" : ""})</Btn>
    <div style={{ display: "flex", gap: 8 }}>
      <Btn data-testid="cadeau-un-par-article" variant="outline" disabled={envoi} onClick={() => imprimer(unParArticle(items).map(it => ticketCadeau(ticket, [it], jours)))} style={{ flex: 1 }}>
        <Printer size={14} /> Un ticket par article</Btn>
      <Btn data-testid="cadeau-tout" variant="outline" disabled={envoi} onClick={() => imprimer([ticketCadeau(ticket, items, jours)])} style={{ flex: 1 }}>
        <Printer size={14} /> Tout sur un ticket</Btn>
    </div>
  </Modal>);
}
