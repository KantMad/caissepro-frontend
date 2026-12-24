import React, { useState, useMemo, useEffect, useRef, createContext, useContext, useCallback } from "react";
import * as API from "./api.js";
import { setOnAuthExpired, setStoreId, clearStoreId } from "./api.js";
import printer from "./printer.js";
import hardwareManager, { BrowserPrintAdapter } from "./hardware.js";
import { CO, DEFAULT_TVA_RATES, PERMS, initUsers, LOYALTY_TIERS, C, categories as defaultCategories, appliquerMarque } from "./constants.jsx";
import { hashPin, hashPinFort, verifyPin, sha256, norm, loadVariantOrderFromSettings, autoImportSizesFromProducts, generateEAN13, DEFAULT_CAT_ICONS } from "./utils.jsx";
import { computeTotals, lineNetTTC } from "./lib/totals.js";
import { detailVariante } from "./lib/formatters.js";
import { donneesEcranClient } from "./lib/ecranClient.js";
import { estEpicerie, CATEGORIES_EPICERIE, venduAuPoids, prixPese, libellePoids, sortieStock, lotDlcDepassee, libelleDate, lireEtiquetteBalance, grammesEtiquette } from "./metier.js";
import { dayKey } from "./lib/dates.js";
import { getLoyaltyTier as loyaltyTierOf } from "./lib/loyalty.js";
import { calcPromoDiscount as calcPromos } from "./lib/promos.js";
import { aggregatePaymentsByMethod, normClosure, computeCommission, ratioRemiseGlobale } from "./lib/formatters.js";
import Papa from "papaparse";
import { lireCache, ecrireCache } from "./cacheLocal.js";

/* ══════════ CONTEXT ══════════ */
// Comptes du serveur + comptes de l'appareil. L'empreinte du PIN gardee sur l'appareil (connexion
// hors-ligne) est CONSERVEE pour un compte toujours actif (avant : remplacee par « **** » a chaque
// chargement -> connexion hors-ligne impossible pour tous les comptes du serveur), et retiree pour
// un compte desactive.
export function fusionnerComptes(prev,apiUsers){
  return[...apiUsers.map(u=>{const local=prev.find(p=>p.id===u.id);
      const pin=u.active!==false&&local?.pin&&local.pin!=="****"?local.pin:"****";
      return{id:u.id,name:u.name,role:u.role,pin,apiSynced:true};}),
    // comptes crees sur l'appareil et pas encore envoyes ; un compte du serveur absent de la liste
    // (desactive / supprime) disparait de l'appareil avec son empreinte
    ...prev.filter(lu=>!lu.apiSynced&&!apiUsers.find(au=>au.id===lu.id||au.name===lu.name))];
}

const AppCtx = createContext(null);
// Operations fiscales / monetaires : jamais abandonnees ni videes de la file de synchro.
// Mode formation RETIRE de la caisse (27/10/2026) : a l'usage, les vendeurs s'y perdaient
// (ventes reelles faites en formation, tickets FACTICE meles aux vrais). La formation se fait
// desormais sur l'instance de demonstration isolee (demo.techincash.app). La mecanique est
// conservee (anciens tickets FACTICE lisibles, Z/stats qui les excluent) mais ne peut plus
// etre activee ; un appareil reste en formation est remis en production au chargement.
export const TRAINING_AVAILABLE = false;
export const DEMO_URL = "https://demo.techincash.app";
// Ligne de panier reconstruite depuis un panier relu du serveur (forme « à plat ») : avant,
// les lignes étaient reprises telles quelles -> écran planté ou total à 0 après un rechargement.
// Prix = celui du moment de la mise en attente ; fiche produit actuelle si elle existe.
export function ligneDepuisAttente(it,products=[]){
  if(it&&it.product)return it;   // déjà au format panier (panier mis en attente dans cette session)
  const prod=products.find(p=>p.id===it.productId);const vari=prod?.variants?.find(v=>v.id===it.variantId);
  const price=parseFloat(it.price)||0;
  return{product:{...(prod||{}),id:it.productId||`custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`,
      name:it.productName||prod?.name||"Article",price,taxRate:it.taxRate??prod?.taxRate??0.20,sku:it.sku||prod?.sku||"DIVERS",
      category:it.category||prod?.category||"Divers",costPrice:it.costPrice??prod?.costPrice??0},
    variant:it.poidsG&&vari?{...vari,size:it.variantSize||vari.size,poidsG:Number(it.poidsG)}   // ligne pesee : poids conserve
      :vari||{id:it.variantId||`cv-${Math.random().toString(36).slice(2,8)}`,color:it.variantColor||"—",size:it.variantSize||"—",ean:it.ean||""},
    quantity:parseInt(it.quantity)||1,discount:parseFloat(it.discountPercent??it.discount)||0,discountPercent:parseFloat(it.discountPercent)||0,
    discountAmount:parseFloat(it.discountAmount)||0,isCustom:!!it.isCustom||(!it.productId)};}

export const SYNC_CRITIQUE = ["offlineSale","offlineAvoir","offlineClosure","consumeAvoir","createGiftCard","useGiftCard"];
export const useApp = () => useContext(AppCtx);

// TVA_RATES mutable — keep module-level ref so context can update it
let TVA_RATES = [...DEFAULT_TVA_RATES];

// Caches de LECTURE, rechargés depuis le serveur : sacrifiables si le stockage est plein, du
// moins utile au plus utile. Jamais la file hors-ligne (caissepro_pendingSync) ni la session.
const CACHES_LIBERABLES=["caissepro_pricehistory","caissepro_stockmoves","caissepro_audit","caissepro_jet",
  "caissepro_footfall","caissepro_clock","caissepro_retouches","caissepro_tenues","caissepro_cashmoves","caissepro_tickets"];

// TPE sans réponse : le caissier dit ce qu'affiche le TPE. Fenêtre de l'application (App.jsx
// TpeQuestionModal) ; sans elle (tests, écran isolé), repli sur la confirmation du navigateur.
export function questionTpe(titre,montant){
  return new Promise(resolve=>{
    const detail={titre,montant,resolve,pris:false};
    window.dispatchEvent(new CustomEvent('caissepro:tpe-question',{detail}));
    if(!detail.pris)resolve(window.confirm(`${titre} (${montant.toFixed(2)} €).\n\nOK = le TPE a ACCEPTÉ le paiement (ticket client imprimé) → la vente est enregistrée.\nAnnuler = paiement non passé → la vente est abandonnée.`));
  });
}

// Deux cartes sur une vente : la suivante est refusée alors qu'une première est DÉJÀ débitée.
// true = réessayer (sans redébiter la première), false = annuler la vente et rembourser.
export function questionCarteSuivante(montant,dejaDebite,erreur){
  return new Promise(resolve=>{
    const detail={type:'carte-suivante',montant,dejaDebite,erreur,resolve,pris:false};
    window.dispatchEvent(new CustomEvent('caissepro:tpe-question',{detail}));
    if(!detail.pris)resolve(window.confirm(`Carte non passée (${montant.toFixed(2)} €). ${dejaDebite.toFixed(2)} € sont déjà payés par une autre carte.\n\nOK = réessayer ${montant.toFixed(2)} € (même carte ou une autre).\nAnnuler = annuler la vente et rembourser ${dejaDebite.toFixed(2)} €.`));
  });
}

function AppProvider({children}){
  const[currentUser,setCurrentUserRaw]=useState(()=>{try{const s=sessionStorage.getItem("caissepro_user");return s?JSON.parse(s):null;}catch(e){return null;}});
  const setCurrentUser=useCallback((u)=>{setCurrentUserRaw(u);try{if(u)sessionStorage.setItem("caissepro_user",JSON.stringify(u));else sessionStorage.removeItem("caissepro_user");}catch(e){}},[]);
  // ══ Multi-store ══
  const[stores,setStores]=useState([]);
  const[currentStore,setCurrentStoreRaw]=useState(()=>{try{const s=sessionStorage.getItem("caissepro_store");return s?JSON.parse(s):null;}catch(e){return null;}});
  const setCurrentStore=useCallback((s)=>{setCurrentStoreRaw(s);try{if(s){sessionStorage.setItem("caissepro_store",JSON.stringify(s));setStoreId(s.id);}else{sessionStorage.removeItem("caissepro_store");clearStoreId();}}catch(e){}},[]);
  // Dashboard: which store the admin is viewing (can differ from currentStore)
  const[viewingStoreId,setViewingStoreId]=useState(()=>{try{return sessionStorage.getItem("caissepro_viewing_store")||null;}catch(e){return null;}});
  useEffect(()=>{try{if(viewingStoreId)sessionStorage.setItem("caissepro_viewing_store",viewingStoreId);else sessionStorage.removeItem("caissepro_viewing_store");}catch(e){}},[viewingStoreId]);
  const[mode,setMode]=useState(()=>{try{return sessionStorage.getItem("caissepro_mode")||"cashier";}catch(e){return"cashier";}});
  useEffect(()=>{try{sessionStorage.setItem("caissepro_mode",mode);}catch(e){}},[mode]);
  // The effective store_id for API calls: in cashier mode, always currentStore; in dashboard, viewingStoreId or currentStore
  const effectiveStoreId=useMemo(()=>{if(mode==="cashier")return currentStore?.id||null;return viewingStoreId||currentStore?.id||null;},[mode,currentStore,viewingStoreId]);
  // Update API header when effective store changes
  useEffect(()=>{if(effectiveStoreId)setStoreId(effectiveStoreId);else clearStoreId();},[effectiveStoreId]);
  const[products,setProducts]=useState([]);
  const[productPhotos,setProductPhotos]=useState([]);
  const productPhotosMapRef=useRef(new Map()); // Map<"skuBase-colorKey", [{url, sortOrder}]>
  const[customers,setCustomers]=useState([]);
  // Panier en cours gardé en sessionStorage (cache temporaire, pas une vente) : il survit au
  // RECHARGEMENT de l'application (mise à jour du serveur pendant que la caisse est ouverte ->
  // écran de gestion rechargé, mise à jour auto, erreur d'affichage, retour arrière). MCS
  // 13/11/2026 : « le panier disparaît si je change de page ». Repris seulement pour le même
  // utilisateur et le même magasin, et moins de 12 h après ; vidé à la déconnexion et après la vente.
  const panierSauve=useRef(undefined);
  if(panierSauve.current===undefined){panierSauve.current=null;
    try{const x=JSON.parse(sessionStorage.getItem("caissepro_panier")||"null");
      if(x&&Array.isArray(x.cart)&&x.cart.length&&x.userId&&x.userId===currentUser?.id&&x.storeId===(currentStore?.id||null)&&Date.now()-(x.savedAt||0)<12*3600e3)panierSauve.current=x;}catch(e){/* illisible : ignoré */}}
  const[cart,setCart]=useState(()=>panierSauve.current?.cart||[]);
  // Remise panier cumulable : % d'abord, puis euros TTC sur le reste
  const[gDiscPct,setGDiscPct]=useState(()=>panierSauve.current?.gDiscPct||0);const[gDiscAmt,setGDiscAmt]=useState(()=>panierSauve.current?.gDiscAmt||0);
  const[promoCode,setPromoCode]=useState(()=>panierSauve.current?.promoCode||"");
  const[cashReg,setCashReg]=useState(()=>{try{const s=localStorage.getItem("caissepro_cashreg");return s?JSON.parse(s):null;}catch(e){return null;}});
  useEffect(()=>{try{if(cashReg)localStorage.setItem("caissepro_cashreg",JSON.stringify(cashReg));else localStorage.removeItem("caissepro_cashreg");}catch(e){}},[cashReg]);
  const[isOnline,setIsOnline]=useState(true);
  // H5/RGPD: tickets in localStorage contain customerName only (no email/phone/notes)
  // Full customer PII is server-side only, never cached locally
  // L3: localStorage capped at 500 tickets — server is source of truth for full history
  const[tickets,setTickets]=useState(()=>{try{const s=localStorage.getItem("caissepro_tickets");return s?norm.sales(JSON.parse(s)):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_tickets",JSON.stringify(tickets.slice(0,500)));}catch(e){}},[tickets]);
  // ══ NF525 Fiscal chain — localStorage is CACHE only, server is source of truth ══
  // On login, these are always overwritten by server values (see login() and loadAllData())
  // In offline mode, a warning banner is shown to indicate fiscal chain is not tamper-proof
  const[tSeq,setTSeq]=useState(()=>{try{return parseInt(localStorage.getItem("caissepro_tseq"))||0;}catch(e){return 0;}});
  useEffect(()=>{try{localStorage.setItem("caissepro_tseq",String(tSeq));}catch(e){}},[tSeq]);
  const[lastHash,setLastHash]=useState(()=>{try{return localStorage.getItem("caissepro_lasthash")||"0".repeat(64);}catch(e){return "0".repeat(64);}});
  useEffect(()=>{try{localStorage.setItem("caissepro_lasthash",lastHash);}catch(e){}},[lastHash]);
  const[gt,setGt]=useState(()=>{try{return parseFloat(localStorage.getItem("caissepro_gt"))||0;}catch(e){return 0;}});
  useEffect(()=>{try{localStorage.setItem("caissepro_gt",String(gt));}catch(e){}},[gt]);
  const[fiscalWarning,setFiscalWarning]=useState(false);
  const[audit,setAudit]=useState(()=>{try{const s=localStorage.getItem("caissepro_audit");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_audit",JSON.stringify(audit.slice(0,1000)));}catch(e){}},[audit]);
  const[jet,setJet]=useState(()=>{try{const s=localStorage.getItem("caissepro_jet");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_jet",JSON.stringify(jet.slice(0,1000)));}catch(e){}},[jet]);
  const[closures,setClosures]=useState(()=>{try{const s=localStorage.getItem("caissepro_closures");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_closures",JSON.stringify(closures));}catch(e){}},[closures]);
  const[avoirs,setAvoirs]=useState(()=>{try{const s=localStorage.getItem("caissepro_avoirs");return s?norm.avoirs(JSON.parse(s)):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_avoirs",JSON.stringify(avoirs));}catch(e){}},[avoirs]);
  // Vide au depart : avant, les promos de DEMONSTRATION (dont le code WELCOME10 -10 %, actif)
  // restaient en place si le chargement depuis le serveur echouait (29/10/2026).
  const[promos,setPromos]=useState([]);
  const[parked,setParked]=useState(()=>{try{const s=localStorage.getItem("caissepro_parked");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_parked",JSON.stringify(parked));}catch(e){}},[parked]);
  const[retoucheBons,setRetoucheBons]=useState(()=>{try{const s=localStorage.getItem("caissepro_retouches");return s?JSON.parse(s):[];}catch(e){return[];}});
  const[tenues,setTenues]=useState(()=>{try{const s=localStorage.getItem("caissepro_tenues");return s?JSON.parse(s):[];}catch(e){return[];}});
  const[cashMovements,setCashMovements]=useState(()=>{try{const s=localStorage.getItem("caissepro_cashmoves");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_retouches",JSON.stringify(retoucheBons.slice(0,500)));}catch(e){}},[retoucheBons]);
  const[selCust,setSelCust]=useState(()=>panierSauve.current?.selCust||null);
  const[stockMoves,setStockMoves]=useState(()=>{try{const s=localStorage.getItem("caissepro_stockmoves");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_stockmoves",JSON.stringify(stockMoves.slice(0,500)));}catch(e){}},[stockMoves]);
  const[settings,setSettings]=useState(()=>{try{const s=localStorage.getItem("caissepro_settings");return s?{...CO,loyaltyTiers:LOYALTY_TIERS,returnPolicy:{days:30,conditions:"Article non porté, étiquette présente"},pricingMode:"TTC",...JSON.parse(s)}:{...CO,loyaltyTiers:LOYALTY_TIERS,returnPolicy:{days:30,conditions:"Article non porté, étiquette présente"},pricingMode:"TTC"};}catch(e){return{...CO,loyaltyTiers:LOYALTY_TIERS,returnPolicy:{days:30,conditions:"Article non porté, étiquette présente"},pricingMode:"TTC"};}});
  useEffect(()=>{try{localStorage.setItem("caissepro_settings",JSON.stringify(settings));}catch(e){}},[settings]);
  // Enregistrement des parametres : renvoie {ok, ignoredKeys, error}. L'erreur n'est PLUS
  // avalee — avant, les boutons « Enregistrer » affichaient un succes meme sur un refus du
  // serveur (403) ou quand l'API jetait les champs inconnus (ecran 2, champs du ticket...).
  const saveSettingsToAPI_base=useCallback(async(newSettings)=>{
    let precedent=null;
    setSettings(s=>{precedent=s;return{...s,...newSettings};});
    try{
      const r=await API.settings.update(newSettings);
      const ignoredKeys=(r&&r.ignoredKeys)||[];
      if(ignoredKeys.length)console.warn("Champs non enregistres par le serveur :",ignoredKeys.join(", "));
      return{ok:true,ignoredKeys};
    }catch(e){
      console.warn("Parametres non enregistres :",e.message);
      // Refus du serveur (ex. droits : réglages réservés à l'admin) : l'écran revient aux valeurs
      // enregistrées. Avant, il restait modifié jusqu'au rechargement.
      if(!(e instanceof TypeError)&&precedent)setSettings(precedent);
      return{ok:false,ignoredKeys:[],error:e.message};
    }
  },[]);
  const[saleNote,setSaleNote]=useState(()=>panierSauve.current?.saleNote||"");
  useEffect(()=>{try{
    if(cart.length&&currentUser?.id)sessionStorage.setItem("caissepro_panier",JSON.stringify({userId:currentUser.id,storeId:currentStore?.id||null,savedAt:Date.now(),cart,gDiscPct,gDiscAmt,promoCode,saleNote,
      selCust:selCust?{...selCust,email:undefined,phone:undefined,notes:undefined}:null}));
    else sessionStorage.removeItem("caissepro_panier");}catch(e){/* stockage plein/indisponible : sans effet sur la vente */}
  },[cart,gDiscPct,gDiscAmt,promoCode,saleNote,selCust,currentUser,currentStore]);
  const[clockEntries,setClockEntries]=useState(()=>{try{const s=localStorage.getItem("caissepro_clock");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_clock",JSON.stringify(clockEntries.slice(0,500)));}catch(e){}},[clockEntries]);
  const[priceHistory,setPriceHistory]=useState(()=>{try{const s=localStorage.getItem("caissepro_pricehistory");return s?norm.priceHistories(JSON.parse(s)):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_pricehistory",JSON.stringify(priceHistory.slice(0,500)));}catch(e){}},[priceHistory]);
  const[favorites,setFavoritesRaw]=useState(()=>{try{const s=localStorage.getItem("caissepro_favorites");return s?JSON.parse(s):[];}catch(e){return[];}});
  // Mise à jour LOCALE seulement (cache de lecture). L'enregistrement serveur est fait par
  // toggleFavorite — avant, il partait depuis l'updater d'état (rejoué par React) et même au
  // simple chargement de la liste, erreurs avalées.
  const setFavorites=useCallback((v)=>{setFavoritesRaw(prev=>{const next=typeof v==="function"?v(prev):v;try{localStorage.setItem("caissepro_favorites",JSON.stringify(next));}catch(e){}
    return next;});},[]);
  const favoritesRef=useRef(favorites);favoritesRef.current=favorites;
  const[notifications,setNotifications]=useState([]);
  const[printerConnected,setPrinterConnected]=useState(false);
  const[printerType,setPrinterType]=useState(null);
  // Hardware Abstraction Layer
  const[hwId,setHwId]=useState(()=>hardwareManager.init());
  const hwProfile=useMemo(()=>hardwareManager.currentProfile,[hwId]);
  const switchHardware=useCallback((id)=>{hardwareManager.setHardware(id);setHwId(id);},[]);
  const[paymentId,setPaymentId]=useState(()=>hardwareManager.paymentId);
  const[paymentConfig,setPaymentConfigState]=useState(()=>hardwareManager.paymentConfig);
  const switchPayment=useCallback((id,config)=>{hardwareManager.setPayment(id,config||paymentConfig);setPaymentId(id);},[paymentConfig]);
  const updatePaymentConfig=useCallback((cfg)=>{hardwareManager.updatePaymentConfig(cfg);setPaymentConfigState(hardwareManager.paymentConfig);},[]);
  const chargePayment=useCallback(async(amount,opts)=>hardwareManager.charge(amount,opts),[]);
  const refundPayment=useCallback(async(amount,opts)=>hardwareManager.refund(amount,opts),[]);
  // Listen for HAL auto-connect events (printer, payment)
  useEffect(()=>{
    const unsub=hardwareManager.on((event,data)=>{
      if(event==='printer-status'&&data.connected){setPrinterConnected(true);setPrinterType(hwId);}
      if(event==='payment-status')console.log('[HAL] Payment status:',data);
      if(event==='tpe-etat')setTpeEtat({...data});
    });
    return unsub;
  },[hwId]);
  // TPE en IP : verifie toutes les minutes qu'il repond (voyant « TPE injoignable » sur l'ecran de vente)
  const[tpeEtat,setTpeEtat]=useState(()=>hardwareManager.tpeEtat);
  useEffect(()=>{if(hardwareManager.demarrerSurveillanceTpe)hardwareManager.demarrerSurveillanceTpe();},[]);
  const verifierTpe=useCallback(()=>hardwareManager.verifierTpe?.(),[]);
  // Barcode scanner auto-start (moved after findByEAN/addToCart declarations)
  // SEC-04: Removed hardcoded PIN hash and default users. Offline login uses only cached credentials from last successful online session.
  const[users,setUsersRaw]=useState(()=>{try{const s=localStorage.getItem("caissepro_users");return s?JSON.parse(s):[];}catch(e){return[];}});
  // Vendeur choisi au panier : tous les comptes actifs du magasin + les admins, depuis le SERVEUR
  // pour tout role (/auth/users est reserve aux admins : un caissier n'avait qu'une vieille copie).
  const[vendeurs,setVendeurs]=useState([]);
  const setUsers=useCallback((v)=>{setUsersRaw(prev=>{const next=typeof v==="function"?v(prev):v;try{localStorage.setItem("caissepro_users",JSON.stringify(next));}catch(e){}return next;});},[]);
  // ══ Pending sync queue — retry offline user/settings changes when back online ══
  const[pendingSync,setPendingSync]=useState(()=>{try{const s=localStorage.getItem("caissepro_pendingSync");return s?JSON.parse(s):[];}catch(e){return[];}});
  // notify est declare plus bas dans le provider : les retouches y accedent par cette reference
  const notifyTot=useRef(()=>{});
  // File hors-ligne = ventes/avoirs pas encore sur le serveur : sa sauvegarde ne doit JAMAIS
  // echouer en silence (stockage plein -> un rechargement perdait les ventes). Si le stockage est
  // plein, on libere les CACHES de lecture (rechargeables depuis le serveur) puis on reessaie.
  useEffect(()=>{
    const val=JSON.stringify(pendingSync);
    try{localStorage.setItem("caissepro_pendingSync",val);return;}catch(e){/* stockage plein ? */}
    for(const k of CACHES_LIBERABLES){try{localStorage.removeItem(k);}catch(e){/* ignore */}
      try{localStorage.setItem("caissepro_pendingSync",val);console.warn("Stockage plein : cache",k,"vide pour garder la file hors-ligne");return;}catch(e){/* suivant */}}
    if(pendingSync.length)notifyTot.current(`⚠ ${pendingSync.length} opération(s) hors-ligne NON sauvegardée(s) sur l'appareil (stockage plein) : ne rechargez pas la page avant le retour de la connexion.`,"error");
  },[pendingSync]);
  const addPendingSync=useCallback((action)=>{setPendingSync(p=>[...p,{...action,ts:Date.now()}]);},[]);
  const addRetoucheBon=useCallback(async(bon)=>{
    try{
      const saved=await API.retouches.create({client:bon.client||"",phone:bon.phone||"",seller:bon.seller||"",items:(bon.items||[]).filter(i=>i.desc).map(i=>({desc:i.desc||i.description||"",price:parseFloat(i.price)||0})),dateRetrait:bon.dateRetrait||null,notes:bon.notes||"",total:parseFloat(bon.total)||0});
      const mapped={num:saved.retouche_number||saved.num,shortCode:saved.short_code||(saved.retouche_number||"").slice(-4)||"",client:saved.client||bon.client,phone:saved.phone||bon.phone,seller:saved.seller||bon.seller,items:(saved.items||[]).map(i=>({desc:i.description||i.desc||"",price:i.price})).concat(saved.items?[]:(bon.items||[]).filter(i=>i.desc)),dateRetrait:saved.date_retrait||bon.dateRetrait,total:parseFloat(saved.total_ttc)||bon.total,barcode:saved.barcode||bon.barcode,date:saved.created_at||bon.date,id:saved.id,status:saved.status||"pending"};
      setRetoucheBons(prev=>{const next=[mapped,...prev].slice(0,500);try{localStorage.setItem("caissepro_retouches",JSON.stringify(next));}catch(e){}return next;});
      return mapped;
    }catch(e){
      // Refus du serveur (champ trop long, droits...) : le bon N'EXISTE PAS. Avant, il etait
      // imprime avec un faux numero puis abandonne apres 3 essais de synchro.
      if(!(e instanceof TypeError)){notifyTot.current("Bon de retouche NON enregistré : "+e.message,"error");return null;}
      console.warn("Retouche API failed, saving locally:",e.message);
      setRetoucheBons(prev=>{const next=[bon,...prev].slice(0,500);try{localStorage.setItem("caissepro_retouches",JSON.stringify(next));}catch(e){}return next;});
      addPendingSync({type:"createRetouche",data:bon});
      return bon;
    }
  },[addPendingSync]);
  const updateRetoucheStatus=useCallback(async(id,status)=>{
    if(!id){notifyTot.current("Bon pas encore enregistré sur le serveur (hors-ligne) : statut non modifiable pour l'instant","warn");return false;}
    try{await API.retouches.updateStatus(id,status);setRetoucheBons(prev=>prev.map(b=>b.id===id?{...b,status}:b));return true;}
    catch(e){notifyTot.current("Statut non modifié : "+e.message,"error");return false;}
  },[]);
  // ══ Tenues employé : normalisation backend(snake/camel)→front ══
  const _mapTenue=(t)=>({id:t.id,num:t.tenue_number||t.num,barcode:t.barcode||"",employee:t.employee||"",
    totalQty:t.total_qty??t.totalQty??0,totalValue:parseFloat(t.total_value??t.totalValue??0)||0,
    notes:t.notes||"",date:t.created_at||t.date,userName:t.user_name||t.userName||"",
    items:(t.items||[]).map(i=>({productName:i.productName||i.product_name||"",variantColor:i.variantColor||i.variant_color||"",
      variantSize:i.variantSize||i.variant_size||"",ean:i.ean||"",quantity:i.quantity||i.qty||1,
      unitCost:parseFloat(i.unitCost??i.unit_cost??0)||0,sku:i.sku||""}))});
  const addTenue=useCallback(async(employee,items,notes)=>{
    const saved=await API.tenues.create({employee,items,notes:notes||""});
    const mapped=_mapTenue(saved);
    setTenues(prev=>{const next=[mapped,...prev].slice(0,500);try{localStorage.setItem("caissepro_tenues",JSON.stringify(next));}catch(e){}return next;});
    // stockInsuffisant : articles sortis alors que la caisse les croyait a 0 (a recompter)
    return {...mapped,stockInsuffisant:saved.stockInsuffisant||[]};
  },[]);
  const reloadTenues=useCallback(async(q)=>{
    try{const data=await API.tenues.list(q?{q}:{});const mapped=(data||[]).map(_mapTenue);
      if(!q){setTenues(mapped.slice(0,500));try{localStorage.setItem("caissepro_tenues",JSON.stringify(mapped.slice(0,500)));}catch(e){}}
      return mapped;
    }catch(e){console.warn("Chargement tenues échoué:",e.message);return[];}
  },[]);
  // ══ Tiroir-caisse : apports (in) / prélèvements (out) — NF525, motif obligatoire ══
  const addCashMovement=useCallback(async(direction,amount,reason,opts={})=>{
    const amt=parseFloat(amount)||0;
    if(direction!=="in"&&direction!=="out")throw new Error("Direction invalide");
    if(!(amt>0))throw new Error("Montant invalide");
    if(!reason||!String(reason).trim())throw new Error("Motif requis (NF525)");
    // Le backend journalise déjà ce mouvement (audit_log CASH_IN/CASH_OUT) → pas de double log local
    const saved=await API.cashMovements.create({direction,amount:amt,reason:String(reason).trim(),
      denominations:opts.denominations||null,kind:opts.kind||"standard",
      sessionId:cashReg?.id||null});   // rattaché à la session de caisse ouverte (était toujours vide)
    setCashMovements(prev=>{const next=[saved,...prev].slice(0,500);try{localStorage.setItem("caissepro_cashmoves",JSON.stringify(next));}catch(e){}return next;});
    return saved;
  },[cashReg?.id]);
  const reloadCashMovements=useCallback(async(params)=>{
    try{const data=await API.cashMovements.list(params||{});
      setCashMovements((data||[]).slice(0,500));try{localStorage.setItem("caissepro_cashmoves",JSON.stringify((data||[]).slice(0,500)));}catch(e){}
      return data||[];
    }catch(e){console.warn("Chargement mouvements caisse échoué:",e.message);return[];}
  },[]);
  const[tvaRates,setTvaRates]=useState([...DEFAULT_TVA_RATES]);
  // Taux de TVA du magasin enregistrés côté serveur (settings.tvaRates)
  useEffect(()=>{if(Array.isArray(settings?.tvaRates)&&settings.tvaRates.length)setTvaRates(settings.tvaRates);},[settings?.tvaRates]);// eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{TVA_RATES=tvaRates;},[tvaRates]);

  const notify=useCallback((msg,type="info")=>{const id=Date.now();
    setNotifications(p=>[...p,{id,msg,type}]);
    setTimeout(()=>setNotifications(p=>p.filter(n=>n.id!==id)),3500);},[]);
  notifyTot.current=notify;

  // Printer event listener
  useEffect(()=>{
    const unsub=printer.on((event,data)=>{
      if(event==='connected'){setPrinterConnected(true);setPrinterType(data.type);}
      if(event==='disconnected'){setPrinterConnected(false);setPrinterType(null);}
    });
    return unsub;
  },[]);

  useEffect(()=>{
    const API_BASE=import.meta.env.VITE_API_URL||'https://api.techincash.app';
    // Robust online check — try multiple methods for Capacitor WebView compatibility
    const checkReal=async()=>{
      const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),10000);
      try{
        // Method 1: normal cors fetch to our health endpoint
        const r=await fetch(API_BASE+'/api/health',{method:'GET',cache:'no-store',signal:ctrl.signal});
        clearTimeout(t);
        if(r.ok){setIsOnline(true);console.log('[Online] API reachable (status '+r.status+')');return;}
      }catch(e){clearTimeout(t);console.warn('[Online] Method 1 failed:',e.message);}
      const ctrl2=new AbortController();const t2=setTimeout(()=>ctrl2.abort(),8000);
      try{
        // Method 2: no-cors (opaque response = status 0, but proves connectivity)
        await fetch(API_BASE+'/api/health',{method:'HEAD',mode:'no-cors',cache:'no-store',signal:ctrl2.signal});
        clearTimeout(t2);setIsOnline(true);console.log('[Online] API reachable (no-cors)');return;
      }catch(e){clearTimeout(t2);console.warn('[Online] Method 2 failed:',e.message);}
      const ctrl3=new AbortController();const t3=setTimeout(()=>ctrl3.abort(),5000);
      try{
        // Method 3: Google connectivity check (like Android captive portal detection)
        await fetch('https://clients3.google.com/generate_204',{method:'HEAD',mode:'no-cors',cache:'no-store',signal:ctrl3.signal});
        clearTimeout(t3);
        // Internet works but our API doesn't — still mark as online so app is usable
        setIsOnline(true);console.log('[Online] Internet OK (Google), API may have CORS issue');return;
      }catch(e){clearTimeout(t3);console.warn('[Online] Method 3 failed:',e.message);}
      console.warn('[Online] All checks failed — marking offline. navigator.onLine=',navigator.onLine);
      setIsOnline(false);
    };
    // Don't rely on browser online/offline events on Capacitor — they're unreliable
    const on=()=>checkReal();const off=()=>checkReal();
    window.addEventListener("online",on);window.addEventListener("offline",off);
    // Check immediately, at 3s, 10s, 20s, then every 30s
    checkReal();setTimeout(checkReal,3000);setTimeout(checkReal,10000);setTimeout(checkReal,20000);
    const iv=setInterval(checkReal,30000);
    return()=>{window.removeEventListener("online",on);window.removeEventListener("offline",off);clearInterval(iv);};},[]);

  // ══ Auto-reconnect on page refresh if token exists ══
  useEffect(()=>{if(!currentUser?.id)return;let ok=true;
    Promise.resolve().then(()=>API.auth.vendeurs()).then(r=>{if(ok&&Array.isArray(r))setVendeurs(r);}).catch(()=>{});
    return()=>{ok=false;};},[currentUser?.id,currentStore?.id]);
  const loadAllData=useCallback(async()=>{
    try{
      const[prods,custs,prms,setts,apiUsers]=await Promise.all([
        API.products.list(),API.customers.list(),API.settings.promos(),API.settings.get(),API.auth.users().catch(()=>null)]);
      // Load settings + variant order BEFORE normalizing products (so sort order is correct)
      loadVariantOrderFromSettings(setts);
      // Auto-import sizes from products into size ranking
      autoImportSizesFromProducts(prods);
      setProducts(norm.products(prods));setCustomers(norm.customers(custs));setPromos(prms);setSettings(s=>({...s,...setts}));
      // Load product photos
      try{const photos=await API.productPhotos.list();setProductPhotos(photos||[]);
        const m=new Map();for(const p of (photos||[])){const k=`${p.skuBase}-${p.colorKey}`;if(!m.has(k))m.set(k,[]);m.get(k).push({url:`${API.productPhotos.apiUrl}/uploads/products/${p.filename}`,sortOrder:p.sortOrder,id:p.id});}
        m.forEach(v=>v.sort((a,b)=>a.sortOrder-b.sortOrder));productPhotosMapRef.current=m;
      }catch(e){console.warn("Chargement photos produits echoue:",e.message);}
      // H4 fix: use callback form to avoid stale closure on users
      if(apiUsers?.length)setUsers(prev=>fusionnerComptes(prev,apiUsers));
      // Load tickets and closures from backend
      try{const salesData=await API.sales.list({limit:200});if(salesData?.length)setTickets(norm.sales(salesData));}catch(e){console.warn("Chargement ventes échoué:",e.message);}
      try{const closData=await API.fiscal.closures();if(closData?.length)setClosures(closData.map(normClosure));}catch(e){console.warn("Chargement clôtures échoué:",e.message);}
      // Load avoirs from server
      try{const avoirsData=await API.returns.list({limit:500});if(avoirsData?.length){
        const backend=norm.avoirs(avoirsData);const nums=new Set(backend.map(a=>a.avoirNumber));
        // Fusion (anti-perte) : on conserve les avoirs OFFLINE (sans code-barres backend)
        // pas encore présents côté serveur, au lieu d'écraser toute la liste locale.
        setAvoirs(prev=>{const localUnsynced=(prev||[]).filter(a=>a.avoirNumber&&!nums.has(a.avoirNumber)&&!a.barcode);return[...backend,...localUnsynced];});
      }}catch(e){/* keep localStorage avoirs */}
      try{const ctr=await API.returns.counter();if(ctr?.seq)setAvoirSeq(ctr.seq);}catch(e){console.warn("Chargement compteur avoirs échoué:",e.message);}
      // LS-04/05/06/07: reload audit, JET, stock movements, clock from API
      try{const auditData=await API.audit.list({limit:1000});if(auditData?.length)setAudit(auditData);}catch(e){/* keep localStorage audit */}
      try{const jetData=await API.audit.jet();if(jetData?.length)setJet(jetData);}catch(e){/* keep localStorage jet */}
      try{const movesData=await API.stock.movements({limit:500});if(movesData?.length)setStockMoves(movesData);}catch(e){/* keep localStorage stockMoves */}
      try{const clockData=await API.audit.clock();if(clockData?.length)setClockEntries(clockData);}catch(e){/* keep localStorage clock */}
      try{const phData=await API.pricehistory.list({limit:500});if(phData?.length)setPriceHistory(norm.priceHistories(phData));}catch(e){/* keep localStorage */}
      try{const retData=await API.retouches.list();if(retData?.length)setRetoucheBons(retData.map(r=>({id:r.id,num:r.retouche_number,shortCode:r.short_code||(r.retouche_number||"").slice(-4)||"",client:r.client||"",phone:r.phone||"",seller:r.seller||"",items:(r.items||[]).map(i=>({desc:i.description||i.desc||"",price:i.price})),dateRetrait:r.date_retrait,total:parseFloat(r.total_ttc)||0,barcode:r.barcode,date:r.created_at,status:r.status})));}catch(e){/* keep localStorage retouches */}
      try{await reloadTenues();}catch(e){/* keep localStorage tenues */}
      try{await reloadCashMovements();}catch(e){/* keep localStorage cash movements */}
      try{await reloadCommissions();}catch(e){/* base commissions : repli calcul local */}
    }catch(e){
      console.warn("Chargement données échoué:",e.message);
      if(e.status===401||e.message?.includes("401")||e.message?.includes("Unauthorized")){setCurrentUser(null);API.clearToken();}
      else restaurerCacheRef.current();
    }
  },[]);
  useEffect(()=>{
    const token=API.getToken();if(!token||!currentUser)return;
    // Multi-store: reload stores list on reconnect
    API.stores.list().then(s=>{if(s?.length)setStores(s);}).catch(()=>{});
    loadAllData();
  },[currentUser]);

  // ══ Retry pending sync when back online ══
  const clearPendingSync=useCallback(()=>{
    const critiques=pendingSync.filter(a=>SYNC_CRITIQUE.includes(a.type));
    setPendingSync(critiques);
    notify(critiques.length?`File vidée — ${critiques.length} vente(s)/opération(s) fiscale(s) conservée(s) jusqu'à leur enregistrement`:"File de synchronisation vidée",critiques.length?"warn":"info");
  },[notify,pendingSync]);
  // Une seule synchronisation à la fois (avant : un 2e passage pouvait démarrer sur la même file
  // et renvoyer la même vente — doublon fiscal).
  const syncEnCours=useRef(false);
  // Relance PÉRIODIQUE : l'effet ne se redéclenchait que si le NOMBRE d'éléments changeait ; une
  // vente dont l'envoi avait échoué une fois restait bloquée jusqu'au rechargement — et le Z était
  // refusé (« vente(s) hors-ligne pas encore envoyée(s) », MCS, 27/10/2026).
  const[syncTick,setSyncTick]=useState(0);
  const retrySync=useCallback(()=>setSyncTick(t=>t+1),[]);
  useEffect(()=>{if(!pendingSync.length)return;const t=setInterval(()=>setSyncTick(x=>x+1),45000);return()=>clearInterval(t);},[pendingSync.length]);
  useEffect(()=>{if(!isOnline||!pendingSync.length||!API.getToken())return;
    // Debounce — ne pas retenter en boucle
    const timer=setTimeout(async()=>{if(syncEnCours.current)return;syncEnCours.current=true;
      const lot=pendingSync;const failed=[];let synced=0;
      try{
      for(const action of lot){
        try{
          if(action.type==="updateUser")await API.auth.updateUser(action.userId,action.data);
          else if(action.type==="createUser")await API.auth.createUser(action.data);
          else if(action.type==="deleteUser")await API.auth.deleteUser(action.userId);
          else if(action.type==="updateSettings")await API.settings.update(action.data);
          else if(action.type==="openRegister"){const r=await API.settings.openRegister(action.data.openingAmount);
            // la session ouverte hors-ligne reçoit enfin son identifiant serveur (sinon sa fermeture n'était jamais envoyée)
            if(r?.id)setCashReg(prev=>prev&&!prev.id?{...prev,id:r.id,openingAmount:r.alreadyOpen?(parseFloat(r.opening_amount)||prev.openingAmount):prev.openingAmount}:prev);}
          else if(action.type==="closeRegister")await API.settings.closeRegister(action.data.registerId,{closingCash:action.data.closingCash??null,closingCard:action.data.closingCard??null});
          else if(action.type==="offlineSale")await API.sales.checkout(action.data);
          // Clôture et carte cadeau : si un passage précédent a été enregistré par le serveur mais que
          // la réponse s'est perdue (coupure pendant l'envoi), le renvoi est refusé « déjà fait » (409).
          // Avant : l'opération restait en file, en rouge, pour toujours. On vérifie que c'est bien
          // la même avant de la retirer.
          else if(action.type==="offlineClosure"){try{await API.fiscal.closure(action.data);}
            catch(e){if(e.status!==409||e.data?.complementPossible)throw e;
              notify(`Clôture hors-ligne déjà enregistrée par le serveur : ${e.message}`,"info");}}
          else if(action.type==="offlineAvoir"){await API.returns.create(action.data);/* FE-08: backend handles restock — no local increment here */}
          else if(action.type==="consumeAvoir")await API.returns.consume(action.data.avoirNumber,action.data.amount);
          else if(action.type==="createGiftCard"){try{await API.giftcards.create(action.data);}
            catch(e){if(e.status!==409)throw e;
              const gc=await API.giftcards.get(action.data.code).catch(()=>null);
              const memeCarte=gc&&Math.abs(parseFloat(gc.initial_amount??gc.initialAmount)-Number(action.data.initialAmount))<0.005
                &&(!gc.store_id||!API.getStoreId()||gc.store_id===API.getStoreId());
              if(!memeCarte)throw e;}}
          else if(action.type==="useGiftCard")await API.giftcards.use(action.data.code,action.data.amount);
          else if(action.type==="parkCart")await API.parked.save(action.data);
          else if(action.type==="updatePrice")await API.products.update(action.data.productId,{price:action.data.price});
          else if(action.type==="priceChange")await API.pricehistory.create(action.data);
          else if(action.type==="createRetouche")await API.retouches.create(action.data);
          else if(action.type==="audit")await API.audit.create(action.data.action,action.data.detail,action.data.reference);
          else if(action.type==="jet")await API.audit.createJet(action.data.eventType,action.data.detail);
          else{failed.push({...action,retries:(action.retries||0)+1,lastError:"Type inconnu"});continue;}
          synced++;
        }catch(e){
          const retries=(action.retries||0)+1;
          // Une vente, un avoir, une cloture ou un mouvement de carte cadeau n'est JAMAIS abandonne :
          // il reste en file (signale en rouge) tant que le serveur ne l'a pas enregistre.
          if(SYNC_CRITIQUE.includes(action.type))failed.push({...action,retries,lastError:e.message});
          // Abandon après 3 tentatives — l'action est probablement invalide (ex: password ****)
          else if(retries>=3){console.warn(`Sync abandonné après ${retries} tentatives:`,action.type,e.message);
          }else{failed.push({...action,retries,lastError:e.message});}
        }
      }
      // On ne retire de la file QUE les éléments traités par ce passage : ce qui a été ajouté pendant
      // la synchro (nouvelle vente hors-ligne…) est conservé (avant : la file entière était remplacée).
      setPendingSync(prev=>[...failed,...prev.filter(a=>!lot.includes(a))]);
      if(synced>0){
        notify(`${synced} modification(s) synchronisée(s) avec le serveur`,"success");
        // Rafraichir les produits (stock) apres sync d'avoirs ou ventes
        try{const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){console.warn("Rafraîchissement produits échoué:",e.message);}
      }
      const bloquees=failed.filter(f=>SYNC_CRITIQUE.includes(f.type)&&f.retries>=3);
      if(bloquees.length)notify(`${bloquees.length} vente(s)/opération(s) refusée(s) par le serveur et conservée(s) sur cet appareil : ${bloquees[0].lastError}. Contactez le support, ne videz pas les données.`,"danger");
      else if(failed.length>0&&failed.some(f=>f.retries<3))notify(`${failed.length} synchro(s) en attente — nouvelle tentative prochainement`,"warn");
      }finally{syncEnCours.current=false;}
    },2000);// 2s debounce
    return()=>clearTimeout(timer);
  },[isOnline,pendingSync.length,syncTick]);// eslint-disable-line react-hooks/exhaustive-deps

  // NF525: JET — Journal des Événements Techniques conforme
  // Champs requis: ID, ID_SOC, ID_CAISSE, NUMERO_JET, CODE_JET, DESCRIPTIF, CODE_UTIL, TYPE_JET, DATETIME, INFO, SIGNATURE
  const jetSeqRef=useRef(()=>{try{return parseInt(localStorage.getItem("caissepro_jetseq"))||0;}catch(e){return 0;}});
  const lastJetHashRef=useRef(()=>{try{return localStorage.getItem("caissepro_lastjethash")||"0".repeat(64);}catch(e){return"0".repeat(64);}});
  // NF525 JET event codes mapping
  const JET_CODES={SYS_START:80,SYS_STOP:81,LOGIN:100,LOGOUT:101,VENTE:200,VOID_LINE:210,VOID_SALE:220,AVOIR:230,
    PARAM_CHANGE:410,PRICE_CHANGE:411,EXPORT:20,ARCHIVE:30,CLOTURE:50,CLOTURE_ANNUELLE:60,
    INTEGRITY_FAIL:90,SEQ_BREAK:95,VERSION_CHANGE:250,FISCAL_CONTROL:280,COMPANY_CHANGE:410,
    DUPLICATA:300,FACTURE:310,RETOUCHE:320,IMPORT:330,CAISSE:340,CLOCK_IN:350,CLOCK_OUT:351,
    LOGIN_OFFLINE:102,ERROR:900};
  const addJET=useCallback(async(t,d)=>{
    const seqVal=typeof jetSeqRef.current==="function"?jetSeqRef.current():jetSeqRef.current;
    const lastH=typeof lastJetHashRef.current==="function"?lastJetHashRef.current():lastJetHashRef.current;
    const seq=seqVal+1;
    const dt=new Date().toISOString();
    const codeJet=JET_CODES[t]||999;
    const socId=settings.siret||CO.siret||"000000000";
    const caisseId=currentStore?.id||cashReg?.id||"CAISSE-01";
    const userId=currentUser?.id||currentUser?.name||"SYS";
    // NF525: signature SHA-256 chaînée pour le JET
    const hashInput=`${lastH}|${seq}|${codeJet}|${t}|${dt}|${d}|${userId}`;
    const hash=await sha256(hashInput);
    const fingerprint=hash.slice(0,16).toUpperCase();
    jetSeqRef.current=seq;lastJetHashRef.current=hash;
    try{localStorage.setItem("caissepro_jetseq",String(seq));localStorage.setItem("caissepro_lastjethash",hash);}catch(e){}
    const entry={id:Date.now(),seq,date:dt,type:t,codeJet,detail:d,
      user:userId,userName:currentUser?.name||"Sys",
      socId,caisseId,hash,fingerprint};
    setJet(p=>[entry,...p]);
    if(API.getToken())API.audit.createJet(t,d).catch(()=>{addPendingSync({type:"jet",data:{eventType:t,detail:d}});});
  },[currentUser,currentStore,cashReg,settings.siret,addPendingSync]);
  const addAudit=useCallback((a,d,r)=>{
    setAudit(p=>[{id:Date.now(),date:new Date().toISOString(),action:a,detail:d,ref:r,user:currentUser?.name||"—"},...p]);
    if(API.getToken())API.audit.create(a,d,r).catch(()=>{addPendingSync({type:"audit",data:{action:a,detail:d,reference:r}});});
  },[currentUser,addPendingSync]);
  const perm=useCallback(()=>currentUser?PERMS[currentUser.role]||PERMS.cashier:PERMS.cashier,[currentUser]);
  // NF525: JET — événement de démarrage système + vérification séquence
  useEffect(()=>{
    addJET("SYS_START",`Démarrage Tech in Cash v${CO.ver}`);
    // NF525: Vérification intégrité séquence tickets au démarrage (code 95)
    if(tickets.length>1){
      const sorted=[...tickets].sort((a,b)=>(a.seq||0)-(b.seq||0)).filter(t=>t.seq);
      for(let i=1;i<sorted.length;i++){
        if(sorted[i].seq-sorted[i-1].seq>1){
          addJET("SEQ_BREAK",`Rupture séquence détectée: ticket seq ${sorted[i-1].seq} → ${sorted[i].seq} (manque ${sorted[i].seq-sorted[i-1].seq-1} entrée(s))`);
          break;// Log une seule fois au démarrage
        }
      }
    }
    // NF525: Détection changement de version logicielle (code 250)
    try{const lastVer=localStorage.getItem("caissepro_last_version");
      if(lastVer&&lastVer!==CO.ver)addJET("VERSION_CHANGE",`Version ${lastVer} → ${CO.ver}`);
      localStorage.setItem("caissepro_last_version",CO.ver);}catch(e){}
  },[]);// eslint-disable-line react-hooks/exhaustive-deps
  // saveSettingsToAPI with JET logging (addJET must be declared first)
  const saveSettingsToAPI=useCallback(async(newSettings)=>{
    // NF525: détecter les modifications de données société (code 410)
    const companyFields=["name","address","postalCode","city","siret","tvaIntra","phone","legalForm","capital","invoiceCompanyName","invoiceHeadOffice","invoiceRcs"];
    const changed=companyFields.filter(f=>newSettings[f]!==undefined&&newSettings[f]!==settings[f]);
    if(changed.length>0)addJET("COMPANY_CHANGE",`Modification données société: ${changed.map(f=>`${f}: ${settings[f]||"(vide)"} → ${newSettings[f]}`).join(", ")}`);
    else addJET("PARAM_CHANGE",`Modification paramètres: ${Object.keys(newSettings).join(", ")}`);
    return saveSettingsToAPI_base(newSettings);
  },[addJET,saveSettingsToAPI_base,settings]);

  // Enregistre ET notifie honnetement : succes seulement si le serveur a accepte,
  // avertissement si des champs ont ete ignores, erreur sinon.
  const saveSettingsNotify=useCallback(async(newSettings,libelle)=>{
    const r=await saveSettingsToAPI(newSettings);
    if(!r.ok){notify(`${libelle} : non enregistré — ${r.error||"serveur indisponible"}`,"error");return r;}
    if(r.ignoredKeys&&r.ignoredKeys.length){
      notify(`${libelle} : enregistré, sauf ${r.ignoredKeys.length} champ(s) non pris en charge (${r.ignoredKeys.slice(0,3).join(", ")})`,"warn");
      return r;
    }
    notify(`${libelle} enregistré(s)`,"success");
    return r;
  },[saveSettingsToAPI,notify]);

  const[offlineMode,setOfflineMode]=useState(false);
  // NF525: Mode formation/test — les données sont marquées FACTICE
  // ══ MODE FORMATION (NF525) ══
  // Avant : simple etat React -> un rechargement de page (F5, mise a jour, crash) remettait
  // la caisse en PRODUCTION sans prevenir, et les ventes d'entrainement suivantes devenaient
  // de vraies ventes fiscales, immuables. Desormais :
  //  - l'etat survit au rechargement (stockage local de l'appareil, propre a cette caisse) ;
  //  - il expire seul au bout de TRAINING_MAX_H heures (un mode oublie ne doit pas avaler les
  //    vraies ventes du lendemain) ;
  //  - chaque changement, y compris automatique, est trace dans le JET ;
  //  - un bandeau permanent l'affiche sur tous les ecrans de caisse.
  const TRAINING_KEY="caissepro_training";const TRAINING_MAX_H=8;
  const lireFormation=()=>{try{const t=JSON.parse(localStorage.getItem(TRAINING_KEY)||"null");
    return t&&t.active?t:null;}catch(e){return null;}};
  const[trainingMode,setTrainingModeRaw]=useState(()=>{const t=lireFormation();
    return TRAINING_AVAILABLE&&!!(t&&Date.now()<t.expiresAt);});
  const[trainingInfo,setTrainingInfo]=useState(()=>lireFormation());
  const setTrainingMode=useCallback((on)=>{
    const actif=TRAINING_AVAILABLE&&!!on;
    setTrainingModeRaw(actif);
    try{
      if(actif){const info={active:true,since:Date.now(),expiresAt:Date.now()+TRAINING_MAX_H*3600*1000,
          by:(()=>{try{return JSON.parse(sessionStorage.getItem("caissepro_user")||"{}").name||"";}catch(e){return"";}})()};
        localStorage.setItem(TRAINING_KEY,JSON.stringify(info));setTrainingInfo(info);}
      else{localStorage.removeItem(TRAINING_KEY);setTrainingInfo(null);}
    }catch(e){}
  },[]);
  // Verification au chargement (apres un rechargement de page, une mise a jour, un crash)
  const formationVerifiee=useRef(false);
  useEffect(()=>{
    if(formationVerifiee.current||!currentUser)return;formationVerifiee.current=true;
    const t=lireFormation();if(!t)return;
    if(!TRAINING_AVAILABLE){
      setTrainingMode(false);
      addJET("PARAM_CHANGE",`Mode formation retiré de la caisse — appareil remis en production (formation active depuis ${new Date(t.since).toLocaleString("fr-FR")})`);
      notify("Le mode formation a été retiré : la caisse est en PRODUCTION, toutes les ventes sont réelles. Pour s'entraîner : demo.techincash.app","warn");
    }else if(Date.now()>=t.expiresAt){
      setTrainingMode(false);
      addJET("PARAM_CHANGE",`Mode formation expiré automatiquement (actif depuis ${new Date(t.since).toLocaleString("fr-FR")}) — retour en production`);
      notify("Mode formation expiré : la caisse est revenue en PRODUCTION. Les prochaines ventes sont réelles.","warn");
    }else{
      addJET("PARAM_CHANGE",`Mode formation toujours actif après rechargement (depuis ${new Date(t.since).toLocaleString("fr-FR")})`);
      notify("Mode formation toujours ACTIF : les ventes ne sont pas comptabilisées.","warn");
    }
  },[currentUser,addJET,notify,setTrainingMode]);
  // Expiration en cours de journee, sans attendre un rechargement
  useEffect(()=>{
    if(!trainingMode||!trainingInfo)return;
    const reste=trainingInfo.expiresAt-Date.now();
    const id=setTimeout(()=>{
      setTrainingMode(false);
      addJET("PARAM_CHANGE","Mode formation expiré automatiquement — retour en production");
      notify("Mode formation expiré : la caisse est revenue en PRODUCTION.","warn");
    },Math.max(0,reste));
    return()=>clearTimeout(id);
  },[trainingMode,trainingInfo,addJET,notify,setTrainingMode]);

  // ══ Load store data after selecting a store ══
  const loadStoreData=useCallback(async()=>{
    try{
      const[prods,custs,prms,setts,apiUsers,apiSales,apiCounter]=await Promise.all([API.products.list(),API.customers.list(),API.settings.promos(),API.settings.get(),API.auth.users().catch(()=>null),API.sales.list({limit:200}).catch(()=>null),API.fiscal.counter().catch(()=>null)]);
      loadVariantOrderFromSettings(setts);
      if(setts?.csvColumnMapping){try{localStorage.setItem("caissepro_csv_column_mapping",JSON.stringify(setts.csvColumnMapping));}catch(e){}}
      autoImportSizesFromProducts(prods);
      setProducts(norm.products(prods));setCustomers(norm.customers(custs));setPromos(prms);setSettings(s=>({...s,...setts}));
      // MED-13: Use functional state updates to avoid stale closure on tickets/users
      if(apiSales&&Array.isArray(apiSales)){const mapped=apiSales.map(s=>({...s,ticketNumber:s.ticketNumber||s.ticket_number,totalHT:parseFloat(s.total_ht||s.totalHT)||0,totalTVA:parseFloat(s.total_tva||s.totalTVA)||0,totalTTC:parseFloat(s.total_ttc||s.totalTTC)||0,date:s.date||s.created_at,userName:s.userName||s.user_name,paymentMethod:s.paymentMethod||s.payment_method,customerName:s.customerName||s.customer_name,fingerprint:s.fingerprint}));
        setTickets(prev=>{const localOnly=prev.filter(lt=>lt.hash==="LOCAL"||!mapped.find(as=>as.ticketNumber===lt.ticketNumber));return[...localOnly,...mapped].sort((a,b)=>new Date(b.date||b.createdAt||0)-new Date(a.date||a.createdAt||0)).slice(0,500);});}
      if(apiCounter&&!Array.isArray(apiCounter)){const seq=apiCounter.ticket_seq??apiCounter.seq??0;setTSeq(seq);if(apiCounter.last_hash||apiCounter.lastHash)setLastHash(apiCounter.last_hash||apiCounter.lastHash);if(apiCounter.grand_total!=null||apiCounter.grandTotal!=null)setGt(parseFloat(apiCounter.grand_total??apiCounter.grandTotal));}
      if(apiUsers&&apiUsers.length)setUsers(prev=>fusionnerComptes(prev,apiUsers));
      // Charger gift cards, paniers suspendus, favoris et footfall depuis le backend
      try{const gcs=await API.giftcards.list();if(gcs&&Array.isArray(gcs))setGiftCards(gcs.map(g=>({id:g.id,code:g.code,initialAmount:parseFloat(g.initial_amount||0),balance:parseFloat(g.remaining||0),createdDate:g.created_at,customerName:g.customer_name||"",barcode:g.barcode||null,transactions:g.transactions||[]})));}catch(e){console.warn("Chargement cartes cadeaux échoué:",e.message);}
      // les paniers mis en attente HORS-LIGNE (pas encore envoyés) sont conservés à côté de la liste serveur
      try{const pks=await API.parked.list();if(pks&&Array.isArray(pks))setParked(prev=>[...prev.filter(x=>x.local),...pks.map(p=>({id:p.id,date:p.created_at,items:p.items||[],
        // le client et la remise panier sont relus du serveur (avant : remis a zero)
        customer:null,customerId:p.customer_id||null,customerName:p.customer_name||null,
        gDiscPct:parseFloat(p.global_discount_pct)||0,gDiscAmt:parseFloat(p.global_discount_amount)||0,name:p.name}))]);}catch(e){console.warn("Chargement paniers suspendus échoué:",e.message);}
      // LOW-4: Load favorites and footfall from API
      try{const favs=await API.favorites.list();if(Array.isArray(favs))setFavorites(favs);}catch(e){console.warn("Chargement favoris échoué:",e.message);}
      try{const ff=await API.footfall.list();if(Array.isArray(ff))setFootfall(ff);}catch(e){console.warn("Chargement footfall échoué:",e.message);}
    }catch(e){console.warn("Chargement données magasin échoué:",e.message);restaurerCacheRef.current();}
  },[]);

  // ══ Select a store (called after login or from dashboard store switcher) ══
  const selectStore=useCallback(async(store)=>{
    setCurrentStore(store);
    setViewingStoreId(store.id);
    await loadStoreData();
    notify(`Magasin: ${store.name}`,"success");
  },[setCurrentStore,loadStoreData,notify]);

  // ══ Dashboard: switch viewed store (reloads data for that store) ══
  const switchViewingStore=useCallback(async(storeId)=>{
    setViewingStoreId(storeId);
    setStoreId(storeId==="all"?null:storeId);
    // Reload ALL data for the new store context
    try{
      const[prods,apiSales,setts,closData,apiCounter]=await Promise.all([
        API.products.list(),
        API.sales.list({limit:200}).catch(()=>null),
        API.settings.get().catch(()=>null),
        API.fiscal.closures().catch(()=>null),
        API.fiscal.counter().catch(()=>null),
      ]);
      if(prods)setProducts(norm.products(prods));
      if(apiSales&&Array.isArray(apiSales))setTickets(norm.sales(apiSales).sort((a,b)=>new Date(b.date||0)-new Date(a.date||0)).slice(0,500));
      if(setts)setSettings(s=>({...s,...setts}));
      // Meme normalisation qu'au chargement (montants NUMERIC en chaines, Z complementaire...)
      if(closData?.length)setClosures(closData.map(normClosure));
      else setClosures([]);
      if(apiCounter&&!Array.isArray(apiCounter)){const seq=apiCounter.ticket_seq??apiCounter.seq??0;setTSeq(seq);if(apiCounter.last_hash||apiCounter.lastHash)setLastHash(apiCounter.last_hash||apiCounter.lastHash);if(apiCounter.grand_total!=null||apiCounter.grandTotal!=null)setGt(parseFloat(apiCounter.grand_total??apiCounter.grandTotal));}
      else{setTSeq(0);setLastHash("0".repeat(64));setGt(0);}
      // Alertes de stock : calculees depuis les produits (useMemo stockAlerts). Avant, un appel a
      // setStockAlerts (inexistant) faisait echouer la fin du changement de magasin en silence.
    }catch(e){console.warn("Erreur chargement magasin:",e.message);}
    const storeName=storeId==="all"?"Tous les magasins":stores.find(s=>s.id===storeId)?.name||"";
    notify(`Vue: ${storeName}`,"info");
  },[stores,notify]);

  // ══ Cache de l'appareil (mode hors-ligne) ══
  // Catalogue et promos gardes dans IndexedDB (cacheLocal.js) a chaque changement, relus seulement
  // si le chargement depuis l'API echoue (rechargement ou redemarrage pendant une coupure). Les
  // clients n'y sont PAS (donnees personnelles : serveur uniquement, cf. H5/RGPD).
  const etatCache=useRef({products:[],promos:[]});etatCache.current={products,promos};
  useEffect(()=>{if(!products.length)return;
    const t=setTimeout(()=>{ecrireCache("donnees-magasin",{storeId:API.getStoreId(),products,promos,at:new Date().toISOString()});},2000);
    return()=>clearTimeout(t);},[products,promos]);
  const restaurerCacheRef=useRef(async()=>{});
  restaurerCacheRef.current=async()=>{
    if(etatCache.current.products.length)return;
    const c=await lireCache("donnees-magasin");
    if(!c?.products?.length)return;
    setProducts(c.products);if(Array.isArray(c.promos))setPromos(c.promos);
    notify(`Catalogue de l'appareil utilisé (enregistré le ${new Date(c.at).toLocaleString("fr-FR")}) : stocks et prix peuvent avoir changé depuis`,"warn");
  };
  // Reconnexion automatique apres une connexion hors-ligne, des que l'API repond (identifiants
  // gardes en MEMOIRE seulement, effaces par la reconnexion ou la deconnexion). Refus du serveur
  // (code change, compte desactive) -> deconnexion : l'acces hors-ligne ne survit pas au serveur.
  const identifiantsHorsLigne=useRef(null);
  const logoutRef=useRef(()=>{});
  const loginRef=useRef(null);
  useEffect(()=>{if(!offlineMode)return;
    // Sonde d'abord le serveur : toujours injoignable -> rien (avant tout appel a login, qui
    // reecrirait LOGIN_OFFLINE au JET a chaque tentative)
    const essayer=async()=>{const id=identifiantsHorsLigne.current;if(!id||!loginRef.current)return;
      let res;
      try{res=await API.auth.login(id.n,id.pw);}
      catch(e){if(!(e.status&&e.status<500))return;
        identifiantsHorsLigne.current=null;logoutRef.current();
        notify("Reconnexion refusée par le serveur (code changé ou compte désactivé) : reconnectez-vous","error");return;}
      await loginRef.current(id.n,id.pw,res);};
    if(isOnline)essayer();
    const iv=setInterval(essayer,60000);return()=>clearInterval(iv);},[offlineMode,isOnline]);// eslint-disable-line react-hooks/exhaustive-deps
  const login=async(n,pw,reponseServeur)=>{
    // Essai API d'abord (reponseServeur : deja obtenue par la reconnexion automatique)
    try{const res=reponseServeur||await API.auth.login(n,pw);API.setToken(res.token);setCurrentUser(res.user);
      // Multi-store: récupérer les magasins de l'utilisateur
      const userStores=res.stores||[];
      setStores(userStores);
      // Si un seul magasin, le sélectionner automatiquement
      if(userStores.length===1){
        setCurrentStore(userStores[0]);setViewingStoreId(userStores[0].id);
        setStoreId(userStores[0].id);
        await loadStoreData();
      } else if(userStores.length>1){
        // Sélectionner le magasin principal par défaut
        const primary=userStores.find(s=>s.isPrimary)||userStores[0];
        setCurrentStore(primary);setViewingStoreId(primary.id);
        setStoreId(primary.id);
        await loadStoreData();
      } else {
        // Pas de magasins assignés — charger les données sans filtre (rétrocompatibilité)
        await loadStoreData();
      }
      // Empreinte du PIN gardee sur l'appareil pour une future connexion hors-ligne (calcul en
      // arriere-plan : ne retarde pas l'ouverture de la caisse)
      hashPinFort(pw).then(empreinte=>setUsers(prev=>{const autres=prev.filter(u=>u.id!==res.user.id&&u.name!==res.user.name);
        return[...autres,{id:res.user.id,name:res.user.name,role:res.user.role,pin:empreinte,apiSynced:true}];})).catch(()=>{});
      identifiantsHorsLigne.current=null;
      setOfflineMode(false);setFiscalWarning(false);/* JET LOGIN écrit par le serveur (routes/auth.js) : plus de doublon */notify("Connecté au serveur","success");return{ok:true,stores:userStores};
    }catch(e){
      // Le SERVEUR a repondu (code faux, compte desactive, trop d'essais...) : jamais de bascule
      // hors-ligne. Avant, toute erreur y basculait : un PIN change ou un compte desactive serait
      // reste utilisable sur la tablette grace a l'empreinte gardee.
      // (5xx = API arretee derriere nginx, 502 : traitee comme une coupure)
      if(e.status&&e.status<500){notify(e.status===401?"Code incorrect":e.message,"error");return{ok:false,refuse:true};}
      console.warn("API injoignable, tentative de connexion hors-ligne:",e.message);
      // Hors-ligne : uniquement avec l'empreinte gardee apres une connexion EN LIGNE reussie sur cet appareil
      let localUser=null;
      for(const u of users){if(u.name===n&&u.pin&&u.pin!=="****"&&await verifyPin(pw,u.pin)){localUser=u;break;}}
      if(localUser){setCurrentUser({id:localUser.id,name:localUser.name,role:localUser.role});
        // catalogue et promos : ceux deja en memoire, sinon ceux gardes sur l'appareil
        await restaurerCacheRef.current();
        identifiantsHorsLigne.current={n,pw};   // reconnexion automatique au retour du reseau (memoire seulement)
        setOfflineMode(true);setFiscalWarning(true);addJET("LOGIN_OFFLINE",n);
        notify("Mode hors-ligne — chaîne fiscale non sécurisée, synchronisez dès que possible","warn");return{ok:true,stores:[]};}
      notify(users.some(u=>u.name===n&&u.pin&&u.pin!=="****")?"Hors ligne : code incorrect"
        :"Hors ligne : ce compte ne s'est encore jamais connecté sur cet appareil — connexion impossible sans internet","error");
      return{ok:false};}};
  loginRef.current=login;
  const logout=async()=>{
    // Le mode formation ne survit pas a la fin de session : le caissier suivant doit
    // demarrer en production, et le changement est trace.
    // NF525 : on ATTEND l'envoi des evenements JET AVANT d'effacer le jeton. Avant, le jeton
    // etait efface pendant le calcul de l'empreinte : l'evenement LOGOUT n'atteignait jamais
    // le serveur (le journal fiscal ne contenait aucune deconnexion).
    try{
      if(trainingMode){setTrainingMode(false);await addJET("PARAM_CHANGE",`Mode formation désactivé à la déconnexion de ${currentUser?.name||"?"}`);}
      await addJET("LOGOUT",currentUser?.name);
    }catch(e){/* la deconnexion ne doit jamais etre bloquee par le journal */}
    identifiantsHorsLigne.current=null;
    API.clearToken();setCurrentUser(null);setCurrentStore(null);setStores([]);setViewingStoreId(null);setCart([]);setGDiscPct(0);setGDiscAmt(0);setSelCust(null);setOfflineMode(false);};
  logoutRef.current=logout;

  // H1/H2 fix: Auto-logout on token expiration
  useEffect(()=>{setOnAuthExpired(()=>{notify("Session expirée — veuillez vous reconnecter","error");logout();});return()=>setOnAuthExpired(null);},[]);

  // Cart
  // Produit vendu au poids (the en vrac) : pas d'ajout direct, la caisse demande d'abord le poids
  // (fenetre de pesee de l'ecran Vente). Vaut pour la grille, le scan et les favoris.
  const[pesee,setPesee]=useState(null);
  // Epicerie : le lot qui part en premier a sa DLC passee -> interdit a la vente, on prévient
  const alerteDlc=(p,v)=>{const perime=estEpicerie(settings)?lotDlcDepassee(lots,v):null;
    if(perime)notify(`⚠ ${p.name} : DLC dépassée (lot ${perime.numero||"sans n°"}, ${libelleDate(perime.date_limite)}). Ne pas vendre : retirez le lot dans Stock > Dates limites.`,"error");};
  const addToCart=(p,v)=>{
    alerteDlc(p,v);
    if(venduAuPoids(p)){setPesee({product:p,variant:v});return;}
    setCart(prev=>{const i=prev.findIndex(c=>c.product.id===p.id&&c.variant?.id===v?.id);
    if(i>=0){const n=[...prev];n[i]={...n[i],quantity:n[i].quantity+1};return n;}return[...prev,{product:p,variant:v,quantity:1,discount:0,isCustom:false}];});};
  // Ligne pesee : quantite 1, prix = prix catalogue x poids / poids de reference, poids dans la
  // contenance. Meme the pese deux fois = une seule ligne, poids additionnes.
  // opts.prix : prix imprimé par une balance étiquetteuse (étiquette « prix ») — ajouté tel quel
  const addPeseeAuPanier=(p,v,grammes,opts={})=>{const g=Math.round(Number(grammes));if(!(g>0)||!venduAuPoids(p))return false;
    setCart(prev=>{const i=prev.findIndex(c=>c.product.id===p.id&&c.variant?.id===v?.id);
      const total=g+(i>=0?Number(prev[i].variant?.poidsG)||0:0);
      const prix=opts.prix!=null?Math.round(((i>=0?Number(prev[i].product.price)||0:0)+Number(opts.prix))*100)/100:prixPese(p,total);
      const ligne={...(i>=0?prev[i]:{discount:0,isCustom:false}),quantity:1,
        product:{...p,price:prix},variant:{...v,size:libellePoids(total),poidsG:total}};
      if(i>=0){const n=[...prev];n[i]=ligne;return n;}return[...prev,ligne];});
    setPesee(null);return true;};
  // Identifiant unique par ligne : une retouche a plusieurs prestations ajoute ses lignes dans le
  // meme instant -> avec Date.now() seul, elles partageaient l'id (suppression/remise sur toutes).
  const customSeq=useRef(0);
  const addCustomItem=(name,price,taxRate)=>{const k=`${Date.now().toString(36)}-${++customSeq.current}`;
    setCart(p=>[...p,{product:{id:`custom-${k}`,name,sku:"DIVERS",price,costPrice:0,taxRate,category:"Divers"},variant:{id:`cv-${k}`,color:"—",size:"—",ean:""},quantity:1,discount:0,isCustom:true}]);};
  // Trace NF525 d'une ligne retirée : article, déclinaison, quantité et montant (avant : l'id seul)
  const decrireLigne=(c,q)=>`${c.product?.name||"?"} ${c.variant?.color||""}/${c.variant?.size||""} ×${q??c.quantity} — ${((c.product?.price||0)*(q??c.quantity)).toFixed(2)}€`;
  const removeFromCart=(pid,vid,reason)=>{const ligne=cart.find(c=>c.product.id===pid&&(c.variant?.id===vid||(!vid&&!c.variant?.id)));
    const txt=`Suppression ligne : ${ligne?decrireLigne(ligne):pid}${reason?` — Motif: ${reason}`:""}`;
    addAudit("VOID_LINE",txt,pid);addJET("VOID_LINE",txt);
    // ligne exacte uniquement (avant : sans variante, toutes les lignes du produit partaient)
    setCart(p=>p.filter(c=>!(c.product.id===pid&&(c.variant?.id===vid||(!vid&&!c.variant?.id)))));};
  const voidSale=(reason)=>{if(cart.length){addAudit("VOID_SALE",`Annulation panier: ${cart.length} articles — Motif: ${reason||"Non spécifié"}`);addJET("VOID_SALE",`Annulation panier ${cart.length} art. — ${reason||"Non spécifié"}`);setCart([]);setGDiscPct(0);setGDiscAmt(0);setSelCust(null);setSelectedAvoir(null);setPromoCode("");setSaleNote("");}};
  const updateQty=(pid,vid,q)=>{if(q<1)return removeFromCart(pid,vid);
    // Ligne pesee : la quantite reste 1 (on repese pour changer le poids)
    if(cart.some(c=>c.product.id===pid&&c.variant?.id===vid&&c.variant?.poidsG))return;
    // Baisse de quantité = retrait partiel : tracé comme une suppression de ligne (NF525)
    const ligne=cart.find(c=>c.product.id===pid&&c.variant?.id===vid);
    if(ligne&&q<ligne.quantity){const txt=`Quantité réduite ${ligne.quantity} → ${q} : ${decrireLigne(ligne,ligne.quantity-q)}`;addAudit("VOID_LINE",txt,pid);addJET("VOID_LINE",txt);}
    // Remise en € de la ligne : ramenée à la nouvelle quantité (même remise PAR ARTICLE) — sinon
    // 10 € sur 5 articles devenaient 10 € sur 1 article (100 %) en baissant la quantité.
    setCart(p=>p.map(c=>c.product.id===pid&&c.variant?.id===vid?{...c,quantity:q,
      ...(c.discountAmount&&c.quantity>0&&q<c.quantity?{discountAmount:Math.round(c.discountAmount*q/c.quantity*100)/100}:{})}:c));};
  // Remise de ligne cumulable : pct (%) puis amt (euros TTC sur la ligne entiere)
  const updateItemDisc=(pid,vid,pct,amt)=>setCart(p=>p.map(c=>c.product.id===pid&&c.variant?.id===vid
    ?{...c,discountPercent:Number(pct)||0,discountAmount:Number(amt)||0,
      // champs historiques maintenus pour les paniers suspendus et les anciens tickets
      discount:Number(pct)||0,discountType:"percent"}
    :c));
  // « Vider » = annulation du panier : tracée comme VOID_SALE (avant : aucune trace)
  const clearCart=(reason)=>{if(cart.length){const txt=`Panier vidé : ${cart.length} ligne(s) — ${cart.map(c=>decrireLigne(c)).join(" ; ")}${reason?` — Motif: ${reason}`:""}`;
      addAudit("VOID_SALE",txt);addJET("VOID_SALE",txt);}
    setCart([]);setGDiscPct(0);setGDiscAmt(0);setSelCust(null);setPromoCode("");setSelectedAvoir(null);setSaleNote("");};
  const setCartGD=(pct,amt)=>{setGDiscPct(Number(pct)||0);setGDiscAmt(Number(amt)||0);};

  // Park — backend-first avec cache localStorage
  const parkCart=useCallback(async()=>{if(!cart.length)return;
    const parkedData={name:`Panier ${new Date().toLocaleString("fr-FR")}`,items:cart.map(i=>({productId:i.product?.id,variantId:i.variant?.id,productName:i.product?.name,variantColor:i.variant?.color,variantSize:i.variant?.size,poidsG:i.variant?.poidsG||null,quantity:i.quantity,price:i.product?.price,discount:i.discountPercent||i.discount||0,discountType:"percent",discountPercent:i.discountPercent||0,discountAmount:i.discountAmount||0,
      // de quoi reconstruire la ligne a l'identique (articles divers / retouches compris)
      taxRate:i.product?.taxRate,isCustom:!!i.isCustom,sku:i.product?.sku||"",category:i.product?.category||"",costPrice:i.product?.costPrice||0,ean:i.variant?.ean||""})),
      // Le client et la remise panier etaient perdus au rechargement (pas envoyes / mauvais nom de champ)
      customerId:(selCust?.local?null:selCust?.id)||null,globalDiscountPct:gDiscPct||0,globalDiscountAmount:gDiscAmt||0};
    let newParked;
    try{const saved=await API.parked.save(parkedData);newParked={id:saved.id,date:saved.created_at||new Date().toISOString(),items:[...cart],customer:selCust,gDiscPct,gDiscAmt};}
    catch(e){
      // Refus du serveur : le panier reste en caisse (rien n'est mis en attente en silence)
      if(!(e instanceof TypeError)){notify("Mise en attente refusée : "+e.message,"error");return;}
      newParked={id:Date.now(),local:true,date:new Date().toISOString(),items:[...cart],customer:selCust,gDiscPct,gDiscAmt};addPendingSync({type:"parkCart",data:parkedData});}
    setParked(p=>[...p,newParked]);setCart([]);setGDiscPct(0);setGDiscAmt(0);setSelCust(null);addAudit("PARK","Panier mis en attente");
  },[cart,selCust,gDiscPct,gDiscAmt,addAudit,addPendingSync,notify]);
  const restoreCart=useCallback(async(id)=>{const pk=parked.find(p=>p.id===id);if(!pk)return;
    // Réservation auprès du SERVEUR d'abord (suppression atomique) : si une autre caisse l'a déjà
    // repris, on ne le charge pas (avant : erreur ignorée -> même panier vendu sur deux caisses).
    if(!pk.local){try{await API.parked.remove(id);}
      catch(e){if(!(e instanceof TypeError)){setParked(p=>p.filter(x=>x.id!==id));notify("Ce panier a déjà été repris sur une autre caisse (ou supprimé)","warn");return;}}}
    if(cart.length)await parkCart();
    setCart((pk.items||[]).map(it=>ligneDepuisAttente(it,products)));setGDiscPct(pk.gDiscPct??(pk.gDiscType==="percentage"?pk.gDisc:0)??0);
    setGDiscAmt(pk.gDiscAmt??(pk.gDiscType==="amount"?pk.gDisc:0)??0);
    // Client : la fiche complete (points, niveau...) est retrouvee par son id
    setSelCust(pk.customer||(pk.customerId?customers.find(c=>c.id===pk.customerId)||null:null));
    setParked(p=>p.filter(x=>x.id!==id));
    addAudit("RESTORE","Panier restaure");},[parked,cart,parkCart,addAudit,customers,products,notify]);
  // Supprimer un panier en attente = l'abandonner : contenu tracé (audit + JET VOID_SALE)
  const removeParked=useCallback(async(id)=>{const pk=parked.find(x=>x.id===id);
    if(!pk?.local){try{await API.parked.remove(id);}catch(e){if(!(e instanceof TypeError)){notify("Suppression refusée : "+e.message,"error");return;}}}
    setParked(p=>p.filter(x=>x.id!==id));
    const txt=`Panier en attente supprimé : ${(pk?.items||[]).length} ligne(s) — ${(pk?.items||[]).map(it=>`${it.product?.name||it.productName||"?"} ×${it.quantity}`).join(" ; ")}`;
    addAudit("PARK_DELETE",txt);addJET("VOID_SALE",txt);},[addAudit,addJET,parked,notify]);

  // ══ PROMO ENGINE ══
  // Bornes en JOUR local « AAAA-MM-JJ » : start_day/end_day (serveur), sinon les 10 premiers
  // caractères. Avant : startDate/endDate jamais renseignés -> les dates n'étaient pas contrôlées.
  // Promos relues toutes les minutes et au retour sur l'appli (20/11/2026). Avant : chargées
  // seulement à la connexion -> une promo créée/activée depuis un autre poste (ou la veille pour
  // aujourd'hui) ne s'appliquait pas en caisse (« PROMO PAS MARCH », boutique MCS).
  const[jourPromo,setJourPromo]=useState(()=>dayKey());
  useEffect(()=>{if(!currentUser?.id||!isOnline||offlineMode)return;let fini=false;
    const relire=async()=>{setJourPromo(dayKey());
      try{const r=await API.settings.promos();if(!fini&&Array.isArray(r))setPromos(prev=>JSON.stringify(prev)===JSON.stringify(r)?prev:r);}catch(e){}};
    const iv=setInterval(relire,60000);
    const vis=()=>{if(document.visibilityState==="visible")relire();};
    document.addEventListener("visibilitychange",vis);
    return()=>{fini=true;clearInterval(iv);document.removeEventListener("visibilitychange",vis);};
  },[currentUser?.id,currentStore?.id,isOnline,offlineMode]);
  const activePromos=useMemo(()=>{const now=jourPromo;const jour=(...v)=>{const x=v.find(y=>y);if(!x)return"";const t=String(x);return t.length>10&&t.includes("T")?dayKey(new Date(t)):t.slice(0,10);};
    return promos.filter(p=>{const deb=jour(p.start_day,p.startDate,p.start_date);const fin=jour(p.end_day,p.endDate,p.end_date);
      return p.active&&(!deb||deb<=now)&&(!fin||fin>=now);});},[promos,jourPromo]);

  const calcPromoDiscount=useCallback((cartItems)=>calcPromos(cartItems,activePromos,{pricingMode:settings.pricingMode,promoCode}),[activePromos,promoCode,settings.pricingMode]);

  // ══ AVOIR AS PAYMENT ══
  // selectedAvoir: { avoirNumber, totalTTC, remaining, applied } or null
  const[selectedAvoir,setSelectedAvoir]=useState(null);
  // Montant d'avoir DEMANDE ; le montant reellement utilise (avoirPayment) est plafonne au total
  // du panier plus bas. Avant : un avoir de 100 EUR echange contre 60 EUR etait consomme en entier
  // et enregistre comme paiement de 100 EUR (40 EUR perdus pour le client).
  const avoirDemande=selectedAvoir?.applied||0;

  // Stock movements (déclaré avant checkout pour éviter use-before-declaration)
  const addStockMove=useCallback((type,product,variant,qty,ref)=>{
    setStockMoves(p=>[{id:Date.now(),date:new Date().toISOString(),type,productName:product.name,productSku:product.sku,
      variantColor:variant?.color,variantSize:variant?.size,qty,ref,user:currentUser?.name||"Sys"},...p]);
  },[currentUser]);

  // Solde d'avoir mis a jour LOCALEMENT (le debit serveur est fait par le checkout lui-meme)
  const debiterAvoirLocal=useCallback((avoirNumber,amount,resteServeur)=>{
    setAvoirs(p=>p.map(a=>{if(a.avoirNumber!==avoirNumber)return a;
      const rem=resteServeur!=null?resteServeur:Math.max(0,(a.remaining??a.totalTTC)-amount);
      return{...a,remaining:rem,used:rem<=0};}));
  },[]);
  // ══ CONSUME AVOIR (deduct amount when used as payment) ══
  const consumeAvoir=useCallback(async(avoirNumber,amount)=>{
    setAvoirs(p=>p.map(a=>{if(a.avoirNumber!==avoirNumber)return a;
      const rem=Math.max(0,(a.remaining??a.totalTTC)-amount);
      return{...a,remaining:rem,used:rem<=0};}));
    addAudit("AVOIR_USE",`Avoir ${avoirNumber} utilise: ${amount.toFixed(2)}EUR`);
    // Sync consumption to server
    try{await API.returns.consume(avoirNumber,amount);}
    catch(e){addPendingSync({type:"consumeAvoir",data:{avoirNumber,amount}});}
  },[addAudit,addPendingSync]);

  // ══ FE-05: Single source of truth for cart totals (used by both context and screens) ══
  const cartTotals=useMemo(()=>{
    if(!cart.length)return{sHT:0,gd:0,gdTTC:0,promoDisc:0,applied:[],parLigne:[],tHT:0,tTVA:0,tTTC:0};
    const{promoDisc,applied,parLigne}=calcPromoDiscount(cart);
    const lines=cart.map(i=>({price:i.product.price,quantity:i.quantity,taxRate:i.product.taxRate,discount:i.discountPercent||i.discount||0,discountType:"percent",discountPercent:i.discountPercent||0,discountAmount:i.discountAmount||0}));
    const avant=computeTotals(lines,{pricingMode:settings.pricingMode,gDiscPct,gDiscAmt,promoDisc,avoirPayment:0});
    const avoirEffectif=Math.min(avoirDemande,Math.max(0,avant.tTTC));
    const t=computeTotals(lines,{pricingMode:settings.pricingMode,gDiscPct,gDiscAmt,promoDisc,avoirPayment:avoirEffectif});
    return{...t,promoDisc,applied,parLigne:parLigne||[],avoirEffectif};
  },[cart,gDiscPct,gDiscAmt,calcPromoDiscount,avoirDemande,settings.pricingMode]);
  const avoirPayment=Math.round((cartTotals.avoirEffectif||0)*100)/100;

  // ══ CHECKOUT — API ou fallback local ══
  // H3 fix: mutex to prevent race conditions in offline checkout
  const checkoutLock=useRef(false);
  const _doCheckoutRef=useRef(null);
  const checkout=useCallback(async(payments,sellerName)=>{
    if(!cart.length)return null;
    if(checkoutLock.current){notify("Vente en cours de traitement...","warn");return null;}
    checkoutLock.current=true;
    try{return await _doCheckoutRef.current(payments,sellerName);}finally{checkoutLock.current=false;}
  },[cart,notify]);
  const _doCheckout=useCallback(async(payments,sellerName)=>{
    if(!cart.length)return null;
    // Identifiant UNIQUE de cette vente, envoyé en ligne ET dans la file hors-ligne : si le serveur
    // l'a déjà enregistrée (réponse perdue, synchro rejouée), il renvoie la même vente — pas de doublon.
    const clientSaleId=(globalThis.crypto?.randomUUID?.())||`${Date.now().toString(16).padStart(12,"0").slice(-8)}-${Math.random().toString(16).slice(2,6)}-4${Math.random().toString(16).slice(2,5)}-a${Math.random().toString(16).slice(2,5)}-${Math.random().toString(16).slice(2,14).padEnd(12,"0")}`;
    const pm=settings.pricingMode||"TTC";
    const items=cart.map(i=>{
      // Ligne nette (remises cumulees) — meme fonction que l'apercu panier
      const rate=i.product.taxRate??0.20;
      const lineTTC=lineNetTTC({price:i.product.price,quantity:i.quantity,taxRate:rate,
        discountPercent:i.discountPercent??i.discount,discountAmount:i.discountAmount,discount:i.discount,discountType:i.discountType},pm);
      const lineHT=lineTTC/(1+rate);
      const lineTVA=lineTTC-lineHT;
      return{
      product_id:i.isCustom?null:i.product.id,variant_id:i.isCustom?null:i.variant?.id,
      product_name:i.product.name,variant_color:i.variant?.color||"—",variant_size:i.variant?.size||"—",
      quantity:i.quantity,unit_price:pm==="TTC"?i.product.price/(1+(i.product.taxRate??0.20)):i.product.price,cost_price:i.product.costPrice||0,// prix d'achat saisi HT (confirme 27/10/2026) : jamais divise par la TVA
      tax_rate:i.product.taxRate??0.20,discount_percent:i.discountPercent??(i.discountType==="amount"?0:i.discount)??0,
      discount_amount:i.discountAmount??(i.discountType==="amount"?(i.discount||0)*i.quantity:0),is_custom:i.isCustom||false,
      // Vente au poids : grammes vendus (l'API en deduit le prix de reference, pas une remise)
      ...(i.variant?.poidsG?{poids_g:i.variant.poidsG}:{}),
      lineHT,lineTVA,lineTTC,
      product:{id:i.product.id,name:i.product.name,sku:i.product.sku,price:i.product.price,costPrice:i.product.costPrice,taxRate:i.product.taxRate,collection:i.product.collection,category:i.product.category},
      variant:i.variant?{id:i.variant.id,color:i.variant.color,size:i.variant.size}:null,
      discount:i.discountPercent??i.discount??0,discountPercent:i.discountPercent??i.discount??0,discountAmount:i.discountAmount||0
    };});
    // Totaux via la source unique (identique à cartTotals) — TTC ancré, HT/TVA dérivés
    const{promoDisc,applied}=calcPromoDiscount(cart);
    const _lines=cart.map(i=>({price:i.product.price,quantity:i.quantity,taxRate:i.product.taxRate,discount:i.discountPercent||i.discount||0,discountType:"percent",discountPercent:i.discountPercent||0,discountAmount:i.discountAmount||0}));
    const{sHT,gd,gdTTC,tHT,tTVA,tTTC}=computeTotals(_lines,{pricingMode:pm,gDiscPct,gDiscAmt,promoDisc,avoirPayment});

    // ── TPE: charge card payments via hardware terminal BEFORE finalizing ──
    const cardMethods=['card','amex','contactless'];
    // « CB déjà encaissée sur le TPE » (MCS 13/11/2026) : paiement passé au TPE mais vente perdue
    // côté caisse (coupure). On refait la vente SANS renvoyer le montant au terminal (sinon 2e
    // débit). Réservé responsable/admin, n° d'autorisation du ticket TPE obligatoire, journalisé.
    const dejaEncaisses=payments.filter(p=>p.alreadyCharged);
    if(dejaEncaisses.length){
      if(!perm().canVoid){notify("« CB déjà encaissée » : réservé à un responsable","error");return null;}
      if(dejaEncaisses.some(p=>!cardMethods.includes(p.method)||!String(p.authCode||"").trim())){notify("« CB déjà encaissée » : n° d'autorisation du ticket TPE requis","error");return null;}
    }
    // Remboursement au TPE des cartes débitées pour une vente qui n'aboutit pas ; renvoie le montant NON remboursé
    const rembourserCartes=async(cartes,motif)=>{
      let nonAnnules=0;
      for(const p of cartes){
        let r=null;try{r=await hardwareManager.refund(p.amount,{currency:"EUR",reference:`ANNUL-${p.transactionId||p.authCode||Date.now()}`,originalTransactionId:p.transactionId});}catch(err){r={success:false,error:err.message};}
        addJET("PARAM_CHANGE",`Paiement carte ${p.amount.toFixed(2)}€ (${motif}) : ${r?.success?"remboursé au TPE":"remboursement TPE impossible — "+(r?.error||"?")}`);
        if(!r?.success)nonAnnules+=p.amount;
      }
      return nonAnnules;
    };
    // Paiement en DEUX CARTES : si la suivante ne passe pas, ne pas abandonner en laissant la
    // première débitée sans vente. Le caissier réessaie, ou la première est remboursée.
    const debitees=[];
    const reessayerCarte=async(p,erreur,niveau)=>{
      if(!debitees.length){notify(erreur,niveau);return false;}
      const deja=debitees.reduce((s,x)=>s+x.amount,0);
      if(await questionCarteSuivante(p.amount,deja,erreur))return true;
      const nonAnnules=await rembourserCartes(debitees,"vente annulée, autre carte non passée");
      notify(nonAnnules>0?`Vente annulée. ⚠ ${nonAnnules.toFixed(2)} € débités par carte : remboursez le client sur le TPE AVANT tout nouvel essai.`
        :`Vente annulée : ${deja.toFixed(2)} € remboursés sur la carte déjà débitée.`,nonAnnules>0?"danger":"warn");
      return false;
    };
    for(let i=0;i<payments.length;i++){
      const p=payments[i];
      if(p.alreadyCharged){p.authCode=String(p.authCode).trim();p.cardType=p.method;continue;}
      if(cardMethods.includes(p.method)&&p.amount>0){
        try{
          const ref=`CP-${Date.now()}`;
          // Délai de sécurité de 3 min. À l'échéance, le TPE peut encore accepter la carte : annuler
          // d'office la vente laissait un client débité SANS ticket. On demande au caissier ce que
          // le TPE affiche ; si le TPE répond « accepté » plus tard, on l'alerte (rembourser).
          // Fenetre d'attente (App.jsx TpeWaitModal) : apres 20 s, le caissier peut declarer « le TPE
          // ne repond pas » sans attendre les 3 min (MCS 09/11/2026 : TPE wifi muet, deplacement).
          const charge=hardwareManager.charge(p.amount,{currency:'EUR',reference:ref,method:p.method});
          // abort('accepte' | 'refuse') : le caissier dit directement ce qu'affiche le TPE (MCS 15/12/2026 :
          // liaison caisse-TPE qui saute, paiement passé mais la caisse tourne) ; sans choix : question.
          let abandon;const parCaissier=new Promise(r=>{abandon=(choix)=>r({_timeout:true,_caissier:true,_choix:choix});});
          let minuterie;
          window.dispatchEvent(new CustomEvent('caissepro:tpe-wait',{detail:{amount:p.amount,startedAt:Date.now(),abort:(choix)=>abandon(choix)}}));
          let result;
          try{result=await Promise.race([charge,parCaissier,new Promise(r=>{minuterie=setTimeout(()=>r({_timeout:true}),180000);})]);}
          finally{clearTimeout(minuterie);window.dispatchEvent(new CustomEvent('caissepro:tpe-wait',{detail:null}));}
          if(result&&result._timeout){
            const accepte=result._choix==='accepte'?true:result._choix==='refuse'?false:await questionTpe(result._caissier?"Le TPE ne répond pas":"Le TPE ne répond plus depuis 3 minutes",p.amount);
            addAudit("TPE_TIMEOUT",`${result._caissier?"TPE sans réponse (signalé par le caissier)":"Délai TPE dépassé"} ${p.amount.toFixed(2)}€ (${ref}) — caissier : ${accepte?"accepté":"non passé"}`,ref);
            if(!accepte)charge.then(late=>{if(late&&late.success){
              addAudit("TPE_LATE_SUCCESS",`Paiement CB ${p.amount.toFixed(2)}€ accepté APRÈS abandon de la vente (${ref}) — à rembourser`,ref);
              notify(`ATTENTION : le TPE a accepté ${p.amount.toFixed(2)} € après l'abandon de la vente — remboursez le client ou refaites la vente`,"danger");}}).catch(()=>{});
            result=accepte?{success:true,authCode:'',transactionId:'',cardType:p.method,maskedPan:'',manualConfirm:true}:{success:false,status:'cancelled',error:'Paiement abandonné (TPE sans réponse)'};
          }
          if(result&&result.success){
            p.authCode=result.authCode||'';p.transactionId=result.transactionId||'';
            p.cardType=result.cardType||p.method;p.maskedPan=result.maskedPan||'';
            debitees.push(p);
          }else{
            // Payment failed, cancelled or timed out
            const errMsg=result?.error||(result?.status==='cancelled'?'Paiement annule':'Paiement refuse');
            if(await reessayerCarte(p,errMsg,"warn")){i--;continue;}
            return null;
          }
        }catch(e){
          console.error('[Payment] TPE charge error:',e);
          if(await reessayerCarte(p,"Erreur TPE: "+e.message,"danger")){i--;continue;}
          return null;
        }
      }
    }

    // ── Avoir: compute remaining but consume AFTER API success ──
    let avoirRemainingAfterSale=null;
    if(selectedAvoir&&avoirPayment>0){
      avoirRemainingAfterSale=Math.max(0,Math.round(((selectedAvoir.remaining||0)-avoirPayment)*100)/100);
    }

    // Essai API d'abord
    try{
      const ticket=await API.sales.checkout({
        items:items.map(({product,variant,...rest})=>rest),payments,customerId:(selCust?.local?null:selCust?.id)||null,
        globalDiscount:gd,saleNote:saleNote||null,
        // TTC de la caisse (avant avoir) : le serveur l'adopte s'il ne diffère que d'un arrondi
        totalTTC:Math.round((tHT+tTVA)*100)/100,
        promosApplied:applied,sessionId:cashReg?.id||null,
        clientSaleId,
        sellerName:sellerName||null,
        trainingMode:trainingMode||false,
        avoirUsed:selectedAvoir&&avoirPayment>0?{avoirNumber:selectedAvoir.avoirNumber,amount:avoirPayment,remainingAfter:avoirRemainingAfterSale}:null
      });
      // ── Vente CRÉÉE en backend — les appels suivants ne doivent PAS déclencher le fallback offline ──
      // Consume avoir (non-bloquant — échec ne doit pas invalider la vente)
      // Avoir : deja debite par le serveur DANS la vente (atomique) -> mise a jour locale seulement
      if(selectedAvoir&&avoirPayment>0){debiterAvoirLocal(selectedAvoir.avoirNumber,avoirPayment,ticket.avoirConsumed?.remaining);
        addAudit("AVOIR_USE",`Avoir ${selectedAvoir.avoirNumber} utilise: ${avoirPayment.toFixed(2)}EUR (ticket ${ticket.ticketNumber||ticket.ticket_number||""})`);}
      // Cartes cadeaux débitées par le serveur dans la vente : solde local aligné sur sa réponse
      if(ticket.giftCardsUsed?.length)setGiftCards(p=>p.map(g=>{const u=ticket.giftCardsUsed.find(x=>x.code===g.code);
        return u?{...g,balance:u.remaining,transactions:[...(g.transactions||[]),{date:new Date().toISOString(),amount:-u.amount,type:"DEBIT"}]}:g;}));
      // Perf : décrément LOCAL du stock (le backend a déjà décrémenté). Évite de
      // recharger tout le catalogue (plusieurs Mo) à chaque vente → gros gain de vitesse.
      setProducts(prev=>prev.map(p=>{
        const lines=cart.filter(c=>c.product.id===p.id&&!c.isCustom);
        if(!lines.length)return p;
        return{...p,variants:(p.variants||[]).map(v=>{const cv=lines.find(c=>c.variant?.id===v.id);return cv?{...v,stock:(v.stock||0)-sortieStock(cv)}:v;})};
      }));
      // FE-12: use Math.round for consistency between add (checkout) and deduct (return)
      if(selCust){setCustomers(prev=>prev.map(c=>c.id===selCust.id?{...c,points:(c.points||0)+Math.round(parseFloat(ticket.totalTTC)),totalSpent:(c.totalSpent||0)+parseFloat(ticket.totalTTC)}:c));}
      setCart([]);setGDiscPct(0);setGDiscAmt(0);setSelCust(null);setPromoCode("");setSelectedAvoir(null);setSaleNote("");
      setTSeq(ticket.seq);setLastHash(ticket.hash);setGt(parseFloat(ticket.grandTotal));
      // globalDiscount : create_sale ne le renvoie pas. Sans lui, un retour fait avant le prochain
      // rechargement des ventes reprenait le prix plein (remise panier oubliée) et le serveur le
      // refusait (MCS 11/12/2026 : parka à -50 %, retour proposé à 239 EUR au lieu de 119,50).
      const fullTicket={...ticket,globalDiscount:ticket.globalDiscount??gd,items:ticket.items||items,payments:ticket.payments||payments,
        date:ticket.createdAt||ticket.date,userName:currentUser?.name,
        storeName:currentStore?.name||null,storeId:currentStore?.id||null,
        totalHT:ticket.totalHT||parseFloat(ticket.total_ht)||tHT,totalTVA:ticket.totalTVA||parseFloat(ticket.total_tva)||tTVA,
        totalTTC:ticket.totalTTC||parseFloat(ticket.total_ttc)||tTTC,paymentMethod:ticket.paymentMethod||(payments.length===1?payments[0].method:"MIXTE"),
        customerName:selCust?`${selCust.firstName||selCust.first_name} ${selCust.lastName||selCust.last_name}`:null,
        avoirUsed:selectedAvoir&&avoirPayment>0?{avoirNumber:selectedAvoir.avoirNumber,amount:avoirPayment,remainingAfter:avoirRemainingAfterSale}:null};
      setTickets(prev=>[fullTicket,...prev]);
      for(const p of dejaEncaisses)addAudit("TPE_DEJA_ENCAISSE",`CB ${p.amount.toFixed(2)}€ déclarée déjà encaissée sur le TPE (autorisation ${p.authCode}) — ticket ${fullTicket.ticketNumber||fullTicket.ticket_number||""} — par ${currentUser?.name||"?"}`,fullTicket.ticketNumber||fullTicket.ticket_number||"");
      notify("Vente enregistrée","success");return fullTicket;
    }catch(e){
      // Seule une COUPURE RESEAU (fetch -> TypeError) bascule en vente hors-ligne.
      // Un REFUS du serveur (journee cloturee, session expiree, donnee invalide...) n'est pas
      // une vente : avant, la caisse imprimait quand meme le ticket, l'ajoutait au CA affiche,
      // puis l'abandonnait apres 3 refus (ventes perdues du 09/10/2026).
      if(!(e instanceof TypeError)){
        // Carte déjà débitée au TPE alors que la vente est refusée : remboursement AUTOMATIQUE
        // demandé au terminal (avant : simple message, et un nouvel essai débitait une 2e fois).
        const debits=payments.filter(p=>cardMethods.includes(p.method)&&!p.alreadyCharged&&(p.authCode||p.transactionId));// « déjà encaissée » : pas de remboursement auto (le paiement vient d'une vente perdue, on peut réessayer)
        const nonAnnules=await rembourserCartes(debits,"vente refusée");
        notify(`Vente REFUSÉE par le serveur : ${e.message}. Rien n'a été enregistré.`+
          (debits.length?(nonAnnules>0?` ⚠ ${nonAnnules.toFixed(2)} € débités par carte : remboursez le client sur le TPE AVANT tout nouvel essai.`:" Le paiement carte a été remboursé automatiquement au TPE."):""),"danger");
        return null;
      }
      // Fallback local
      console.warn("Checkout API échoué, mode local:",e.message);
      const seq=tSeq+1;const date=new Date().toISOString();
      // Total de la VENTE (avant avoir) — tTTC est le reste à payer : l'avoir est un moyen de
      // paiement, pas une remise. Avant : total, GT, empreinte et points minorés de l'avoir.
      const venteTTC=Math.round((tHT+tTVA)*100)/100;
      const ticketNumber=`TK-${new Date().getFullYear()}-${String(seq).padStart(6,"0")}`;
      const paymentMethod=payments.length===1?payments[0].method:"MIXTE";
      // Marge HT = CA net HT (remise globale comprise) - cout d'achat HT (le cout n'est pas remise)
      const netHTLignes=cart.reduce((s,i)=>s+lineNetTTC({price:i.product.price,quantity:i.quantity,taxRate:i.product.taxRate,
        discountPercent:i.discountPercent??i.discount,discountAmount:i.discountAmount,discount:i.discount,discountType:i.discountType},pm)/(1+(i.product.taxRate??0.20)),0);
      const coutHT=cart.reduce((s,i)=>s+(i.product.costPrice||0)*i.quantity,0);
      const margin=netHTLignes*(sHT?tHT/sHT:1)-coutHT;
      // Décrémenter stock local (autorise négatif)
      setProducts(prev=>prev.map(p=>{const ci=cart.find(c=>c.product.id===p.id);if(!ci)return p;
        return{...p,variants:p.variants.map(v=>{const cv=cart.find(c=>c.product.id===p.id&&c.variant?.id===v.id);
          return cv?{...v,stock:v.stock-sortieStock(cv)}:v;})};}));
      // Fidélité
      // FE-12: use Math.round for consistency between add (checkout) and deduct (return)
      if(selCust){setCustomers(prev=>prev.map(c=>c.id===selCust.id?{...c,points:(c.points||0)+Math.floor(venteTTC),totalSpent:(c.totalSpent||0)+venteTTC}:c));}
      // NF525: SHA-256 hash chain conforme — inclut ID caisse, type entrée, N° séquence
      const caisseId=currentStore?.id||cashReg?.id||"CAISSE-01";
      const hashInput=`${lastHash}|${seq}|VENTE|${caisseId}|${ticketNumber}|${date}|${venteTTC.toFixed(2)}|${(gt+venteTTC).toFixed(2)}`;
      const hash=await sha256(hashInput);
      const fingerprint=hash.slice(0,16).toUpperCase();
      const offlineBarcode=generateEAN13("200",Date.now()%1000000000);
      const ticket={ticketNumber,seq,date,items,payments,paymentMethod,barcode:offlineBarcode,
        totalHT:tHT,totalTVA:tTVA,totalTTC:venteTTC,globalDiscount:gd,margin,
        hash,fingerprint,grandTotal:gt+venteTTC,promosApplied:applied,
        saleNote:saleNote||null,userName:currentUser?.name,sellerName:sellerName||currentUser?.name,
        storeName:currentStore?.name||null,storeId:currentStore?.id||null,
        customerId:selCust?.id,customerName:selCust?`${selCust.firstName} ${selCust.lastName}`:null,
        avoirUsed:selectedAvoir&&avoirPayment>0?{avoirNumber:selectedAvoir.avoirNumber,amount:avoirPayment,remainingAfter:avoirRemainingAfterSale}:null,
        // NF525: marqueur mode formation
        ...(trainingMode?{trainingMode:true,ticketNumber:`FACTICE-${ticketNumber}`}:{})};
      setTSeq(seq);setLastHash(hash);
      // NF525: ne PAS incrémenter le GT en mode formation
      if(!trainingMode)setGt(g=>g+venteTTC);
      setTickets(prev=>[ticket,...prev]);
      setCart([]);setGDiscPct(0);setGDiscAmt(0);setSelCust(null);setPromoCode("");setSelectedAvoir(null);setSaleNote("");
      // FE-10: per-article stock movements instead of 1 global entry
      cart.forEach(i=>{if(!i.isCustom)addStockMove("VENTE",{name:i.product.name,sku:i.product.sku||"—"},{color:i.variant?.color||"—",size:i.variant?.size||"—"},-i.quantity,ticket.ticketNumber);});
      // Queue offline sale for sync when back online
      addPendingSync({type:"offlineSale",data:{
        items:items.map(({product,variant,...rest})=>rest),payments,customerId:(selCust?.local?null:selCust?.id)||null,
        globalDiscount:gd,saleNote:saleNote||null,promosApplied:applied,sessionId:cashReg?.id||null,
        totalTTC:venteTTC,clientSaleId,
        sellerName:sellerName||currentUser?.name||null,   // même vendeur que le ticket imprimé hors-ligne
        // l'avoir sera debite par le serveur a la synchronisation, dans la meme transaction
        avoirUsed:selectedAvoir&&avoirPayment>0?{avoirNumber:selectedAvoir.avoirNumber,amount:avoirPayment}:null,
        offlineTicketNumber:ticketNumber,offlineDate:date
      }});
      // Consume avoir locally + queue for sync (avoir not consumed yet in offline mode)
      if(selectedAvoir&&avoirPayment>0){debiterAvoirLocal(selectedAvoir.avoirNumber,avoirPayment);}
      // Carte cadeau payée hors-ligne : solde local débité tout de suite (sinon la même carte pouvait
      // payer plusieurs ventes hors-ligne, refusées ensuite pour solde insuffisant à la synchro)
      payments.filter(p=>p.method==="giftcard"&&p.giftCardCode).forEach(p=>{const code=String(p.giftCardCode).toUpperCase();
        setGiftCards(gs=>gs.map(g=>(g.code.toUpperCase()===code||String(g.barcode||"")===code)?{...g,balance:Math.max(0,Math.round(((g.balance||0)-p.amount)*100)/100)}:g));});
      for(const p of dejaEncaisses)addAudit("TPE_DEJA_ENCAISSE",`CB ${p.amount.toFixed(2)}€ déclarée déjà encaissée sur le TPE (autorisation ${p.authCode}) — ticket ${ticket.ticketNumber||""} (hors-ligne) — par ${currentUser?.name||"?"}`,ticket.ticketNumber||"");
      notify("Vente enregistrée (hors-ligne) — synchro en attente","warn");return ticket;
    }
  },[cart,gDiscPct,gDiscAmt,currentUser,selCust,calcPromoDiscount,promoCode,saleNote,cashReg,tSeq,gt,lastHash,avoirPayment,selectedAvoir,consumeAvoir,addStockMove,notify,settings.pricingMode,addPendingSync,trainingMode,currentStore,hardwareManager,perm,addAudit]);
  _doCheckoutRef.current=_doCheckout;

  // Stock receipt - via API
  // Renvoie true/false (l'import CSV comptait chaque ligne comme réussie). opts.lot : pas de
  // rechargement du catalogue à chaque ligne. Audit écrit par le serveur (pas de doublon).
  // ══ Lots et dates limites (epicerie, API migration 053) ══
  const[lots,setLots]=useState([]);
  const loadLots=useCallback(async()=>{
    if(!estEpicerie(settings)||!currentUser)return;
    try{const data=await API.stock.lots();setLots(Array.isArray(data)?data:[]);}catch(e){console.warn("Lots:",e.message);}
  },[settings.metier,currentUser?.id]);// eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{loadLots();},[loadLots,currentStore?.id]);
  const retirerLot=useCallback(async(lot,motif="Périmé")=>{
    try{const r=await API.stock.retirerLot(lot.id,motif);
      setProducts(prev=>prev.map(x=>x.id===lot.product_id?{...x,variants:x.variants.map(vr=>vr.id===lot.variant_id?{...vr,stock:r.stock}:vr)}:x));
      await loadLots();return r;}catch(e){notify("Retrait refusé : "+e.message,"error");return null;}
  },[loadLots,notify]);

  const receiveStock=useCallback(async(productId,variantId,qty,supplier,opts={})=>{
    try{await API.stock.receive({productId,variantId,quantity:qty,supplier,...(opts.dateLimite?{dateLimite:opts.dateLimite,typeDate:opts.typeDate,lot:opts.numeroLot}:{})});
      if(opts.dateLimite)loadLots();
      if(opts.lot)setProducts(prev=>prev.map(x=>x.id===productId?{...x,variants:x.variants.map(vr=>vr.id===variantId?{...vr,stock:(vr.stock||0)+qty}:vr)}:x));
      else{const prods=await API.products.list();setProducts(norm.products(prods));}
      return true;}catch(e){if(!opts.lot)notify("Réception refusée : "+e.message,"error");return false;}
  },[loadLots]);

  // Stock batch receipt - via API
  const receiveBatchStock=useCallback(async(items,supplier)=>{
    try{const res=await API.stock.receiveBatch({items,supplier});
      if(items.some(i=>i.dateLimite))loadLots();
      const prods=await API.products.list();
      setProducts(norm.products(prods));
      const totalQty=items.reduce((s,i)=>s+i.quantity,0);
      // audit écrit par le serveur (pas de doublon local)
      return res;}catch(e){notify("Erreur: "+e.message,"error");throw e;}
  },[addAudit,notify,loadLots]);

  // ══ P2: Clock in/out — via API ══
  const clockIn=useCallback(async()=>{try{await API.auth.clock("IN");addAudit("CLOCK_IN",`${currentUser?.name} a pointé`);}catch(e){console.error(e);}},[currentUser,addAudit]);
  const clockOut=useCallback(async()=>{try{await API.auth.clock("OUT");addAudit("CLOCK_OUT",`${currentUser?.name} a pointé`);}catch(e){console.error(e);}},[currentUser,addAudit]);

  // ══ P2: Verify hash chain — via API ══
  const verifyChain=useCallback(async()=>{
    try{return await API.fiscal.verifyChain();}catch(e){
      // Fallback local: vérifier la chaîne en mémoire
      const sorted=[...tickets].filter(t=>t.seq&&t.hash).sort((a,b)=>(a.seq||0)-(b.seq||0));
      if(!sorted.length)return{valid:true,message:"Aucun ticket à vérifier (hors-ligne)",count:0};
      for(let i=1;i<sorted.length;i++){
        const prev=sorted[i-1];const cur=sorted[i];
        if(cur.previousHash&&prev.hash&&cur.previousHash!==prev.hash){
          return{valid:false,message:`Rupture de chaîne au ticket ${cur.ticketNumber} (seq ${cur.seq}) — vérification locale`,brokenAt:i};
        }
      }
      return{valid:true,message:`Chaîne intègre (locale) — ${sorted.length} tickets vérifiés`,count:sorted.length};
    }
  },[tickets]);

  // CSV « Excel FR » : separateur ;, decimales a la virgule, BOM UTF-8 (sinon Excel ouvre
  // tout dans une seule colonne et casse les accents).
  const exportCSVReport=useCallback((data,filename)=>{
    const csv=Papa.unparse(data,{delimiter:";",newline:"\r\n"})
      .replace(/(^|;)(-?\d+)\.(\d+)(?=;|$)/gm,(m,p,i,d)=>`${p}${i},${d}`);
    const b=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"});const u=URL.createObjectURL(b);
    const a=document.createElement("a");a.href=u;a.download=filename;a.click();URL.revokeObjectURL(u);
  },[]);

  // ══ P2: Export product catalog — via API ══
  const exportCatalog=useCallback(async()=>{
    const rows=[];products.forEach(p=>(p.variants||[]).forEach(v=>{
      rows.push({name:p.name,sku:p.sku,price:p.price,costPrice:p.costPrice,taxRate:p.taxRate,
        category:p.category,collection:p.collection,color:v.color,size:v.size,ean:v.ean,stock:v.stock});}));
    exportCSVReport(rows,`catalogue-${dayKey()}.csv`);
  },[products,exportCSVReport]);

  // ══ P2: Update product price with history ══
  // Le PRIX doit passer par PUT /api/products/:id — c'est cette route qui ecrit le prix,
  // l'historique (price_history) et l'audit. Avant, on n'envoyait QUE l'historique : le prix
  // changeait a l'ecran puis revenait a l'ancienne valeur au rechargement.
  const updateProductPrice=useCallback(async(productId,newPrice)=>{
    const p=products.find(x=>x.id===productId);if(!p)return false;
    const entry={productId,productName:p.name,oldPrice:p.price,newPrice,user:currentUser?.name};
    let ok=true;
    try{await API.products.update(productId,{price:newPrice});}
    catch(e){
      // Refus du serveur (droits, produit d'un autre magasin...) : le prix NE change PAS, ni ici
      // ni en caisse. Avant, il était appliqué localement et la caisse vendait à ce prix.
      if(!(e instanceof TypeError)){notify("Prix non modifié : "+e.message,"error");return false;}
      ok=false;
      // Coupure réseau : le prix lui-même est renvoyé à la reconnexion (avant, seul l'historique
      // était rejoué : le prix n'était jamais enregistré).
      addPendingSync({type:"updatePrice",data:{productId,price:newPrice}});   // le serveur trace l'historique
      notify("Prix non enregistre (hors ligne) — il sera renvoye a la reconnexion","warn");
    }
    setPriceHistory(prev=>[{id:Date.now(),date:new Date().toISOString(),...entry},...prev]);
    setProducts(prev=>prev.map(x=>x.id===productId?{...x,price:newPrice}:x));
    // Journal d'audit PRICE_CHANGE écrit par le serveur (PUT /products) — pas de doublon local
    return ok;
  },[products,currentUser,addAudit,addPendingSync,notify]);

  // Variante creee par un import de catalogue et JAMAIS recue (aucun mouvement de stock, champ
  // deja_stocke de l'API, migration 045) : son stock 0 n'est ni une rupture ni un reassort a faire.
  // MCS : 50 188 alertes, presque toutes des articles du catalogue jamais rentres en boutique.
  // Champ absent (ancienne API) : comportement d'avant.
  const jamaisStocke=v=>v.deja_stocke===false&&v.stock<=0;
  // ══ P2: Reorder suggestions ══
  const reorderSuggestions=useMemo(()=>{const suggestions=[];
    products.forEach(p=>p.variants.forEach(v=>{
      if(jamaisStocke(v))return;
      if(v.stock<=(v.stockAlert||5)){suggestions.push({product:p,variant:v,currentStock:v.stock,suggestedQty:Math.max(10,(v.stockAlert||5)*3-v.stock)});}}));
    return suggestions;},[products]);

  // ══ P2: Toggle favorite ══
  const toggleFavorite=useCallback(async(productId)=>{
    const avant=favoritesRef.current;
    const next=avant.includes(productId)?avant.filter(x=>x!==productId):[...avant,productId];
    setFavorites(next);
    try{await API.favorites.save(next);}
    catch(e){
      if(e instanceof TypeError){notify("Hors ligne : favori enregistré sur cette caisse seulement","warn");return;}
      setFavorites(avant);notify("Favori non enregistré : "+e.message,"error");}
  },[setFavorites,notify]);

  // ══ P2: TVA summary — utilise les montants pré-calculés si disponibles ══
  const tvaSummary=useMemo(()=>{const byRate={};
    tickets.forEach(t=>{
      const gd=t.globalDiscount||0;const tHT=t.totalHT||0;const rawHT=(t.items||[]).reduce((s,i)=>s+(i.lineHT),0);
      const discRatio=rawHT>0?gd/rawHT:0;
      (t.items||[]).forEach(i=>{
        const taxR=i.product?.taxRate??(i.tax_rate!=null?Number(i.tax_rate):0.20);const r=(taxR*100).toFixed(1)+"%";
        if(!byRate[r])byRate[r]={rate:r,baseHT:0,tva:0};
        // Utiliser lineHT pré-calculé (déjà correct pour TTC/HT) puis appliquer la remise globale proportionnellement
        const lHT=(i.lineHT)*(1-discRatio);
        byRate[r].baseHT+=lHT;byRate[r].tva+=lHT*taxR;});});
    return Object.values(byRate);},[tickets]);

  // ══ P2: Stock aging ══
  // Derniere vente par article indexee en UN passage sur les tickets : avant, chaque article
  // reparcourait tous les tickets (10 000 articles chez MCS -> latence apres chaque vente).
  const stockAging=useMemo(()=>{
    const derniere=new Map();
    for(const t of tickets)for(const i of t.items||[]){const id=i.product?.id||i.product_id;if(id&&!derniere.has(id))derniere.set(id,t);}
    return products.map(p=>{const totalStock=p.variants.reduce((s,v)=>s+v.stock,0);
      if(totalStock<=0)return null;
      const totalValue=totalStock*p.costPrice;const lastSale=derniere.get(p.id);
      const daysSinceLastSale=lastSale?Math.floor((Date.now()-new Date(lastSale.date||lastSale.createdAt||lastSale.created_at).getTime())/(1000*60*60*24)):999;
      return{...p,totalStock,totalValue,daysSinceLastSale};}).filter(Boolean).sort((a,b)=>b.daysSinceLastSale-a.daysSinceLastSale);
  },[products,tickets]);

  // ══ P3: Duplicate product — via API ══
  const duplicateProduct=useCallback(async(productId)=>{
    try{await API.products.duplicate(productId);
      const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){notify("Erreur: "+e.message,"error");}
  },[]);

  // ══ P3: Sales goals by seller ══
  // Objectifs de vente : persistes cote serveur (settings.salesGoals), sinon perdus au rechargement
  const[salesGoals,setSalesGoals]=useState({});
  useEffect(()=>{if(settings&&settings.salesGoals&&typeof settings.salesGoals==="object")setSalesGoals(settings.salesGoals);},[settings.salesGoals]);
  // Base HT des commissions par vendeur (mois + année), agrégée côté serveur
  const[commissionBase,setCommissionBase]=useState([]);
  const reloadCommissions=useCallback(async()=>{
    try{const data=await API.sales.commissions();setCommissionBase(Array.isArray(data)?data:[]);return data;}
    catch(e){console.warn("Chargement commissions échoué:",e.message);return[];}
  },[]);
  const setSellerGoal=useCallback((userName,goal)=>{
    setSalesGoals(p=>{const next={...p,[userName]:goal};
      API.settings.update({salesGoals:next}).catch(e=>notify("Objectif non enregistré : "+e.message,"error"));
      return next;});
  },[notify]);

  // Best sellers
  const bestSellers=useMemo(()=>{const m={};tickets.forEach(t=>(t.items||[]).forEach(i=>{
    const k=i.product?.sku||i.product_name;if(!m[k])m[k]={name:i.product?.name||i.product_name,sku:k,qty:0,revenue:0,margin:0};
    m[k].qty+=i.quantity;m[k].revenue+=(i.lineTTC);m[k].margin+=((i.lineHT)-(i.product?.costPrice||i.cost_price||0)*i.quantity);}));
    return Object.values(m).sort((a,b)=>b.qty-a.qty);},[tickets]);

  // Sales by seller
  const salesBySeller=useMemo(()=>{const m={};tickets.forEach(t=>{
    const n=t.sellerName||t.seller_name||t.userName||t.user_name||"?";if(!m[n])m[n]={name:n,count:0,revenue:0,ht:0,margin:0,totalItems:0,customers:new Set()};
    m[n].count++;m[n].revenue+=(t.totalTTC);m[n].ht+=(t.totalHT||0);m[n].margin+=(parseFloat(t.margin)||0);
    m[n].totalItems+=(t.items||[]).reduce((s,i)=>s+i.quantity,0);
    if(t.customerId||t.customer_id)m[n].customers.add(t.customerId||t.customer_id);});
    return Object.values(m).map(s=>({...s,avgBasket:s.count?s.revenue/s.count:0,avgItems:s.count?s.totalItems/s.count:0,
      uniqueCustomers:s.customers.size,itemsPerCustomer:s.customers.size?s.totalItems/s.customers.size:0}))
      .sort((a,b)=>b.revenue-a.revenue);},[tickets]);

  // Sales by size/color
  const salesByVariant=useMemo(()=>{const bySize={},byColor={};tickets.forEach(t=>(t.items||[]).forEach(i=>{
    const s=i.variant?.size||i.variant_size||"?";const c=i.variant?.color||i.variant_color||"?";
    bySize[s]=(bySize[s]||0)+i.quantity;byColor[c]=(byColor[c]||0)+i.quantity;}));
    return{bySize:Object.entries(bySize).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({name:k,qty:v})),
      byColor:Object.entries(byColor).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({name:k,qty:v}))};
  },[tickets]);

  // CA evolution (by day)
  const caEvolution=useMemo(()=>{const m={};tickets.forEach(t=>{
    const d=new Date(t.date||t.createdAt||t.created_at).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"});
    m[d]=(m[d]||0)+(t.totalTTC);});
    return Object.entries(m).reverse().map(([d,v])=>({date:d,ca:Math.round(v*100)/100}));},[tickets]);

  // Sales by collection
  const salesByCollection=useMemo(()=>{const m={};tickets.forEach(t=>(t.items||[]).forEach(i=>{
    const col=i.product?.collection||"Sans collection";if(!m[col])m[col]={name:col,qty:0,revenue:0,margin:0};
    m[col].qty+=i.quantity;m[col].revenue+=(i.lineTTC);m[col].margin+=((i.lineHT)-(i.product?.costPrice||i.cost_price||0)*i.quantity);}));
    return Object.values(m).sort((a,b)=>b.revenue-a.revenue);},[tickets]);

  // ══ P3: Commission calculation (5% of margin) ══
  // Commissions : sur le HT (pas la marge), calculées sur la période en cours
  // (mensuelle ou annuelle, configurable par vendeur), bornées par un plancher
  // et un plafond (défaut global surchargeable par vendeur). Clés par NOM vendeur.
  const commissions=useMemo(()=>{
    // Base HT par vendeur : SERVEUR (mois+année exacts, tout l'historique) prioritaire ;
    // repli sur les tickets chargés si le backend n'a pas répondu.
    let base;
    if(commissionBase.length){
      base=commissionBase.map(b=>({name:b.seller,monthHT:parseFloat(b.month_ht)||0,yearHT:parseFloat(b.year_ht)||0,count:parseInt(b.year_count)||0}));
    }else{
      const now=new Date();const curMonth=now.toISOString().slice(0,7);const curYear=now.toISOString().slice(0,4);
      const m={};
      tickets.forEach(t=>{const n=t.sellerName||t.userName||"?";if(!m[n])m[n]={name:n,monthHT:0,yearHT:0,count:0};
        const d=t.date||"";if(d.slice(0,7)===curMonth)m[n].monthHT+=(t.totalHT||0);
        if(d.slice(0,4)===curYear){m[n].yearHT+=(t.totalHT||0);m[n].count++;}});
      base=Object.values(m);
    }
    return base.map(b=>{
      const rate=settings.commissionRates?.[b.name]??settings.defaultCommissionRate??0.05;
      const period=settings.commissionPeriods?.[b.name]||settings.defaultCommissionPeriod||"monthly";
      const floor=parseFloat(settings.commissionFloors?.[b.name]??settings.defaultCommissionFloor??0)||0;
      const cap=parseFloat(settings.commissionCaps?.[b.name]??settings.defaultCommissionCap??0)||0;
      const periodHT=period==="annual"?b.yearHT:b.monthHT;
      const cc=computeCommission(periodHT,rate,floor,cap);
      const st=salesBySeller.find(s=>s.name===b.name)||{};// stats all-time pour le tableau
      return{...st,name:b.name,commissionRate:rate,commissionPeriod:period,commissionBaseHT:periodHT,
        commissionFloor:floor,commissionCap:cap,commissionRaw:cc.raw,commission:cc.commission,
        commissionCapped:cc.capped,commissionFloored:cc.floored,
        goal:salesGoals[b.name]||0,goalProgress:salesGoals[b.name]&&st.revenue?(st.revenue/salesGoals[b.name]*100):0};});
  },[commissionBase,salesBySeller,tickets,salesGoals,settings]);

  // ══ P3: Last price paid by customer ══
  // Prix unitaire RÉELLEMENT payé lors du DERNIER achat (avant : 1er ticket trouvé dans la liste,
  // pas forcément le plus récent — les tickets retrouvés par recherche sont ajoutés en fin — et
  // remise panier ignorée). Les ventes de formation ne comptent pas.
  const getLastPriceForCustomer=useCallback((customerId,productId)=>{
    let best=null,bestT=-Infinity;
    for(const t of tickets){
      if(!customerId||t.customerId!==customerId||t.isTraining||t.is_training)continue;
      const d=new Date(t.date||t.createdAt||0).getTime()||0;if(d<=bestT)continue;
      const item=(t.items||[]).find(i=>(i.product?.id||i.product_id)===productId);
      if(item){best={t,item};bestT=d;}
    }
    if(!best)return null;
    const q=Number(best.item.quantity)||1;
    return Math.round((Number(best.item.lineTTC??best.item.line_ttc)||0)*(1-ratioRemiseGlobale(best.t))/q*100)/100;
  },[tickets]);

  // ══ P3: Theme customization ══
  const[theme,setTheme]=useState({primaryColor:C.primary,accentColor:C.accent});

  // Closures — via API
  // date (AAAA-MM-JJ, journee LOCALE) : journee a cloturer. Sans date, le serveur clot la plus
  // ancienne journee de vente non encore cloturee (cas de la fermeture le lendemain matin).
  // opts.complement : Z mensuel/annuel COMPLEMENTAIRE (la periode a deja un Z fait trop tot).
  const createClosure=useCallback(async(type,aCash,aCard,date,opts={})=>{
    try{const raw=await API.fiscal.closure({type,actualCash:aCash,actualCard:aCard,...(date?{date}:{}),...(opts.complement?{complement:true}:{})});
      if(!raw||raw.error){throw new Error(raw?.error||"Réponse invalide du serveur");}
      // Normalisation snake_case → camelCase : sans ça le ticket de fermeture affiche 0 partout
      const cl=normClosure(raw);
      setClosures(p=>[cl,...p]);
      if(cl.grandTotal)setGt(parseFloat(cl.grandTotal));
      addAudit("CLOTURE",`Z ${type}`);notify("Clôture enregistrée","success");return cl;}catch(e){
      // Le secours LOCAL n'est legitime qu'en cas de coupure reseau (fetch -> TypeError).
      // Un refus du serveur (journee deja cloturee, journee future...) ne doit JAMAIS produire
      // un Z local : ce serait un faux document fiscal.
      // Periode deja cloturee TROP TOT : l'ecran propose le Z complementaire (pas d'erreur seche)
      if(e?.data?.complementPossible)return{complementPossible:true,message:e.message,previousAt:e.data.previousAt,period:e.data.period};
      if(!(e instanceof TypeError)){notify("Clôture refusée : "+e.message,"error");return null;}
      console.warn("Closure API unreachable, local fallback:",e.message);
      const today=date||dayKey();
      const pt=tickets.filter(t=>dayKey(new Date(t.date||t.createdAt||t.created_at||0))===today);
      const byMethod=aggregatePaymentsByMethod(pt);
      const cash=byMethod.cash,card=byMethod.card;
      // Tiroir-caisse : apports/prélèvements du jour (hors CA, mais impactent le fond théorique)
      const movesToday=(cashMovements||[]).filter(m=>dayKey(new Date(m.created_at||m.date||0))===today);
      const cashIn=movesToday.filter(m=>m.direction==="in").reduce((s,m)=>s+(parseFloat(m.amount)||0),0);
      const cashOut=movesToday.filter(m=>m.direction==="out").reduce((s,m)=>s+(parseFloat(m.amount)||0),0);
      const totalTTC=pt.reduce((s,t)=>s+(t.totalTTC),0);
      const totalHT=pt.reduce((s,t)=>s+(t.totalHT),0);
      const totalTVA=pt.reduce((s,t)=>s+(t.totalTVA),0);
      const totalMargin=pt.reduce((s,t)=>s+(parseFloat(t.margin)||0),0);
      const newGt=gt+totalTTC;
      // NF525: SHA-256 hash chain pour clôtures
      const lastClosureHash=closures.length>0?(closures[0].hash||closures[0].fingerprint||""):"0".repeat(64);
      const clDate=new Date().toISOString();
      const hashInput=`${lastClosureHash}|Z-${type}|${today}|${totalTTC.toFixed(2)}|${newGt.toFixed(2)}|${pt.length}`;
      const clHash=await sha256(hashInput);
      const clFingerprint=clHash.slice(0,16).toUpperCase();
      // Paiements par méthode (via le helper aggregatePaymentsByMethod)
      const chequeLocal=byMethod.cheque,transferLocal=byMethod.transfer,giftcardLocal=byMethod.giftcard,amexLocal=byMethod.amex,avoirLocal=byMethod.avoir;
      const cl={id:`cl-${Date.now()}`,type,period:today,date:clDate,
        ticketCount:pt.length,totalHT,totalTVA,totalTTC,totalMargin,
        expectedCash:(cashReg?.openingAmount||0)+cash+cashIn-cashOut,actualCash:aCash,actualCard:aCard,
        cashIn,cashOut,
        grandTotal:newGt,userName:currentUser?.name,
        hash:clHash,fingerprint:clFingerprint,
        byPayment:{cash,card,cheque:chequeLocal,transfer:transferLocal,giftcard:giftcardLocal,amex:amexLocal,avoir:avoirLocal},
        bySeller:pt.reduce((m,t)=>{const n=t.userName||"?";m[n]=(m[n]||0)+(t.totalTTC||0);return m;},{})};
      setClosures(p=>[cl,...p]);setGt(newGt);addAudit("CLOTURE",`Z ${type} (local)`);
      // date : la journée clôturée hors-ligne (sinon le serveur choisit la journée à la réception)
      addPendingSync({type:"offlineClosure",data:{type,...(type==="daily"?{date:today}:{}),actualCash:aCash,actualCard:aCard,offlineId:cl.id,offlineDate:clDate}});
      notify("Clôture enregistrée (hors-ligne) — synchro en attente","warn");return cl;
    }
  },[addAudit,tickets,closures,gt,cashReg,currentUser,notify,addPendingSync,cashMovements]);

  // Exports — via API
  // FEC : bornes d'exercice obligatoires cote appelant (sinon tout l'historique part au
  // controle fiscal). opts = {from, to, reglements}
  const exportFEC=useCallback(async(opts={})=>{try{
    const params={};if(opts.from)params.from=opts.from+"T00:00:00";if(opts.to)params.to=opts.to+"T23:59:59";
    if(opts.reglements)params.reglements="1";
    await API.fiscal.fec(params);
    const per=opts.from&&opts.to?`${opts.from} → ${opts.to}`:"tout l'historique";
    /* JET EXPORT écrit par le serveur (fiscal.js) */addAudit("FEC",`Export fichier FEC ${per}`);
  }catch(e){notify("Erreur: "+e.message,"error");}},[notify,addJET,addAudit]);

  // Archive fiscale NF525 : 10 CSV + manifeste d'integrite, generes par le SERVEUR sur la
  // periode demandee. L'ancienne version locale ne voyait que les 200 derniers tickets
  // charges, sans filtre de date, avec SKU/EAN vides et le cumul GT a zero.
  const exportArchive=useCallback(async(opts={})=>{
    try{
      const params={period:opts.period||"J"};
      if(opts.from)params.from=opts.from+"T00:00:00";
      if(opts.to)params.to=opts.to+"T23:59:59";
      const data=await API.fiscal.archiveNF525(params);
      const n=data?.files?.length||0;
      const per=opts.from&&opts.to?`${opts.from} → ${opts.to}`:"tout l'historique";
      // JET ARCHIVE écrit par le serveur (fiscal.js) : plus de doublon
      addAudit("EXPORT",`Archive fiscale NF525 ${per} — ${n} fichiers`);
      notify(`Archive NF525 générée (${n} fichiers)`,"success");
    }catch(e){notify("Erreur archive: "+e.message,"error");}
  },[notify,addJET,addAudit]);

  // Customer RGPD export — via API
  const exportCustomerRGPD=useCallback(async(custId)=>{
    try{const data=await API.customers.rgpd(custId);
      const b=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const u=URL.createObjectURL(b);
      const a=document.createElement("a");a.href=u;a.download=`rgpd-export.json`;a.click();}catch(e){notify("Erreur: "+e.message,"error");}
  },[notify]);

  // Loyalty tier for customer
  const getLoyaltyTier=useCallback((points)=>loyaltyTierOf(points,settings.loyaltyTiers),[settings]);

  // Alerts
  const stockAlerts=useMemo(()=>{const a=[];products.forEach(p=>p.variants.forEach(v=>{
    if(jamaisStocke(v))return;
    if(v.stock<=0)a.push({product:p,variant:v,level:"rupture"});
    else if(v.stock<=(v.stockAlert||5))a.push({product:p,variant:v,level:"bas"});}));return a;},[products]);

  // Dynamic categories: merge defaults + custom from settings + from products
  const allCategories=useMemo(()=>{
    const customCats=(settings.customCategories||[]).map(c=>c.name);
    const productCats=[...new Set(products.map(p=>p.category).filter(Boolean))];
    // Categories proposees selon le metier de l'instance (textile par defaut, epicerie sinon)
    const base=estEpicerie(settings)?CATEGORIES_EPICERIE:defaultCategories.filter(c=>c!=="Tous");
    const merged=["Tous",...new Set([...base,...customCats,...productCats])];
    return merged;
  },[settings.customCategories,settings.metier,products]);

  // Find by EAN
  const findByEAN=useCallback((ean)=>{for(const p of products)for(const v of p.variants)if(v.ean===ean)return{product:p,variant:v};return null;},[products]);

  // Barcode scanner auto-start — use refs to avoid re-subscribing on every cart change
  const addToCartRef=useRef(addToCart);addToCartRef.current=addToCart;
  const findByEANRef=useRef(findByEAN);findByEANRef.current=findByEAN;
  // Etiquettes de balance (épicerie) : réglages, catalogue et ajout pesé à jour sans réabonner le lecteur
  const settingsRef=useRef(settings);settingsRef.current=settings;
  const productsRef=useRef(products);productsRef.current=products;
  const addPeseeAuPanierRef=useRef(addPeseeAuPanier);addPeseeAuPanierRef.current=addPeseeAuPanier;
  const alerteDlcRef=useRef(alerteDlc);alerteDlcRef.current=alerteDlc;
  const notifyRef=useRef(notify);notifyRef.current=notify;
  const ticketsRef=useRef(tickets);ticketsRef.current=tickets;
  const retoucheBonsRef=useRef(retoucheBons);retoucheBonsRef.current=retoucheBons;
  const avoirsRef=useRef(avoirs);avoirsRef.current=avoirs;
  const tenuesRef=useRef(tenues);tenuesRef.current=tenues;
  const customersRef=useRef(customers);customersRef.current=customers;
  const[scanBarcode,setScanBarcode]=useState(null);
  // ══ Scan override: screens can register a callback to intercept barcode scans ══
  const scanOverrideRef=useRef(null);
  const setScanOverride=useCallback((fn)=>{scanOverrideRef.current=fn;},[]);
  const clearScanOverride=useCallback(()=>{scanOverrideRef.current=null;},[]);
  useEffect(()=>{const s=hardwareManager.scanner;if(!s)return;s.start();
    const off=s.onScan(async code=>{
      // 0. If a screen has registered a scan override, delegate to it
      if(scanOverrideRef.current){scanOverrideRef.current(code);return;}
      // Encaissement en cours (TPE en attente de la carte…) : l'article scanné serait ajouté au
      // panier puis effacé avec lui à la fin de la vente, sans avoir été vendu.
      if(checkoutLock.current){notifyRef.current("Paiement en cours — article non ajouté, rescannez-le après la vente","error");return;}
      // 0b. Carte Tech in touch (TIT…) : sélectionne le client de la vente
      const codeMaj=String(code||"").trim().toUpperCase();
      const clientCarte=codeMaj&&customersRef.current.find(c=>c.titBarcode&&String(c.titBarcode).toUpperCase()===codeMaj);
      if(clientCarte){setSelCust(clientCarte);notifyRef.current(`Client ${clientCarte.companyName||`${clientCarte.firstName||""} ${clientCarte.lastName||""}`.trim()} (carte Tech in touch)`,"success");return;}
      if(/^TIT/.test(codeMaj)){notifyRef.current("Carte Tech in touch inconnue : associez-la au client dans sa fiche (Clients > Modifier)","warn");return;}
      // 1. Try product EAN
      const found=findByEANRef.current(code);
      if(found){addToCartRef.current(found.product,found.variant);notifyRef.current(found.product.name+" ajouté ("+code+")");return;}
      // 1b. Etiquette de balance (épicerie) : 2X + code article + poids ou prix + clé
      const etiq=lireEtiquetteBalance(code,settingsRef.current);
      if(etiq){const p=productsRef.current.find(x=>x.codeBalance&&String(parseInt(x.codeBalance,10))===etiq.codeArticle);
        if(!p&&String(code).trim().startsWith("21")){/* peut être un EAN interne 210… pas encore en mémoire : on continue */}
        else if(!p){notifyRef.current(`Étiquette balance : code article ${etiq.codeArticle} inconnu (renseignez le « Code balance » sur la fiche du produit)`,"error");return;}
        else{const v=p.variants?.[0];const g=grammesEtiquette(etiq,p);
        if(!v||!(g>0)||!venduAuPoids(p)){notifyRef.current(`Étiquette balance : ${p.name} n'est pas vendu au poids`,"error");return;}
        alerteDlcRef.current(p,v);
        addPeseeAuPanierRef.current(p,v,g,etiq.mode==="prix"?{prix:etiq.valeur/100}:{});
        notifyRef.current(`${p.name} ajouté (${g} g${etiq.mode==="prix"?`, ${(etiq.valeur/100).toFixed(2)} €`:""})`);return;}}
      // 2. Try ticket/avoir/retouche barcode (EAN-13 starting with "200"/"201"/"203")
      // Only navigate to history if we're NOT on the sales screen (don't interrupt cart)
      const currentMode=sessionStorage.getItem("caissepro_mode")||"cashier";
      const tk=ticketsRef.current.find(t=>t.barcode===code);
      if(tk){
        if(currentMode==="cashier"){notifyRef.current(`Ticket ${tk.ticketNumber} — allez dans Historique pour le consulter`,"info");}
        else{setScanBarcode(code);notifyRef.current(`Ticket ${tk.ticketNumber} trouvé`,"info");setMode("history");}
        return;}
      const av=avoirsRef.current.find(a=>a.barcode===code);
      if(av){notifyRef.current(`Avoir ${av.avoirNumber||av.code} trouvé (${(av.remaining||av.totalTTC||0).toFixed(2)}€) — utilisez le bouton Avoir pour l'appliquer`,"info");return;}
      const rb=retoucheBonsRef.current.find(b=>b.barcode===code);
      if(rb){
        if(currentMode==="cashier"){notifyRef.current(`Bon retouche ${rb.num} — allez dans Historique pour le consulter`,"info");}
        else{setScanBarcode(code);notifyRef.current(`Bon retouche ${rb.num} trouvé`,"info");setMode("history");}
        return;}
      const tn=tenuesRef.current.find(t=>t.barcode===code);
      if(tn){setScanBarcode(code);notifyRef.current(`Bon tenue ${tn.num} — ${tn.employee}`,"info");return;}
      // Document interne (200 ticket, 201 avoir, 202 carte cadeau, 203 retouche, 204 tenue) absent
      // de la mémoire (seuls les ~200 derniers tickets sont chargés) → recherche serveur.
      // Avant : « Code-barres inconnu » pour tout ticket un peu ancien et pour les cartes cadeau.
      if(/^20[0-4]\d{10}$/.test(code)){
        try{
          const r=await API.barcodes.lookup(code);
          if(r?.type==="sale"){
            const t=norm.sales([r.data])[0];
            setTickets(prev=>prev.some(x=>x.id===t.id)?prev:[t,...prev]);
            if(currentMode==="cashier")notifyRef.current(`Ticket ${t.ticketNumber} — allez dans Historique pour le consulter`,"info");
            else{setScanBarcode(code);notifyRef.current(`Ticket ${t.ticketNumber} trouvé`,"info");setMode("history");}
            return;}
          if(r?.type==="avoir"){const d=r.data;
            notifyRef.current(`Avoir ${d.avoir_number} trouvé (${(Number(d.remaining)||0).toFixed(2)}€) — utilisez le bouton Avoir pour l'appliquer`,"info");return;}
          if(r?.type==="giftcard"){const d=r.data;
            notifyRef.current(`Carte cadeau ${d.code} — solde ${(Number(d.remaining)||0).toFixed(2)}€${d.active===false?" (désactivée)":""}`,"info");return;}
          if(r?.type==="retouche"||r?.type==="tenue"){
            const lib=r.type==="retouche"?"Bon retouche":"Bon tenue";const num=r.data.retouche_number||r.data.tenue_number||"";
            if(currentMode==="cashier")notifyRef.current(`${lib} ${num} — allez dans Historique pour le consulter`,"info");
            else{setScanBarcode(code);notifyRef.current(`${lib} ${num} trouvé`,"info");setMode("history");}
            return;}
        }catch(e){
          if(e instanceof TypeError){notifyRef.current("Hors ligne : document introuvable sur cette caisse ("+code+")","error");return;}
          /* 404 → peut être un EAN produit en 20x : on continue */
        }
      }
      // Repli : produit absent de la mémoire (gros catalogue / pas encore chargé)
      // → recherche backend indexée (rapide). Rend le scan fiable au démarrage.
      try{
        const row=await API.products.findByEAN(code);
        if(row&&row.variant_id){
          const p={id:row.id,name:row.name,sku:row.sku,price:Number(row.price),costPrice:Number(row.cost_price||0),taxRate:Number(row.tax_rate??0.20),category:row.category,collection:row.collection};
          const v={id:row.variant_id,color:row.color,colorCode:row.color_code,size:row.size,ean:row.ean,stock:Number(row.stock||0)};
          addToCartRef.current(p,v);notifyRef.current(p.name+" ajouté ("+code+")");return;
        }
      }catch(e){/* 404 / hors-ligne → code réellement inconnu */}
      const etiq21=lireEtiquetteBalance(code,settingsRef.current);
      if(etiq21){notifyRef.current(`Étiquette balance : code article ${etiq21.codeArticle} inconnu (renseignez le « Code balance » sur la fiche du produit)`,"error");return;}
      notifyRef.current("Code-barres inconnu: "+code,"error");
    });
    return()=>{s.stop();off();};},[]); // eslint-disable-line react-hooks/exhaustive-deps

  // ══ THERMAL PRINTER ══
  // Detect Sunmi device
  const isSunmi=useMemo(()=>{
    const ua=navigator.userAgent||"";
    return ua.includes("Sunmi")||typeof window.SunmiPOS!=="undefined"||typeof window.PrintService!=="undefined";
  },[]);
  const isAndroid=useMemo(()=>/Android/i.test(navigator.userAgent),[]);

  const printReceiptOnly=useCallback(()=>{
    const el=document.querySelector("[data-print-receipt]");
    if(!el){window.print();return;}
    // Use hidden iframe instead of popup (works on Android/Sunmi)
    let iframe=document.getElementById("__print_iframe");
    if(!iframe){iframe=document.createElement("iframe");iframe.id="__print_iframe";
      iframe.style.cssText="position:fixed;top:-9999px;left:-9999px;width:80mm;height:0;border:none;visibility:hidden;";
      document.body.appendChild(iframe);}
    const doc=iframe.contentDocument||iframe.contentWindow.document;
    doc.open();
    doc.write(`<html><head><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Courier New',monospace;font-size:11px;padding:4px;width:72mm;max-width:72mm;color:#000}
      table{width:100%;border-collapse:collapse}td{padding:1px 0}
      .sep{border-top:1px dashed #000;margin:4px 0}
      @media print{@page{size:72mm auto;margin:2mm}body{padding:0}}
    </style></head><body>${el.innerHTML}</body></html>`);
    doc.close();
    setTimeout(()=>{try{iframe.contentWindow.focus();iframe.contentWindow.print();}catch(e){window.print();}},200);
  },[]);

  // Tickets déjà imprimés sur ce poste : la 2e impression d'un même ticket est un duplicata.
  const ticketsImprimes=useRef(new Set());
  const thermalPrint=useCallback(async(type,data)=>{
    // Bon de retouche (19/11/2026) : DEUX exemplaires, client puis boutique, sur tous les canaux.
    if(type==="retouche"&&data&&!data._exemplaire){
      const client=await thermalPrint("retouche",{...data,_exemplaire:"client"});
      if(!client)return false;   // pas d'imprimante : l'appelant ouvre l'aperçu (2 exemplaires)
      await thermalPrint("retouche",{...data,_exemplaire:"boutique"});
      return true;
    }
    // NF525 : seule une RÉIMPRESSION est un duplicata — tracée (audit + JET) et imprimée avec la
    // mention « DUPLICATA ». Avant : le ticket original était tracé comme duplicata, sans mention.
    // Le ticket cadeau n'est pas une copie du ticket fiscal (aucun montant) : jamais duplicata.
    if(type==="receipt"&&data){
      const num=data.ticketNumber||data.ticket_number;
      if(num&&!data._giftCard){
        if(data._duplicata||ticketsImprimes.current.has(num)){
          data={...data,_duplicata:true};
          addAudit("DUPLICATA",`Réimpression ticket ${num}`,num);
          addJET("DUPLICATA",`Duplicata ticket ${num} — ${(Number(data.totalTTC??data.total_ttc)||0).toFixed(2)}€`);
        }else ticketsImprimes.current.add(num);
      }
    }
    const halPrinter=hardwareManager.printer;
    if(halPrinter&&!halPrinter.connected){
      try{await halPrinter.connect();if(halPrinter.connected){setPrinterConnected(true);setPrinterType(hwId);}}catch(e){console.warn('[HAL] printer auto-connect:',e);}
    }
    // Try HAL native printer first (Sunmi/PAX/iMin) — only for methods the HAL supports
    if(halPrinter&&halPrinter.connected){
      const halMethod=type==="receipt"?"printReceipt":type==="avoir"?"printAvoir":type==="giftcard"?"printGiftCard":type==="retouche"?"printRetouche":type==="tenue"?"printTenue":type==="cash-movement"?"printCashMovement":type==="transfer"?"printTransfer":type==="register-open"?"printRegisterOpen":type==="register-close"?"printRegisterClose":type==="closure"?"printClosure":type==="test"?"testPrint":type==="drawer"?"openDrawer":null;
      if(halMethod&&typeof halPrinter[halMethod]==="function"){
        try{
          await halPrinter[halMethod](data,settings,CO);
          notify("Impression envoyee","success");return true;
        }catch(e){console.error("[HAL] print failed, falling back:",e.message||e);}
      }
    }
    // Try ESC/POS Web Serial/USB printer
    if(printer.connected){
      try{
        if(type==="receipt")await printer.printReceipt(data,settings,CO);
        else if(type==="avoir")await printer.printAvoir(data,settings,CO);
        else if(type==="giftcard")await printer.printGiftCard(data,settings,CO);
        else if(type==="retouche")await printer.printRetouche(data,settings,CO);
        else if(type==="tenue")await printer.printTenue(data,settings,CO);
        else if(type==="cash-movement")await printer.printCashMovement(data,settings,CO);
        else if(type==="transfer")await printer.printTransfer(data,settings,CO);
        else if(type==="register-open")await printer.printRegisterOpen(data,settings,CO);
        else if(type==="register-close")await printer.printRegisterClose(data,settings,CO);
        else if(type==="closure")await printer.printClosure(data,settings,CO);
        else if(type==="test")await printer.testPrint();
        else if(type==="drawer")await printer.openDrawer();
        notify("Impression envoyee","success");return true;
      }catch(e){notify(e.message,"danger");}
    }
    // Fallback: browser print
    // Navigateur : ticket généré depuis les DONNÉES (cadeau sans prix, mention duplicata),
    // pas l'aperçu à l'écran qui est toujours le ticket complet.
    if(type==="receipt"){await new BrowserPrintAdapter().printReceipt(data,settings,CO);return true;}
    if(type==="avoir"){await new BrowserPrintAdapter().printAvoir(data,settings,CO);return true;}
    if(type==="register-open"||type==="register-close"){
      // Generate HTML and print via popup — same approach as receipt tickets
      const d=data||{};const co=settings||{};
      const isOpen=type==="register-open";
      const title=isOpen?"OUVERTURE DE CAISSE":"FERMETURE DE CAISSE";
      let denomHtml="";
      if(isOpen&&d.denominations){
        const entries=Object.entries(d.denominations).filter(([,n])=>n>0).sort(([a],[b])=>parseFloat(b)-parseFloat(a));
        if(entries.length){denomHtml=`<div class="sep"></div><div style="font-weight:700;margin-bottom:3px;">DETAIL DES COUPURES</div>`+
          entries.map(([v,n])=>{const pv=parseFloat(v);const label=pv>=1?`${pv.toFixed(0)} EUR`:`${(pv*100).toFixed(0)} cts`;
            return`<div style="display:flex;justify-content:space-between;"><span>${label} x ${n}</span><span>${(pv*n).toFixed(2)} EUR</span></div>`;}).join("");}
      }
      let closeHtml="";
      if(!isOpen&&d){
        closeHtml=`<div class="sep"></div>`+
          (d.openingAmount!=null?`<div style="display:flex;justify-content:space-between;"><span>Fond de caisse</span><span>${parseFloat(d.openingAmount||0).toFixed(2)} EUR</span></div>`:"")+
          (d.totalCash!=null?`<div style="display:flex;justify-content:space-between;"><span>Especes encaissees</span><span>${parseFloat(d.totalCash||0).toFixed(2)} EUR</span></div>`:"")+
          (d.totalCard!=null?`<div style="display:flex;justify-content:space-between;"><span>CB encaissees</span><span>${parseFloat(d.totalCard||0).toFixed(2)} EUR</span></div>`:"")+
          (d.totalSales!=null?`<div style="display:flex;justify-content:space-between;font-weight:700;margin-top:4px;"><span>CA total</span><span>${parseFloat(d.totalSales||0).toFixed(2)} EUR</span></div>`:"")+
          (d.ticketCount!=null?`<div style="display:flex;justify-content:space-between;"><span>Nb tickets</span><span>${d.ticketCount}</span></div>`:"")+
          (d.actualCash!=null?`<div class="sep"></div><div style="display:flex;justify-content:space-between;font-weight:700;"><span>Especes en caisse</span><span>${parseFloat(d.actualCash||0).toFixed(2)} EUR</span></div>`:"")+
          (d.difference!=null?`<div style="display:flex;justify-content:space-between;color:${parseFloat(d.difference||0)===0?"#059669":"#dc2626"};font-weight:700;"><span>Ecart</span><span>${parseFloat(d.difference||0).toFixed(2)} EUR</span></div>`:"");
      }
      const html=`<!DOCTYPE html><html><head><title>${title}</title>
        <style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Courier New',monospace;font-size:11px;padding:6px;width:72mm;max-width:72mm;color:#000}
        .sep{border-top:1px dashed #000;margin:6px 0}.center{text-align:center}
        h2{font-size:14px;margin:2px 0}h3{font-size:16px;margin:4px 0}
        @media print{@page{size:72mm auto;margin:2mm}body{padding:0}.no-print{display:none}}</style></head><body>
        <div class="center"><h2>${co.name||"Ma Boutique"}</h2>
        ${co.address?`<div>${co.address}</div>`:""}${co.postalCode||co.city?`<div>${co.postalCode||""} ${co.city||""}</div>`:""}
        ${co.phone?`<div>Tel: ${co.phone}</div>`:""}${co.siret?`<div style="font-size:9px;">SIRET: ${co.siret}</div>`:""}</div>
        <div class="sep" style="border-top-style:double;"></div>
        <div class="center"><h3>${title}</h3></div>
        <div class="sep" style="border-top-style:double;"></div>
        <div style="display:flex;justify-content:space-between;"><span>Date</span><span>${new Date(d.openDate||d.closeDate||"").toLocaleString("fr-FR")}</span></div>
        <div style="display:flex;justify-content:space-between;"><span>Caissier</span><span>${d.userName||"?"}</span></div>
        ${d.storeName?`<div style="display:flex;justify-content:space-between;"><span>Magasin</span><span>${d.storeName}</span></div>`:""}
        ${isOpen?`<div class="sep"></div><div class="center"><div style="font-weight:700;">FOND DE CAISSE</div><div style="font-size:18px;font-weight:900;">${parseFloat(d.openingAmount||0).toFixed(2)} EUR</div></div>${denomHtml}`:closeHtml}
        <div class="sep" style="border-top-style:double;"></div>
        <div class="center" style="font-size:9px;">Tech in Cash — Document obligatoire</div>
        <div class="no-print center" style="margin-top:12px;"><button onclick="window.print()" style="padding:8px 20px;background:#047857;color:#fff;border:none;border-radius:8px;font-size:13px;cursor:pointer;">Imprimer</button></div>
        </body></html>`;
      const w=window.open("","_blank","width=350,height=500");
      if(w){w.document.write(html);w.document.close();setTimeout(()=>{try{w.focus();w.print();}catch(e){}},300);}
      return false;
    }
    return false;
  },[settings,notify,printReceiptOnly]);

  const connectPrinter=useCallback(async(method,options={})=>{
    try{
      // Try HAL native first
      if(method==="sunmi"||method==="pax"||method==="imin"){
        const ok=await hardwareManager.connectPrinter();
        if(ok){setPrinterConnected(true);setPrinterType(method);notify("Imprimante "+method+" connectee","success");return true;}
      }
      if(method==="serial")await printer.connectSerial(options);
      else if(method==="usb")await printer.connectUSB();
      else if(method==="bluetooth")await printer.connectBluetooth();
      setPrinterConnected(true);setPrinterType(method);
      notify("Imprimante connectee ("+method+")","success");return true;
    }catch(e){notify(e.message,"danger");return false;}
  },[notify]);

  const disconnectPrinter=useCallback(async()=>{
    await printer.disconnect();notify("Imprimante déconnectée","warn");
  },[notify]);

  // Refresh products from API
  const refreshProducts=useCallback(async()=>{try{const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){console.error("refreshProducts:",e);}},[]);

  // Add product — via API
  const addProduct=useCallback(async(p)=>{try{await API.products.create(p);
    const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){notify("Erreur: "+e.message,"error");}},[notify]);
  // Add customer — via API with offline fallback
  const addCustomer=useCallback(async(c)=>{
    try{const nc=await API.customers.create(c);const mapped=norm.customer(nc);setCustomers(p=>[...p,mapped]);notify("Client créé","success");return mapped;}
    catch(e){
      // Refus du serveur (champ invalide, doublon…) : pas de fiche locale — elle bloquait ensuite
      // la vente (identifiant « c-… » refusé par le serveur).
      if(!(e instanceof TypeError)){notify("Client non créé : "+e.message,"error");return null;}
      // Plus de faux « Client créé » : le client local etait perdu au rechargement et
      // jamais renvoye au serveur. On le dit, et on garde la fiche pour la vente en cours.
      const nc={id:`c-${Date.now()}`,firstName:c.firstName||"",lastName:c.lastName||"",email:c.email||"",phone:c.phone||"",
        city:c.city||"",notes:c.notes||"",points:0,totalSpent:0,createdAt:new Date().toISOString(),local:true};
      setCustomers(p=>[...p,nc]);
      notify(`Client NON enregistré sur le serveur (${e.message}) — à recréer une fois la connexion rétablie`,"error");
      return nc;
    }},[notify]);

  const openReg=async(a,denominations)=>{
    const reg={openingAmount:a,openDate:new Date().toISOString(),denominations:denominations||null};
    // Journal d'audit « Ouverture » écrit par le serveur (plus de doublon local)
    try{const res=await API.settings.openRegister(a);
      if(res?.alreadyOpen){
        // Une session est déjà ouverte aujourd'hui (autre terminal, cache vidé…) : on la reprend,
        // avec SON fond — c'est celui que le Z utilisera.
        const fond=parseFloat(res.opening_amount)||0;
        setCashReg({openingAmount:fond,openDate:res.opened_at||reg.openDate,id:res.id,denominations:null});
        notify(`Caisse déjà ouverte aujourd'hui (fond ${fond.toFixed(2)} €) : session reprise`,"info");return;}
      setCashReg({...reg,id:res?.id});
    }catch(e){
      if(!(e instanceof TypeError)){notify("Ouverture de caisse refusée : "+e.message,"error");return;}
      setCashReg(reg);addPendingSync({type:"openRegister",data:{openingAmount:a}});console.warn("Ouverture caisse locale:",e.message);}
    // Print opening ticket
    try{await thermalPrint("register-open",{openingAmount:a,openDate:reg.openDate,userName:currentUser?.name,storeName:currentStore?.name,denominations:denominations||null});}catch(e){console.warn("Impression ouverture:",e.message);}
  };
  const closeReg=async(closingCash,closingCard,closeData)=>{
    if(cashReg?.id){try{await API.settings.closeRegister(cashReg.id,{closingCash:closingCash||null,closingCard:closingCard||null});
    }catch(e){
      // Session déjà fermée côté serveur (autre terminal) : rien à rejouer
      if(!(e instanceof TypeError))notify("Fermeture de session : "+e.message,"warn");
      else addPendingSync({type:"closeRegister",data:{registerId:cashReg.id,closingCash:closingCash||null,closingCard:closingCard||null}});}}
    // Print closing ticket
    if(closeData){try{await thermalPrint("register-close",{...closeData,openDate:cashReg?.openDate,closeDate:new Date().toISOString(),openingAmount:cashReg?.openingAmount||0,userName:currentUser?.name,storeName:currentStore?.name,actualCash:closingCash,actualCard:closingCard});}catch(e){console.warn("Impression fermeture:",e.message);}}
    setCashReg(null);
  };

  // ══ GIFT CARDS ══
  // ══ Gift Cards — backend-first avec cache localStorage ══
  const[giftCards,setGiftCards]=useState(()=>{try{const s=localStorage.getItem("caissepro_giftcards");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_giftcards",JSON.stringify(giftCards));}catch(e){}},[giftCards]);
  const giftcardLock=useRef(false);
  // paymentMethod : mode de paiement de la carte VENDUE ; en espèces, le serveur crée l'apport
  // « Vente carte cadeau » au tiroir-caisse (le fond théorique du Z reste juste).
  const createGiftCard=useCallback(async(amount,customerName,paymentMethod="cash")=>{
    if(giftcardLock.current)return null;
    giftcardLock.current=true;
    const code=`GC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
    try{
      const gc=await API.giftcards.create({code,initialAmount:amount,customerName:customerName||"",paymentMethod});
      if(gc.cashMovement)setCashMovements(prev=>{const next=[gc.cashMovement,...prev].slice(0,500);try{localStorage.setItem("caissepro_cashmoves",JSON.stringify(next));}catch(e){}return next;});
      const mapped={id:gc.id,code:gc.code,initialAmount:parseFloat(gc.initial_amount||gc.initialAmount||amount),
        balance:parseFloat(gc.remaining||gc.balance||amount),createdDate:gc.created_at||new Date().toISOString(),
        customerName:customerName||"",barcode:gc.barcode||null,transactions:[]};
      setGiftCards(p=>[mapped,...p]);
      addAudit("GIFT_CARD",`Carte cadeau ${code} creee: ${amount.toFixed(2)}EUR`);
      notify(`Carte cadeau creee: ${code}`,"success");return mapped;
    }catch(e){
      // Refus du serveur (droits, montant...) : erreur claire. Le secours local n'est
      // legitime qu'en cas de coupure reseau (fetch -> TypeError).
      if(!(e instanceof TypeError)){notify("Carte cadeau NON créée : "+e.message,"error");return null;}
      // Fallback local si API indisponible
      const gc={id:Date.now(),code,initialAmount:amount,balance:amount,createdDate:new Date().toISOString(),
        customerName:customerName||"",transactions:[]};
      setGiftCards(p=>[gc,...p]);addAudit("GIFT_CARD",`Carte cadeau ${code} creee (offline): ${amount.toFixed(2)}EUR`);
      addPendingSync({type:"createGiftCard",data:{code,initialAmount:amount,customerName:customerName||"",paymentMethod}});
      notify(`Carte cadeau creee (offline): ${code}`,"warn");return gc;
    }finally{giftcardLock.current=false;}
  },[addAudit,notify,addPendingSync]);
  const useGiftcardLock=useRef(false);
  const useGiftCard=useCallback(async(code,amount)=>{
    if(useGiftcardLock.current)return{ok:false,msg:"Opération en cours..."};
    useGiftcardLock.current=true;
    try{
      const result=await API.giftcards.use(code,amount);
      setGiftCards(p=>p.map(g=>g.code.toUpperCase()===code.toUpperCase()?{...g,balance:parseFloat(result.remaining||0),
        transactions:[...(g.transactions||[]),{date:new Date().toISOString(),amount:-amount,type:"DEBIT"}]}:g));
      return{ok:true,remaining:parseFloat(result.remaining||0)};
    }catch(e){
      // Refus du serveur (carte expiree, desactivee, solde insuffisant, inconnue) : on refuse.
      // Avant, toute erreur passait par le solde en cache et la carte etait acceptee.
      if(!(e instanceof TypeError))return{ok:false,msg:e.message};
      // Fallback local (coupure reseau uniquement)
      const gc=giftCards.find(g=>g.code.toUpperCase()===code.toUpperCase());
      if(!gc)return{ok:false,msg:"Carte introuvable"};
      if(gc.balance<amount)return{ok:false,msg:`Solde insuffisant: ${gc.balance.toFixed(2)}EUR`};
      setGiftCards(p=>p.map(g=>g.id===gc.id?{...g,balance:g.balance-amount,
        transactions:[...(g.transactions||[]),{date:new Date().toISOString(),amount:-amount,type:"DEBIT"}]}:g));
      addPendingSync({type:"useGiftCard",data:{code,amount}});
      return{ok:true,remaining:gc.balance-amount};
    }finally{useGiftcardLock.current=false;}
  },[giftCards,addPendingSync]);
  const checkGiftCard=useCallback(async(code)=>{
    // Carte renvoyee par le serveur en snake_case (initial_amount / remaining en texte) :
    // l'ecran attend des nombres -> sans conversion, « Vérifier » plantait l'ecran.
    try{const gc=await API.giftcards.get(code);if(!gc)return null;
      return{...gc,initialAmount:parseFloat(gc.initial_amount??gc.initialAmount)||0,balance:parseFloat(gc.remaining??gc.balance)||0,
        createdDate:gc.created_at||gc.createdDate,customerName:gc.customer_name||gc.customerName||"",
        transactions:(gc.transactions||[]).map(t=>({...t,amount:(t.type==="debit"?-1:1)*(parseFloat(t.amount)||0),date:t.created_at||t.date}))};}
    catch(e){return giftCards.find(g=>g.code.toUpperCase()===code.toUpperCase())||null;}
  },[giftCards]);

  // ══ RETURNS / AVOIRS ══
  const[avoirSeq,setAvoirSeq]=useState(0);
  const returnLock=useRef(false); // FE-06: prevent double-click on processReturn
  const _processReturnRef=useRef(null);
  const processReturn=useCallback(async(ticket,returnItems,reason,refundMethod,doRestock,defective=false,opts={})=>{
    if(!returnItems.length)return null;
    if(returnLock.current){notify("Retour en cours, veuillez patienter...","warn");return null;}
    returnLock.current=true;
    try{return await _processReturnRef.current(ticket,returnItems,reason,refundMethod,doRestock,defective,opts);
    }finally{returnLock.current=false;}},[notify]);
  // opts.approved : retour au-dessus du plafond deja valide par le PIN d'un responsable (ecran Retour)
  const _processReturnInner=async(ticket,returnItems,reason,refundMethod,doRestock,defective=false,opts={})=>{
    if(!returnItems.length)return null;
    const rp=settings.returnPolicy||{};
    if(rp.requireReason===true&&!reason?.trim()){notify("Motif de retour obligatoire","error");return null;}

    // Calcul des montants — TTC = reference (prix paye par le client)
    // On part du TTC et on derive HT/TVA pour que le montant de l'avoir = montant du ticket
    let totalTTC=0,totalHT=0,totalTVA=0;
    const items=returnItems.map(ri=>{
      const origItem=ticket.items?.find(i=>(i.product?.id||i.product_id)===ri.productId&&(i.variant?.id||i.variant_id)===ri.variantId);
      const taxRate=Number(origItem?.tax_rate??origItem?.product?.taxRate??ri.taxRate??0.20);
      let lTTC;
      if(origItem){
        // Depuis le ticket original: prix TTC unitaire = lineTTC / quantity
        // Prix PAYE : net de la remise globale du ticket (non reportee sur les lignes)
        const origTTC=(Number(origItem.lineTTC||origItem.line_ttc)||0)*(1-ratioRemiseGlobale(ticket));
        const unitTTC=origTTC/(origItem.quantity||1);
        lTTC=Math.round(unitTTC*ri.qty*100)/100;
      }else{
        // Retour libre: unitPrice est deja TTC
        lTTC=Math.round((ri.unitPrice||0)*ri.qty*100)/100;
      }
      // Deriver HT et TVA depuis le TTC
      const lHT=Math.round(lTTC/(1+taxRate)*100)/100;
      const lTVA=Math.round((lTTC-lHT)*100)/100;
      totalTTC+=lTTC;totalHT+=lHT;totalTVA+=lTVA;
      return{product_id:ri.productId,variant_id:ri.variantId,
        product_name:origItem?.product_name||origItem?.product?.name||ri.productName||"Article",
        variant_color:origItem?.variant_color||origItem?.variant?.color||ri.variantColor||"",
        variant_size:origItem?.variant_size||origItem?.variant?.size||ri.variantSize||"",
        quantity:ri.qty,lineHT:lHT,lineTVA:lTVA,lineTTC:lTTC,
        taxRate};
    });
    totalTTC=Math.round(totalTTC*100)/100;
    totalHT=Math.round(totalHT*100)/100;
    totalTVA=Math.round(totalTVA*100)/100;

    if(totalTTC<=0){notify("Montant de retour invalide (0 EUR)","error");return null;}
    if(rp.maxNoApproval&&totalTTC>rp.maxNoApproval&&!["admin","manager"].includes(currentUser?.role)&&!opts.approved){
      notify(`Montant > ${rp.maxNoApproval}EUR -- approbation manager requise`,"error");return null;}

    // Envoi API (le backend gere doublons, stock, hash, sequence)
    const apiPayload={
      originalTicket:ticket.ticketNumber||ticket.id||null,
      reason,refundMethod,
      items:items.map(i=>({productId:i.product_id,variantId:i.variant_id,
        productName:i.product_name,variantColor:i.variant_color,variantSize:i.variant_size,
        qty:i.quantity,lineHT:i.lineHT,lineTVA:i.lineTVA,lineTTC:i.lineTTC,taxRate:i.taxRate})),
      totalHT,totalTVA,totalTTC,
      // PIN du responsable qui a valide (verifie a nouveau par le serveur)
      ...(opts.approvalPin?{approval:{pin:opts.approvalPin}}:{}),
      restock:doRestock!==undefined?doRestock:(rp.autoRestock!==false),defective};

    let avoir;
    try{
      const apiResult=await API.returns.create(apiPayload);
      // Enrich items with product/variant detail for printing (sku, ean, colorCode)
      const enrichedItemsForAvoir=items.map(i=>{
        const prod=products.find(p=>p.id===i.product_id);
        const vari=prod?.variants?.find(v=>v.id===i.variant_id);
        return{...i,product:{id:i.product_id,name:i.product_name,sku:prod?.sku||""},
          variant:{id:i.variant_id,color:i.variant_color,size:i.variant_size,ean:vari?.ean||"",colorCode:vari?.colorCode||""}};
      });
      avoir={
        avoirNumber:apiResult.avoirNumber,seq:apiResult.seq,date:apiResult.date||new Date().toISOString(),
        originalTicket:ticket.ticketNumber,originalDate:ticket.date,
        items:enrichedItemsForAvoir,totalHT:apiResult.totalHT||totalHT,totalTVA:apiResult.totalTVA||totalTVA,
        totalTTC:apiResult.totalTTC||totalTTC,remaining:apiResult.remaining||totalTTC,
        used:false,reason:reason||"",refundMethod,
        userId:currentUser?.id,userName:currentUser?.name,
        customerId:ticket.customerId,customerName:ticket.customerName,
        hash:apiResult.hash||"",fingerprint:apiResult.fingerprint||"",
        barcode:apiResult.barcode||""};
      if(apiResult.seq)setAvoirSeq(apiResult.seq);
      // Remboursement espèces : prélèvement créé par le serveur -> tiroir et aperçu du Z justes
      if(apiResult.cashMovement)setCashMovements(prev=>{const next=[apiResult.cashMovement,...prev].slice(0,500);try{localStorage.setItem("caissepro_cashmoves",JSON.stringify(next));}catch(e){}return next;});
    }catch(e){
      // Refus du serveur (doublon, quantite/montant depasse, droits, vente d'un autre magasin...) :
      // AUCUN avoir. Seule une coupure reseau (TypeError) justifie un avoir provisoire hors-ligne.
      if(!(e instanceof TypeError)){notify("Retour refusé : "+e.message,"error");return null;}
      // Fallback offline
      console.error("Avoir API echoue, mode offline:",e.message,e);
      notify("Erreur backend avoir: "+e.message+" — sauvegarde locale","warn");
      // Numero PROVISOIRE distinct des vrais numeros AV-... : avant, AV-2026-<compteur local + 1>
      // pouvait etre le numero que le serveur donnait a l'avoir d'un AUTRE client. Le serveur relie
      // ce papier a l'avoir enregistre (migration 043) : il reste utilisable apres la synchronisation.
      const seq=avoirSeq+1;const _d=new Date();const _2=n=>String(n).padStart(2,"0");
      const avoirNumber=`AVH-${_d.getFullYear()}${_2(_d.getMonth()+1)}${_2(_d.getDate())}-${_2(_d.getHours())}${_2(_d.getMinutes())}${_2(_d.getSeconds())}${Math.random().toString(36).slice(2,4).toUpperCase()}`;
      const date=_d.toISOString();
      const caisseId=currentStore?.id||cashReg?.id||"CAISSE-01";
      const lastAvoirHash=avoirs.length>0?(avoirs[0].hash||""):lastHash;
      const hash=await sha256(`${lastAvoirHash}|${seq}|AVOIR|${caisseId}|${avoirNumber}|${date}|${totalTTC.toFixed(2)}|${ticket.ticketNumber}`);
      // Enrich items for offline avoir too
      const offlineEnrichedItems=items.map(i=>{
        const prod=products.find(p=>p.id===i.product_id);
        const vari=prod?.variants?.find(v=>v.id===i.variant_id);
        return{...i,product:{id:i.product_id,name:i.product_name,sku:prod?.sku||""},
          variant:{id:i.variant_id,color:i.variant_color,size:i.variant_size,ean:vari?.ean||"",colorCode:vari?.colorCode||""}};
      });
      avoir={avoirNumber,seq,date,originalTicket:ticket.ticketNumber,originalDate:ticket.date,
        items:offlineEnrichedItems,totalHT,totalTVA,totalTTC,remaining:totalTTC,used:false,reason:reason||"",refundMethod,
        userId:currentUser?.id,userName:currentUser?.name,
        customerId:ticket.customerId,customerName:ticket.customerName,
        hash,fingerprint:hash.slice(0,16).toUpperCase(),barcode:""};
      setAvoirSeq(seq);
      addPendingSync({type:"offlineAvoir",data:{...apiPayload,saleId:ticket.ticketNumber||ticket.id,offlineAvoirNumber:avoirNumber,offlineDate:date}});
      // Restock local en attendant la synchro backend
      if(apiPayload.restock!==false){
        setProducts(prev=>prev.map(p=>{
          const matchItems=returnItems.filter(ri=>ri.productId===p.id);
          if(!matchItems.length)return p;
          return{...p,variants:(p.variants||[]).map(v=>{
            const mi=matchItems.find(ri=>ri.variantId===v.id);
            return mi?{...v,stock:(v.stock||0)+mi.qty}:v;})};
        }));
      }
    }

    setAvoirs(p=>[avoir,...p]);

    // Rafraichir le stock depuis le backend (le restock est fait cote serveur)
    try{const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){console.warn("Refresh stock apres retour echoue:",e.message);}

    // Auto-print avoir si configuré
    if(rp.printAvoir===true&&printerConnected){
      try{await thermalPrint("avoir",avoir);}catch(e){console.warn("Auto-print avoir echoue:",e);}
    }

    // FE-12: use Math.round (same as checkout) for consistent loyalty points
    if(ticket.customerId){const pts=Math.round(totalTTC);
      setCustomers(prev=>prev.map(c=>c.id===ticket.customerId?{...c,points:Math.max(0,c.points-pts),totalSpent:Math.max(0,c.totalSpent-totalTTC)}:c));}
    addAudit("AVOIR",`${avoir.avoirNumber} -- Ref: ${ticket.ticketNumber} -- ${totalTTC.toFixed(2)}EUR -- ${refundMethod}`,avoir.avoirNumber);
    // JET « AVOIR » écrit par le serveur dans la transaction de l'avoir (hors-ligne : à la synchro)
    notify(`Avoir ${avoir.avoirNumber} -- ${totalTTC.toFixed(2)}EUR`,"success");
    return avoir;
  };
  _processReturnRef.current=_processReturnInner;

  // Avoir expiry check
  const isAvoirExpired=useCallback((avoir)=>{
    const expiryMonths=settings.returnPolicy?.avoirExpiryMonths||12;
    const created=new Date(avoir.date);const expiry=new Date(created);
    expiry.setMonth(expiry.getMonth()+expiryMonths);
    return new Date()>expiry;
  },[settings.returnPolicy?.avoirExpiryMonths]);

  // ══ FOOTFALL COUNTER — LOW-4: backend-first ══
  const[footfall,setFootfall]=useState(()=>{try{const s=localStorage.getItem("caissepro_footfall");return s?JSON.parse(s):[];}catch(e){return[];}});
  useEffect(()=>{try{localStorage.setItem("caissepro_footfall",JSON.stringify(footfall));}catch(e){}},[footfall]);
  const addFootfall=useCallback((count,date)=>{
    const d=date||dayKey();
    setFootfall(prev=>{const existing=prev.find(f=>f.date===d);
      if(existing)return prev.map(f=>f.date===d?{...f,count}:f);
      return[...prev,{date:d,count}].sort((a,b)=>b.date.localeCompare(a.date));});
    // LOW-4: Persist to backend
    API.footfall.save(d,count).catch(()=>{});
  },[]);

  // ══ PRODUCT EDIT — via API ══
  const updateProduct=useCallback(async(productId,updates)=>{
    try{await API.products.update(productId,updates);
      const prods=await API.products.list();setProducts(norm.products(prods));
      addAudit("PRODUCT",`Modification: ${updates.name||""}`);
      return true;
    }catch(e){notify("Produit non modifié : "+e.message,"error");return false;}
  },[addAudit]);

  const deleteProduct=useCallback(async(productId)=>{
    const p=products.find(x=>x.id===productId);if(!p)return false;
    const ts=p.variants.reduce((s,v)=>s+v.stock,0);
    if(ts>0){notify("Impossible: stock restant > 0","error");return false;}
    try{await API.products.remove(productId);
      setProducts(prev=>prev.filter(x=>x.id!==productId));
      addAudit("PRODUCT",`Suppression: ${p.name} (${p.sku})`);
      notify(`Produit ${p.name} supprimé`,"warn");return true;
    }catch(e){notify("Erreur: "+e.message,"error");return false;}
  },[products,addAudit,notify]);

  const addVariantToProduct=useCallback(async(productId,variant)=>{
    try{await API.products.addVariant(productId,variant);
      const prods=await API.products.list();setProducts(norm.products(prods));
      addAudit("PRODUCT",`Variante ajoutée: ${variant.color}/${variant.size}`);
    }catch(e){notify("Erreur: "+e.message,"error");}
  },[addAudit]);

  const deleteVariant=useCallback(async(productId,variantId)=>{
    const p=products.find(x=>x.id===productId);const v=p?.variants.find(x=>x.id===variantId);
    if(v&&v.stock>0){notify("Impossible: stock restant > 0","error");return false;}
    try{await API.products.removeVariant(productId,variantId);
      setProducts(prev=>prev.map(x=>x.id===productId?{...x,variants:x.variants.filter(vr=>vr.id!==variantId)}:x));
      addAudit("PRODUCT",`Variante supprimée: ${v?.color}/${v?.size}`);return true;
    }catch(e){notify("Erreur: "+e.message,"error");return false;}
  },[products,addAudit,notify]);

  const reorderVariants=useCallback(async(productId,variantIds)=>{
    try{const updated=await API.products.reorderVariants(productId,variantIds);
      if(updated){setProducts(prev=>prev.map(x=>x.id===productId?norm.product(updated):x));}
      notify("Ordre des tailles mis à jour","success");return true;
    }catch(e){notify("Erreur: "+e.message,"error");return false;}
  },[notify]);

  // ══ CUSTOMER EDIT — via API ══
  const updateCustomer=useCallback(async(customerId,updates)=>{
    // Fiche renvoyee par le serveur (SIREN / TVA normalises) ; retournee a l'ecran appelant
    try{const r=await API.customers.update(customerId,updates);const maj=r&&r.id?norm.customer(r):updates;
      setCustomers(prev=>prev.map(c=>c.id===customerId?{...c,...maj}:c));
      addAudit("CLIENT",`Client modifié: ${maj.companyName||`${maj.firstName||""} ${maj.lastName||""}`}`);
      return maj;
    }catch(e){notify("Client non modifié : "+e.message,"error");return false;}
  },[addAudit]);

  const deleteCustomer=useCallback(async(customerId)=>{
    const c=customers.find(x=>x.id===customerId);if(!c)return;
    try{await API.customers.remove(customerId);
      setCustomers(prev=>prev.filter(x=>x.id!==customerId));
      addAudit("CLIENT",`Client supprimé: ${c.firstName} ${c.lastName}`);
      notify(`Client ${c.firstName} ${c.lastName} supprimé`,"warn");
    }catch(e){notify("Erreur: "+e.message,"error");}
  },[customers,addAudit,notify]);

  // ══ STOCK ADJUSTMENT ══
  // Renvoie true/false (avant : rien, donc impossible de savoir si le serveur avait accepte).
  // opts.lot=true : pas de rechargement du catalogue ni de toast a chaque ligne — un
  // inventaire de 50 lignes rechargeait 50 fois le catalogue complet.
  const adjustStock=useCallback(async(productId,variantId,newStock,reason,opts={})=>{
    const p=products.find(x=>x.id===productId);const v=p?.variants.find(x=>x.id===variantId);
    if(!p||!v)return false;
    try{await API.stock.adjust({productId,variantId,newStock,reason,...(opts.expectedStock!=null?{expectedStock:opts.expectedStock}:{})});
      if(opts.lot){
        setProducts(prev=>prev.map(x=>x.id===productId?{...x,variants:x.variants.map(vr=>vr.id===variantId?{...vr,stock:newStock}:vr)}:x));
      }else{
        const prods=await API.products.list();setProducts(norm.products(prods));
        notify(`Stock ajusté: ${p.name} ${v.color}/${v.size}`,"info");
      }
      // Journal d'audit « INVENTAIRE » écrit par le serveur (plus de doublon local)
      return true;
    }catch(e){if(!opts.lot)notify("Erreur: "+e.message,"error");return false;}
  },[products,addAudit,notify]);

  // Ajustements / réceptions en masse (import CSV, inventaire) : un appel par tranche de 200 lignes.
  // Une requête par ligne dépassait la limite de l'API (200 requêtes/minute) : 1 594 lignes sur
  // 1 990 refusées lors d'un import (05/11/2026). Renvoie le compte réel des lignes acceptées.
  const adjustStockLot=useCallback(async(items,reason)=>{
    let ok=0,ko=0;const erreurs=[];
    for(let i=0;i<items.length;i+=200){const tranche=items.slice(i,i+200);
      try{const r=await API.stock.adjustBatch({reason,items:tranche.map(({variantId,newStock,expectedStock,counted,seenStock})=>(counted!=null&&seenStock!=null?{variantId,counted,seenStock}:{variantId,newStock,...(expectedStock!=null?{expectedStock}:{})}))});
        for(const x of r?.results||[]){if(x.ok)ok++;else{ko++;erreurs.push(x);}}}
      catch(e){ko+=tranche.length;erreurs.push({error:e.message});}}
    try{const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){console.error("refreshProducts:",e);}
    return{ok,ko,erreurs};
  },[]);
  const receiveStockLot=useCallback(async(items)=>{
    let ok=0,ko=0;const erreurs=[];const parFournisseur=new Map();
    // quantité <= 0 : refusée seule (le serveur refuserait toute la tranche)
    for(const it of items){if(!(it.quantity>0)){ko++;erreurs.push({variantId:it.variantId,error:"Quantité > 0 requise"});continue;}const f=it.supplier||"Import CSV";if(!parFournisseur.has(f))parFournisseur.set(f,[]);parFournisseur.get(f).push(it);}
    for(const [supplier,lignes] of parFournisseur)for(let i=0;i<lignes.length;i+=200){const tranche=lignes.slice(i,i+200);
      try{await API.stock.receiveBatch({supplier,items:tranche.map(({productId,variantId,quantity})=>({productId,variantId,quantity}))});ok+=tranche.length;}
      catch(e){ko+=tranche.length;erreurs.push({error:e.message});}}
    try{const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){console.error("refreshProducts:",e);}
    return{ok,ko,erreurs};
  },[]);

  // ══ DEFECTIVE STOCK ══
  const[defectiveStock,setDefectiveStock]=useState([]);
  const loadDefectiveStock=useCallback(async()=>{
    try{const data=await API.stock.defective();setDefectiveStock(data||[]);}catch(e){console.warn("Erreur chargement défectueux:",e.message);}
  },[]);
  const receiveDefectiveStock=useCallback(async(productId,variantId,qty,reason)=>{
    const p=products.find(x=>x.id===productId);const v=p?.variants.find(x=>x.id===variantId);
    if(!p||!v)return;
    try{await API.stock.receiveDefective({productId,variantId,quantity:qty,reason});
      await loadDefectiveStock();
      // audit écrit par le serveur (pas de doublon local)
      notify(`Défectueux reçu: +${qty} ${p.name} ${v.color}/${v.size}`,"info");
    }catch(e){notify("Erreur: "+e.message,"error");}
  },[products,addAudit,notify,loadDefectiveStock]);
  const adjustDefectiveStock=useCallback(async(productId,variantId,newDefective,reason)=>{
    const p=products.find(x=>x.id===productId);const v=p?.variants.find(x=>x.id===variantId);
    if(!p||!v)return;
    try{await API.stock.adjustDefective({productId,variantId,newDefective,reason});
      await loadDefectiveStock();
      // audit écrit par le serveur (pas de doublon local)
      notify(`Défectueux ajusté: ${p.name} ${v.color}/${v.size}`,"info");
    }catch(e){notify("Erreur: "+e.message,"error");}
  },[products,addAudit,notify,loadDefectiveStock]);

  // ══ CUSTOMER DISPLAY (dual screen) ══
  // On Capacitor/Sunmi: uses native CustomerDisplay plugin (Presentation API)
  // On PC/browser: window.open + BroadcastChannel + localStorage
  const customerDisplayRef=useRef(null);
  const customerDisplayPluginRef=useRef(null);
  // Check if Capacitor native plugin is available
  useEffect(()=>{
    const plugin=window.Capacitor?.Plugins?.CustomerDisplay;
    if(plugin){
      customerDisplayPluginRef.current=plugin;
      plugin.isConnected().then(r=>{
        if(r.connected)notify("Ecran client Sunmi connecte automatiquement","success");
        else if(r.displayAvailable)plugin.connect().then(r2=>{if(r2.connected)notify("Ecran client Sunmi connecte","success");});
      }).catch(()=>{});
      // Listen for display changes
      try{plugin.addListener("displayChanged",e=>{
        if(e.connected)notify("Second ecran Sunmi connecte","success");
        else notify("Second ecran Sunmi deconnecte","warn");
      });}catch(e){}
    }
  },[]);

  const openCustomerDisplay=useCallback(()=>{
    // Capacitor native — already auto-connected
    if(customerDisplayPluginRef.current){
      customerDisplayPluginRef.current.isConnected().then(r=>{
        if(r.connected)notify("Ecran client deja actif sur le second ecran","info");
        else if(r.displayAvailable)customerDisplayPluginRef.current.connect().then(r2=>{
          if(r2.connected)notify("Ecran client connecte","success");
          else notify("Erreur connexion second ecran","error");
        });
        else notify("Aucun second ecran detecte","warn");
      }).catch(()=>notify("Erreur plugin CustomerDisplay","error"));
      return;
    }
    // Browser fallback: window.open
    if(customerDisplayRef.current&&!customerDisplayRef.current.closed){customerDisplayRef.current.focus();return;}
    const displayUrl=window.location.origin+"/customer-display.html";
    const w=window.open(displayUrl,"TechInCashClient","width=800,height=600,menubar=no,toolbar=no,location=no,status=no");
    if(w){
      customerDisplayRef.current=w;
      notify("Ecran client ouvert — glissez-le sur le 2e moniteur","success");
    }else{
      notify("Impossible d'ouvrir l'ecran client. Autorisez les popups.","warn");
    }
  },[notify]);

  // Sync cart to customer display
  useEffect(()=>{
    try{
      // Remises détaillées (prix barré, promotions, remise panier, total économisé) : lib/ecranClient.js
      const data=donneesEcranClient({cart,totals:cartTotals,pricingMode:settings.pricingMode||"TTC",storeName:settings.name||CO.name,
        customer:selCust?{name:`${selCust.firstName||""} ${selCust.lastName||selCust.name||""}`.trim(),loyalty:getLoyaltyTier(selCust.points||0)?.name||""}:null,
        promos:activePromos.map(p=>p.name).filter(Boolean),remisePanier:{pct:gDiscPct,amt:gDiscAmt}});
      // Channel 1: Capacitor native plugin (Sunmi second screen — direct, instant)
      if(customerDisplayPluginRef.current){
        try{customerDisplayPluginRef.current.updateCart(data);}catch(e){}
      }
      // Channel 2: localStorage — browser fallback
      try{localStorage.setItem("caissepro_customer_cart",JSON.stringify(data));}catch(e){}
      // Channel 3: BroadcastChannel — same browser context
      try{const bc=new BroadcastChannel("caissepro_customer_display");bc.postMessage(data);bc.close();}catch(e){}
      // Channel 4: window.open direct (PC)
      if(customerDisplayRef.current&&!customerDisplayRef.current.closed&&customerDisplayRef.current.updateCart){
        try{customerDisplayRef.current.updateCart(data);}catch(e){}
      }
      // Channel 5: API push (SEC-02: for remote second screens)
      if(effectiveStoreId&&isOnline){
        try{API.customerDisplay.push(data);}catch(e){console.warn("Push écran client échoué:",e.message);}
      }
    }catch(e){console.warn("Sync écran client échoué:",e.message);}
  },[cart,cartTotals,settings.name,settings.pricingMode,selCust,activePromos,gDiscPct,gDiscAmt,getLoyaltyTier,effectiveStoreId,isOnline]);

  // ══ PRODUCT PHOTOS — lookup helper ══
  // Extract color key from variant EAN: "QMCHML_C001-752-S" → "752"
  const getVariantPhotos=useCallback((product,variant)=>{
    if(!product||!variant)return[];
    const sku=product.sku||"";
    const ean=variant.ean||"";
    let colorKey="";
    // Strategy 1: parse EAN if it follows {sku}-{colorKey}-{size} pattern
    if(ean.startsWith(sku+"-")){
      const rest=ean.slice(sku.length+1);
      const parts=rest.split("-");
      if(parts.length>=2)colorKey=parts[0];
    }
    // Strategy 2: try EAN with underscore separator
    if(!colorKey&&ean.includes("_")){
      const parts=ean.split("-");
      if(parts.length>=3)colorKey=parts[parts.length-2]; // second-to-last = color
    }
    // Strategy 3: extract from sku-like reference patterns
    if(!colorKey){
      // Try any EAN that has at least 2 dashes: take the penultimate segment
      const parts=ean.split("-");
      if(parts.length>=3)colorKey=parts[parts.length-2];
    }
    if(!colorKey)return[];
    const key=`${sku}-${colorKey}`;
    return productPhotosMapRef.current.get(key)||[];
  },[]);

  const reloadProductPhotos=useCallback(async()=>{
    try{const photos=await API.productPhotos.list();setProductPhotos(photos||[]);
      const m=new Map();for(const p of (photos||[])){const k=`${p.skuBase}-${p.colorKey}`;if(!m.has(k))m.set(k,[]);m.get(k).push({url:`${API.productPhotos.apiUrl}/uploads/products/${p.filename}`,sortOrder:p.sortOrder,id:p.id});}
      m.forEach(v=>v.sort((a,b)=>a.sortOrder-b.sortOrder));productPhotosMapRef.current=m;
    }catch(e){console.warn("Reload photos echoue:",e.message);}
  },[]);

  // Image de marque de l'instance (couleurs du client), appliquée avant le rendu des écrans
  appliquerMarque(settings.brandPrimary,settings.brandAccent);
  return<AppCtx.Provider value={{currentUser,vendeurs,login,logout,mode,setMode,offlineMode,
    stores,setStores,currentStore,setCurrentStore,selectStore,viewingStoreId,switchViewingStore,effectiveStoreId,
    products,setProducts,addProduct,customers,setCustomers,addCustomer,openCustomerDisplay,footfall,addFootfall,
    cart,addToCart,addCustomItem,removeFromCart,voidSale,updateQty,updateItemDisc,clearCart,gDiscPct,gDiscAmt,setCartGD,
    promoCode,setPromoCode,calcPromoDiscount,
    cashReg,openReg,closeReg,isOnline,tickets,setTickets,tSeq,lastHash,gt,audit,jet,closures,avoirs,consumeAvoir,isAvoirExpired,
    checkout,createClosure,exportArchive,exportFEC,exportCSVReport,exportCustomerRGPD,addAudit,addJET,
    pesee,setPesee,addPeseeAuPanier,
    promos,setPromos,activePromos,parked,parkCart,restoreCart,removeParked,retoucheBons,addRetoucheBon,updateRetoucheStatus,tenues,addTenue,reloadTenues,cashMovements,addCashMovement,reloadCashMovements,selCust,setSelCust,
    stockAlerts,stockMoves,addStockMove,receiveStock,receiveBatchStock,lots,loadLots,retirerLot,
    refreshProducts,findByEAN,perm,settings,setSettings,saveSettingsToAPI,saveSettingsNotify,getLoyaltyTier,avoirPayment,selectedAvoir,setSelectedAvoir,
    bestSellers,salesBySeller,salesByVariant,caEvolution,salesByCollection,
    saleNote,setSaleNote,clockIn,clockOut,clockEntries,verifyChain,exportCatalog,
    updateProductPrice,priceHistory,reorderSuggestions,toggleFavorite,favorites,tvaSummary,stockAging,
    duplicateProduct,salesGoals,setSellerGoal,commissions,reloadCommissions,getLastPriceForCustomer,theme,setTheme,
    notifications,notify,
    processReturn,giftCards,createGiftCard,useGiftCard,checkGiftCard,
    updateProduct,deleteProduct,addVariantToProduct,deleteVariant,reorderVariants,
    updateCustomer,deleteCustomer,adjustStock,adjustStockLot,receiveStockLot,
    defectiveStock,loadDefectiveStock,receiveDefectiveStock,adjustDefectiveStock,
    printerConnected,printerType,thermalPrint,printReceiptOnly,connectPrinter,disconnectPrinter,isSunmi,isAndroid,
    hwId,hwProfile,switchHardware,hardwareProfiles:hardwareManager.profiles,
    paymentId,paymentConfig,switchPayment,updatePaymentConfig,chargePayment,refundPayment,tpeEtat,verifierTpe,
    paymentProfiles:hardwareManager.paymentProfiles,
    users,setUsers,tvaRates,setTvaRates,addPendingSync,pendingSync,clearPendingSync,retrySync,
    trainingMode,setTrainingMode,trainingInfo,
    cartTotals,allCategories,
    scanBarcode,setScanBarcode,
    setScanOverride,clearScanOverride,
    productPhotos,getVariantPhotos,reloadProductPhotos,
  }}>{children}</AppCtx.Provider>;
}

export default AppProvider;
export { AppCtx };
