// ═══════════════════════════════════════════════════════
// Tech in Cash — Hardware Abstraction Layer (HAL)
// Unified interface for all POS terminals
// ═══════════════════════════════════════════════════════

import { ean13SvgHtml, escapeHtml } from './utils.jsx';
import { lineDiscountEuro, globalDiscountTTC, libelleCloture, tvaParTaux, libelleTaux, pointsFidelite, libellePaiementTicket, donneesAvoir, detailVariante } from './lib/formatters.js';

const HARDWARE_PROFILES = {
  sunmi: {
    id: 'sunmi',
    name: 'Sunmi (T2s, T2, T3, V2)',
    hasPrinter: true,
    hasDualScreen: true,  // T2s, T3 only
    hasCashDrawer: true,
    hasNFC: true,
    printerWidth: 48,     // 80mm
    detect: () => {
      const ua = navigator.userAgent || '';
      return ua.includes('Sunmi') ||
        typeof window.SunmiInnerPrinter !== 'undefined' ||
        typeof window.PrintService !== 'undefined';
    },
  },
  pax: {
    id: 'pax',
    name: 'PAX (A920, A930, E800)',
    hasPrinter: true,
    hasDualScreen: false,
    hasCashDrawer: false,
    hasNFC: true,
    printerWidth: 32,     // 58mm
    detect: () => {
      const ua = navigator.userAgent || '';
      return ua.includes('PAX') || typeof window.pax !== 'undefined';
    },
  },
  imin: {
    id: 'imin',
    name: 'iMin (D1, D2, D3, D4)',
    hasPrinter: true,
    hasDualScreen: true,  // D3, D4 only
    hasCashDrawer: true,
    hasNFC: true,
    printerWidth: 48,
    detect: () => {
      const ua = navigator.userAgent || '';
      return ua.includes('iMin') || typeof window.iminPrinter !== 'undefined';
    },
  },
  generic_android: {
    id: 'generic_android',
    name: 'Tablette Android + imprimante externe',
    hasPrinter: false,    // Must use external printer via BT/USB
    hasDualScreen: false,
    hasCashDrawer: false,
    hasNFC: false,
    printerWidth: 48,
    detect: () => /Android/i.test(navigator.userAgent),
  },
  desktop: {
    id: 'desktop',
    name: 'PC / Mac (navigateur)',
    hasPrinter: false,    // Uses Web Serial / WebUSB
    hasDualScreen: false,  // Uses window.open popup
    hasCashDrawer: false,
    hasNFC: false,
    printerWidth: 48,
    detect: () => !(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)),
  },
};

// ═══════════════════════════════════════════════════════
// Auto-detect hardware
// ═══════════════════════════════════════════════════════
function detectHardware() {
  // Priority order: specific POS > generic Android > desktop
  const order = ['sunmi', 'pax', 'imin', 'generic_android', 'desktop'];
  for (const id of order) {
    if (HARDWARE_PROFILES[id].detect()) return id;
  }
  return 'desktop';
}

// ═══════════════════════════════════════════════════════
// Sunmi Printer Adapter (via Capacitor bridge)
// ═══════════════════════════════════════════════════════
class SunmiPrinterAdapter {
  constructor() {
    this.connected = false;
    this._bridge = null;
    this._status = null;
  }

  async connect() {
    this._isCapacitor = false;

    // Check for Capacitor Sunmi plugin
    if (window.Capacitor?.Plugins?.SunmiPrinter) {
      this._bridge = window.Capacitor.Plugins.SunmiPrinter;
      this._isCapacitor = true;
      console.log('[Sunmi] Capacitor plugin found, checking status...');

      // Get full diagnostic status
      try {
        this._status = await this._bridge.getStatus();
        console.log('[Sunmi] Status:', JSON.stringify(this._status));
      } catch (e) {
        console.warn('[Sunmi] getStatus failed:', e);
      }

      // Try to init printer
      try {
        await this._bridge.printerInit({});
        this.connected = true;
        console.log('[Sunmi] Printer connected via Capacitor plugin');
        return true;
      } catch (e) {
        console.warn('[Sunmi] printerInit failed:', e.message || e);
        // If service wasn't ready, try reconnect then retry
        try {
          console.log('[Sunmi] Attempting reconnect...');
          const reconResult = await this._bridge.reconnect();
          console.log('[Sunmi] Reconnect result:', JSON.stringify(reconResult));
          if (reconResult.connected) {
            await this._bridge.printerInit({});
            this.connected = true;
            console.log('[Sunmi] Printer connected after reconnect');
            return true;
          }
        } catch (e2) {
          console.warn('[Sunmi] Reconnect failed:', e2.message || e2);
        }
      }
    } else if (window.SunmiInnerPrinter) {
      this._bridge = window.SunmiInnerPrinter;
    } else if (window.PrintService) {
      this._bridge = window.PrintService;
    }

    if (this._bridge && !this._isCapacitor) {
      try {
        const vals = [];
        if (typeof this._bridge.printerInit === 'function') {
          await this._bridge.printerInit(...vals);
        }
        this.connected = true;
        console.log('[Sunmi] Printer connected via legacy JS bridge');
        return true;
      } catch (e) {
        console.warn('[Sunmi] Legacy init failed:', e);
      }
    }

    // Fallback: check if Android bridge is available
    if (window.android?.printText) {
      this._bridge = window.android;
      this._isCapacitor = false;
      this.connected = true;
      console.log('[Sunmi] Printer connected via Android bridge');
      return true;
    }

    this.connected = false;
    console.warn('[Sunmi] No printer bridge found. Capacitor available:', !!window.Capacitor, 'Plugins:', Object.keys(window.Capacitor?.Plugins || {}));
    return false;
  }

  // Get full diagnostic info (call from settings/debug UI)
  async getDiagnostics() {
    if (!this._bridge || !this._isCapacitor) {
      return { available: false, bridge: !!this._bridge, isCapacitor: this._isCapacitor, connected: this.connected };
    }
    try {
      const status = await this._bridge.getStatus();
      return { available: true, ...status, jsConnected: this.connected };
    } catch (e) {
      return { available: true, error: e.message, jsConnected: this.connected };
    }
  }

  // Capacitor plugins REQUIRE a single object argument — never positional args
  async _cap(method, params) {
    if (!this._bridge) throw new Error('Sunmi bridge non disponible');
    if (this._isCapacitor) {
      // Capacitor: always pass an object
      return await this._bridge[method](params || {});
    }
    // Legacy JS bridge: pass raw values
    if (typeof this._bridge[method] === 'function') {
      const vals = params ? Object.values(params) : [];
      return await this._bridge[method](...vals);
    }
    throw new Error(`Methode ${method} non disponible`);
  }

  async printText(text) {
    try { await this._cap('printText', { text }); } catch (e) {
      console.error('[Sunmi] printText failed:', e);
    }
  }

  // ═══════════════════════════════════════════════════════════
  // Build a batch command array for the native printBatch method
  // This sends ONE Capacitor call that Java executes synchronously
  // ═══════════════════════════════════════════════════════════
  _buildReceiptBatch(ticket, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const t = ticket || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];

    // Helper to push commands
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    // Header
    align(1);
    size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    if (s.address) text(s.address + '\n');
    if (s.postalCode || s.city) text(`${s.postalCode || ''} ${s.city || ''}\n`);
    if (s.phone) text(`Tel: ${s.phone}\n`);
    if (s.siret) text(`SIRET: ${s.siret}\n`);
    if (s.tvaIntra) text(`TVA: ${s.tvaIntra}\n`);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    // Gift card mode: no prices, special header
    const isGift = !!t._giftCard;
    // NF525 : toute reimpression d'un ticket deja emis porte la mention DUPLICATA
    if (t._duplicata && !isGift) { size(32); bold(true); text('DUPLICATA\n'); size(24); bold(false); }

    // Ticket info
    align(0); bold(true);
    let dateStr = '';
    try { dateStr = new Date(t.date || t.createdAt || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    if (isGift) {
      align(1); size(32); bold(true);
      text('TICKET CADEAU\n');
      size(24); bold(false); align(0);
    }
    text(`N: ${t.ticketNumber || t.ticket_number || '?'}  ${dateStr}\n`);
    bold(false);
    if (!isGift) { bold(true); text(`Caissier: ${t.userName || t.user_name || '?'}\n`); bold(false); }
    // Ticket cadeau : ni nom de l'acheteur, ni points (il est remis a un tiers)
    if (!isGift && (t.customerName || t.customer_name)) { bold(true); text(`Client: ${t.customerName || t.customer_name}\n`); bold(false); }
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    // Items
    const items = t.items || [];
    for (const item of items) {
      if (!item) continue;
      const name = item.product?.name || item.product_name || item.name || '?';
      const sku = item.product?.sku || item.product_sku || item.sku || '';
      const color = item.variant?.color || item.variant_color || '';
      const colorCode = item.variant?.colorCode || item.variant_color_code || item.color_code || '';
      const sz = item.variant?.size || item.variant_size || '';
      const ean = item.variant?.ean || item.variant_ean || item.ean || '';
      const qty = item.quantity || 1;
      const isCustom = item.isCustom || item.is_custom;
      const lineTTC = Number(item.lineTTC || item.line_ttc || 0) || (Number(item.unit_price || 0) * qty);

      bold(true);
      text(`${name}\n`);
      bold(false);
      if (!isCustom && detailVariante(color, sz)) {
        text(`  ${detailVariante(color, sz)}`);
        if (sku) text(` | Ref: ${sku}`);
        if (colorCode) text(` | ${colorCode}`);
        text('\n');
        if (ean) { size(20); text(`  EAN: ${ean}\n`); size(24); }
      }
      if (isGift) {
        text(`  x${qty}\n`);
      } else {
        bold(true); text(qty > 1 ? `  ${qty} x ${fmt(lineTTC / qty)}  ${fmt(lineTTC)} EUR\n` : `  x${qty}  ${fmt(lineTTC)} EUR\n`); bold(false);
        const _d = lineDiscountEuro(item);
        if (_d > 0) { size(22); text(`  Remise: -${fmt(_d)} EUR\n`); size(24); }
      }
    }
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    if (!isGift) {
      // Promos
      if (t.promosApplied?.length > 0) {
        for (const promo of t.promosApplied) {
          size(22); text(`  * ${promo}\n`); size(24);
        }
        cmds.push({ cmd: 'line', char: '-', len: 32 });
      }

      // Discount
      const _gd = globalDiscountTTC(t);
      if (_gd > 0) {
        bold(true); text(`Remise       -${fmt(_gd)} EUR\n`); bold(false);
      }

      // Totals
      bold(true);
      text(`Total HT     ${fmt(t.totalHT || t.total_ht)} EUR\n`);
      const _tva = tvaParTaux(t);
      if (_tva.length) { for (const v of _tva) text(`TVA ${libelleTaux(v.rate).padEnd(8)} ${fmt(v.tva)} EUR\n`); }
      else text(`TVA          ${fmt(t.totalTVA || t.total_tva)} EUR\n`);
      size(32);
      text(`TOTAL TTC    ${fmt(t.totalTTC || t.total_ttc)} EUR\n`);
      size(24); bold(false);

      text('\n'); // marge entre les totaux et le paiement
      // Payment
      const payments = t.payments || [];
      if (payments.length > 0) {
        const payStr = payments.map(p => `${libellePaiementTicket(p.method)} ${fmt(p.amount)} EUR`).join(' + ');
        bold(true); text(`Paiement: ${payStr}\n`); bold(false);
      }
      if (Number(t.changeGiven) > 0) {
        text(`Recu especes ${fmt(t.cashGiven)} EUR\n`);
        bold(true); text(`Rendu        ${fmt(t.changeGiven)} EUR\n`); bold(false);
      }
      if (t.saleNote || t.sale_note) text(`Note: ${t.saleNote || t.sale_note}\n`);
      cmds.push({ cmd: 'line', char: '=', len: 32 });

      // NF525
      align(1); size(22); bold(true);
      text('EMPREINTE NF525\n');
      size(24);
      text(`${t.fingerprint || t.hash || '-'}\n`);
      bold(false);
    } else {
      // Gift card footer
      align(1); size(22); bold(true);
      text(`Echange possible sous ${(t._returnDays || 30)} jours\n`);
      text('sur presentation de ce ticket\n');
      bold(false); size(24);
      cmds.push({ cmd: 'line', char: '=', len: 32 });
    }

    // Footer — garantie
    align(1); size(20); bold(true);
    text('Garantie legale 2 ans\n');
    bold(false);

    // EAN-13 barcode (Sunmi native printBarCode)
    if (t.barcode && t.barcode.length === 13) {
      align(1);
      cmds.push({ cmd: 'barcode', text: t.barcode, type: 2, height: 100, width: 2 });
    }

    // Footer text AFTER barcode
    align(1);
    if (s.footerMsg || co.footerMsg) { size(24); bold(true); text(`${s.footerMsg || co.footerMsg}\n`); bold(false); }
    if (s.ticketFreeText) { size(22); bold(true); const ftLines = s.ticketFreeText.split('\n'); for (const ln of ftLines) { text(ln + '\n'); } bold(false); }
    if (!isGift && (t.customerName || t.customer_name)) {
      size(20); text(`Fidelite: +${pointsFidelite(t)}pts\n`);
    }
    size(18); text(`${co.sw || 'Tech in Cash'} v${co.ver || '6.1.0'} - Conforme NF525\n`);

    // Feed and cut
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });

    return cmds;
  }

  _buildAvoirBatch(avoir, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const a = donneesAvoir(avoir);
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text('AVOIR / NOTE DE CREDIT\n');
    size(26); text((s.name || co.name || 'Ma Boutique') + '\n');
    bold(false); size(24);
    if (s.siret) text(`SIRET: ${s.siret}\n`);
    align(0);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    bold(true); text(`N: ${a.numero}\n`); bold(false);
    if (a.ticketOrigine) text(`Ticket original: ${a.ticketOrigine}\n`);
    text(`Date: ${a.date}\n`);
    if (a.caissier) text(`Caissier: ${a.caissier}\n`);
    if (a.client) text(`Client: ${a.client}\n`);
    bold(true); text(`Motif: ${a.motif}\n`); bold(false);
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    for (const it of a.items) {
      bold(true); text(`${it.name}\n`); bold(false);
      if (detailVariante(it.color, it.size)) {
        text(`  ${detailVariante(it.color, it.size)}`);
        if (it.sku) text(` | Ref: ${it.sku}`);
        if (it.colorCode) text(` | ${it.colorCode}`);
        text('\n');
        if (it.ean) { size(20); text(`  EAN: ${it.ean}\n`); size(24); }
      }
      bold(true); text(`  x${it.qty}  -${fmt(it.ttc)} EUR\n`); bold(false);
    }
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(32);
    text(`TOTAL AVOIR  -${fmt(a.total)} EUR\n`);
    size(24); bold(false);
    if (a.restant != null) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(28); text(`SOLDE RESTANT  ${fmt(a.restant)} EUR\n`); size(24); bold(false);
    }
    bold(true); text(`Remboursement: ${a.modeLabel}\n`); bold(false);
    // Rembourse en especes / carte : le document ne vaut PAS bon d'achat
    if (!a.utilisable) text('Deja rembourse - non utilisable en paiement\n');
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(22); bold(true);
    text(`EMPREINTE NF525\n${a.fingerprint}\n`); bold(false);

    // Garantie
    size(20); bold(true); text('Garantie legale 2 ans\n'); bold(false);

    // EAN-13 barcode
    if (a.barcode && a.barcode.length === 13) {
      align(1);
      cmds.push({ cmd: 'barcode', text: a.barcode, type: 2, height: 100, width: 2 });
    }

    // Footer text AFTER barcode
    align(1);
    if (s.footerMsg || co.footerMsg) { size(24); bold(true); text(`${s.footerMsg || co.footerMsg}\n`); bold(false); }
    if (s.ticketFreeText) { size(22); bold(true); const ftLines = s.ticketFreeText.split('\n'); for (const ln of ftLines) { text(ln + '\n'); } bold(false); }
    size(18); text(`${co.sw || 'Tech in Cash'} v${co.ver || '6.1.0'} - Conforme NF525\n`);

    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  _buildClosureBatch(closure, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const c = closure || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text('CLOTURE DE CAISSE\n');
    size(26); text((s.name || co.name || 'Ma Boutique') + '\n');
    bold(false); size(24); align(0);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    const lib = libelleCloture(c);
    bold(true); text(`${lib.titre}\n`); bold(false);
    if (lib.periode) text(`Periode: ${lib.periode}\n`);
    if (lib.detail) text(`${lib.detail}\n`);
    bold(true); text(`Date: ${(() => { try { return new Date(c.date || c.closedAt || Date.now()).toLocaleString('fr-FR'); } catch (e) { return '?'; } })()}\n`);
    text(`Caissier: ${c.userName || c.user_name || '?'}\n`); bold(false);
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(28);
    text(`CA TTC       ${fmt(c.totalTTC || c.totalCA || c.total_ttc)} EUR\n`);
    size(24); bold(false);
    bold(true); text(`Total HT     ${fmt(c.totalHT || c.total_ht)} EUR\n`);
    text(`Total TVA    ${fmt(c.totalTVA || c.total_tva)} EUR\n`);
    text(`Nb ventes    ${c.salesCount || c.nbSales || c.sales_count || 0}\n`);
    text(`Panier moyen ${fmt(c.avgBasket || c.avg_basket)} EUR\n`); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(22); bold(true);
    text(`EMPREINTE NF525\n${c.fingerprint || c.hash || '-'}\n`); bold(false);
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printReceipt(ticket, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildReceiptBatch(ticket, settings, companyInfo);
      console.log('[Sunmi] printReceipt:', commands.length, 'commands');

      // Prefer printRaw (ESC/POS) — works even when printerState=2 (PREPARING)
      // Falls back to printBatch (AIDL) if printRaw not available
      if (this._bridge.printRaw) {
        console.log('[Sunmi] Using printRaw (ESC/POS bypass)');
        const result = await this._bridge.printRaw({ commands });
        console.log('[Sunmi] printRaw result:', JSON.stringify(result));
        return true;
      } else if (this._bridge.printBatch) {
        console.log('[Sunmi] Using printBatch (AIDL)');
        const result = await this._bridge.printBatch({ commands });
        console.log('[Sunmi] printBatch result:', JSON.stringify(result));
        return true;
      }
    }
    // Fallback for non-Capacitor (legacy bridge) — sequential calls
    return this._legacyPrintReceipt(ticket, settings, companyInfo);
  }

  async printAvoir(avoir, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildAvoirBatch(avoir, settings, companyInfo);
      if (this._bridge.printRaw) {
        await this._bridge.printRaw({ commands });
      } else if (this._bridge.printBatch) {
        await this._bridge.printBatch({ commands });
      }
      return true;
    }
    return this._legacyPrintAvoir(avoir, settings, companyInfo);
  }

  async printClosure(closure, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildClosureBatch(closure, settings, companyInfo);
      if (this._bridge.printRaw) {
        await this._bridge.printRaw({ commands });
      } else if (this._bridge.printBatch) {
        await this._bridge.printBatch({ commands });
      }
      return true;
    }
    return this._legacyPrintClosure(closure, settings, companyInfo);
  }

  // ── Retouche ──
  _buildRetoucheBatch(bon, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    // Header (same as receipt)
    align(1); size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    if (s.address) text(s.address + '\n');
    if (s.postalCode || s.city) text(`${s.postalCode || ''} ${s.city || ''}\n`);
    if (s.phone) text(`Tel: ${s.phone}\n`);
    if (s.siret) text(`SIRET: ${s.siret}\n`);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(1); size(32); bold(true);
    text('BON DE RETOUCHE\n');
    size(24); bold(false);
    // 2 exemplaires (19/11/2026) : client puis boutique (thermalPrint, context.jsx)
    if (bon._exemplaire) { bold(true); text(`EXEMPLAIRE ${String(bon._exemplaire).toUpperCase()}\n`); bold(false); }
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(0); bold(true);
    let dateStr = '';
    try { dateStr = new Date(bon.date || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    text(`N: ${bon.num || '?'}  ${dateStr}\n`);
    bold(false);
    if (bon.seller) { bold(true); text(`Vendeur: ${bon.seller}\n`); bold(false); }
    if (bon.client) { bold(true); text(`Client: ${bon.client}\n`); bold(false); }
    if (bon.phone) text(`Tel: ${bon.phone}\n`);
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    if (bon.dateRetrait) {
      bold(true); align(1);
      text(`RETRAIT: ${new Date(bon.dateRetrait).toLocaleDateString('fr-FR')}\n`);
      bold(false); align(0);
      cmds.push({ cmd: 'line', char: '-', len: 32 });
    }

    const tvaRate = (s.retoucheTVA ?? 20) / 100;   // 0 % autorisé
    let totalTTC = 0;
    for (const item of (bon.items || [])) {
      if (!item.desc) continue;
      const price = parseFloat(item.price) || 0;
      totalTTC += price;
      bold(true); text(`Retouche: ${item.desc}\n`); bold(false);
      text(`  1 x ${fmt(price)} EUR TTC\n`);
    }
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    const totalHT = totalTTC / (1 + tvaRate);
    bold(true);
    text(`Total HT     ${fmt(totalHT)} EUR\n`);
    text(`TVA ${(tvaRate * 100).toFixed(1)}%    ${fmt(totalTTC - totalHT)} EUR\n`);
    size(32);
    text(`TOTAL TTC    ${fmt(totalTTC)} EUR\n`);
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    if (bon.notes) { size(22); bold(true); text(`Notes: ${bon.notes}\n`); bold(false); size(24); cmds.push({ cmd: 'line', char: '-', len: 32 }); }

    align(1); size(20); bold(true);
    text(`${co.sw || 'Tech in Cash'} v${co.ver || '6.1.0'}\n`);
    bold(false);
    if (s.retoucheMsg) { bold(true); text(s.retoucheMsg + '\n'); bold(false); }
    else { bold(true); text(`Retrait prevu sous ${s.retoucheDelay || 5} jours ouvres\n`); bold(false); }
    if (s.footerMsg || co.footerMsg) { bold(true); text(`${s.footerMsg || co.footerMsg}\n`); bold(false); }

    // EAN-13 barcode
    if (bon.barcode && bon.barcode.length === 13) {
      align(1);
      cmds.push({ cmd: 'barcode', text: bon.barcode, type: 2, height: 100, width: 2 });
    }

    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printRetouche(bon, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildRetoucheBatch(bon, settings, companyInfo);
      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands }); }
      return true;
    }
    try {
      await this._cap('printerInit', {});
      await this.printText('BON DE RETOUCHE\n');
      if (bon?._exemplaire) await this.printText(`EXEMPLAIRE ${String(bon._exemplaire).toUpperCase()}\n`);
      await this.printText(`N: ${bon?.num || '?'}\nClient: ${bon?.client || '?'}\n`);
      for (const item of (bon?.items || [])) { if (item.desc) await this.printText(`${item.desc}  ${parseFloat(item.price || 0).toFixed(2)} EUR\n`); }
      await this._cap('lineWrap', { lines: 4 });
      try { await this._cap('cutPaper', {}); } catch (e) {}
      return true;
    } catch (e) { throw e; }
  }

  // ── Tenue employé (sortie de stock) ──
  _buildTenueBatch(tenue, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    if (s.address) text(s.address + '\n');
    if (s.postalCode || s.city) text(`${s.postalCode || ''} ${s.city || ''}\n`);
    if (s.siret) text(`SIRET: ${s.siret}\n`);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(1); size(32); bold(true);
    text('BON DE TENUE EMPLOYE\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(0); bold(true);
    let dateStr = '';
    try { dateStr = new Date(tenue.date || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    text(`N: ${tenue.num || '?'}\n`);
    text(`Date: ${dateStr}\n`);
    text(`Employe: ${tenue.employee || '?'}\n`);
    bold(false);
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    let totalQty = 0;
    for (const item of (tenue.items || [])) {
      const name = item.productName || item.name || '?';
      const color = item.variantColor || item.color || '';
      const sz = item.variantSize || item.size || '';
      const sku = item.sku || '';
      const ean = item.ean || '';
      const qty = parseInt(item.quantity, 10) || 1;
      totalQty += qty;
      bold(true); text(`${name}\n`); bold(false);
      if (detailVariante(color, sz)) { text(`  ${detailVariante(color, sz)}`); if (sku) text(` | Ref: ${sku}`); text('\n'); }
      if (ean) { size(20); text(`  EAN: ${ean}\n`); size(24); }
      bold(true); text(`  x${qty}\n`); bold(false);
    }
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    bold(true); size(28);
    text(`TOTAL: ${totalQty} piece(s)\n`);
    size(24); bold(false);
    if (tenue.totalValue > 0) text(`Valeur (cout): ${fmt(tenue.totalValue)} EUR\n`);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    if (tenue.notes) { size(22); bold(true); text(`Notes: ${tenue.notes}\n`); bold(false); size(24); }

    align(1); size(20); bold(true);
    text('Justificatif de sortie de stock\n'); bold(false);
    text(`${co.sw || 'Tech in Cash'} v${co.ver || '6.1.0'}\n`);
    if (s.footerMsg || co.footerMsg) { bold(true); text(`${s.footerMsg || co.footerMsg}\n`); bold(false); }

    if (tenue.barcode && tenue.barcode.length === 13) {
      align(1);
      cmds.push({ cmd: 'barcode', text: tenue.barcode, type: 2, height: 100, width: 2 });
    }
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printTenue(tenue, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildTenueBatch(tenue, settings, companyInfo);
      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands }); }
      return true;
    }
    try {
      await this._cap('printerInit', {});
      await this.printText('BON DE TENUE EMPLOYE\n');
      await this.printText(`N: ${tenue?.num || '?'}\nEmploye: ${tenue?.employee || '?'}\n`);
      for (const item of (tenue?.items || [])) { await this.printText(`${item.productName || ''} ${detailVariante(item.variantColor, item.variantSize)} x${item.quantity || 1}\n`); }
      await this._cap('lineWrap', { lines: 4 });
      try { await this._cap('cutPaper', {}); } catch (e) {}
      return true;
    } catch (e) { throw e; }
  }

  // ── Cash movement (apport / prélèvement) ──
  _buildCashMovementBatch(mv, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const isIn = mv.direction === 'in';
    const amt = (Number(mv.amount) || 0).toFixed(2);
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    if (s.siret) text(`SIRET: ${s.siret}\n`);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(1); size(32); bold(true);
    text((isIn ? 'APPORT DE CAISSE' : 'PRELEVEMENT CAISSE') + '\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(0); bold(true);
    let dateStr = '';
    try { dateStr = new Date(mv.date || mv.created_at || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    text(`N: ${mv.movement_number || mv.movementNumber || '-'}\n`);
    text(`Date: ${dateStr}\n`);
    text(`Operateur: ${mv.userName || mv.user_name || '?'}\n`);
    bold(false);
    text(`Motif: ${mv.reason || '-'}\n`);
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    bold(true); size(32);
    text(`${isIn ? 'MONTANT +' : 'MONTANT -'}  ${amt} EUR\n`);
    size(24); bold(false);
    // Détail des coupures (transfert de fond)
    const _dz = mv.denominations && typeof mv.denominations === 'object'
      ? Object.entries(mv.denominations).filter(([, n]) => (parseInt(n) || 0) > 0).sort((a, b) => parseFloat(b[0]) - parseFloat(a[0])) : [];
    if (_dz.length) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      size(22); text('Detail monnaie:\n');
      for (const [v, n] of _dz) { const lbl = parseFloat(v) >= 5 ? `${v} EUR` : `${(parseFloat(v) * 100).toFixed(0)} cts`; text(`  ${n} x ${lbl}\n`); }
      size(24);
    }
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    if (mv.barcode && mv.barcode.length === 13) {
      align(1);
      cmds.push({ cmd: 'barcode', text: mv.barcode, type: 2, height: 100, width: 2 });
    }
    align(1); size(20);
    text('Mouvement hors CA - Conforme NF525\n');
    text(`${co.sw || 'Tech in Cash'} v${co.ver || '6.1.0'}\n`);
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printCashMovement(mv, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildCashMovementBatch(mv, settings, companyInfo);
      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands }); }
      return true;
    }
    try {
      await this._cap('printerInit', {});
      await this.printText((mv?.direction === 'in' ? 'APPORT DE CAISSE' : 'PRELEVEMENT CAISSE') + '\n');
      await this.printText(`Montant: ${(Number(mv?.amount) || 0).toFixed(2)} EUR\nMotif: ${mv?.reason || '-'}\n`);
      await this._cap('lineWrap', { lines: 4 });
      try { await this._cap('cutPaper', {}); } catch (e) {}
      return true;
    } catch (e) { throw e; }
  }

  // ── Bon de transfert (sortie de stock) ──
  _buildTransferBatch(t, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    if (s.siret) text(`SIRET: ${s.siret}\n`);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(32); bold(true);
    text('BON DE TRANSFERT\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });

    align(0); bold(true);
    let dateStr = '';
    try { dateStr = new Date(t.date || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    text(`N: ${t.number || '-'}\n`);
    text(`Date: ${dateStr}\n`);
    text(`Operateur: ${t.userName || '?'}\n`);
    text(`Origine: ${t.storeName || s.name || '-'}\n`);
    text(`Destination: ${t.destination || '-'}\n`);
    bold(false);
    text(`Ref/Motif: ${t.note || '-'}\n`);
    cmds.push({ cmd: 'line', char: '-', len: 32 });

    for (const it of (t.items || [])) {
      bold(true); text(`${it.productName || '?'}\n`); bold(false);
      let d = `  ${detailVariante(it.color, it.size)}`;
      if (it.sku) d += ` | Ref: ${it.sku}`;
      text(d + '\n');
      if (it.ean) { size(20); text(`  EAN: ${it.ean}\n`); size(24); }
      bold(true); text(`  Quantite: x${it.quantity}\n`); bold(false);
    }
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(32);
    text(`TOTAL PIECES  ${t.totalQty || 0}\n`);
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    text('\nSignature origine:\n\n________________________\n');
    text('\nSignature destination:\n\n________________________\n');
    align(1); size(20);
    text('\nMouvement de stock - hors CA\n');
    text(`${co.sw || 'Tech in Cash'} v${co.ver || '6.1.0'}\n`);
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printTransfer(t, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildTransferBatch(t, settings, companyInfo);
      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands }); }
      return true;
    }
    await this._cap('printerInit', {});
    await this.printText(`BON DE TRANSFERT ${t?.number || ''}\nDestination: ${t?.destination || '-'}\nRef/Motif: ${t?.note || '-'}\n`);
    for (const it of (t?.items || [])) await this.printText(`${it.productName} ${detailVariante(it.color, it.size)} x${it.quantity}\n`);
    await this.printText(`Total pieces: ${t?.totalQty || 0}\n`);
    await this._cap('lineWrap', { lines: 4 });
    try { await this._cap('cutPaper', {}); } catch (e) {}
    return true;
  }

  // ── Register Open ──
  _buildRegisterOpenBatch(data, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(32); bold(true);
    text('OUVERTURE DE CAISSE\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(0);
    let dateStr = '';
    try { dateStr = new Date(data.openDate || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    bold(true); text(`Date: ${dateStr}\n`);
    if (data.userName) text(`Caissier: ${data.userName}\n`);
    if (data.storeName) text(`Magasin: ${data.storeName}\n`);
    bold(false);
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(32);
    text(`FOND DE CAISSE  ${fmt(data.openingAmount)} EUR\n`);
    size(24); bold(false);
    if (data.denominations) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      for (const [k, v] of Object.entries(data.denominations)) { if (v > 0) { bold(true); text(`  ${k} EUR x ${v}\n`); bold(false); } }
    }
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(20); bold(true);
    text('Document obligatoire - a conserver\n'); bold(false);
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printRegisterOpen(data, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildRegisterOpenBatch(data, settings, companyInfo);
      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands }); }
      return true;
    }
    try {
      await this._cap('printerInit', {});
      await this.printText('OUVERTURE DE CAISSE\n');
      await this.printText(`Fond: ${parseFloat(data?.openingAmount || 0).toFixed(2)} EUR\n`);
      await this._cap('lineWrap', { lines: 4 });
      try { await this._cap('cutPaper', {}); } catch (e) {}
      return true;
    } catch (e) { throw e; }
  }

  // ── Register Close ──
  _buildRegisterCloseBatch(data, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    const cmds = [];
    const text = (txt) => cmds.push({ cmd: 'text', text: txt });
    const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
    const size = (v) => cmds.push({ cmd: 'size', value: v });
    const align = (v) => cmds.push({ cmd: 'align', value: v });

    align(1); size(32); bold(true);
    text((s.name || co.name || 'Ma Boutique') + '\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(32); bold(true);
    text('FERMETURE DE CAISSE\n');
    size(24); bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(0);
    let openStr = '', closeStr = '';
    try { openStr = new Date(data.openDate || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    try { closeStr = new Date(data.closeDate || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
    bold(true);
    text(`Ouverture: ${openStr}\n`);
    text(`Fermeture: ${closeStr}\n`);
    if (data.userName) text(`Caissier: ${data.userName}\n`);
    if (data.storeName) text(`Magasin: ${data.storeName}\n`);
    bold(false);
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    const pad17 = (l) => (l + '                 ').slice(0, 17);
    const bp = data.byPayment || {};
    const bpc = data.byPaymentCount || {};
    const ratePct = (r) => { const p = (Number(r) || 0) * 100; return (p % 1 === 0 ? p.toFixed(0) : p.toFixed(1)) + '%'; };
    // ── Ventes ──
    bold(true); size(26); text('VENTES\n'); size(24); bold(false);
    bold(true); text(`${pad17('Nb ventes')}${data.ticketCount ?? data.salesCount ?? 0}\n`); bold(false);
    text(`${pad17('CA HT')}${fmt(data.totalHT)} EUR\n`);
    bold(true); size(28); text(`${pad17('CA TTC')}${fmt(data.totalTTC || data.totalCA)} EUR\n`); size(24); bold(false);
    if (data.avgItemsPerSale) text(`${pad17('Nb art. moyen')}${data.avgItemsPerSale}\n`);
    if (data.avgBasketHT) text(`${pad17('Panier moyen HT')}${fmt(data.avgBasketHT)} EUR\n`);
    if (data.avgBasketTTC) text(`${pad17('Panier moyen TTC')}${fmt(data.avgBasketTTC)} EUR\n`);
    // ── Retours ──
    const ret = data.returns || null;
    if ((ret && (ret.count || ret.totalTTC)) || data.returnCount || data.totalReturns) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(26); text('RETOURS\n'); size(24); bold(false);
      text(`${pad17('Nb avoirs')}${ret?.count ?? data.returnCount ?? 0}\n`);
      if (ret?.itemCount != null) text(`${pad17('Nb articles ret.')}${ret.itemCount}\n`);
      if (ret?.totalHT != null) text(`${pad17('Montant HT')}-${fmt(ret.totalHT)} EUR\n`);
      text(`${pad17('Montant TTC')}-${fmt(ret?.totalTTC ?? data.totalReturns)} EUR\n`);
      if (data.netRevenue != null) { bold(true); text(`${pad17('CA net TTC')}${fmt(data.netRevenue)} EUR\n`); bold(false); }
    }
    // ── TVA ventilee par taux ──
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(26); text('TVA\n'); size(24); bold(false);
    const tvaRates = data.tvaByRate || [];
    if (tvaRates.length) {
      for (const t of tvaRates) {
        text(`${pad17('Base TVA ' + ratePct(t.rate))}${fmt(t.baseHT)} EUR\n`);
        text(`${pad17('Montant TVA ' + ratePct(t.rate))}${fmt(t.tva)} EUR\n`);
      }
    }
    bold(true); text(`${pad17('Total TVA')}${fmt(data.totalTVA)} EUR\n`); bold(false);
    // ── Ventilation HT par vendeur ──
    const sellers = Object.keys(data.bySeller || {});
    if (sellers.length) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(26); text('VENTILATION HT PAR VENDEUR\n'); size(24); bold(false);
      for (const s2 of sellers) text(`${pad17(s2.slice(0, 16))}${fmt(data.bySeller[s2])} EUR\n`);
    }
    // ── Reglements entrants (montant + nombre) ──
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(26); text('REGLEMENTS ENTRANTS\n'); size(24); bold(false);
    const payLbl = { cash: 'Especes', card: 'CB', amex: 'AMEX', contactless: 'Sans contact', giftcard: 'Cadeau', cheque: 'Cheque', transfer: 'Virement', avoir: 'Avoir' };
    let anyPay = false;
    for (const k of Object.keys(payLbl)) {
      const v = Number(bp[k]) || 0;
      if (v !== 0) { const n = bpc[k] ? `(x${bpc[k]})` : ''; text(`${pad17(payLbl[k] + n)}${fmt(v)} EUR\n`); anyPay = true; }
    }
    if (!anyPay && data.cashTotal != null) { text(`${pad17('Especes')}${fmt(data.cashTotal)} EUR\n`); anyPay = true; }
    if (!anyPay) text('Aucun encaissement\n');
    // ── Remises ──
    const dsc = data.discounts;
    if (dsc && (dsc.globalTotal || dsc.lineTotal)) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(26); text('REMISES\n'); size(24); bold(false);
      if (dsc.globalTotal) text(`${pad17('Sur ticket (x' + dsc.globalCount + ')')}${fmt(dsc.globalTotal)} EUR\n`);
      if (dsc.lineTotal) text(`${pad17('Sur ligne (x' + dsc.lineCount + ')')}${fmt(dsc.lineTotal)} EUR\n`);
    }
    // ── Annulations ──
    const can = data.cancellations;
    if (can && (can.voidedLines || can.abandonedCarts)) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(26); text('ANNULATIONS\n'); size(24); bold(false);
      text(`${pad17('Lignes supprimees')}${can.voidedLines || 0}\n`);
      text(`${pad17('Paniers abandonn.')}${can.abandonedCarts || 0}\n`);
    }
    // ── Detail des ventes TTC par categorie ──
    const cats = data.byCategory || [];
    if (cats.length) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(26); text('VENTES TTC PAR CATEGORIE\n'); size(24); bold(false);
      for (const c2 of cats) text(`${pad17((c2.category || '?').slice(0, 12) + ' (x' + (c2.qty || 0) + ')')}${fmt(c2.totalTTC)} EUR\n`);
    }
    // ── Mouvements de tiroir (hors CA) ──
    if (data.cashIn || data.cashOut) {
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      bold(true); size(26); text('MOUVEMENTS DE CAISSE\n'); size(24); bold(false);
      text(`${pad17('Apports')}+${fmt(data.cashIn)} EUR\n`);
      text(`${pad17('Prelevements')}-${fmt(data.cashOut)} EUR\n`);
    }
    // ── Controle ──
    cmds.push({ cmd: 'line', char: '-', len: 32 });
    bold(true); size(26); text('CONTROLE\n'); size(24);
    text(`${pad17('Fond ouverture')}${fmt(data.openingAmount)} EUR\n`);
    // Especes theoriques = fond + ventes especes + apports - prelevements
    const theo = (Number(data.openingAmount) || 0) + (Number(bp.cash) || 0) + (Number(data.cashIn) || 0) - (Number(data.cashOut) || 0);
    text(`${pad17('Especes theoriq.')}${fmt(theo)} EUR\n`);
    if (data.actualCash != null) {
      text(`${pad17('Especes comptees')}${fmt(data.actualCash)} EUR\n`);
      const diff = (Number(data.actualCash) || 0) - theo;
      text(`${pad17('Ecart')}${diff >= 0 ? '+' : ''}${fmt(diff)} EUR\n`);
    }
    if (data.actualCard != null) text(`${pad17('CB comptees')}${fmt(data.actualCard)} EUR\n`);
    bold(false);
    cmds.push({ cmd: 'line', char: '=', len: 32 });
    align(1); size(20); bold(true);
    text('Document obligatoire - a conserver\n'); bold(false);
    cmds.push({ cmd: 'feed', lines: 4 });
    cmds.push({ cmd: 'cut' });
    return cmds;
  }

  async printRegisterClose(data, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const commands = this._buildRegisterCloseBatch(data, settings, companyInfo);
      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands }); }
      return true;
    }
    try {
      await this._cap('printerInit', {});
      await this.printText('FERMETURE DE CAISSE\n');
      await this.printText(`CA TTC: ${parseFloat(data?.totalTTC || data?.totalCA || 0).toFixed(2)} EUR\n`);
      await this._cap('lineWrap', { lines: 4 });
      try { await this._cap('cutPaper', {}); } catch (e) {}
      return true;
    } catch (e) { throw e; }
  }

  // ── Gift Card ──
  async printGiftCard(card, settings, companyInfo) {
    if (this._isCapacitor && this._bridge) {
      const s = settings || {};
      const co = companyInfo || {};
      const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
      const cmds = [];
      const text = (txt) => cmds.push({ cmd: 'text', text: txt });
      const bold = (on) => cmds.push({ cmd: 'bold', enabled: on });
      const size = (v) => cmds.push({ cmd: 'size', value: v });
      const align = (v) => cmds.push({ cmd: 'align', value: v });

      align(1); size(32); bold(true);
      text((s.name || co.name || 'Ma Boutique') + '\n');
      size(24); bold(false);
      cmds.push({ cmd: 'line', char: '=', len: 32 });
      align(1); size(32); bold(true);
      text('CARTE CADEAU\n');
      size(26); text(`${card.code || '?'}\n`);
      size(24); bold(false);
      cmds.push({ cmd: 'line', char: '-', len: 32 });
      align(0); bold(true);
      text(`Montant: ${fmt(card.initialAmount || card.initial_amount)} EUR\n`);
      text(`Solde:   ${fmt(card.balance || card.remaining)} EUR\n`);
      if (card.customerName) text(`Client:  ${card.customerName}\n`);
      bold(false);
      cmds.push({ cmd: 'line', char: '=', len: 32 });
      align(1); size(20); bold(true);
      text(`${co.sw || 'Tech in Cash'}\n`); bold(false);
      cmds.push({ cmd: 'feed', lines: 4 });
      cmds.push({ cmd: 'cut' });

      if (this._bridge.printRaw) { await this._bridge.printRaw({ commands: cmds }); }
      else if (this._bridge.printBatch) { await this._bridge.printBatch({ commands: cmds }); }
      return true;
    }
    try {
      await this._cap('printerInit', {});
      await this.printText(`CARTE CADEAU\n${card?.code || '?'}\nMontant: ${parseFloat(card?.initialAmount || 0).toFixed(2)} EUR\n`);
      await this._cap('lineWrap', { lines: 4 });
      return true;
    } catch (e) { throw e; }
  }

  async testPrint() {
    if (this._isCapacitor && this._bridge?.testPrint) {
      // Use the native Java testPrint — proven to work
      const result = await this._bridge.testPrint({});
      console.log('[Sunmi] native testPrint result:', JSON.stringify(result));
      return true;
    }
    // Fallback: use printBatch
    if (this._isCapacitor && this._bridge?.printBatch) {
      const commands = [
        { cmd: 'align', value: 1 },
        { cmd: 'size', value: 28 },
        { cmd: 'bold', enabled: true },
        { cmd: 'text', text: 'TEST IMPRESSION\n' },
        { cmd: 'size', value: 20 },
        { cmd: 'bold', enabled: false },
        { cmd: 'line', char: '=', len: 32 },
        { cmd: 'align', value: 0 },
        { cmd: 'text', text: 'Tech in Cash - Imprimante Sunmi\n' },
        { cmd: 'text', text: `Date: ${new Date().toLocaleString('fr-FR')}\n` },
        { cmd: 'text', text: 'Caracteres: EUR a e c u o\n' },
        { cmd: 'line', char: '=', len: 32 },
        { cmd: 'align', value: 1 },
        { cmd: 'text', text: 'Test OK !\n' },
        { cmd: 'feed', lines: 4 },
        { cmd: 'cut' },
      ];
      await this._bridge.printBatch({ commands });
      return true;
    }
    throw new Error('No print method available');
  }

  // Legacy methods (for non-Capacitor environments)
  async _legacyPrintReceipt(ticket, settings, companyInfo) {
    const s = settings || {};
    const co = companyInfo || {};
    const t = ticket || {};
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    try {
      await this._cap('printerInit', {});
      await this._cap('setAlignment', { alignment: 1 });
      await this._cap('setFontSize', { size: 28 });
      await this.printText((s.name || co.name || 'Ma Boutique') + '\n');
      await this._cap('setFontSize', { size: 20 });
      let dateStr = '';
      try { dateStr = new Date(t.date || t.createdAt || Date.now()).toLocaleString('fr-FR'); } catch (e) {}
      await this._cap('setAlignment', { alignment: 0 });
      await this.printText(`N: ${t.ticketNumber || '?'}  ${dateStr}\n`);
      await this.printText(`Caissier: ${t.userName || '?'}\n`);
      for (const item of (t.items || [])) {
        if (!item) continue;
        const name = item.product?.name || item.product_name || '?';
        const qty = item.quantity || 1;
        const lineTTC = Number(item.lineTTC || item.line_ttc || 0) || (Number(item.unit_price || 0) * qty);
        await this.printText(`${name} x${qty}  ${fmt(lineTTC)} EUR\n`);
      }
      await this.printText(`TOTAL TTC    ${fmt(t.totalTTC || t.total_ttc)} EUR\n`);
      await this._cap('lineWrap', { lines: 4 });
      try { await this._cap('cutPaper', {}); } catch (e) {}
      return true;
    } catch (e) { console.error('[Sunmi] legacy print error:', e); throw e; }
  }

  async _legacyPrintAvoir(avoir, settings, companyInfo) {
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    try {
      await this._cap('printerInit', {});
      await this.printText('AVOIR\n');
      await this.printText(`N: ${avoir?.avoirNumber || '?'}\n`);
      await this.printText(`TOTAL: -${fmt(avoir?.totalTTC)} EUR\n`);
      await this._cap('lineWrap', { lines: 4 });
      return true;
    } catch (e) { throw e; }
  }

  async _legacyPrintClosure(closure, settings, companyInfo) {
    const fmt = (v) => { const n = Number(v); return isNaN(n) ? '0.00' : n.toFixed(2); };
    try {
      await this._cap('printerInit', {});
      await this.printText('CLOTURE DE CAISSE\n');
      const lib = libelleCloture(closure);
      await this.printText(`${lib.titre}${lib.periode ? ' ' + lib.periode : ''}\n`);
      if (lib.detail) await this.printText(`${lib.detail}\n`);
      await this.printText(`CA TTC: ${fmt(closure?.totalTTC || closure?.totalCA)} EUR\n`);
      await this._cap('lineWrap', { lines: 4 });
      return true;
    } catch (e) { throw e; }
  }

  async openDrawer() {
    try { await this._cap('openDrawer', {}); } catch (e) {
      console.warn('[Sunmi] openDrawer not available');
    }
  }

  disconnect() { this.connected = false; }
}

// ═══════════════════════════════════════════════════════
// PAX Printer Adapter
// ═══════════════════════════════════════════════════════
class PAXPrinterAdapter {
  constructor() { this.connected = false; this._bridge = null; }

  async connect() {
    if (window.Capacitor?.Plugins?.PAXPrinter) {
      this._bridge = window.Capacitor.Plugins.PAXPrinter;
    } else if (window.pax?.printer) {
      this._bridge = window.pax.printer;
    }
    if (this._bridge) { this.connected = true; return true; }
    return false;
  }

  async printText(text) {
    if (this._bridge?.printStr) await this._bridge.printStr(text);
    else if (this._bridge?.printText) await this._bridge.printText(text);
  }

  // PAX uses same receipt logic, delegate to text-based printing
  async printReceipt(ticket, settings, companyInfo) {
    return await _textBasedPrint(this, 'receipt', ticket, settings, companyInfo, 32);
  }
  async printAvoir(avoir, settings, companyInfo) {
    return await _textBasedPrint(this, 'avoir', avoir, settings, companyInfo, 32);
  }
  async printClosure(closure, settings, companyInfo) {
    return await _textBasedPrint(this, 'closure', closure, settings, companyInfo, 32);
  }
  async printRetouche(bon, settings, companyInfo) {
    return await _textBasedPrint(this, 'retouche', bon, settings, companyInfo, 32);
  }
  async printTenue(tenue, settings, companyInfo) {
    return await _textBasedPrint(this, 'tenue', tenue, settings, companyInfo, 32);
  }
  async printCashMovement(mv, settings, companyInfo) {
    return await _textBasedPrint(this, 'cashmove', mv, settings, companyInfo, 32);
  }
  async printTransfer(t, settings, companyInfo) {
    return await _textBasedPrint(this, 'transfer', t, settings, companyInfo, 32);
  }
  async printRegisterOpen(data, settings, companyInfo) {
    return await _textBasedPrint(this, 'registerOpen', data, settings, companyInfo, 32);
  }
  async printRegisterClose(data, settings, companyInfo) {
    return await _textBasedPrint(this, 'registerClose', data, settings, companyInfo, 32);
  }
  async printGiftCard(gc, settings, companyInfo) {
    return await _textBasedPrint(this, 'giftcard', gc, settings, companyInfo, 32);
  }
  async testPrint() {
    await this.printText('=== TEST Tech in Cash ===\n');
    await this.printText(`PAX Printer OK\n${new Date().toLocaleString('fr-FR')}\n\n\n`);
    return true;
  }
  async openDrawer() { /* PAX generally no cash drawer */ }
  disconnect() { this.connected = false; }
}

// ═══════════════════════════════════════════════════════
// iMin Printer Adapter
// ═══════════════════════════════════════════════════════
class iMinPrinterAdapter {
  constructor() { this.connected = false; this._bridge = null; }

  async connect() {
    if (window.Capacitor?.Plugins?.iMinPrinter) {
      this._bridge = window.Capacitor.Plugins.iMinPrinter;
    } else if (window.iminPrinter) {
      this._bridge = window.iminPrinter;
    }
    if (this._bridge) { this.connected = true; return true; }
    return false;
  }

  async printText(text) {
    if (this._bridge?.printText) await this._bridge.printText(text);
  }

  async printReceipt(ticket, settings, companyInfo) {
    return await _textBasedPrint(this, 'receipt', ticket, settings, companyInfo, 48);
  }
  async printAvoir(avoir, s, co) { return await _textBasedPrint(this, 'avoir', avoir, s, co, 48); }
  async printClosure(c, s, co) { return await _textBasedPrint(this, 'closure', c, s, co, 48); }
  async printRetouche(bon, s, co) { return await _textBasedPrint(this, 'retouche', bon, s, co, 48); }
  async printTenue(t, s, co) { return await _textBasedPrint(this, 'tenue', t, s, co, 48); }
  async printCashMovement(mv, s, co) { return await _textBasedPrint(this, 'cashmove', mv, s, co, 48); }
  async printTransfer(t, s, co) { return await _textBasedPrint(this, 'transfer', t, s, co, 48); }
  async printRegisterOpen(data, s, co) { return await _textBasedPrint(this, 'registerOpen', data, s, co, 48); }
  async printRegisterClose(data, s, co) { return await _textBasedPrint(this, 'registerClose', data, s, co, 48); }
  async printGiftCard(gc, s, co) { return await _textBasedPrint(this, 'giftcard', gc, s, co, 48); }
  async testPrint() {
    await this.printText('=== TEST Tech in Cash ===\n');
    await this.printText(`iMin Printer OK\n${new Date().toLocaleString('fr-FR')}\n\n\n`);
    return true;
  }
  async openDrawer() { try { await this._bridge?.openDrawer(); } catch (e) {} }
  disconnect() { this.connected = false; }
}

// ═══════════════════════════════════════════════════════
// Browser Fallback (iframe print)
// ═══════════════════════════════════════════════════════
class BrowserPrintAdapter {
  constructor() { this.connected = true; } // Always "connected"

  async connect() { this.connected = true; return true; }

  _printViaIframe(html) {
    let iframe = document.getElementById('__print_iframe');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = '__print_iframe';
      iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:80mm;height:0;border:none;visibility:hidden;';
      document.body.appendChild(iframe);
    }
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(`<html><head><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Courier New',monospace;font-size:13px;font-weight:500;padding:4px;width:72mm;max-width:72mm;color:#000}
      .bold{font-weight:800}.center{text-align:center}.big{font-size:18px;font-weight:800}.small{font-size:10px}
      .sep{border-top:1px dashed #000;margin:4px 0}.row{display:flex;justify-content:space-between;font-weight:600}
      @media print{@page{size:72mm auto;margin:2mm}body{padding:0}}
    </style></head><body>${html}</body></html>`);
    doc.close();
    return new Promise(r => {
      setTimeout(() => {
        try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { window.print(); }
        r(true);
      }, 250);
    });
  }

  async printReceipt(ticket, settings, companyInfo) {
    // Toujours genere depuis les DONNEES du ticket : imprimer l'apercu a l'ecran sortait le ticket
    // complet (prix compris) a la place du ticket cadeau, et sans la mention DUPLICATA.
    return this._printViaIframe(_generateReceiptHTML(ticket, settings, companyInfo));
  }

  async printAvoir(avoir, settings, companyInfo) {
    // Genere depuis les DONNEES de l'avoir : l'apercu a l'ecran pouvait etre un autre document
    // (ex. « Imprimer le solde restant » depuis la vente imprimait le ticket de vente).
    return this._printViaIframe(_generateAvoirHTML(avoir, settings, companyInfo));
  }

  async printClosure(closure, settings, companyInfo) {
    // Apercu du rapport de Z seulement (ecran Clotures) — jamais un autre document affiche
    const el = document.querySelector('[data-print-receipt][data-doc="closure"]');
    if (el) return this._printViaIframe(el.innerHTML);
    const lib = libelleCloture(closure);
    return this._printViaIframe(`<div class="center bold big">CLOTURE</div><div class="center bold">${lib.titre}${lib.periode ? ' - ' + lib.periode : ''}</div>${lib.detail ? `<div class="center">${lib.detail}</div>` : ''}<div class="sep"></div><div class="bold">CA TTC: ${(closure.totalTTC||closure.totalCA||0).toFixed(2)} EUR</div>`);
  }

  async printRetouche(bon, settings, companyInfo) {
    const s = settings || {}; const co = companyInfo || {};
    let h = `<div class="center bold big">${s.name || co.name || 'Ma Boutique'}</div><div class="sep"></div>`;
    h += `<div class="center bold big">BON DE RETOUCHE</div>`;
    if (bon._exemplaire) h += `<div class="center bold">EXEMPLAIRE ${escapeHtml(String(bon._exemplaire).toUpperCase())}</div>`;
    const sc = bon.shortCode || bon.short_code || '';
    if (sc) h += `<div class="center bold" style="font-size:32px">${escapeHtml(sc)}</div>`;
    h += `<div class="center">N: ${bon.num || bon.retouche_number || '?'}</div><div class="sep"></div>`;
    if (bon.client || bon.client_name) h += `<div class="row"><span>Client:</span><span class="bold">${bon.client || bon.client_name}</span></div>`;
    if (bon.phone || bon.client_phone) h += `<div class="row"><span>Tel:</span><span>${bon.phone || bon.client_phone}</span></div>`;
    for (const item of (bon.items || []).filter(i => i.desc || i.description)) {
      h += `<div class="row"><span>${item.desc || item.description}</span><span>${parseFloat(item.price || 0).toFixed(2)}EUR</span></div>`;
    }
    h += `<div class="sep"></div><div class="row bold"><span>TOTAL</span><span>${(Number(bon.total ?? bon.total_ttc) || 0).toFixed(2)} EUR TTC</span></div>`;
    if (bon.dateRetrait || bon.date_retrait || bon.pickup_date) h += `<div class="center">Retrait: ${new Date(bon.dateRetrait || bon.date_retrait || bon.pickup_date).toLocaleDateString('fr-FR')}</div>`;
    if (bon.notes) h += `<div>Notes: ${escapeHtml(bon.notes)}</div>`;
    if (bon.seller) h += `<div class="center small">Vendeur: ${escapeHtml(bon.seller)}</div>`;
    if (bon.barcode && String(bon.barcode).length === 13) h += `<div class="center">${ean13SvgHtml(bon.barcode, 160, 45)}</div>`;
    return this._printViaIframe(h);
  }

  async printTenue(tenue, settings, companyInfo) {
    const s = settings || {}; const co = companyInfo || {};
    let h = `<div class="center bold big">${s.name || co.name || 'Ma Boutique'}</div><div class="sep"></div>`;
    h += `<div class="center bold big">BON DE TENUE EMPLOYE</div>`;
    h += `<div class="center">N: ${tenue.num || tenue.tenue_number || '?'}</div>`;
    h += `<div class="center">Employe: ${tenue.employee || '?'}</div><div class="sep"></div>`;
    let tq = 0;
    for (const item of (tenue.items || [])) {
      const qty = parseInt(item.quantity, 10) || 1; tq += qty;
      const nm = item.productName || item.product_name || item.name || '?';
      const cs = detailVariante(item.variantColor || item.variant_color, item.variantSize || item.variant_size);
      h += `<div class="row"><span>${nm}${cs ? ' (' + cs + ')' : ''}</span><span>x${qty}</span></div>`;
    }
    h += `<div class="sep"></div><div class="row bold"><span>TOTAL</span><span>${tq} piece(s)</span></div>`;
    if (tenue.totalValue > 0) h += `<div class="row"><span>Valeur (cout)</span><span>${(tenue.totalValue || 0).toFixed(2)} EUR</span></div>`;
    h += `<div class="center small">Justificatif de sortie de stock</div>`;
    if (tenue.barcode) h += `<div class="center small">Code: ${tenue.barcode}</div>`;
    return this._printViaIframe(h);
  }

  async printCashMovement(mv, settings, companyInfo) {
    const s = settings || {}; const co = companyInfo || {};
    const isIn = mv.direction === 'in';
    let h = `<div class="center bold big">${s.name || co.name || 'Ma Boutique'}</div><div class="sep"></div>`;
    h += `<div class="center bold big">${isIn ? 'APPORT DE CAISSE' : 'PRELEVEMENT CAISSE'}</div><div class="sep"></div>`;
    h += `<div class="row"><span>N</span><span>${mv.movement_number || mv.movementNumber || '-'}</span></div>`;
    h += `<div class="row"><span>Date</span><span>${new Date(mv.date || mv.created_at || '').toLocaleString('fr-FR')}</span></div>`;
    h += `<div class="row"><span>Operateur</span><span>${mv.userName || mv.user_name || '?'}</span></div>`;
    h += `<div>Motif: ${mv.reason || '-'}</div><div class="sep"></div>`;
    h += `<div class="row bold big"><span>${isIn ? 'MONTANT +' : 'MONTANT -'}</span><span>${(Number(mv.amount) || 0).toFixed(2)} EUR</span></div>`;
    const dzb = mv.denominations && typeof mv.denominations === 'object'
      ? Object.entries(mv.denominations).filter(([, n]) => (parseInt(n) || 0) > 0).sort((a, b) => parseFloat(b[0]) - parseFloat(a[0])) : [];
    if (dzb.length) {
      h += `<div class="sep"></div><div class="bold">Detail monnaie</div>`;
      for (const [v, n] of dzb) { const lbl = parseFloat(v) >= 5 ? `${v}€` : `${(parseFloat(v) * 100).toFixed(0)}c`; h += `<div class="row"><span>${n} x ${lbl}</span><span>${(parseFloat(v) * parseInt(n)).toFixed(2)}€</span></div>`; }
    }
    if (mv.barcode) h += `<div class="center small">Code: ${mv.barcode}</div>`;
    h += `<div class="center small">Mouvement hors CA - Conforme NF525</div>`;
    return this._printViaIframe(h);
  }

  async printTransfer(t, settings, companyInfo) {
    const s = settings || {}; const co = companyInfo || {};
    const e = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let h = `<div class="center bold big">${e(s.name || co.name || 'Ma Boutique')}</div><div class="sep"></div>`;
    h += `<div class="center bold big">BON DE TRANSFERT</div><div class="sep"></div>`;
    h += `<div class="row"><span>N</span><span>${e(t.number || '-')}</span></div>`;
    h += `<div class="row"><span>Date</span><span>${new Date(t.date || '').toLocaleString('fr-FR')}</span></div>`;
    h += `<div class="row"><span>Operateur</span><span>${e(t.userName || '?')}</span></div>`;
    h += `<div class="row"><span>Origine</span><span>${e(t.storeName || s.name || '-')}</span></div>`;
    h += `<div class="row bold"><span>Destination</span><span>${e(t.destination || '-')}</span></div>`;
    h += `<div>Ref/Motif: ${e(t.note || '-')}</div><div class="sep"></div>`;
    for (const it of (t.items || [])) {
      h += `<div class="bold">${e(it.productName)}</div>`;
      h += `<div class="row"><span>${e(detailVariante(it.color, it.size))}${it.sku ? ' | Ref: ' + e(it.sku) : ''}</span><span class="bold">x${it.quantity}</span></div>`;
      if (it.ean) h += `<div class="small">EAN: ${e(it.ean)}</div>`;
    }
    h += `<div class="sep"></div><div class="row bold big"><span>TOTAL PIECES</span><span>${t.totalQty || 0}</span></div><div class="sep"></div>`;
    h += `<div style="margin-top:10px">Signature origine :</div><div style="margin:18px 0 6px;border-bottom:1px solid #000"></div>`;
    h += `<div style="margin-top:10px">Signature destination :</div><div style="margin:18px 0 6px;border-bottom:1px solid #000"></div>`;
    h += `<div class="center small">Mouvement de stock - hors CA</div>`;
    return this._printViaIframe(h);
  }

  async printRegisterOpen(data, settings, companyInfo) {
    const s = settings || {}; const co = companyInfo || {};
    let h = `<div class="center bold big">${s.name || co.name || 'Ma Boutique'}</div><div class="sep"></div>`;
    h += `<div class="center bold">OUVERTURE DE CAISSE</div>`;
    h += `<div class="center">${new Date(data.date || data.openDate || '').toLocaleString('fr-FR')}</div><div class="sep"></div>`;
    h += `<div class="row"><span>Fond de caisse:</span><span class="bold">${(data.openingAmount || data.amount || 0).toFixed(2)} EUR</span></div>`;
    h += `<div>Caissier: ${data.userName || '?'}</div>`;
    return this._printViaIframe(h);
  }

  async printRegisterClose(data, settings, companyInfo) {
    // Toujours genere depuis les donnees : l'apercu a l'ecran pouvait etre un autre document
    // (fermeture lancee depuis Tiroir-caisse -> le dernier mouvement d'especes etait imprime).
    const s = settings || {}; const co = companyInfo || {};
    const bp = data.byPayment || {};
    const payLbl = { cash: 'Especes', card: 'CB', amex: 'AMEX', contactless: 'Sans contact', giftcard: 'Cadeau', cheque: 'Cheque', transfer: 'Virement', avoir: 'Avoir' };
    const row = (l, v) => `<div class="row"><span>${l}</span><span>${v}</span></div>`;
    let h = `<div class="center bold big">${s.name || co.name || 'Ma Boutique'}</div><div class="sep"></div>`;
    h += `<div class="center bold big">FERMETURE DE CAISSE</div><div class="sep"></div>`;
    const bpc = data.byPaymentCount || {};
    const pct = (r) => { const p = (Number(r) || 0) * 100; return (p % 1 === 0 ? p.toFixed(0) : p.toFixed(1)) + '%'; };
    h += `<div class="bold">VENTES</div>`;
    h += row('Nb ventes', `${data.ticketCount ?? data.salesCount ?? 0}`);
    h += row('CA HT', `${(data.totalHT || 0).toFixed(2)} EUR`);
    h += `<div class="row bold"><span>CA TTC</span><span>${(data.totalTTC || data.totalCA || 0).toFixed(2)} EUR</span></div>`;
    if (data.avgItemsPerSale) h += row('Nb articles moyen', `${data.avgItemsPerSale}`);
    if (data.avgBasketHT) h += row('Panier moyen HT', `${data.avgBasketHT.toFixed(2)} EUR`);
    if (data.avgBasketTTC) h += row('Panier moyen TTC', `${data.avgBasketTTC.toFixed(2)} EUR`);
    const ret = data.returns || null;
    if ((ret && (ret.count || ret.totalTTC)) || data.returnCount || data.totalReturns) {
      h += `<div class="sep"></div><div class="bold">RETOURS</div>`;
      h += row('Nb avoirs', `${ret?.count ?? data.returnCount ?? 0}`);
      if (ret?.itemCount != null) h += row('Nb articles retournes', `${ret.itemCount}`);
      if (ret?.totalHT != null) h += row('Montant HT', `-${ret.totalHT.toFixed(2)} EUR`);
      h += row('Montant TTC', `-${(ret?.totalTTC ?? data.totalReturns ?? 0).toFixed(2)} EUR`);
      if (data.netRevenue != null) h += `<div class="row bold"><span>CA net TTC</span><span>${(data.netRevenue || 0).toFixed(2)} EUR</span></div>`;
    }
    h += `<div class="sep"></div><div class="bold">TVA</div>`;
    for (const t of (data.tvaByRate || [])) {
      h += row(`Base TVA ${pct(t.rate)}`, `${(t.baseHT || 0).toFixed(2)} EUR`);
      h += row(`Montant TVA ${pct(t.rate)}`, `${(t.tva || 0).toFixed(2)} EUR`);
    }
    h += `<div class="row bold"><span>Total TVA</span><span>${(data.totalTVA || 0).toFixed(2)} EUR</span></div>`;
    const sellers = Object.keys(data.bySeller || {});
    if (sellers.length) {
      h += `<div class="sep"></div><div class="bold">VENTILATION HT PAR VENDEUR</div>`;
      for (const s2 of sellers) h += row(s2, `${(data.bySeller[s2] || 0).toFixed(2)} EUR`);
    }
    h += `<div class="sep"></div><div class="bold">REGLEMENTS ENTRANTS</div>`;
    let anyPay = false;
    for (const k of Object.keys(payLbl)) {
      const v = Number(bp[k]) || 0;
      if (v !== 0) { h += row(payLbl[k] + (bpc[k] ? ` (x${bpc[k]})` : ''), `${v.toFixed(2)} EUR`); anyPay = true; }
    }
    if (!anyPay) h += `<div>Aucun encaissement</div>`;
    const dsc = data.discounts;
    if (dsc && (dsc.globalTotal || dsc.lineTotal)) {
      h += `<div class="sep"></div><div class="bold">REMISES</div>`;
      if (dsc.globalTotal) h += row(`Sur ticket (x${dsc.globalCount})`, `${dsc.globalTotal.toFixed(2)} EUR`);
      if (dsc.lineTotal) h += row(`Sur ligne (x${dsc.lineCount})`, `${dsc.lineTotal.toFixed(2)} EUR`);
    }
    const can = data.cancellations;
    if (can && (can.voidedLines || can.abandonedCarts)) {
      h += `<div class="sep"></div><div class="bold">ANNULATIONS</div>`;
      h += row('Lignes supprimees', `${can.voidedLines || 0}`);
      h += row('Paniers abandonnes', `${can.abandonedCarts || 0}`);
    }
    const cats = data.byCategory || [];
    if (cats.length) {
      h += `<div class="sep"></div><div class="bold">VENTES TTC PAR CATEGORIE</div>`;
      for (const c2 of cats) h += row(`${c2.category} (x${c2.qty || 0})`, `${(c2.totalTTC || 0).toFixed(2)} EUR`);
    }
    if (data.cashIn || data.cashOut) {
      h += `<div class="sep"></div><div class="bold">MOUVEMENTS DE CAISSE</div>`;
      h += row('Apports', `+${(data.cashIn || 0).toFixed(2)} EUR`);
      h += row('Prelevements', `-${(data.cashOut || 0).toFixed(2)} EUR`);
    }
    h += `<div class="sep"></div><div class="bold">CONTROLE</div>`;
    h += row('Fond ouverture', `${(data.openingAmount || 0).toFixed(2)} EUR`);
    const theo = (Number(data.openingAmount) || 0) + (Number(bp.cash) || 0) + (Number(data.cashIn) || 0) - (Number(data.cashOut) || 0);
    h += row('Especes theoriques', `${theo.toFixed(2)} EUR`);
    if (data.actualCash != null) {
      h += row('Especes comptees', `${(Number(data.actualCash) || 0).toFixed(2)} EUR`);
      const d = (Number(data.actualCash) || 0) - theo;
      h += `<div class="row bold"><span>Ecart</span><span>${d >= 0 ? '+' : ''}${d.toFixed(2)} EUR</span></div>`;
    }
    h += `<div class="sep"></div><div class="center small">Document obligatoire - a conserver</div>`;
    return this._printViaIframe(h);
  }

  async printGiftCard(gc, settings, companyInfo) {
    const s = settings || {}; const co = companyInfo || {};
    let h = `<div class="center bold big">${s.name || co.name || 'Ma Boutique'}</div><div class="sep"></div>`;
    h += `<div class="center bold big">CARTE CADEAU</div>`;
    h += `<div class="center">Code: ${gc.code || '?'}</div><div class="sep"></div>`;
    h += `<div class="row bold"><span>Montant:</span><span>${(gc.initialAmount || gc.initial_amount || gc.amount || 0).toFixed(2)} EUR</span></div>`;
    if (gc.customerName || gc.customer_name) h += `<div>Client: ${gc.customerName || gc.customer_name}</div>`;
    if (gc.expiresAt || gc.expires_at) h += `<div class="center small">Expire: ${new Date(gc.expiresAt || gc.expires_at).toLocaleDateString('fr-FR')}</div>`;
    return this._printViaIframe(h);
  }

  async testPrint() {
    return this._printViaIframe('<div class="center bold big">TEST IMPRESSION</div><div class="sep"></div><div class="center">Tech in Cash OK</div>');
  }

  async openDrawer() { console.warn('[Browser] Cash drawer not supported'); }
  disconnect() {}
}

// ═══════════════════════════════════════════════════════
// Text-based receipt generator (for PAX/iMin/generic)
// ═══════════════════════════════════════════════════════
async function _textBasedPrint(adapter, type, data, settings, companyInfo, width) {
  const s = settings || {};
  const co = companyInfo || {};
  const sep = '='.repeat(width);
  const dsep = '-'.repeat(width);
  const pad = (l, r) => { const sp = width - l.length - r.length; return l + (sp > 0 ? ' '.repeat(sp) : ' ') + r; };

  let lines = [];
  const header = () => {
    lines.push((s.name || co.name || 'Ma Boutique'));
    if (s.address) lines.push(s.address);
    if (s.siret) lines.push(`SIRET: ${s.siret}`);
    lines.push(sep);
  };

  if (type === 'receipt') {
    header();
    // Ticket cadeau : AUCUN prix ni total, ni acheteur, ni points (avant : ticket complet imprime)
    const isGift = !!data._giftCard;
    if (isGift) lines.push('TICKET CADEAU');
    else if (data._duplicata) lines.push('DUPLICATA');
    lines.push(`N: ${data.ticketNumber || data.ticket_number}  ${new Date(data.date || data.createdAt || '').toLocaleString('fr-FR')}`);
    if (!isGift) lines.push(`Caissier: ${data.userName || data.user_name || '?'}`);
    if (!isGift && (data.customerName || data.customer_name)) lines.push(`Client: ${data.customerName || data.customer_name}`);
    lines.push(dsep);
    for (const item of (data.items || [])) {
      const name = item.product?.name || item.product_name || '?';
      const sku = item.product?.sku || item.product_sku || item.sku || '';
      const color = item.variant?.color || item.variant_color || '';
      const sz = item.variant?.size || item.variant_size || '';
      const colorCode = item.variant?.colorCode || item.variant_color_code || item.color_code || '';
      const qty = item.quantity || 1;
      const ttc = Number(item.lineTTC || item.line_ttc || (item.unit_price * qty)) || 0;
      const isCustom = item.isCustom || item.is_custom;
      lines.push(isGift ? `${name} x${qty}` : pad(`${name} x${qty}`, `${ttc.toFixed(2)}E`));
      if (!isCustom && detailVariante(color, sz)) {
        let detail = `  ${detailVariante(color, sz)}`;
        if (!isGift && sku) detail += ` Ref:${sku}`;
        if (!isGift && colorCode) detail += ` ${colorCode}`;
        lines.push(detail);
      }
      if (isGift) continue;
      if (qty > 1) lines.push(`  ${qty} x ${(ttc / qty).toFixed(2)}E`);
      const _d = lineDiscountEuro(item);
      if (_d > 0) lines.push(pad('  Remise', `-${_d.toFixed(2)}E`));
    }
    lines.push(dsep);
    if (isGift) {
      lines.push(`Echange possible sous ${data._returnDays || 30} jours`);
      lines.push('sur presentation de ce ticket');
    } else {
      for (const promo of (data.promosApplied || [])) lines.push(`* ${promo}`);
      const _gdT = globalDiscountTTC(data);
      if (_gdT > 0) lines.push(pad('Remise', `-${_gdT.toFixed(2)}E`));
      lines.push(pad('Total HT', `${Number(data.totalHT ?? data.total_ht ?? 0).toFixed(2)}E`));
      const _tva = tvaParTaux(data);
      if (_tva.length) for (const v of _tva) lines.push(pad(`TVA ${libelleTaux(v.rate)}`, `${v.tva.toFixed(2)}E`));
      else lines.push(pad('TVA', `${Number(data.totalTVA ?? data.total_tva ?? 0).toFixed(2)}E`));
      lines.push(pad('TOTAL TTC', `${Number(data.totalTTC ?? data.total_ttc ?? 0).toFixed(2)}E`));
      for (const p of (data.payments || [])) lines.push(pad(libellePaiementTicket(p.method), `${Number(p.amount || 0).toFixed(2)}E`));
      if (Number(data.changeGiven) > 0) {
        lines.push(pad('Recu especes', `${Number(data.cashGiven).toFixed(2)}E`));
        lines.push(pad('Rendu', `${Number(data.changeGiven).toFixed(2)}E`));
      }
      if (data.saleNote || data.sale_note) lines.push(`Note: ${data.saleNote || data.sale_note}`);
      lines.push(sep);
      lines.push(`NF525: ${data.fingerprint || data.hash || '-'}`);
      if (data.customerName || data.customer_name) lines.push(`Fidelite: +${pointsFidelite(data)}pts`);
    }
    lines.push('Garantie legale 2 ans');
    if (data.barcode) lines.push(`Ticket: ${data.barcode}`);
    if (s.footerMsg || co.footerMsg) lines.push(s.footerMsg || co.footerMsg);
    if (s.ticketFreeText) lines.push(...String(s.ticketFreeText).split('\n'));
  } else if (type === 'avoir') {
    header();
    const a = donneesAvoir(data);
    lines.push('AVOIR / NOTE DE CREDIT');
    lines.push(`N: ${a.numero}`);
    if (a.ticketOrigine) lines.push(`Ticket original: ${a.ticketOrigine}`);
    lines.push(`Date: ${a.date}`);
    if (a.caissier) lines.push(`Caissier: ${a.caissier}`);
    if (a.client) lines.push(`Client: ${a.client}`);
    lines.push(`Motif: ${a.motif}`);
    lines.push(dsep);
    for (const it of a.items) {
      lines.push(pad(`${it.name} x${it.qty}`, `-${it.ttc.toFixed(2)}E`));
      if (detailVariante(it.color, it.size)) { let d = `  ${detailVariante(it.color, it.size)}`; if (it.sku) d += ` Ref:${it.sku}`; if (it.colorCode) d += ` ${it.colorCode}`; lines.push(d); }
    }
    lines.push(dsep);
    lines.push(pad('TOTAL AVOIR', `-${a.total.toFixed(2)}E`));
    if (a.restant != null) lines.push(pad('SOLDE RESTANT', `${a.restant.toFixed(2)}E`));
    lines.push(`Remboursement: ${a.modeLabel}`);
    if (!a.utilisable) lines.push('Deja rembourse - non utilisable en paiement');
    lines.push(sep);
    lines.push(`NF525: ${a.fingerprint}`);
    lines.push('Garantie legale 2 ans');
    if (a.barcode) lines.push(`Avoir: ${a.barcode}`);
    if (s.footerMsg || co.footerMsg) lines.push(s.footerMsg || co.footerMsg);
  } else if (type === 'closure') {
    header();
    lines.push('CLOTURE DE CAISSE');
    const lib = libelleCloture(data);
    lines.push(lib.titre);
    if (lib.periode) lines.push(`Periode: ${lib.periode}`);
    if (lib.detail) lines.push(lib.detail);
    lines.push(`Date: ${new Date(data.date || data.createdAt || '').toLocaleString('fr-FR')}`);
    lines.push(dsep);
    lines.push(pad('CA TTC', `${(data.totalTTC || data.totalCA || 0).toFixed(2)}E`));
    lines.push(pad('Tickets', `${data.ticketCount || data.nbTickets || 0}`));
    lines.push(sep);
  } else if (type === 'retouche') {
    header();
    lines.push('BON DE RETOUCHE');
    if (data._exemplaire) lines.push(`EXEMPLAIRE ${String(data._exemplaire).toUpperCase()}`);
    lines.push(`N: ${data.num || data.retouche_number || '?'}`);
    lines.push(dsep);
    if (data.client || data.client_name) lines.push(`Client: ${data.client || data.client_name}`);
    if (data.phone || data.client_phone) lines.push(`Tel: ${data.phone || data.client_phone}`);
    for (const item of (data.items || []).filter(i => i.desc || i.description)) {
      lines.push(pad(`${item.desc || item.description}`, `${parseFloat(item.price || 0).toFixed(2)}E`));
    }
    lines.push(dsep);
    lines.push(pad('TOTAL', `${(data.total || 0).toFixed(2)}E TTC`));
    if (data.dateRetrait || data.pickup_date) lines.push(`Retrait: ${new Date(data.dateRetrait || data.pickup_date).toLocaleDateString('fr-FR')}`);
  } else if (type === 'tenue') {
    header();
    lines.push('BON DE TENUE EMPLOYE');
    lines.push(`N: ${data.num || data.tenue_number || '?'}`);
    lines.push(`Employe: ${data.employee || '?'}`);
    lines.push(dsep);
    let tq = 0;
    for (const item of (data.items || [])) {
      const qty = parseInt(item.quantity, 10) || 1; tq += qty;
      const nm = item.productName || item.product_name || item.name || '?';
      const cs = detailVariante(item.variantColor || item.variant_color, item.variantSize || item.variant_size);
      lines.push(pad(`${nm}${cs ? ' ' + cs : ''}`, `x${qty}`));
      if (item.ean) lines.push(`  EAN: ${item.ean}`);
    }
    lines.push(dsep);
    lines.push(pad('TOTAL', `${tq} piece(s)`));
    if (data.totalValue > 0) lines.push(pad('Valeur (cout)', `${(data.totalValue || 0).toFixed(2)}E`));
    lines.push('Justificatif de sortie de stock');
    if (data.barcode) lines.push(`Code: ${data.barcode}`);
  } else if (type === 'cashmove') {
    header();
    lines.push(data.direction === 'in' ? 'APPORT DE CAISSE' : 'PRELEVEMENT CAISSE');
    lines.push(`N: ${data.movement_number || data.movementNumber || '-'}`);
    lines.push(`Date: ${new Date(data.date || data.created_at || '').toLocaleString('fr-FR')}`);
    lines.push(`Operateur: ${data.userName || data.user_name || '?'}`);
    lines.push(`Motif: ${data.reason || '-'}`);
    lines.push(dsep);
    lines.push(pad(data.direction === 'in' ? 'MONTANT +' : 'MONTANT -', `${(Number(data.amount) || 0).toFixed(2)}E`));
    const dzt = data.denominations && typeof data.denominations === 'object'
      ? Object.entries(data.denominations).filter(([, n]) => (parseInt(n) || 0) > 0).sort((a, b) => parseFloat(b[0]) - parseFloat(a[0])) : [];
    if (dzt.length) {
      lines.push('Detail monnaie:');
      for (const [v, n] of dzt) { const lbl = parseFloat(v) >= 5 ? `${v}E` : `${(parseFloat(v) * 100).toFixed(0)}c`; lines.push(pad(`  ${n} x ${lbl}`, `${(parseFloat(v) * parseInt(n)).toFixed(2)}E`)); }
    }
    if (data.barcode) lines.push(`Code: ${data.barcode}`);
    lines.push('Mouvement hors CA - NF525');
  } else if (type === 'transfer') {
    header();
    lines.push('BON DE TRANSFERT');
    lines.push(`N: ${data.number || '-'}`);
    lines.push(`Date: ${new Date(data.date || '').toLocaleString('fr-FR')}`);
    lines.push(`Operateur: ${data.userName || '?'}`);
    lines.push(`Origine: ${data.storeName || s.name || '-'}`);
    lines.push(`Destination: ${data.destination || '-'}`);
    lines.push(`Ref/Motif: ${data.note || '-'}`);
    lines.push(dsep);
    for (const it of (data.items || [])) {
      lines.push(`${it.productName || '?'}`);
      lines.push(pad(`  ${detailVariante(it.color, it.size)}${it.sku ? ' ' + it.sku : ''}`, `x${it.quantity}`));
      if (it.ean) lines.push(`  EAN: ${it.ean}`);
    }
    lines.push(dsep);
    lines.push(pad('TOTAL PIECES', String(data.totalQty || 0)));
    lines.push(sep);
    lines.push('Signature origine:'); lines.push(''); lines.push('______________________');
    lines.push('Signature destination:'); lines.push(''); lines.push('______________________');
    lines.push('Mouvement de stock - hors CA');
  } else if (type === 'registerOpen') {
    header();
    lines.push('OUVERTURE DE CAISSE');
    lines.push(`Date: ${new Date(data.date || data.openDate || '').toLocaleString('fr-FR')}`);
    lines.push(dsep);
    lines.push(pad('Fond de caisse', `${(data.openingAmount || data.amount || 0).toFixed(2)}E`));
    lines.push(`Caissier: ${data.userName || '?'}`);
  } else if (type === 'registerClose') {
    header();
    lines.push('FERMETURE DE CAISSE');
    lines.push(`Date: ${new Date(data.closeDate || data.date || '').toLocaleString('fr-FR')}`);
    if (data.userName) lines.push(`Caissier: ${data.userName}`);
    lines.push(dsep);
    const bpT = data.byPayment || {}, bpcT = data.byPaymentCount || {};
    const pctT = (r) => { const p = (Number(r) || 0) * 100; return (p % 1 === 0 ? p.toFixed(0) : p.toFixed(1)) + '%'; };
    lines.push('VENTES');
    lines.push(pad('Nb ventes', `${data.ticketCount ?? data.salesCount ?? 0}`));
    lines.push(pad('CA HT', `${(data.totalHT || 0).toFixed(2)}E`));
    lines.push(pad('CA TTC', `${(data.totalTTC || data.totalCA || 0).toFixed(2)}E`));
    if (data.avgItemsPerSale) lines.push(pad('Nb art. moyen', `${data.avgItemsPerSale}`));
    if (data.avgBasketHT) lines.push(pad('Panier moyen HT', `${(data.avgBasketHT).toFixed(2)}E`));
    if (data.avgBasketTTC) lines.push(pad('Panier moyen TTC', `${(data.avgBasketTTC).toFixed(2)}E`));
    const retT = data.returns || null;
    if ((retT && (retT.count || retT.totalTTC)) || data.returnCount || data.totalReturns) {
      lines.push(dsep);
      lines.push('RETOURS');
      lines.push(pad('Nb avoirs', `${retT?.count ?? data.returnCount ?? 0}`));
      if (retT?.itemCount != null) lines.push(pad('Nb articles ret.', `${retT.itemCount}`));
      if (retT?.totalHT != null) lines.push(pad('Montant HT', `-${retT.totalHT.toFixed(2)}E`));
      lines.push(pad('Montant TTC', `-${(retT?.totalTTC ?? data.totalReturns ?? 0).toFixed(2)}E`));
      if (data.netRevenue != null) lines.push(pad('CA net TTC', `${(data.netRevenue || 0).toFixed(2)}E`));
    }
    lines.push(dsep);
    lines.push('TVA');
    for (const t of (data.tvaByRate || [])) {
      lines.push(pad(`Base TVA ${pctT(t.rate)}`, `${(t.baseHT || 0).toFixed(2)}E`));
      lines.push(pad(`Montant TVA ${pctT(t.rate)}`, `${(t.tva || 0).toFixed(2)}E`));
    }
    lines.push(pad('Total TVA', `${(data.totalTVA || 0).toFixed(2)}E`));
    const sellersT = Object.keys(data.bySeller || {});
    if (sellersT.length) {
      lines.push(dsep);
      lines.push('VENTILATION HT PAR VENDEUR');
      for (const s2 of sellersT) lines.push(pad(s2, `${(data.bySeller[s2] || 0).toFixed(2)}E`));
    }
    lines.push(dsep);
    lines.push('REGLEMENTS ENTRANTS');
    const payLblT = { cash: 'Especes', card: 'CB', amex: 'AMEX', contactless: 'Sans contact', giftcard: 'Cadeau', cheque: 'Cheque', transfer: 'Virement', avoir: 'Avoir' };
    let anyPayT = false;
    for (const k of Object.keys(payLblT)) {
      const v = Number(bpT[k]) || 0;
      if (v !== 0) { lines.push(pad(payLblT[k] + (bpcT[k] ? `(x${bpcT[k]})` : ''), `${v.toFixed(2)}E`)); anyPayT = true; }
    }
    if (!anyPayT) lines.push('Aucun encaissement');
    const dscT = data.discounts;
    if (dscT && (dscT.globalTotal || dscT.lineTotal)) {
      lines.push(dsep);
      lines.push('REMISES');
      if (dscT.globalTotal) lines.push(pad(`Sur ticket (x${dscT.globalCount})`, `${dscT.globalTotal.toFixed(2)}E`));
      if (dscT.lineTotal) lines.push(pad(`Sur ligne (x${dscT.lineCount})`, `${dscT.lineTotal.toFixed(2)}E`));
    }
    const canT = data.cancellations;
    if (canT && (canT.voidedLines || canT.abandonedCarts)) {
      lines.push(dsep);
      lines.push('ANNULATIONS');
      lines.push(pad('Lignes supprimees', `${canT.voidedLines || 0}`));
      lines.push(pad('Paniers abandonnes', `${canT.abandonedCarts || 0}`));
    }
    const catsT = data.byCategory || [];
    if (catsT.length) {
      lines.push(dsep);
      lines.push('VENTES TTC PAR CATEGORIE');
      for (const c2 of catsT) lines.push(pad(`${c2.category} (x${c2.qty || 0})`, `${(c2.totalTTC || 0).toFixed(2)}E`));
    }
    if (data.cashIn || data.cashOut) {
      lines.push(dsep);
      lines.push('MOUVEMENTS DE CAISSE');
      lines.push(pad('Apports', `+${(data.cashIn || 0).toFixed(2)}E`));
      lines.push(pad('Prelevements', `-${(data.cashOut || 0).toFixed(2)}E`));
    }
    lines.push(dsep);
    lines.push('CONTROLE');
    lines.push(pad('Fond ouverture', `${(data.openingAmount || 0).toFixed(2)}E`));
    const theoT = (Number(data.openingAmount) || 0) + (Number(bpT.cash) || 0) + (Number(data.cashIn) || 0) - (Number(data.cashOut) || 0);
    lines.push(pad('Especes theoriq.', `${theoT.toFixed(2)}E`));
    if (data.actualCash != null) {
      lines.push(pad('Especes comptees', `${(Number(data.actualCash) || 0).toFixed(2)}E`));
      const d = (Number(data.actualCash) || 0) - theoT;
      lines.push(pad('Ecart', `${d >= 0 ? '+' : ''}${d.toFixed(2)}E`));
    }
  } else if (type === 'giftcard') {
    header();
    lines.push('CARTE CADEAU');
    lines.push(`Code: ${data.code || '?'}`);
    lines.push(dsep);
    lines.push(pad('Montant', `${(data.initialAmount || data.initial_amount || data.amount || 0).toFixed(2)}E`));
    if (data.customerName || data.customer_name) lines.push(`Client: ${data.customerName || data.customer_name}`);
  }

  const fullText = lines.join('\n') + '\n\n\n\n';
  await adapter.printText(fullText);
  return true;
}

// ═══════════════════════════════════════════════════════
// Generate receipt HTML (fallback for browser)
// ═══════════════════════════════════════════════════════
function _generateReceiptHTML(ticket, settings, companyInfo) {
  const s = settings || {};
  const co = companyInfo || {};
  const t = ticket || {};
  const e = escapeHtml;
  const f = (v) => (Number(v) || 0).toFixed(2);
  const isGift = !!t._giftCard;
  const client = t.customerName || t.customer_name;
  let h = '';
  if (s.receiptLogo) h += `<div class="center"><img src="${e(s.receiptLogo)}" style="max-height:40px;max-width:180px"></div>`;
  h += `<div class="center bold big">${e(s.name || co.name || 'Ma Boutique')}</div>`;
  if (s.address) h += `<div class="center">${e(s.address)}</div>`;
  if (s.postalCode || s.city) h += `<div class="center">${e(s.postalCode || '')} ${e(s.city || '')}</div>`;
  if (s.phone) h += `<div class="center">Tel: ${e(s.phone)}</div>`;
  if (s.siret) h += `<div class="center small">SIRET: ${e(s.siret)}${s.tvaIntra ? ` - TVA: ${e(s.tvaIntra)}` : ''}</div>`;
  h += '<div class="sep"></div>';
  if (isGift) h += '<div class="center bold big">TICKET CADEAU</div>';
  else if (t._duplicata) h += '<div class="center bold big">DUPLICATA</div>';
  h += `<div class="row"><span class="bold">N: ${e(t.ticketNumber || t.ticket_number)}</span><span>${new Date(t.date || t.createdAt || '').toLocaleString('fr-FR')}</span></div>`;
  if (!isGift) h += `<div>Caissier: ${e(t.userName || t.user_name || '?')}${client ? ` - Client: ${e(client)}` : ''}</div>`;
  h += '<div class="sep"></div>';
  for (const item of (t.items || [])) {
    const name = item.product?.name || item.product_name || '?';
    const isC = item.isCustom || item.is_custom;
    const color = item.variant?.color || item.variant_color || '';
    const sz = item.variant?.size || item.variant_size || '';
    const qty = item.quantity || 1;
    const ttc = Number(item.lineTTC || item.line_ttc || ((item.unit_price || 0) * qty)) || 0;
    const nom = `${e(name)}${!isC && detailVariante(color, sz) ? ` (${e(detailVariante(color, sz))})` : ''} x${qty}`;
    if (isGift) { h += `<div>${nom}</div>`; continue; }
    h += `<div class="row"><span>${nom}</span><span>${f(ttc)}EUR</span></div>`;
    if (qty > 1) h += `<div class="small">&nbsp;&nbsp;${qty} x ${f(ttc / qty)}EUR</div>`;
    const _d = lineDiscountEuro(item);
    if (_d > 0) h += `<div class="row small"><span>&nbsp;&nbsp;Remise</span><span>-${f(_d)}EUR</span></div>`;
  }
  h += '<div class="sep"></div>';
  if (isGift) {
    h += `<div class="center small">Echange possible sous ${t._returnDays || 30} jours sur presentation de ce ticket</div>`;
  } else {
    for (const promo of (t.promosApplied || [])) h += `<div class="small">* ${e(promo)}</div>`;
    const _gdH = globalDiscountTTC(t);
    if (_gdH > 0) h += `<div class="row"><span>Remise</span><span>-${f(_gdH)}EUR</span></div>`;
    h += `<div class="row"><span>Total HT</span><span>${f(t.totalHT ?? t.total_ht)}EUR</span></div>`;
    const _tva = tvaParTaux(t);
    if (_tva.length) for (const v of _tva) h += `<div class="row"><span>TVA ${libelleTaux(v.rate)}</span><span>${f(v.tva)}EUR</span></div>`;
    else h += `<div class="row"><span>TVA</span><span>${f(t.totalTVA ?? t.total_tva)}EUR</span></div>`;
    h += `<div class="row bold big"><span>TOTAL TTC</span><span>${f(t.totalTTC ?? t.total_ttc)}EUR</span></div>`;
    h += '<div class="sep"></div>';
    if ((t.payments || []).length) h += `<div class="bold">Paiement: ${t.payments.map(p => `${libellePaiementTicket(p.method)} ${f(p.amount)}EUR`).join(' + ')}</div>`;
    if (Number(t.changeGiven) > 0) h += `<div class="row"><span>Recu especes</span><span>${f(t.cashGiven)}EUR</span></div><div class="row bold"><span>Rendu</span><span>${f(t.changeGiven)}EUR</span></div>`;
    if (t.saleNote || t.sale_note) h += `<div>Note: ${e(t.saleNote || t.sale_note)}</div>`;
    h += `<div class="center small bold" style="margin-top:4px">EMPREINTE NF525</div><div class="center bold">${e(t.fingerprint || t.hash || '-')}</div>`;
  }
  h += '<div class="center bold" style="margin-top:4px">Garantie legale 2 ans</div>';
  if (t.barcode && String(t.barcode).length === 13) h += `<div class="center" style="margin-top:4px">${ean13SvgHtml(t.barcode, 160, 45)}</div>`;
  if (s.footerMsg || co.footerMsg) h += `<div class="center bold" style="margin-top:4px">${e(s.footerMsg || co.footerMsg)}</div>`;
  if (s.ticketFreeText) h += `<div class="center small" style="white-space:pre-line">${e(s.ticketFreeText)}</div>`;
  if (!isGift && client) h += `<div class="center small">Fidelite: +${pointsFidelite(t)}pts</div>`;
  h += `<div class="center small">${e(co.sw || 'Tech in Cash')} v${e(co.ver || '')} - Conforme NF525</div>`;
  return h;
}

function _generateAvoirHTML(avoir, settings, companyInfo) {
  const s = settings || {};
  const co = companyInfo || {};
  const a = donneesAvoir(avoir);
  const e = escapeHtml;
  const f = (v) => (Number(v) || 0).toFixed(2);
  let h = `<div class="center bold big">AVOIR / NOTE DE CREDIT</div><div class="center bold">${e(s.name || co.name || 'Ma Boutique')}</div>`;
  if (s.siret) h += `<div class="center small">SIRET: ${e(s.siret)}</div>`;
  h += '<div class="sep"></div>';
  h += `<div class="bold">N: ${e(a.numero)}</div>`;
  if (a.ticketOrigine) h += `<div>Ticket original: ${e(a.ticketOrigine)}</div>`;
  h += `<div>Date: ${e(a.date)}</div>`;
  if (a.caissier) h += `<div>Caissier: ${e(a.caissier)}</div>`;
  if (a.client) h += `<div>Client: ${e(a.client)}</div>`;
  h += `<div class="bold">Motif: ${e(a.motif)}</div><div class="sep"></div>`;
  for (const it of a.items) {
    h += `<div class="row"><span>${e(it.name)}${detailVariante(it.color, it.size) ? ` (${e(detailVariante(it.color, it.size))})` : ''} x${it.qty}</span><span>-${f(it.ttc)}EUR</span></div>`;
    if (it.sku || it.ean) h += `<div class="small">&nbsp;&nbsp;${it.sku ? `Ref: ${e(it.sku)}` : ''}${it.sku && it.ean ? ' - ' : ''}${it.ean ? `EAN: ${e(it.ean)}` : ''}</div>`;
  }
  h += '<div class="sep"></div>';
  h += `<div class="row bold big"><span>TOTAL AVOIR</span><span>-${f(a.total)}EUR</span></div>`;
  if (a.restant != null) h += `<div class="row bold"><span>SOLDE RESTANT</span><span>${f(a.restant)}EUR</span></div>`;
  h += `<div class="bold">Remboursement: ${e(a.modeLabel)}</div>`;
  if (!a.utilisable) h += '<div class="small">Deja rembourse - non utilisable en paiement</div>';
  h += `<div class="center small bold" style="margin-top:4px">EMPREINTE NF525</div><div class="center bold">${e(a.fingerprint)}</div>`;
  h += '<div class="center bold" style="margin-top:4px">Garantie legale 2 ans</div>';
  if (a.barcode && String(a.barcode).length === 13) h += `<div class="center" style="margin-top:4px">${ean13SvgHtml(a.barcode, 160, 45)}</div>`;
  if (s.footerMsg || co.footerMsg) h += `<div class="center bold" style="margin-top:4px">${e(s.footerMsg || co.footerMsg)}</div>`;
  if (s.ticketFreeText) h += `<div class="center small" style="white-space:pre-line">${e(s.ticketFreeText)}</div>`;
  h += `<div class="center small">${e(co.sw || 'Tech in Cash')} v${e(co.ver || '')} - Conforme NF525</div>`;
  return h;
}

// ═══════════════════════════════════════════════════════
// Dual Screen Adapter (customer display)
// ═══════════════════════════════════════════════════════
class DualScreenAdapter {
  constructor(hardwareId) {
    this.hardwareId = hardwareId;
    this._ref = null;
  }

  get isSupported() {
    if (this.hardwareId === 'sunmi' || this.hardwareId === 'imin') {
      // Dual screen only in native wrapper (Capacitor)
      return !!window.Capacitor?.Plugins?.DualScreen;
    }
    // Desktop: popup
    return this.hardwareId === 'desktop';
  }

  async show(htmlContent) {
    if (this.hardwareId === 'desktop') {
      return this._showPopup(htmlContent);
    }
    // Capacitor dual screen plugin
    if (window.Capacitor?.Plugins?.DualScreen) {
      return await window.Capacitor.Plugins.DualScreen.show({ html: htmlContent });
    }
    return false;
  }

  _showPopup(htmlContent) {
    if (this._ref && !this._ref.closed) {
      this._ref.document.body.innerHTML = htmlContent;
      return true;
    }
    this._ref = window.open('', 'TechInCashClient', 'width=800,height=600,menubar=no,toolbar=no');
    if (!this._ref) return false;
    this._ref.document.write(`<!DOCTYPE html><html><head><title>Ecran Client</title></head><body>${htmlContent}</body></html>`);
    this._ref.document.close();
    return true;
  }
}

// ═══════════════════════════════════════════════════════
// PAYMENT TERMINAL ADAPTERS
// ═══════════════════════════════════════════════════════

const PAYMENT_PROFILES = {
  auto: {
    id: 'auto',
    name: 'Auto-detection',
    description: 'Detecte automatiquement le TPE disponible (Sunmi, PAX, SumUp...)',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: false,
  },
  manual: {
    id: 'manual',
    name: 'Manuel (TPE independant)',
    description: 'Le caissier encaisse sur le TPE separement',
    methods: ['card', 'amex', 'cash', 'cheque'],
    requiresConfig: false,
  },
  concert: {
    id: 'concert',
    name: 'Protocole Concert (Ingenico / Verifone)',
    description: 'Connexion directe au pinpad via TCP/IP ou serie',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: true,
    configFields: [
      { key: 'tpeHost', label: 'Adresse IP du TPE', placeholder: '192.168.1.100', type: 'text' },
      { key: 'tpePort', label: 'Port', placeholder: '8888', type: 'number' },
      { key: 'tpeProtocol', label: 'Protocole', type: 'select', options: [
        { value: 'concert_v3', label: 'Caisse-AP V3 / Concert V3 (TCP/IP — recommande)' },
        { value: 'concert_v2', label: 'Concert V2 (ancien, serie/USB)' },
        { value: 'nexo', label: 'NEXO (nouveau standard)' },
      ]},
      { key: 'tpeDeviceId', label: 'ID terminal', placeholder: '01', type: 'text' },
    ],
  },
  sumup: {
    id: 'sumup',
    name: 'SumUp',
    description: 'Terminal SumUp Air / Solo via API ou app',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: true,
    configFields: [
      { key: 'sumupAffiliateKey', label: 'Cle API SumUp', placeholder: 'sup_sk_...', type: 'text' },
      { key: 'sumupMerchantCode', label: 'Code marchand', placeholder: 'MXXXXXXX', type: 'text' },
    ],
  },
  stripe: {
    id: 'stripe',
    name: 'Stripe Terminal',
    description: 'Lecteur Stripe (BBPOS, Verifone P400)',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: true,
    configFields: [
      { key: 'stripeLocationId', label: 'Location ID', placeholder: 'tml_...', type: 'text' },
      { key: 'stripePublishableKey', label: 'Cle publique Stripe', placeholder: 'pk_live_...', type: 'text' },
    ],
  },
  zettle: {
    id: 'zettle',
    name: 'Zettle by PayPal (iZettle)',
    description: 'Terminal Zettle Reader via app',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: true,
    configFields: [
      { key: 'zettleClientId', label: 'Client ID', type: 'text' },
    ],
  },
  worldline: {
    id: 'worldline',
    name: 'Worldline (ex-Ingenico Group)',
    description: 'TPE Worldline VALINA, YOMANI, LANE',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: true,
    configFields: [
      { key: 'wlHost', label: 'Adresse IP', placeholder: '192.168.1.100', type: 'text' },
      { key: 'wlPort', label: 'Port', placeholder: '20000', type: 'number' },
      { key: 'wlMerchantId', label: 'ID commerçant', type: 'text' },
    ],
  },
  pax_pay: {
    id: 'pax_pay',
    name: 'PAX Payment (integre)',
    description: 'Paiement integre sur terminal PAX',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: false,
  },
  sunmi_pay: {
    id: 'sunmi_pay',
    name: 'Sunmi Pay (integre)',
    description: 'Module paiement integre Sunmi P-series',
    methods: ['card', 'amex', 'contactless'],
    requiresConfig: false,
  },
};

// ═══════════════════════════════════════════════════════
// UNIFIED PAYMENT TERMINAL — Native Capacitor Plugin Bridge
// All payment adapters now route through PaymentTerminal plugin
// which auto-detects hardware and uses the correct Intent/SDK
// ═══════════════════════════════════════════════════════

/** Get the native PaymentTerminal plugin (if available) */
function _getPayBridge() {
  return window.Capacitor?.Plugins?.PaymentTerminal || null;
}

/** Shared manual fallback — dispatches UI event for cashier confirmation */
// raison : 'injoignable' (la caisse n'a pas pu joindre le TPE : rien n'a ete envoye), 'erreur'
// (la liaison a coupe pendant le paiement : regarder le TPE), 'non_configure', ou vide (TPE independant).
function _manualPayment(amount, type = 'Encaissement', provider = '', raison = '') {
  const rembourse = type === 'Remboursement';
  const msg = raison === 'injoignable'
    ? `La caisse n'arrive pas à joindre le TPE (wifi coupé ou TPE en veille). Rien n'a été envoyé au TPE. Saisissez ${amount.toFixed(2)} € directement sur le TPE, puis confirmez ici quand il ${rembourse ? 'a remboursé' : 'a accepté la carte'}.`
    : raison === 'erreur'
      ? `La liaison avec le TPE a coupé pendant ${rembourse ? 'le remboursement' : 'le paiement'}. Regardez l'écran et le ticket du TPE : s'il affiche « accepté », confirmez. Sinon, annulez puis réessayez.`
      : provider
        ? `${type}: ${amount.toFixed(2)} EUR sur ${provider} — confirmez une fois effectue`
        : `${type}: ${amount.toFixed(2)} EUR sur le TPE — confirmez une fois effectue`;
  return new Promise((resolve) => {
    // Safety timeout: if no UI responds within 3 minutes, cancel the payment
    const timeout = setTimeout(() => {
      resolve({ success: false, status: 'cancelled', error: 'Timeout — aucune confirmation recue' });
    }, 180000);
    const wrappedResolve = (result) => { clearTimeout(timeout); resolve(result); };
    window.dispatchEvent(new CustomEvent('caissepro:payment-manual', {
      detail: { amount, type, message: msg, provider, raison, resolve: wrappedResolve }
    }));
  });
}

// ── Native Payment Adapter (Sunmi, PAX, NEXGO — auto-detected) ──
class NativePaymentAdapter {
  constructor(config = {}) {
    this.config = config;
    this.connected = false;
    this._bridge = null;
    this._hwInfo = null;
  }

  async connect() {
    this._bridge = _getPayBridge();
    if (!this._bridge) {
      console.warn('[Payment] PaymentTerminal plugin not available');
      return false;
    }
    try {
      this._hwInfo = await this._bridge.detectHardware();
      console.log('[Payment] Hardware detected:', this._hwInfo);
      this.connected = this._hwInfo.hasBuiltInPayment || false;
      return this.connected;
    } catch (e) {
      console.warn('[Payment] Detection failed:', e);
      return false;
    }
  }

  async charge(amount, options = {}) {
    if (!this._bridge) return _manualPayment(amount, 'Encaissement');
    try {
      const result = await this._bridge.sale({
        amount: Math.round(amount * 100),
        currency: options.currency || 'EUR',
        reference: options.reference || `CP-${Date.now()}`,
        provider: this.config.provider || 'auto',
      });
      // If native plugin says manual fallback needed
      if (result.requiresManual) return _manualPayment(amount, 'Encaissement', result.message);
      return result;
    } catch (e) {
      console.error('[Payment] Native charge failed:', e);
      return _manualPayment(amount, 'Encaissement');
    }
  }

  async refund(amount, options = {}) {
    if (!this._bridge) return _manualPayment(amount, 'Remboursement');
    try {
      const result = await this._bridge.refund({
        amount: Math.round(amount * 100),
        currency: options.currency || 'EUR',
        reference: options.reference || '',
        provider: this.config.provider || 'auto',
      });
      if (result.requiresManual) return _manualPayment(amount, 'Remboursement', result.message);
      return result;
    } catch (e) {
      return _manualPayment(amount, 'Remboursement');
    }
  }

  disconnect() { this.connected = false; }
}

// ── SumUp Payment Adapter (via native Intent) ──
class SumUpPaymentAdapter {
  constructor(config = {}) { this.config = config; this.connected = false; }

  async connect() {
    const bridge = _getPayBridge();
    if (bridge) {
      const hw = await bridge.detectHardware();
      this.connected = hw.hasSumUp || false;
      return this.connected;
    }
    // Browser: mark as connected for manual mode
    this.connected = true;
    return true;
  }

  async charge(amount, options = {}) {
    const bridge = _getPayBridge();
    if (bridge) {
      try {
        const result = await bridge.sale({
          amount: Math.round(amount * 100),
          currency: options.currency || 'EUR',
          reference: options.reference || `CP-${Date.now()}`,
          provider: 'sumup',
        });
        if (result.requiresManual) return _manualPayment(amount, 'Encaissement', 'SumUp');
        return result;
      } catch (e) { return _manualPayment(amount, 'Encaissement', 'SumUp'); }
    }
    return _manualPayment(amount, 'Encaissement', 'SumUp');
  }

  async refund(amount, options = {}) {
    return { success: false, error: 'Remboursement SumUp: utilisez le dashboard SumUp' };
  }

  disconnect() { this.connected = false; }
}

// ── Stripe Terminal Adapter (JS SDK for browser, native for Android) ──
class StripePaymentAdapter {
  constructor(config = {}) {
    this.config = config;
    this.connected = false;
    this._terminal = null;
  }

  async connect() {
    // Stripe Terminal JS SDK (works in both browser and Capacitor WebView)
    if (!window.StripeTerminal && this.config.stripePublishableKey) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://js.stripe.com/terminal/v1/';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Impossible de charger Stripe Terminal SDK'));
        document.head.appendChild(script);
      });
    }

    if (window.StripeTerminal) {
      const apiBase = import.meta.env.VITE_API_URL || 'https://api.techincash.app';
      this._terminal = window.StripeTerminal.create({
        onFetchConnectionToken: async () => {
          const resp = await fetch(`${apiBase}/api/stripe/terminal/connection-token`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }
          });
          const data = await resp.json();
          return data.secret;
        },
        onUnexpectedReaderDisconnect: () => { this.connected = false; },
      });

      const result = await this._terminal.discoverReaders({
        simulated: false, location: this.config.stripeLocationId,
      });

      if (result.discoveredReaders?.length > 0) {
        await this._terminal.connectReader(result.discoveredReaders[0]);
        this.connected = true;
        return true;
      }
    }
    return false;
  }

  async charge(amount, options = {}) {
    if (!this._terminal || !this.connected) return _manualPayment(amount, 'Encaissement', 'Stripe Terminal');
    try {
      const apiBase = import.meta.env.VITE_API_URL || 'https://api.techincash.app';
      const resp = await fetch(`${apiBase}/api/stripe/terminal/create-payment-intent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: Math.round(amount * 100), currency: options.currency || 'eur', description: options.reference || 'Tech in Cash' }),
      });
      const { clientSecret } = await resp.json();
      const result = await this._terminal.collectPaymentMethod(clientSecret);
      if (result.error) return { success: false, error: result.error.message };
      const processResult = await this._terminal.processPayment(result.paymentIntent);
      if (processResult.error) return { success: false, error: processResult.error.message };
      return { success: true, status: 'approved', authCode: processResult.paymentIntent.id, transactionId: processResult.paymentIntent.id };
    } catch (e) { return { success: false, error: e.message }; }
  }

  async refund(amount, options = {}) {
    try {
      const apiBase = import.meta.env.VITE_API_URL || 'https://api.techincash.app';
      const resp = await fetch(`${apiBase}/api/stripe/terminal/refund`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: Math.round(amount * 100), paymentIntentId: options.originalTransactionId }),
      });
      const data = await resp.json();
      return { success: data.success, status: data.success ? 'refunded' : 'error', error: data.error };
    } catch (e) { return { success: false, error: e.message }; }
  }

  disconnect() { if (this._terminal) this._terminal.disconnectReader(); this.connected = false; }
}

// ── Zettle Adapter (via native Intent) ──
class ZettlePaymentAdapter {
  constructor(config = {}) { this.config = config; this.connected = false; }

  async connect() {
    const bridge = _getPayBridge();
    if (bridge) {
      const hw = await bridge.detectHardware();
      this.connected = hw.hasZettle || false;
      return this.connected;
    }
    return false;
  }

  async charge(amount, options = {}) {
    const bridge = _getPayBridge();
    if (bridge) {
      try {
        const result = await bridge.sale({
          amount: Math.round(amount * 100), currency: 'EUR',
          reference: options.reference || `CP-${Date.now()}`, provider: 'zettle',
        });
        if (result.requiresManual) return _manualPayment(amount, 'Encaissement', 'Zettle');
        return result;
      } catch (e) { return _manualPayment(amount, 'Encaissement', 'Zettle'); }
    }
    return _manualPayment(amount, 'Encaissement', 'Zettle');
  }

  async refund(amount, options = {}) {
    return { success: false, error: 'Remboursement Zettle: utilisez l\'app Zettle' };
  }

  disconnect() { this.connected = false; }
}

// ── Worldline Adapter (NEXO REST or manual) ──
class WorldlinePaymentAdapter {
  constructor(config = {}) { this.config = config; this.connected = false; }

  async connect() {
    if (this.config.wlHost) { this.connected = true; return true; }
    return false;
  }

  async charge(amount, options = {}) {
    if (this.config.wlHost) {
      try {
        const resp = await fetch(`http://${this.config.wlHost}:${this.config.wlPort || 20000}/api/payment`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'PURCHASE', amount: Math.round(amount * 100), currency: 'EUR', merchantId: this.config.wlMerchantId }),
        });
        const data = await resp.json();
        return { success: data.approved, status: data.approved ? 'approved' : 'declined', authCode: data.authCode, error: data.error };
      } catch (e) { return _manualPayment(amount, 'Encaissement', 'Worldline'); }
    }
    return _manualPayment(amount, 'Encaissement', 'Worldline');
  }

  async refund(amount, options = {}) { return _manualPayment(amount, 'Remboursement', 'Worldline'); }
  disconnect() { this.connected = false; }
}

// ── Concert Protocol (French standard POS ↔ pinpad via TCP/IP) ──
// Works with: Ingenico (Desk/5000, Move/5000, Lane/7000),
//             Verifone (V240m, P400), Worldline (VALINA, YOMANI)
class ConcertPaymentAdapter {
  constructor(config = {}) {
    this.config = config;
    this.connected = false;
    this._bridge = null;
  }

  _getBridge() {
    if (!this._bridge) this._bridge = window.Capacitor?.Plugins?.ConcertProtocol || null;
    return this._bridge;
  }

  async connect() {
    const bridge = this._getBridge();
    if (!bridge) {
      console.warn('[Concert] ConcertProtocol plugin not available');
      this.connected = false;
      return false;
    }
    const host = this.config.tpeHost;
    const port = parseInt(this.config.tpePort) || 8888;
    if (!host) {
      console.warn('[Concert] No TPE host configured');
      this.connected = false;
      return false;
    }
    try {
      const result = await bridge.ping({ host, port });
      this.connected = result.success === true;
      console.log('[Concert] Ping:', result.success ? 'OK' : result.error);
      return this.connected;
    } catch (e) {
      console.warn('[Concert] Ping failed:', e.message || e);
      this.connected = false;
      return false;
    }
  }

  // Le TPE repond-il ? Plusieurs essais espaces : un TPE en wifi qui sort de veille ou dont le
  // wifi vient de decrocher met quelques secondes a revenir (MCS 02/12/2026 : « le TPE se
  // deconnecte souvent »). Un ping n'envoie AUCUN montant : on peut le repeter sans risque.
  async joindre(essais = 3, pause = 1500) {
    const bridge = this._getBridge();
    const host = this.config.tpeHost;
    const port = parseInt(this.config.tpePort) || 8888;
    if (!bridge || !host) return false;
    for (let i = 0; i < essais; i++) {
      try {
        const r = await bridge.ping({ host, port });
        if (r && r.success === true) { this.connected = true; return true; }
      } catch (e) { /* essai suivant */ }
      if (i < essais - 1) await new Promise(res => setTimeout(res, pause));
    }
    this.connected = false;
    return false;
  }

  async charge(amount, options = {}) {
    const bridge = this._getBridge();
    const host = this.config.tpeHost;
    const port = parseInt(this.config.tpePort) || 8888;

    if (!bridge || !host) {
      return _manualPayment(amount, 'Encaissement', 'TPE Concert (non configure)', 'non_configure');
    }

    // TPE injoignable apres plusieurs essais : rien n'a ete envoye au TPE -> saisie manuelle claire
    if (!(await this.joindre())) {
      return _manualPayment(amount, 'Encaissement', 'TPE Concert', 'injoignable');
    }

    try {
      const protocol = this.config.protocol === 'concert_v2' ? 'v2' : 'v3';
      console.log(`[Concert] Sale ${amount} EUR to ${host}:${port} (protocol ${protocol})`);
      const result = await bridge.sale({
        host,
        port,
        amount: Math.round(amount * 100),
        currency: options.currency || 'EUR',
        reference: options.reference || `CP-${Date.now()}`,
        protocol,
      });
      console.log('[Concert] Sale result:', JSON.stringify(result));

      if (result.success) {
        return {
          success: true,
          status: 'approved',
          authCode: result.authCode || '',
          transactionId: result.rawResponse || '',
          cardType: result.paymentLabel || 'CB',
          maskedPan: result.maskedPan || '',
          contactless: result.contactless || false,
        };
      } else {
        return {
          success: false,
          status: result.status || 'declined',
          error: result.error || result.errorLabel || 'Transaction refusee',
          errorCode: result.errorCode || '',
        };
      }
    } catch (e) {
      console.error('[Concert] Sale error:', e.message || e);
      return _manualPayment(amount, 'Encaissement', 'TPE Concert', 'erreur');
    }
  }

  async refund(amount, options = {}) {
    const bridge = this._getBridge();
    const host = this.config.tpeHost;
    const port = parseInt(this.config.tpePort) || 8888;

    if (!bridge || !host) {
      return _manualPayment(amount, 'Remboursement', 'TPE Concert');
    }
    if (!(await this.joindre())) {
      return _manualPayment(amount, 'Remboursement', 'TPE Concert', 'injoignable');
    }

    try {
      const protocol = this.config.protocol === 'concert_v2' ? 'v2' : 'v3';
      const result = await bridge.refund({
        host,
        port,
        amount: Math.round(amount * 100),
        currency: options.currency || 'EUR',
        protocol,
      });

      if (result.success) {
        return { success: true, status: 'refunded', authCode: result.authCode || '' };
      } else {
        return { success: false, status: result.status || 'error', error: result.error || result.errorLabel || 'Remboursement refuse' };
      }
    } catch (e) {
      return _manualPayment(amount, 'Remboursement', 'TPE Concert', 'erreur');
    }
  }

  // Diagnostic: test TCP connection to TPE
  async testConnection() {
    const bridge = this._getBridge();
    if (!bridge) return { success: false, error: 'Plugin ConcertProtocol non disponible' };
    const host = this.config.tpeHost;
    const port = parseInt(this.config.tpePort) || 8888;
    if (!host) return { success: false, error: 'Adresse IP du TPE non configuree' };
    try {
      return await bridge.ping({ host, port });
    } catch (e) {
      return { success: false, error: e.message || 'Erreur connexion' };
    }
  }

  disconnect() { this.connected = false; }
}

// ── PAX Payment (via native Intent) ──
class PAXPaymentAdapter {
  constructor(config = {}) { this.config = config; this.connected = false; }

  async connect() {
    const bridge = _getPayBridge();
    if (bridge) {
      const hw = await bridge.detectHardware();
      if (hw.type === 'pax' && hw.hasBuiltInPayment) { this.connected = true; return true; }
    }
    return false;
  }

  async charge(amount, options = {}) {
    const bridge = _getPayBridge();
    if (bridge) {
      try {
        const result = await bridge.sale({
          amount: Math.round(amount * 100), currency: options.currency || 'EUR',
          reference: options.reference || `CP-${Date.now()}`, provider: 'pax',
        });
        if (result.requiresManual) return _manualPayment(amount, 'Encaissement', 'PAX');
        return result;
      } catch (e) { return _manualPayment(amount, 'Encaissement', 'PAX'); }
    }
    return _manualPayment(amount, 'Encaissement', 'PAX');
  }

  async refund(amount, options = {}) {
    const bridge = _getPayBridge();
    if (bridge) {
      try {
        const result = await bridge.refund({
          amount: Math.round(amount * 100), reference: options.reference || '', provider: 'pax',
        });
        if (result.requiresManual) return _manualPayment(amount, 'Remboursement', 'PAX');
        return result;
      } catch (e) { return _manualPayment(amount, 'Remboursement', 'PAX'); }
    }
    return _manualPayment(amount, 'Remboursement', 'PAX');
  }

  disconnect() { this.connected = false; }
}

// ── Sunmi Payment (via native Intent) ──
class SunmiPaymentAdapter {
  constructor(config = {}) { this.config = config; this.connected = false; }

  async connect() {
    const bridge = _getPayBridge();
    if (bridge) {
      const hw = await bridge.detectHardware();
      if (hw.type === 'sunmi' && hw.hasBuiltInPayment) { this.connected = true; return true; }
    }
    return false;
  }

  async charge(amount, options = {}) {
    const bridge = _getPayBridge();
    if (bridge) {
      try {
        const result = await bridge.sale({
          amount: Math.round(amount * 100), currency: options.currency || 'EUR',
          reference: options.reference || `CP-${Date.now()}`, provider: 'sunmi',
        });
        if (result.requiresManual) return _manualPayment(amount, 'Encaissement', 'Sunmi TPE');
        return result;
      } catch (e) { return _manualPayment(amount, 'Encaissement', 'Sunmi TPE'); }
    }
    return _manualPayment(amount, 'Encaissement', 'Sunmi TPE');
  }

  async refund(amount, options = {}) {
    const bridge = _getPayBridge();
    if (bridge) {
      try {
        const result = await bridge.refund({
          amount: Math.round(amount * 100), reference: options.reference || '', provider: 'sunmi',
        });
        if (result.requiresManual) return _manualPayment(amount, 'Remboursement', 'Sunmi TPE');
        return result;
      } catch (e) { return _manualPayment(amount, 'Remboursement', 'Sunmi TPE'); }
    }
    return _manualPayment(amount, 'Remboursement', 'Sunmi TPE');
  }

  disconnect() { this.connected = false; }
}

// ── Manual Payment (universal fallback) ──
class ManualPaymentAdapter {
  constructor() { this.connected = true; }
  async connect() { this.connected = true; return true; }
  async charge(amount, options = {}) { return _manualPayment(amount, 'Encaissement'); }
  async refund(amount, options = {}) { return _manualPayment(amount, 'Remboursement'); }
  disconnect() {}
}

// ═══════════════════════════════════════════════════════
// CASH DRAWER ADAPTERS
// ═══════════════════════════════════════════════════════

class CashDrawerAdapter {
  constructor(hardwareId) { this.hardwareId = hardwareId; }

  async open() {
    // Sunmi: ESC/POS command via printer
    if (this.hardwareId === 'sunmi' && window.Capacitor?.Plugins?.SunmiPrinter) {
      try { await window.Capacitor.Plugins.SunmiPrinter.openDrawer(); return true; } catch (e) {}
    }
    // iMin
    if (this.hardwareId === 'imin' && window.iminPrinter?.openDrawer) {
      try { await window.iminPrinter.openDrawer(); return true; } catch (e) {}
    }
    // Generic: send ESC/POS open drawer command via connected printer
    if (window.__escposPrinter?.connected) {
      try { await window.__escposPrinter.openDrawer(); return true; } catch (e) {}
    }
    console.warn('[CashDrawer] No drawer available for', this.hardwareId);
    return false;
  }
}

// ═══════════════════════════════════════════════════════
// BARCODE SCANNER ADAPTER
// ═══════════════════════════════════════════════════════

class BarcodeScannerAdapter {
  constructor(hardwareId) {
    this.hardwareId = hardwareId;
    this._listeners = new Set();
    this._buffer = '';
    this._lastKeyTime = 0;
    this._keyHandler = this._onKeyPress.bind(this);
  }

  onScan(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _emit(barcode) { this._listeners.forEach(fn => fn(barcode)); }
  // Code lu par une autre source (appareil photo du telephone : CameraScanner.jsx) -> meme circuit
  emitScan(barcode) { const c = String(barcode || '').trim(); if (c) this._emit(c); }

  // Start listening for scans (keyboard wedge mode — works with all USB/BT scanners)
  start() {
    document.addEventListener('keydown', this._keyHandler);
    // Also listen for Capacitor barcode plugin
    if (window.Capacitor?.Plugins?.BarcodeScanner) {
      window.Capacitor.Plugins.BarcodeScanner.addListener('barcodeScanned', (result) => {
        this._emit(result.barcode || result.value);
      });
    }
  }

  stop() {
    document.removeEventListener('keydown', this._keyHandler);
  }

  _onKeyPress(e) {
    const now = Date.now();
    // Scanners type very fast (< 50ms between keys). Humans type slower.
    if (now - this._lastKeyTime > 100) this._buffer = '';
    this._lastKeyTime = now;

    if (e.key === 'Enter' && this._buffer.length >= 8) {
      // Likely a barcode scan
      const barcode = this._buffer.trim();
      this._buffer = '';
      // Don't emit if an input is focused (user is typing)
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        // Let the input handle it
        return;
      }
      e.preventDefault();
      this._emit(barcode);
    } else if (e.key.length === 1) {
      this._buffer += e.key;
    }
  }
}

// ═══════════════════════════════════════════════════════
// Main Hardware Manager
// ═══════════════════════════════════════════════════════
class HardwareManager {
  constructor() {
    this._hardwareId = null;
    this._printer = null;
    this._payment = null;
    this._paymentId = null;
    this._paymentConfig = {};
    this._dualScreen = null;
    this._cashDrawer = null;
    this._scanner = null;
    this._listeners = new Set();
  }

  get profiles() { return HARDWARE_PROFILES; }
  get paymentProfiles() { return PAYMENT_PROFILES; }
  get currentId() { return this._hardwareId; }
  get currentProfile() { return HARDWARE_PROFILES[this._hardwareId]; }
  get printer() { return this._printer; }
  get payment() { return this._payment; }
  get paymentId() { return this._paymentId; }
  get paymentConfig() { return this._paymentConfig; }
  get dualScreen() { return this._dualScreen; }
  get cashDrawer() { return this._cashDrawer; }
  get scanner() { return this._scanner; }

  on(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }

  // ── Surveillance du TPE en IP (Concert) : un ping par minute, hors paiement en cours ──
  // Garde le wifi du TPE actif, et previent le caissier AVANT l'encaissement si le TPE ne repond
  // plus. Les coupures du jour sont gardees en memoire (diagnostic Parametres > Terminal paiement).
  get tpeEtat() { return this._tpeEtat || { suivi: false, joignable: null, depuis: null, coupures: [] }; }
  _majTpeEtat(joignable) {
    const avant = this.tpeEtat;
    const maintenant = Date.now();
    const coupures = avant.coupures.filter(c => maintenant - c.debut < 24 * 3600 * 1000);
    if (avant.joignable !== false && joignable === false) coupures.push({ debut: maintenant, fin: null });
    if (avant.joignable === false && joignable === true && coupures.length && !coupures[coupures.length - 1].fin) coupures[coupures.length - 1].fin = maintenant;
    const change = avant.joignable !== joignable;
    this._tpeEtat = { suivi: true, joignable, depuis: change ? maintenant : avant.depuis, dernierTest: maintenant, coupures };
    this._emit('tpe-etat', this._tpeEtat);
  }
  async verifierTpe() {
    if (this._paymentId !== 'concert' || !this._payment?.joindre || !this._paymentConfig?.tpeHost || !this._payment._getBridge?.()) {
      if (this._tpeEtat?.suivi) { this._tpeEtat = null; this._emit('tpe-etat', this.tpeEtat); }
      return null;
    }
    if (this._paiementEnCours) return this.tpeEtat.joignable;
    const ok = await this._payment.joindre(2, 1500);
    if (!this._paiementEnCours) this._majTpeEtat(ok);
    return ok;
  }
  demarrerSurveillanceTpe(intervalle = 60000) {
    if (this._minuterieTpe) clearInterval(this._minuterieTpe);
    this._minuterieTpe = setInterval(() => { this.verifierTpe().catch(() => {}); }, intervalle);
    setTimeout(() => { this.verifierTpe().catch(() => {}); }, 3000);
  }
  _emit(event, data) { this._listeners.forEach(fn => fn(event, data)); }

  // Initialize with auto-detect or saved preference
  init() {
    const saved = localStorage.getItem('caissepro_hardware');
    this._hardwareId = saved || detectHardware();

    // Load payment config
    const savedPayment = localStorage.getItem('caissepro_payment_type');
    const savedPaymentConfig = localStorage.getItem('caissepro_payment_config');
    // Default to 'manual' — safest for standalone TPE (Ingenico Desk, etc.)
    // User can switch to 'auto', 'concert', 'sumup' etc. in settings
    this._paymentId = savedPayment || 'manual';
    try { this._paymentConfig = savedPaymentConfig ? JSON.parse(savedPaymentConfig) : {}; } catch (e) { this._paymentConfig = {}; }

    this._initAdapters();
    console.log(`[HAL] Hardware: ${this._hardwareId} (${this.currentProfile?.name}), Payment: ${this._paymentId}`);

    // Auto-connect printer and payment terminal in background
    setTimeout(async () => {
      try {
        const printerOk = await this.connectPrinter();
        console.log('[HAL] Printer auto-connect:', printerOk ? 'OK' : 'failed');
      } catch (e) { console.warn('[HAL] Printer auto-connect error:', e.message); }
      try {
        const payOk = await this.connectPayment();
        console.log('[HAL] Payment auto-connect:', payOk ? 'OK' : 'skipped');
      } catch (e) { console.warn('[HAL] Payment auto-connect error:', e.message); }
    }, 2000); // Wait 2s for Capacitor plugins to be ready

    return this._hardwareId;
  }

  // Switch hardware manually
  setHardware(id) {
    if (!HARDWARE_PROFILES[id]) throw new Error(`Hardware inconnu: ${id}`);
    this._hardwareId = id;
    localStorage.setItem('caissepro_hardware', id);
    this._initAdapters();
    this._emit('hardware-changed', { id, profile: this.currentProfile });
  }

  // Switch payment terminal
  setPayment(id, config = {}) {
    if (!PAYMENT_PROFILES[id]) throw new Error(`Payment inconnu: ${id}`);
    this._paymentId = id;
    this._paymentConfig = config;
    localStorage.setItem('caissepro_payment_type', id);
    localStorage.setItem('caissepro_payment_config', JSON.stringify(config));
    this._initPaymentAdapter();
    this._tpeEtat = null;
    this._emit('payment-changed', { id, profile: PAYMENT_PROFILES[id] });
    this.verifierTpe().catch(() => {});
  }

  updatePaymentConfig(config) {
    this._paymentConfig = { ...this._paymentConfig, ...config };
    localStorage.setItem('caissepro_payment_config', JSON.stringify(this._paymentConfig));
    this._initPaymentAdapter();   // verification du TPE au clic sur « Sauvegarder » (pas a chaque touche)
  }

  _initAdapters() {
    // Printer
    switch (this._hardwareId) {
      case 'sunmi': this._printer = new SunmiPrinterAdapter(); break;
      case 'pax': this._printer = new PAXPrinterAdapter(); break;
      case 'imin': this._printer = new iMinPrinterAdapter(); break;
      default: this._printer = new BrowserPrintAdapter();
    }
    this._dualScreen = new DualScreenAdapter(this._hardwareId);
    this._cashDrawer = new CashDrawerAdapter(this._hardwareId);
    this._scanner = new BarcodeScannerAdapter(this._hardwareId);
    this._initPaymentAdapter();
  }

  _initPaymentAdapter() {
    switch (this._paymentId) {
      case 'auto': this._payment = new NativePaymentAdapter(this._paymentConfig); break;
      case 'concert': this._payment = new ConcertPaymentAdapter(this._paymentConfig); break;
      case 'sumup': this._payment = new SumUpPaymentAdapter(this._paymentConfig); break;
      case 'stripe': this._payment = new StripePaymentAdapter(this._paymentConfig); break;
      case 'zettle': this._payment = new ZettlePaymentAdapter(this._paymentConfig); break;
      case 'worldline': this._payment = new WorldlinePaymentAdapter(this._paymentConfig); break;
      case 'pax_pay': this._payment = new PAXPaymentAdapter(this._paymentConfig); break;
      case 'sunmi_pay': this._payment = new SunmiPaymentAdapter(this._paymentConfig); break;
      default: this._payment = new ManualPaymentAdapter();
    }
  }

  // Auto-connect printer
  async connectPrinter() {
    if (!this._printer) return false;
    const ok = await this._printer.connect();
    this._emit('printer-status', { connected: ok });
    return ok;
  }

  // Connect payment terminal
  async connectPayment() {
    if (!this._payment) return false;
    const ok = await this._payment.connect();
    this._emit('payment-status', { connected: ok });
    return ok;
  }

  // Charge via payment terminal (auto-connect if needed)
  async charge(amount, options = {}) {
    if (!this._payment) return { success: false, error: 'Aucun terminal configure' };
    if (!this._payment.connected && !this._payment.joindre) {
      try { await this._payment.connect(); } catch (e) { console.warn('[HAL] Payment connect on charge:', e); }
    }
    this._paiementEnCours = true;
    try {
      const r = await this._payment.charge(amount, options);
      if (this._paymentId === 'concert' && this._paymentConfig?.tpeHost) this._majTpeEtat(this._payment.connected === true);
      return r;
    } finally { this._paiementEnCours = false; }
  }

  // Refund via payment terminal
  async refund(amount, options = {}) {
    if (!this._payment) return { success: false, error: 'Aucun terminal configure' };
    return await this._payment.refund(amount, options);
  }

  // Open cash drawer
  async openDrawer() {
    if (!this._cashDrawer) return false;
    return await this._cashDrawer.open();
  }
}

// Singleton
const hardwareManager = new HardwareManager();

export default hardwareManager;
export {
  HardwareManager,
  HARDWARE_PROFILES,
  PAYMENT_PROFILES,
  detectHardware,
  SunmiPrinterAdapter,
  PAXPrinterAdapter,
  iMinPrinterAdapter,
  BrowserPrintAdapter,
  DualScreenAdapter,
  CashDrawerAdapter,
  BarcodeScannerAdapter,
  ConcertPaymentAdapter,
  SumUpPaymentAdapter,
  StripePaymentAdapter,
  ZettlePaymentAdapter,
  WorldlinePaymentAdapter,
  ManualPaymentAdapter,
};
