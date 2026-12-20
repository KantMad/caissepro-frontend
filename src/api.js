// ═══════════════════════════════════════
// Tech in Cash — Service API
// ═══════════════════════════════════════

const API_URL = import.meta.env.VITE_API_URL || 'https://api.techincash.app';

// M1 fix: warn if API URL is not HTTPS in production
if (typeof window !== 'undefined' && API_URL.startsWith('http://') && window.location.hostname !== 'localhost') {
  console.warn('[SECURITY] API_URL uses HTTP — credentials will be sent unencrypted. Use HTTPS in production.');
}

let token = null;
try { token = sessionStorage.getItem('caissepro_token'); } catch(e) {}

// ══ Multi-store: current store ID sent with every request ══
let storeId = null;
try { storeId = sessionStorage.getItem('caissepro_store_id'); } catch(e) {}

export function setStoreId(id) { storeId = id; try { if(id) sessionStorage.setItem('caissepro_store_id', id); else sessionStorage.removeItem('caissepro_store_id'); } catch(e) {} }
export function getStoreId() { return storeId; }
export function clearStoreId() { storeId = null; try { sessionStorage.removeItem('caissepro_store_id'); } catch(e) {} }

export function setToken(t) { token = t; try { if(t) sessionStorage.setItem('caissepro_token', t); else sessionStorage.removeItem('caissepro_token'); } catch(e) {} }
export function getToken() { return token; }
export function clearToken() { token = null; try { sessionStorage.removeItem('caissepro_token'); sessionStorage.removeItem('caissepro_store_id'); } catch(e) {} storeId = null; }

// H1/H2 fix: 401 detection + automatic token invalidation
let onAuthExpired = null;
export function setOnAuthExpired(fn) { onAuthExpired = fn; }

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (storeId) headers['X-Store-Id'] = storeId;

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (!res.ok) {
    // H2 fix: Auto-clear token on 401 (session expired)
    // Connexion refusee (code faux) : ce n'est pas une session expiree
    if (res.status === 401 && path === '/api/auth/login') {
      const err = await res.json().catch(() => ({}));
      throw Object.assign(new Error(err.error || 'Identifiants incorrects'), { status: 401 });
    }
    if (res.status === 401) {
      clearToken();
      if (onAuthExpired) onAuthExpired();
      throw Object.assign(new Error(`Session expirée — reconnectez-vous`), { status: 401 });
    }
    // 403 = permission denied, not session expired — don't clear token
    const err = await res.json().catch(() => ({ error: res.statusText }));
    if (res.status === 403) throw Object.assign(new Error(err.error || `Permission refusée`), { status: 403 });
    // Le corps de la reponse reste accessible (ex. complementPossible sur une cloture refusee)
    throw Object.assign(new Error(err.error || `Erreur ${res.status}`), { status: res.status, data: err });
  }

  // Handle file downloads (FEC, etc.)
  const ct = res.headers.get('content-type');
  if (ct && ct.includes('text/plain')) {
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // M8 fix: safe filename extraction
    const disposition = res.headers.get('content-disposition') || '';
    const filenameMatch = disposition.match(/filename[^;=\n]*=["']?([^"';\n]*)["']?/);
    const filename = filenameMatch ? filenameMatch[1].replace(/[^\w.\-]/g, '_') : 'export.txt';
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  }
  // Document a afficher (facture A4) : texte HTML brut
  if (ct && ct.includes('text/html')) return res.text();

  return res.json();
}

// ══ Auth ══
export const auth = {
  // 8 s maximum : un wifi sans internet laissait l'ecran de connexion bloque ; l'abandon (AbortError,
  // sans status) declenche la connexion hors-ligne.
  login: (name, password) => api('/api/auth/login', { method: 'POST', body: JSON.stringify({ name, password }),
    ...(typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(8000) } : {}) }),
  me: () => api('/api/auth/me'),
  profiles: () => api('/api/auth/profiles'),
  users: () => api('/api/auth/users'),
  vendeurs: () => api('/api/auth/vendeurs'),
  createUser: (data) => api('/api/auth/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id, data) => api(`/api/auth/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteUser: (id) => api(`/api/auth/users/${id}`, { method: 'DELETE' }),
  clock: (type) => api('/api/auth/clock', { method: 'POST', body: JSON.stringify({ type }) }),
};

// ══ Products ══
export const products = {
  list: (params) => api('/api/products?' + new URLSearchParams(params || {})),
  get: (id) => api(`/api/products/${id}`),
  create: (data) => api('/api/products', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => api(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (id) => api(`/api/products/${id}`, { method: 'DELETE' }),
  // Produits retires du catalogue (suppression logique) et remise au catalogue
  supprimes: () => api('/api/products/supprimes'),
  reactiver: (id) => api(`/api/products/${id}/reactiver`, { method: 'POST' }),
  duplicate: (id) => api(`/api/products/${id}/duplicate`, { method: 'POST' }),
  addVariant: (id, data) => api(`/api/products/${id}/variants`, { method: 'POST', body: JSON.stringify(data) }),
  removeVariant: (id, variantId) => api(`/api/products/${id}/variants/${variantId}`, { method: 'DELETE' }),
  // Codes-barres internes (prefixe 210) pour les declinaisons qui n'en ont pas
  generateEans: (id) => api(`/api/products/${id}/generate-eans`, { method: 'POST' }),
  reorderVariants: (id, variantIds) => api(`/api/products/${id}/reorder-variants`, { method: 'PUT', body: JSON.stringify({ variantIds }) }),
  findByEAN: (ean) => api(`/api/products/find/ean/${ean}`),
  categories: () => api('/api/products/categories/list'),
  exportCSV: () => `${API_URL}/api/products/export/csv?token=${token}&store=${storeId || ''}`,
};

// ══ Sales ══
export const sales = {
  checkout: (data) => api('/api/sales/checkout', { method: 'POST', body: JSON.stringify(data) }),
  list: (params) => api('/api/sales?' + new URLSearchParams(params || {})),
  get: (id) => api(`/api/sales/${id}`),
  void: (saleId, reason) => api('/api/sales/void', { method: 'POST', body: JSON.stringify({ saleId, reason }) }),
  stats: (params) => api('/api/sales/stats/summary?' + new URLSearchParams(params || {})),
  bestSellers: () => api('/api/sales/stats/best-sellers'),
  bySeller: () => api('/api/sales/stats/by-seller'),
  byDay: () => api('/api/sales/stats/by-day'),
  // Tous les tickets d'une periode (Statistiques) — { sales, truncated }
  period: (params) => api('/api/sales/stats/period?' + new URLSearchParams(params || {})),
  // Date de derniere vente par produit (vieillissement du stock)
  lastSold: () => api('/api/sales/stats/last-sold'),
  // Quantites vendues d'un produit (nom, ref ou EAN) sur une periode — { rows, truncated }
  productSales: (params) => api('/api/sales/stats/products?' + new URLSearchParams(params || {})),
  // Recap des produits vendus (Stock > Ventes) : une ligne par variante, du plus vendu au moins vendu
  classement: (params) => api('/api/sales/stats/classement?' + new URLSearchParams(params || {})),
  // Recherche d'un ticket (n° ou code-barres) dans tout l'historique du magasin
  lookup: (q) => api('/api/sales/lookup?' + new URLSearchParams({ q })),
  emailTicket: (saleId, to) => api(`/api/sales/${saleId}/email`, { method: 'POST', body: JSON.stringify({ to }) }),
  commissions: () => api('/api/sales/stats/commissions'),
  reassignCustomer: (saleId, customerId) => api(`/api/sales/${saleId}/customer`, { method: 'PATCH', body: JSON.stringify({ customerId }) }),
};

// ══ Returns / Avoirs ══
export const returns = {
  create: (data) => api('/api/returns', { method: 'POST', body: JSON.stringify(data) }),
  list: (params) => api('/api/returns?' + new URLSearchParams(params || {})),
  get: (avoirNumber) => api(`/api/returns/${avoirNumber}`),
  consume: (avoirNumber, amount) => api(`/api/returns/${encodeURIComponent(avoirNumber)}/consume`, { method: 'POST', body: JSON.stringify({ amount }) }),
  search: (query) => api('/api/returns/search?' + new URLSearchParams({ q: query })),
  counter: () => api('/api/returns/counter'),
};

// ══ Customers ══
export const customers = {
  // Import en lot (CSV) — avant, l'import ne creait les clients que dans l'ecran
  importMany: (list) => api('/api/customers/import', { method: 'POST', body: JSON.stringify({ customers: list }) }),
  list: (search) => api('/api/customers?' + new URLSearchParams(search ? { search } : {})),
  create: (data) => api('/api/customers', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => api(`/api/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (id) => api(`/api/customers/${id}`, { method: 'DELETE' }),
  history: (id) => api(`/api/customers/${id}/history`),
  rgpd: (id) => api(`/api/customers/${id}/rgpd`),
  // Correction manuelle du solde (gerant/admin, motif obligatoire, journal POINTS_ADJUST)
  adjustPoints: (id, delta, reason) => api(`/api/customers/${id}/points`, { method: 'POST', body: JSON.stringify({ delta, reason }) }),
  tiers: () => api('/api/customers/loyalty/tiers'),
};

// ══ Stock ══
export const stock = {
  alerts: () => api('/api/stock/alerts'),
  movements: (params) => api('/api/stock/movements?' + new URLSearchParams(params || {})),
  receive: (data) => api('/api/stock/receive', { method: 'POST', body: JSON.stringify(data) }),
  receiveBatch: (data) => api('/api/stock/receive-batch', { method: 'POST', body: JSON.stringify(data) }),
  // Lots avec date limite encore en stock (epicerie) ; retirer = sortir du stock ce qui reste d'un lot
  lots: () => api('/api/stock/lots'),
  // Coffrets composés montés à l'avance (épicerie) : compositions, remplacer une composition, monter (+N) / défaire (-N)
  coffrets: () => api('/api/stock/coffrets'),
  definirCoffret: (productId, items) => api(`/api/stock/coffrets/${productId}`, { method: 'PUT', body: JSON.stringify({ items }) }),
  monterCoffrets: (variantId, nombre) => api('/api/stock/coffrets/monter', { method: 'POST', body: JSON.stringify({ variantId, nombre }) }),
  retirerLot: (id, motif) => api(`/api/stock/lots/${id}/retirer`, { method: 'POST', body: JSON.stringify({ motif }) }),
  adjust: (data) => api('/api/stock/adjust', { method: 'POST', body: JSON.stringify(data) }),
  // { reason, items:[{variantId,newStock,expectedStock?}] } (500 lignes max) -> { results:[{variantId,ok,error}] }
  adjustBatch: (data) => api('/api/stock/adjust-batch', { method: 'POST', body: JSON.stringify(data) }),
  // Inventaire en cours (pause / reprise) : enregistre au fil du comptage, repris sur tout appareil
  inventorySession: () => api('/api/stock/inventory-session'),
  saveInventorySession: (counts) => api('/api/stock/inventory-session', { method: 'PUT', body: JSON.stringify({ counts }) }),
  closeInventorySession: (status) => api('/api/stock/inventory-session/close', { method: 'POST', body: JSON.stringify({ status }) }),
  aging: () => api('/api/stock/aging'),
  reorder: () => api('/api/stock/reorder'),
  defective: () => api('/api/stock/defective'),
  receiveDefective: (data) => api('/api/stock/receive-defective', { method: 'POST', body: JSON.stringify(data) }),
  adjustDefective: (data) => api('/api/stock/adjust-defective', { method: 'POST', body: JSON.stringify(data) }),
  transfer: (data) => api('/api/stock/transfer', { method: 'POST', body: JSON.stringify(data) }),
  // Bons de transfert (sortie vers destination libre) : { destination, note, items:[{productId,variantId,quantity}] }
  transferOut: (data) => api('/api/stock/transfer-out', { method: 'POST', body: JSON.stringify(data) }),
  transfers: (params) => api('/api/stock/transfers?' + new URLSearchParams(params || {})),
};

// ══ Fiscal ══
export const fiscal = {
  closure: (data) => api('/api/fiscal/closure', { method: 'POST', body: JSON.stringify(data) }),
  // Journees de vente pas encore cloturees (fermeture le lendemain matin, oubli...)
  pendingClosures: () => api('/api/fiscal/closure/pending'),
  closures: () => api('/api/fiscal/closures'),
  fec: (params) => api('/api/fiscal/fec?' + new URLSearchParams(params || {})),
  // Archive NF525 : les 10 CSV sont produits par le serveur (periode + historique complet),
  // le navigateur ne fait que les empaqueter en ZIP.
  archiveNF525: (params) => api('/api/fiscal/archive-nf525?' + new URLSearchParams(params || {})).then(async data => {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    (data.files || []).forEach(f => zip.file(f.name, f.content));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${data.prefix}.zip`; a.click();
    URL.revokeObjectURL(url);
    return data;
  }),
  archive: () => api('/api/fiscal/archive').then(async data => {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('archive.json', JSON.stringify(data.archive, null, 2));
    zip.file('integrity.json', JSON.stringify({
      sha256: data.integrityHash,
      hmacSignature: data.hmacSignature,
      algorithm: data.signatureAlgorithm,
      generatedAt: data.archive?.exportDate
    }, null, 2));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `archive_NF525_${new Date().toISOString().split('T')[0].replace(/-/g,'')}.zip`; a.click();
    return data;
  }),
  verifyChain: () => api('/api/fiscal/verify-chain'),
  tvaSummary: (params) => api('/api/fiscal/tva-summary?' + new URLSearchParams(params || {})),
  counter: () => api('/api/fiscal/counter'),
};

// ══ Audit ══
export const audit = {
  list: (params) => api('/api/audit?' + new URLSearchParams(params || {})),
  create: (action, detail, reference) => api('/api/audit', { method: 'POST', body: JSON.stringify({ action, detail, reference }) }),
  jet: () => api('/api/audit/jet'),
  createJet: (eventType, detail) => api('/api/audit/jet', { method: 'POST', body: JSON.stringify({ eventType, detail }) }),
  clock: () => api('/api/audit/clock'),
  priceHistory: () => api('/api/audit/price-history'),
};

// ══ Settings ══
export const settings = {
  get: () => api('/api/settings'),
  update: (data) => api('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),
  emailStatus: () => api('/api/settings/email-status'),
  emailTest: (to) => api('/api/settings/email-test', { method: 'POST', body: JSON.stringify({ to }) }),
  promos: () => api('/api/settings/promos'),
  activePromos: () => api('/api/settings/promos/active'),
  createPromo: (data) => api('/api/settings/promos', { method: 'POST', body: JSON.stringify(data) }),
  updatePromo: (id, data) => api(`/api/settings/promos/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  togglePromo: (id) => api(`/api/settings/promos/${id}/toggle`, { method: 'PUT' }),
  deletePromo: (id) => api(`/api/settings/promos/${id}`, { method: 'DELETE' }),
  taxRates: () => api('/api/settings/tax-rates'),
  openRegister: (amount) => api('/api/settings/register/open', { method: 'POST', body: JSON.stringify({ openingAmount: amount }) }),
  closeRegister: (id, data) => api(`/api/settings/register/${id}/close`, { method: 'PUT', body: JSON.stringify(data) }),
  registerSessions: (params) => api('/api/settings/register/sessions?' + new URLSearchParams(params || {})),
};

// ══ Stores (multi-magasin) ══
export const stores = {
  list: () => api('/api/stores'),
  listAvecInactifs: () => api('/api/stores?inactifs=1'),
  reactivate: (id) => api(`/api/stores/${id}/reactivate`, { method: 'POST' }),
  get: (id) => api(`/api/stores/${id}`),
  create: (data) => api('/api/stores', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => api(`/api/stores/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (id) => api(`/api/stores/${id}`, { method: 'DELETE' }),
  users: (id) => api(`/api/stores/${id}/users`),
  transferTargets: () => api('/api/stores/transfer-targets'),
  assignUser: (id, data) => api(`/api/stores/${id}/users`, { method: 'POST', body: JSON.stringify(data) }),
  removeUser: (id, userId) => api(`/api/stores/${id}/users/${userId}`, { method: 'DELETE' }),
};

// ══ Gift Cards ══
export const giftcards = {
  list: () => api('/api/giftcards'),
  get: (code) => api(`/api/giftcards/${encodeURIComponent(code)}`),
  create: (data) => api('/api/giftcards', { method: 'POST', body: JSON.stringify(data) }),
  use: (code, amount, reference) => api(`/api/giftcards/${encodeURIComponent(code)}/use`, { method: 'POST', body: JSON.stringify({ amount, reference }) }),
  reload: (code, amount) => api(`/api/giftcards/${encodeURIComponent(code)}/reload`, { method: 'POST', body: JSON.stringify({ amount }) }),
  // Carte dans le téléphone (wallet) : lien signé de la page client, envoi par email
  wallet: (code) => api(`/api/giftcards/${encodeURIComponent(code)}/wallet`),
  walletEmail: (code, to) => api(`/api/giftcards/${encodeURIComponent(code)}/wallet/email`, { method: 'POST', body: JSON.stringify({ to }) }),
};

// ══ Parked Carts ══
export const parked = {
  list: () => api('/api/parked'),
  get: (id) => api(`/api/parked/${id}`),
  save: (data) => api('/api/parked', { method: 'POST', body: JSON.stringify(data) }),
  remove: (id) => api(`/api/parked/${id}`, { method: 'DELETE' }),
};

// ══ Price History ══
export const pricehistory = {
  list: (params) => api('/api/pricehistory?' + new URLSearchParams(params || {})),
  forProduct: (productId) => api(`/api/pricehistory/${productId}`),
  create: (data) => api('/api/pricehistory', { method: 'POST', body: JSON.stringify(data) }),
};

// ══ Favorites (LOW-4: backend-first) ══
export const favorites = {
  list: () => api('/api/settings/favorites'),
  save: (productIds) => api('/api/settings/favorites', { method: 'PUT', body: JSON.stringify({ favorites: productIds }) }),
};

// ══ Footfall (LOW-4: backend-first) ══
export const footfall = {
  list: (params) => api('/api/settings/footfall?' + new URLSearchParams(params || {})),
  save: (date, count) => api('/api/settings/footfall', { method: 'POST', body: JSON.stringify({ date, count }) }),
};

// ══ Retouches ══
export const retouches = {
  list: (params) => api('/api/retouches?' + new URLSearchParams(params || {})),
  get: (id) => api(`/api/retouches/${id}`),
  create: (data) => api('/api/retouches', { method: 'POST', body: JSON.stringify(data) }),
  updateStatus: (id, status) => api(`/api/retouches/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
};

// ══ Prestataires (retoucheurs, lavage de vitres...) : sommes dues, releves A4, statistiques ══
// Comparaison N-1 jour par jour (Statistiques) : CA saisi pour les jours d'avant la caisse
export const caN1 = {
  mois: (mois) => api('/api/ca-n1?mois=' + encodeURIComponent(mois)),
  saisir: (jour, montant) => api(`/api/ca-n1/${jour}`, { method: 'PUT', body: JSON.stringify({ montant }) }),
};

export const prestataires = {
  list: () => api('/api/prestataires'),
  create: (data) => api('/api/prestataires', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => api(`/api/prestataires/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  prestations: (params) => api('/api/prestataires/prestations?' + new URLSearchParams(params || {})),
  ajouterPrestation: (data) => api('/api/prestataires/prestations', { method: 'POST', body: JSON.stringify(data) }),
  modifierPrestation: (id, data) => api(`/api/prestataires/prestations/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  retirerPrestation: (id) => api(`/api/prestataires/prestations/${id}`, { method: 'DELETE' }),
  emettreReleve: (id) => api(`/api/prestataires/${id}/releves`, { method: 'POST' }),
  releves: (params) => api('/api/prestataires/releves?' + new URLSearchParams(params || {})),
  releveHtml: (rid) => api(`/api/prestataires/releves/${rid}/html`),
  stats: (params) => api('/api/prestataires/stats?' + new URLSearchParams(params || {})),
};

// ══ Retours au depot : articles scannes -> Excel EAN / Quantite envoye par e-mail ══
export const retoursDepot = {
  list: () => api('/api/retours-depot'),
  get: (id) => api(`/api/retours-depot/${id}`),
  create: (data) => api('/api/retours-depot', { method: 'POST', body: JSON.stringify(data) }),
  update: (id, data) => api(`/api/retours-depot/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (id) => api(`/api/retours-depot/${id}`, { method: 'DELETE' }),
  envoyer: (id, email) => api(`/api/retours-depot/${id}/envoyer`, { method: 'POST', body: JSON.stringify({ email }) }),
  // Lien direct (WebView Android) : fichier regenere par le serveur
  xlsxUrl: (id) => `${API_URL}/api/retours-depot/${id}/xlsx?${new URLSearchParams({ token: getToken() || '', store_id: getStoreId() || '' })}`,
};

// ══ Tenues employé ══
export const tenues = {
  list: (params) => api('/api/tenues?' + new URLSearchParams(params || {})),
  get: (id) => api(`/api/tenues/${id}`),
  byBarcode: (code) => api(`/api/tenues/barcode/${encodeURIComponent(code)}`),
  create: (data) => api('/api/tenues', { method: 'POST', body: JSON.stringify(data) }),
};

// ══ Cash movements (tiroir-caisse : apports / prélèvements) ══
export const cashMovements = {
  list: (params) => api('/api/cash-movements?' + new URLSearchParams(params || {})),
  create: (data) => api('/api/cash-movements', { method: 'POST', body: JSON.stringify(data) }),
  // URL d'export Excel (.xlsx) servie par le backend — token/store en query pour
  // un téléchargement direct (compatible WebView APK, sans en-têtes).
  exportUrl: (params = {}) => {
    const q = new URLSearchParams({ token: getToken() || '', store_id: getStoreId() || '', ...params });
    return `${API_URL}/api/cash-movements/export?${q.toString()}`;
  },
};

// ══ Exports Excel (générés par le backend, download direct WebView-compatible) ══
// Factures client : numero continu attribue et conserve par le serveur
export const invoices = {
  create: (data) => api('/api/invoices', { method: 'POST', body: JSON.stringify(data) }),
  list: () => api('/api/invoices'),
  // Facture A4 rendue par le serveur (donnees figees) ; envoi par email (tablette : pas d'impression A4)
  html: (id) => api(`/api/invoices/${id}/html`),
  email: (id, to) => api(`/api/invoices/${id}/email`, { method: 'POST', body: JSON.stringify({ to }) }),
};

export const exports = {
  // Exports générés par le backend (pas de troncature : toute la période, pas les 200
  // dernières ventes chargées en mémoire). format: 'xlsx' (défaut) ou 'csv' (Excel FR).
  url: (kind, params = {}) => {
    const q = new URLSearchParams({ token: getToken() || '', store_id: getStoreId() || '', ...params });
    return `${API_URL}/api/exports/${kind}?${q.toString()}`;
  },
  salesDetailUrl: (params = {}) => exports.url('sales-detail', params),
  invoiceEanUrl: (params = {}) => {
    const q = new URLSearchParams({ token: getToken() || '', store_id: getStoreId() || '', ...params });
    return `${API_URL}/api/exports/invoice-ean?${q.toString()}`;
  },
};

// ══ Barcodes ══
export const barcodes = {
  lookup: (code) => api(`/api/barcodes/${encodeURIComponent(code)}`),
};

// ══ Customer Display (Sunmi second screen sync) ══
export const customerDisplay = {
  push: (data) => api('/api/customer-display', { method: 'POST', body: JSON.stringify(data) }),
  getToken: (storeId) => api(`/api/customer-display/token/${storeId}`),
};

// ══ Backup ══
export const backup = {
  list: () => api('/api/backup'),
  status: () => api('/api/backup/status'),
  trigger: (opts) => api('/api/backup', { method: 'POST', body: JSON.stringify(opts || {}) }),
  remove: (filename) => api(`/api/backup/${encodeURIComponent(filename)}`, { method: 'DELETE' }),
  downloadUrl: (filename) => `${API_URL}/api/backup/download/${encodeURIComponent(filename)}?token=${encodeURIComponent(getToken() || '')}`,
};

// ══ Product Photos ══
export const productPhotos = {
  list: () => api('/api/product-photos'),
  upload: async (files) => {
    const formData = new FormData();
    for (const file of files) formData.append('photos', file);
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (storeId) headers['X-Store-Id'] = storeId;
    const res = await fetch(`${API_URL}/api/product-photos/upload`, {
      method: 'POST', headers, body: formData,
    });
    if (!res.ok) { const err = await res.json().catch(() => ({ error: res.statusText })); throw new Error(err.error || `Erreur ${res.status}`); }
    return res.json();
  },
  remove: (id) => api(`/api/product-photos/${id}`, { method: 'DELETE' }),
  removeBulk: (skuBase, colorKey) => api(`/api/product-photos/bulk/${encodeURIComponent(skuBase)}/${encodeURIComponent(colorKey)}`, { method: 'DELETE' }),
  photoUrl: (filename) => `${API_URL}/uploads/products/${filename}`,
  apiUrl: API_URL,
};

// ══ Intégrations (gestlog) ══
export const integrations = {
  gestlogDeliveries: () => api('/api/integrations/gestlog/deliveries'),
  // ⛔ SPECIFIQUE MCS : historique des imports catalogue (fiches produits)
  gestlogCatalogImports: () => api('/api/integrations/gestlog/catalog-imports'),
};

// ══ Tech in touch (app de fidélité) — routes présentes seulement si la liaison est active ══
export const tit = {
  status: () => api('/api/tit/status'),
  members: (search) => api('/api/tit/members?' + new URLSearchParams(search ? { search } : {})),
  resync: () => api('/api/tit/resync', { method: 'POST' }),
  retry: () => api('/api/tit/retry', { method: 'POST' }),
  offers: () => api('/api/tit/offers'),
  createOffer: (data) => api('/api/tit/offers', { method: 'POST', body: JSON.stringify(data) }),
  updateOffer: (id, data) => api(`/api/tit/offers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
};

// ══ Health ══
// Commandes du site e-commerce (liaison site <-> caisse) : statistiques, lecture seule, non fiscal
export const ventesEnLigne = (params) => api('/api/ventes-en-ligne?' + new URLSearchParams(params || {}));
// Site PRIVE (SITE_ACCES_SECRET cote API) : lien signe de 2 minutes vers le site ou son back-office
export const siteAcces = (cible) => api('/api/site-acces?' + new URLSearchParams({ cible: cible === 'admin' ? 'admin' : 'site' }));

export const health = () => api('/api/health');
