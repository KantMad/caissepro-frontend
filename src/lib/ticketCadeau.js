// Tickets cadeaux séparés (MCS 11/12/2026 : « dissocier les articles au moment d'imprimer les
// tickets cadeaux lorsqu'un client fait un cadeau pour différentes personnes »).
// Un ticket cadeau = le ticket de vente avec _giftCard et SEULEMENT les articles choisis : les
// 5 canaux d'impression lisent t.items et n'impriment aucun prix pour un ticket cadeau, donc rien
// à changer dans les modèles. Le code-barres reste celui de la vente (échange en magasin).
import { detailVariante } from "./formatters.js";
import { ean13SvgHtml } from "../utils.jsx";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const nomArticle = (i) => i?.product?.name || i?.product_name || i?.name || "Article";
export const detailArticle = (i) => (i?.isCustom || i?.is_custom) ? "" :
  detailVariante(i?.variant?.color || i?.variant_color || i?.color, i?.variant?.size || i?.variant_size || i?.size);
export const qteArticle = (i) => Math.max(1, parseInt(i?.quantity, 10) || 1);

// Nombre total de pièces : au-delà d'une, la caisse propose de répartir
export const piecesCadeau = (items) => (items || []).reduce((s, i) => s + qteArticle(i), 0);

// choix = { [index de ligne]: quantité } -> lignes du ticket cadeau (quantité ajustée)
export function articlesChoisis(items, choix) {
  return (items || []).flatMap((i, k) => {
    const q = Math.min(qteArticle(i), Math.max(0, parseInt(choix?.[k], 10) || 0));
    return q ? [{ ...i, quantity: q }] : [];
  });
}

// Un ticket par pièce (3 écharpes identiques = 3 tickets)
export function unParArticle(items) {
  return (items || []).flatMap((i) => Array.from({ length: qteArticle(i) }, () => ({ ...i, quantity: 1 })));
}

export const ticketCadeau = (tk, items, returnDays) => ({ ...tk, items, _giftCard: true, _returnDays: returnDays });

// Sans imprimante : TOUS les tickets dans une seule fenêtre, un par page (une fenêtre par ticket
// serait bloquée par le navigateur).
export function ticketsCadeauHtml(tickets, settings = {}, co = {}) {
  const pages = tickets.map((t) => {
    const num = t.ticketNumber || t.ticket_number || "?";
    const d = t.date || t.createdAt || t.created_at;
    const jours = t._returnDays || settings.returnPolicy?.days || 30;
    return `<section><h2>${esc(settings.name || co.name)}</h2><div class="center">${esc(settings.address || "")}, ${esc(settings.postalCode || "")} ${esc(settings.city || "")}</div><hr>` +
      `<h2>TICKET CADEAU</h2><div class="center">N° ${esc(num)}</div><div class="center">${d ? esc(new Date(d).toLocaleString("fr-FR")) : ""}</div><hr>` +
      (t.items || []).map((i) => { const det = detailArticle(i); return `<div>${esc(nomArticle(i))}${det ? ` (${esc(det)})` : ""} x${qteArticle(i)}</div>`; }).join("") +
      `<hr><div class="center" style="font-size:10px;">${esc(settings.footerMsg || co.footerMsg || "")}</div>` +
      `<div class="center" style="font-size:10px;margin-top:4px;">Échange possible sous ${esc(jours)} jours sur présentation de ce ticket</div>` +
      (t.barcode ? ean13SvgHtml(t.barcode, 160, 45) : "") + `</section>`;
  });
  return `<html><head><meta charset="utf-8"><title>Ticket cadeau</title><style>body{font-family:'Courier New',monospace;font-size:12px;padding:10px;max-width:300px;margin:0 auto;}h2{text-align:center;font-size:14px;margin:4px 0;}hr{border:none;border-top:1px dashed #333;margin:6px 0;}.center{text-align:center;}section{page-break-after:always;}section:last-child{page-break-after:auto;}</style></head><body>${pages.join("")}</body></html>`;
}

// Imprime une liste de tickets cadeaux : imprimante ticket si elle répond, sinon une fenêtre.
export async function imprimerTicketsCadeau(tickets, { thermalPrint, settings, co }) {
  if (!tickets.length) return;
  const premier = await thermalPrint("receipt", tickets[0]);
  if (premier) { for (const t of tickets.slice(1)) await thermalPrint("receipt", t); return; }
  const w = window.open("", "_blank", "width=400,height=600"); if (!w) return;
  w.document.write(ticketsCadeauHtml(tickets, settings, co)); w.document.close(); setTimeout(() => w.print(), 300);
}
