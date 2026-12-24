import React, { useState, useMemo, useEffect } from "react";
import { codePromoConnu } from "../lib/promos.js";
import { Keyboard, StickyNote, ShoppingCart, Search, Trash2, Percent, CreditCard, Banknote, Gift, Plus, Minus, Wallet, Package, RotateCcw, Users, FileText, CheckCircle2, AlertTriangle, WifiOff, Pause, Play, Printer, Star, Zap, ScanLine, Split, Mail, XOctagon, Edit, Landmark } from "lucide-react";
import printer from "../printer.js";
import * as API from "../api.js";
import { CO, C, CAT_COLORS } from "../constants.jsx";
import { catIcon, EAN13Svg, ean13SvgHtml, norm } from "../utils.jsx";
import { estEpicerie, venduAuPoids, prixPese, libellePrixPoids, affStock } from "../metier.js";
import { ProductIcon, colorHex } from "../ProductIcon.jsx";
import { Modal, Btn, Input, Badge, Numpad } from "../ui.jsx";
import { useApp } from "../context.jsx";
import TicketCadeauDialog from "./TicketCadeauDialog.jsx";
import { piecesCadeau, ticketCadeau, imprimerTicketsCadeau } from "../lib/ticketCadeau.js";
import { CameraScanner, cameraScanDisponible } from "../CameraScanner.jsx";
import { nomClient, texteRechercheClient } from "../clientPro.jsx";
import { getPaymentLabel, getAvoirRemaining, lineDiscountEuro, globalDiscountTTC, tvaParTaux, libelleTaux, libellePaiementTicket, pointsFidelite, detailVariante, SANS_COULEUR } from "../lib/formatters.js";
import { lineNetTTC, round2, montantsEspeces } from "../lib/totals.js";
import { dayKey } from "../lib/dates.js";
import { useViewport } from "../useViewport.js";
import hardwareManager from "../hardware.js";

// Amex masqué (MCS 15/12/2026 : « je crois que ça ne marche pas »). Remettre true pour le réafficher.
const AMEX_ACTIF=false;

function SalesScreen(){
  const vp=useViewport();
  const[mobileCartOpen,setMobileCartOpen]=useState(false);
  const{products,cart,addToCart,addCustomItem,removeFromCart,voidSale,updateQty,updateItemDisc,clearCart,checkout,
    gDiscPct,gDiscAmt,setCartGD,promoCode,setPromoCode,calcPromoDiscount,isOnline,findByEAN,offlineMode,
    parked,parkCart,restoreCart,removeParked,customers,addCustomer,selCust,setSelCust,perm,notify,
    stockAlerts,activePromos,avoirPayment,selectedAvoir,setSelectedAvoir,getLoyaltyTier,tickets,saleNote,setSaleNote,favorites,toggleFavorite,getLastPriceForCustomer,settings,
    printerConnected,thermalPrint,pendingSync,clearPendingSync,users,vendeurs,currentUser,currentStore,avoirs,consumeAvoir,checkGiftCard,setScanOverride,clearScanOverride,isAvoirExpired,addAudit,addJET,trainingMode,cartTotals,retoucheBons,addRetoucheBon,cashReg,closures,allCategories,getVariantPhotos,pesee,setPesee,addPeseeAuPanier,tvaRates,tpeEtat,verifierTpe}=useApp();
  const[testTpe,setTestTpe]=useState(false);
  // Scan a l'appareil photo (telephone sur un marche) : seulement sur ecran tactile, si le navigateur sait lire
  const[scanCamera,setScanCamera]=useState(false);
  const scanCameraPossible=useMemo(()=>cameraScanDisponible()&&(vp.isMobile||(typeof window!=="undefined"&&window.matchMedia?.("(pointer: coarse)")?.matches)),[vp.isMobile]);
  const codeCamera=React.useCallback(code=>{const s=hardwareManager.scanner;if(s)s.emitScan(code);else notify("Lecteur de codes-barres indisponible","error");},[]);
  const[poidsSaisi,setPoidsSaisi]=useState("");   // fenetre de pesee (the en vrac), en grammes
  const categories=allCategories;
  const epi=estEpicerie(settings);
  const logoMarque=settings.brandLogo||"";   // logo de la boutique, affiché sur le panier (Paramètres > Image de marque)
  const[search,setSearch]=useState("");const[cat,setCat]=useState("Tous");const[vm,setVm]=useState(null);const[selSeller,setSelSeller]=useState(null);
  // Remises cumulables : pourcentage d'abord, puis euros TTC sur le reste
  const[dm,setDm]=useState(null);const[dPct,setDPct]=useState("");const[dEur,setDEur]=useState("");
  const[gm,setGm]=useState(false);const[gPct,setGPct]=useState("");const[gEur,setGEur]=useState("");
  const[lastTk,setLastTk]=useState(null);const[tkModal,setTkModal]=useState(false);const[busy,setBusy]=useState(false);
  const[payModal,setPayModal]=useState(false);const[cashGiven,setCashGiven]=useState("");
  const[cashNumpadModal,setCashNumpadModal]=useState(false);const[numpadValue,setNumpadValue]=useState("");
  const[custModal,setCustModal]=useState(false);const[custQ,setCustQ]=useState("");const[parkedModal,setParkedModal]=useState(false);
  const[payMethodModal,setPayMethodModal]=useState(false);const[avoirSelectModal,setAvoirSelectModal]=useState(false);
  const[retoucheModal,setRetoucheModal]=useState(false);const[retForm,setRetForm]=useState({client:"",phone:"",date:dayKey(),notes:"",items:[{desc:"",price:""}]});const[retCustQ,setRetCustQ]=useState("");
  const[newCustModal,setNewCustModal]=useState(false);const[ncF,setNcF]=useState("");const[ncL,setNcL]=useState("");const[ncE,setNcE]=useState("");const[ncP,setNcP]=useState("");
  const[syncConfirm,setSyncConfirm]=useState(false);const[avoirSearch,setAvoirSearch]=useState("");
  const[clock,setClock]=useState(new Date());useEffect(()=>{const t=setInterval(()=>setClock(new Date()),30000);return()=>clearInterval(t);},[]);
  // Téléphone : referme le panneau panier dès qu'il est vide (après encaissement)
  useEffect(()=>{if(cart.length===0)setMobileCartOpen(false);},[cart.length]);
  const[codeInput,setCodeInput]=useState("");
  const[confirmVoid,setConfirmVoid]=useState(false);const[voidReason,setVoidReason]=useState("");
  // Note sur la vente (imprimée sur le ticket) et article divers à prix libre (CAISSE-25)
  const[noteModal,setNoteModal]=useState(false);const[noteTxt,setNoteTxt]=useState("");
  const[diversModal,setDiversModal]=useState(false);const[diversNom,setDiversNom]=useState("");const[diversPrix,setDiversPrix]=useState("");const[diversTva,setDiversTva]=useState("");
  const clavierPhysique=useMemo(()=>typeof window!=="undefined"&&!!window.matchMedia?.("(pointer: fine)")?.matches,[]);
  const[showShortcuts,setShowShortcuts]=useState(false);const[confirmClear,setConfirmClear]=useState(false);
  // Garde post-clôture: vérifier si une clôture journalière existe pour aujourd'hui
  // Journée clôturée = un Z journalier dont la PÉRIODE est aujourd'hui (jour local).
  // Avant : date de CRÉATION du Z, en UTC → un Z tardif du 22/10 ou le Z de la veille fait
  // ce matin affichait « caisse clôturée » alors que la journée du jour était ouverte.
  const todayClosed=useMemo(()=>{const today=dayKey();return closures?.some(c=>(c.type||c.closure_type)==="daily"&&String(c.period||"").slice(0,10)===today);},[closures]);

  // Keyboard shortcuts
  useEffect(()=>{const handler=(e)=>{
    if(e.target.tagName==="INPUT"||e.target.tagName==="TEXTAREA"||e.target.tagName==="SELECT")return;
    if(e.key==="F2"){e.preventDefault();if(cart.length&&!busy)quickPay("card");}
    if(e.key==="F3"){e.preventDefault();if(cart.length&&!busy)quickPay("cash");}
    if(e.key==="F4"){e.preventDefault();if(cart.length)openPay();}
    if(e.key==="F5"){e.preventDefault();parkCart();}
    if(e.key==="F8"){e.preventDefault();if(cart.length){if(!perm().canVoid){notify("Annulation de panier réservée au gérant","error");return;}setConfirmVoid(true);}}
    if(e.key==="?"&&e.shiftKey){e.preventDefault();setShowShortcuts(s=>!s);}
  };window.addEventListener("keydown",handler);return()=>window.removeEventListener("keydown",handler);
  });   // ré-abonné à CHAQUE rendu : F2/F3 encaissent le total ACTUEL (remise panier, avoir, vendeur).
        // Avant, [cart,busy,parkCart] figeait quickPay : après une remise, le TPE était débité de l'ancien total.

  // Barcode scanning is handled centrally by hardwareManager.scanner in context.jsx
  // (removed duplicate keydown listener that caused double-scan issue)

  // Grille pilotée par le SERVEUR (recherche + pagination) : on n'itère plus les
  // 33k variantes en mémoire. Le catalogue complet du contexte ne sert plus qu'au
  // repli hors-ligne et aux Favoris (petite liste).
  const SRV_LIMIT=80;
  const[srv,setSrv]=useState([]);
  // Recherche serveur en cours : sans cet état, la grille affichait « Aucun produit trouvé » pendant
  // le chargement du matin (le caissier croyait le catalogue vide).
  const[srvEnCours,setSrvEnCours]=useState(true);
  useEffect(()=>{
    if(cat==="Favoris")return; // Favoris géré via le contexte
    let cancel=false;setSrvEnCours(true);
    const t=setTimeout(async()=>{
      try{
        const params={limit:SRV_LIMIT};
        if(search.trim())params.search=search.trim();
        if(cat!=="Tous")params.category=cat;
        const rows=await API.products.list(params);
        if(!cancel)setSrv(norm.products(rows||[]));
      }catch(e){if(!cancel)setSrv([]);}
      finally{if(!cancel)setSrvEnCours(false);}
    },220);
    return()=>{cancel=true;clearTimeout(t);};
  },[search,cat]);
  const gridSource=useMemo(()=>{
    if(cat==="Favoris")return products.filter(p=>favorites.includes(p.id));
    if(navigator.onLine!==false)return srv; // en ligne : résultats serveur
    // hors-ligne : repli sur le cache local du contexte
    const q=search.toLowerCase();
    return products.filter(p=>!q||p.name.toLowerCase().includes(q)||p.sku.toLowerCase().includes(q)).slice(0,SRV_LIMIT);
  },[srv,products,favorites,cat,search]);

  // FE-05: use single source of truth from context (cartTotals) — no local recalculation
  // FE-03: when avoirPayment > 0, proportionally reduce displayed HT and TVA so HT+TVA === TTC
  // FE-11: all intermediate values are pre-rounded in cartTotals
  const totals=useMemo(()=>{
    const{sHT,gd,promoDisc,applied,tHT,tTVA,tTTC}=cartTotals;
    if(avoirPayment>0&&(tHT+tTVA)>0){
      const grossTTC=Math.round((tHT+tTVA)*100)/100;
      const ratio=grossTTC>0?(tTTC/grossTTC):1;
      return{sHT,gd,promoDisc,applied,tHT:Math.round(tHT*ratio*100)/100,tTVA:Math.round(tTVA*ratio*100)/100,tTTC};
    }
    return cartTotals;
  },[cartTotals,avoirPayment]);

  const[payCard,setPayCard]=useState("");const[payCard2,setPayCard2]=useState("");const[carte2,setCarte2]=useState(false);const[payCash,setPayCash]=useState("");const[payGC,setPayGC]=useState("");const[payChq,setPayChq]=useState("");const[payVir,setPayVir]=useState("");const[payAmex,setPayAmex]=useState("");const[cardType,setCardType]=useState("card");const[cbDeja,setCbDeja]=useState(false);const[cbAuto,setCbAuto]=useState("");const[cbDejaModal,setCbDejaModal]=useState(false);const[cbDejaAuto,setCbDejaAuto]=useState("");
  // Deux cartes déjà passées au TPE (24/12/2026) : un montant et un n° d'autorisation par carte
  const[cbDeja2,setCbDeja2]=useState(false);const[cbAuto2,setCbAuto2]=useState("");
  const[cbDejaDeux,setCbDejaDeux]=useState(false);const[cbDejaMontant1,setCbDejaMontant1]=useState("");const[cbDejaAuto2,setCbDejaAuto2]=useState("");
  // Bouton dédié « CB déjà passée sur le TPE » (MCS 13/11/2026 : le responsable ne trouvait pas
  // l'option dans le paiement). Visible par tous ; réservé responsable/admin à l'usage.
  const ouvrirCbDeja=()=>{if(!cart.length)return;
    if(!perm().canVoid){notify("« CB déjà passée sur le TPE » : connectez-vous avec un compte responsable ou admin","error");return;}
    setPayMethodModal(false);setCbDejaAuto("");setCbDejaDeux(false);setCbDejaMontant1("");setCbDejaAuto2("");setCbDejaModal(true);};
  // Carte cadeau : carte Tech in Cash scannée (débitée par le serveur dans la vente) ou carte EXTERNE
  const[gcCode,setGcCode]=useState("");const[gcExterne,setGcExterne]=useState(false);const[gcSolde,setGcSolde]=useState(null);
  const verifierCarte=async(code)=>{const c=String(code||"").trim();if(!c){setGcSolde(null);return;}
    const gc=await checkGiftCard(c);
    if(!gc){setGcSolde({erreur:"Carte introuvable"});return;}
    const exp=gc.expires_at&&new Date(gc.expires_at)<new Date();
    if(gc.active===false||exp){setGcSolde({erreur:exp?"Carte expirée":"Carte désactivée"});return;}
    setGcSolde({code:gc.code,solde:gc.balance});};
  // Fenêtre de paiement ouverte avec un montant carte cadeau : le scan va dans le champ carte
  // (sinon le lecteur ajouterait le code au panier ou chercherait un ticket)
  const gcActif=payModal&&(parseFloat(payGC)||0)>0&&!gcExterne;
  useEffect(()=>{if(!gcActif)return;
    setScanOverride(code=>{setGcCode(code);verifierCarte(code);});
    return()=>clearScanOverride();},[gcActif]);// eslint-disable-line react-hooks/exhaustive-deps
  const openPay=()=>{setPayCard("");setPayCard2("");setCarte2(false);setPayCash("");setPayGC("");setPayChq("");setPayVir("");setPayAmex("");setCashGiven("");setCardType("card");setCbDeja(false);setCbAuto("");setCbDeja2(false);setCbAuto2("");setGcCode("");setGcExterne(false);setGcSolde(null);setPayModal(true);};
  const doSplitPay=async()=>{const payments=[];
    const c=parseFloat(payCard)||0;const c2=carte2?parseFloat(payCard2)||0:0;const ca=parseFloat(payCash)||0;const g=parseFloat(payGC)||0;const chq=parseFloat(payChq)||0;const vir=parseFloat(payVir)||0;
    if((c>0&&cbDeja&&!cbAuto.trim())||(c2>0&&cbDeja2&&!cbAuto2.trim())){notify("Saisissez le n° d'autorisation imprimé sur le ticket du TPE","error");return;}
    if(c>0)payments.push(cbDeja?{method:cardType,amount:c,alreadyCharged:true,authCode:cbAuto.trim()}:{method:cardType,amount:c});if(c2>0)payments.push(cbDeja2?{method:"card",amount:c2,alreadyCharged:true,authCode:cbAuto2.trim()}:{method:"card",amount:c2});if(ca>0)payments.push({method:"cash",amount:ca});
    if(g>0){
      if(!gcExterne&&!gcCode.trim()){notify("Carte cadeau : scannez la carte ou cochez « Carte externe »","error");return;}
      if(!gcExterne&&gcSolde?.solde!=null&&g>gcSolde.solde+0.01){notify(`Solde de la carte insuffisant (${gcSolde.solde.toFixed(2)}€)`,"error");return;}
      payments.push(gcExterne?{method:"giftcard",amount:g,external:true}:{method:"giftcard",amount:g,giftCardCode:gcCode.trim()});}if(chq>0)payments.push({method:"cheque",amount:chq});if(vir>0)payments.push({method:"transfer",amount:vir});if(avoirPayment>0)payments.push({method:"avoir",amount:avoirPayment});
    if(!payments.length)return;setBusy(true);try{const t=await checkout(payments,selSeller);if(t){setLastTk({...t,...monnaie(cashGiven,ca)});setPayModal(false);setTkModal(true);setSelSeller(null);}}finally{setBusy(false);setCashGiven("");}};
  // Rendu monnaie imprimé sur le ticket : montant remis par le client vs part payée en espèces
  const monnaie=(donne,partEspeces)=>{const d=parseFloat(donne)||0;const r=Math.round((d-(partEspeces||0))*100)/100;
    return d>0&&partEspeces>0&&r>0?{cashGiven:d,changeGiven:r}:{};};
  const quickPay=async(method,donne)=>{if(!cart.length||busy)return;setBusy(true);
    // Ne pas envoyer de paiement à 0€ (ex: avoir couvrant tout le panier → tTTC=0)
    const payments=[{method,amount:totals.tTTC}].filter(p=>p.amount>0);
    if(avoirPayment>0&&method!=="avoir")payments.push({method:"avoir",amount:avoirPayment});
    else if(avoirPayment>0&&method==="avoir"&&!payments.length)payments.push({method:"avoir",amount:avoirPayment});
    const partEspeces=method==="cash"?totals.tTTC:0;
    try{const t=await checkout(payments,selSeller);if(t){setLastTk({...t,...monnaie(donne,partEspeces)});setTkModal(true);setSelSeller(null);}}finally{setBusy(false);setCashGiven("");}};
  const change=cashGiven?Math.max(0,parseFloat(cashGiven)-totals.tTTC):0;
  const maxDisc=perm().maxDiscount;
  const custTier=selCust?getLoyaltyTier(selCust.points):null;

  // Email ticket — send via API (SMTP) with fallback to mailto
  const[emailModal,setEmailModal]=useState(false);const[emailAddr,setEmailAddr]=useState("");const[emailSending,setEmailSending]=useState(false);const[emailTarget,setEmailTarget]=useState(null);const[cadeauTk,setCadeauTk]=useState(null);const[emailSent,setEmailSent]=useState("");
  const emailTicket=(tk)=>{if(!tk)return;setEmailTarget(tk);setEmailSent("");setEmailAddr(selCust?.email||tk.customerEmail||"");setEmailModal(true);};
  const sendEmail=async()=>{if(!emailAddr||!emailTarget)return;
    setEmailSending(true);
    try{
      const saleId=emailTarget.id||emailTarget.saleId;
      // Confirmation affichee DANS la fenetre (le bandeau passait inapercu), seulement si le serveur a envoye.
      if(saleId){await API.sales.emailTicket(saleId,emailAddr);notify(`Ticket envoyé à ${emailAddr}`,"success");setEmailSent(emailAddr);return;}
      else{
        // Fallback mailto for offline/local tickets
        const subj=encodeURIComponent(`Ticket ${emailTarget.ticketNumber} — ${settings.name||CO.name}`);
        const body=encodeURIComponent(`Bonjour,\n\nVoici votre ticket N°${emailTarget.ticketNumber}\nTotal: ${(emailTarget.totalTTC||0).toFixed(2)}€\nDate: ${new Date(emailTarget.date||emailTarget.createdAt||"").toLocaleString("fr-FR")}\n\n${settings.name||CO.name}\n${settings.siret||CO.siret}`);
        window.open(`mailto:${emailAddr}?subject=${subj}&body=${body}`);
        notify("Ouverture du client mail (ticket hors-ligne)","info");}
      setEmailModal(false);
    }catch(e){
      if(e.message?.includes("503")||e.message?.includes("non configuré")){notify("Email non configuré sur le serveur. Configurez SMTP_HOST dans .env","warn");
        // Fallback mailto
        const subj=encodeURIComponent(`Ticket ${emailTarget.ticketNumber} — ${settings.name||CO.name}`);
        const body=encodeURIComponent(`Bonjour,\n\nVoici votre ticket N°${emailTarget.ticketNumber}\nTotal: ${(emailTarget.totalTTC||0).toFixed(2)}€\n\n${settings.name||CO.name}`);
        window.open(`mailto:${emailAddr}?subject=${subj}&body=${body}`);}
      else notify(`Erreur envoi: ${e.message}`,"error");
    }finally{setEmailSending(false);}
  };

  const todayTickets=useMemo(()=>{const today=dayKey();
    return tickets.filter(t=>dayKey(new Date(t.date||t.createdAt||t.created_at||0))===today);},[tickets]);
  const todayCA=todayTickets.reduce((s,t)=>s+(t.totalTTC||parseFloat(t.total_ttc)||0),0);

  return(<div style={{display:"flex",height:"100%",background:C.bg,fontSize:"var(--font-base,13px)"}}>
    {(offlineMode||!isOnline)&&<div style={{position:"absolute",top:0,left:"var(--nav-w,72px)",right:0,zIndex:100,
      background:offlineMode?C.warnLight:C.dangerLight,padding:"6px 12px",
      display:"flex",alignItems:"center",gap:6,fontSize:11,fontWeight:500,color:offlineMode?"#92400E":C.danger,
      borderBottom:`1px solid ${offlineMode?C.warn+"22":C.danger+"22"}`,animation:"slideDown 0.3s ease"}}>
      <WifiOff size={12}/> {offlineMode?"Mode hors-ligne — Donnees locales":"Connexion internet perdue"}
      {offlineMode&&<Badge color="#92400E">Local</Badge>}
      {pendingSync.length>0&&<span onClick={()=>setSyncConfirm(true)}
        style={{cursor:"pointer",marginLeft:"auto"}}><Badge color={C.warn}>{pendingSync.length} synchro(s) en attente</Badge></span>}</div>}

    {/* NF525: Training mode banner */}
    {trainingMode&&<div style={{position:"absolute",top:offlineMode||!isOnline?36:0,left:"var(--nav-w,72px)",right:0,zIndex:99,
      background:"#FEF3C7",padding:"5px 12px",display:"flex",alignItems:"center",gap:6,fontSize:11,fontWeight:700,color:"#92400E",
      borderBottom:"2px dashed #D97706",animation:"slideDown 0.3s ease"}}>
      <AlertTriangle size={12}/> MODE FORMATION — Les tickets sont marqués FACTICE</div>}

    {/* NF525: Post-closure warning */}
    {todayClosed&&!trainingMode&&<div style={{position:"absolute",top:offlineMode||!isOnline?36:trainingMode?60:0,left:"var(--nav-w,72px)",right:0,zIndex:98,
      background:"#FEF3C7",padding:"5px 12px",display:"flex",alignItems:"center",gap:6,fontSize:11,fontWeight:700,color:"#92400E",
      borderBottom:"2px solid #D97706"}}>
      {/* Depuis le 28/10/2026 le serveur accepte les ventes apres le Z du jour (avant : refus jusqu'a minuit) */}
      <AlertTriangle size={12}/> Z du jour déjà fait — les ventes suivantes seront à clôturer par un Z complémentaire (écran Clôture)</div>}

    {/* Products */}
    <div style={{flex:1,padding:"var(--pad,16px)",display:"flex",flexDirection:"column",overflow:"hidden"}}>
      {/* Daily summary bar */}
      <div style={{display:"flex",alignItems:"center",gap:"var(--gap,10px)",marginBottom:"var(--gap,10px)",padding:"var(--topbar-pad,10px 16px)",
        background:C.surface,borderRadius:"var(--radius-sm,10px)",border:`1px solid ${C.border}`,
        boxShadow:`0 1px 3px ${C.shadow}`}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <div style={{width:6,height:6,borderRadius:3,background:C.primary,marginRight:5,flexShrink:0}}/>
          <span style={{fontSize:13,fontWeight:600,color:C.text}}>{new Date().toLocaleDateString("fr-FR",{weekday:"short",day:"numeric",month:"short"})}</span>
          <span style={{fontSize:13,fontWeight:700,color:C.primary,fontVariantNumeric:"tabular-nums"}}>{clock.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}</span></div>
      </div>
      <div style={{display:"flex",gap:"var(--gap-sm,6px)",marginBottom:"var(--gap,10px)"}}>
        <div data-tour="vente-recherche" style={{position:"relative",flex:1}}>
          <Search size={14} color={C.textMuted} style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)"}}/>
          <Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher produit, SKU ou scanner…" style={{paddingLeft:34,height:38,fontSize:"var(--font-base,13px)",borderRadius:"var(--radius,14px)"}}/></div>
        {scanCameraPossible&&<Btn variant="outline" data-testid="bouton-scan-camera" data-tour="vente-scan-camera" onClick={()=>setScanCamera(true)} style={{height:38,padding:"0 12px",borderRadius:"var(--radius,14px)"}} title="Scanner avec l'appareil photo" aria-label="Scanner avec l'appareil photo">
          <ScanLine size={16}/></Btn>}
        <Btn variant="outline" data-tour="vente-paniers-attente" onClick={()=>setParkedModal(true)} style={{height:38,padding:"0 12px",position:"relative",borderRadius:"var(--radius,14px)"}} title="Paniers en attente">
          <Pause size={14}/>{parked.length>0&&<span style={{position:"absolute",top:-5,right:-5,width:16,height:16,borderRadius:8,
            background:C.danger,color:"#fff",fontSize:8,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",
            boxShadow:"0 2px 6px rgba(209,69,59,0.4)"}}>{parked.length}</span>}</Btn>
      </div>
      {activePromos.length>0&&<div style={{background:C.warnLight,borderRadius:10,padding:"6px 12px",marginBottom:8,
        display:"flex",alignItems:"center",gap:8,fontSize:11,border:`1px solid ${C.warn}18`}}>
        <Zap size={13} color={C.warn}/><span style={{fontWeight:600,color:"#92720E"}}>Promos actives:</span>{activePromos.map(p=><Badge key={p.id} color={C.warn}>{p.name}</Badge>)}</div>}
      <div data-tour="vente-categories" style={{display:"flex",gap:4,marginBottom:"var(--gap,10px)",overflowX:"auto",flexShrink:0,paddingBottom:2}}>
        {categories.map(c=>{const cc=CAT_COLORS[c]||C.primary;const ic=c!=="Tous"?catIcon(c,settings.categoryIcons):"";return(
          <button key={c} onClick={()=>setCat(c)} style={{padding:"0 14px",minHeight:36,borderRadius:18,border:"none",
            background:cat===c?(c==="Tous"?C.primary:cc):"transparent",
            color:cat===c?"#fff":C.textMuted,fontSize:13,fontWeight:cat===c?700:500,cursor:"pointer",whiteSpace:"nowrap",
            transition:"all 0.15s",boxShadow:cat===c?`0 2px 8px ${cc}30`:"none"}}>{ic?`${ic} `:""}{c}</button>);})}
        <button data-tour="vente-favoris" onClick={()=>setCat("Favoris")} style={{padding:"0 14px",minHeight:36,borderRadius:18,border:"none",
          background:cat==="Favoris"?C.accent:"transparent",color:cat==="Favoris"?"#fff":C.textMuted,
          fontSize:13,fontWeight:cat==="Favoris"?700:500,cursor:"pointer",whiteSpace:"nowrap",marginLeft:4,transition:"all 0.15s",
          boxShadow:cat==="Favoris"?`0 2px 8px ${C.accent}30`:"none"}}>
          <Star size={13} style={{verticalAlign:"middle"}}/> Favoris</button></div>
      <div style={{flex:1,overflowY:"auto",paddingRight:4,paddingBottom:vp.isMobile&&cart.length>0?84:4}}>
        {gridSource.length===0&&<div style={{textAlign:"center",padding:"50px 20px",color:C.textLight}}>
          <div style={{width:56,height:56,borderRadius:16,background:C.surfaceAlt,display:"inline-flex",alignItems:"center",justifyContent:"center",marginBottom:12}}>
            <Package size={26} style={{opacity:0.4}}/></div>
          {srvEnCours&&cat!=="Favoris"&&navigator.onLine!==false
            ?<div style={{fontSize:14,fontWeight:700,color:C.text}}>Chargement du catalogue…</div>
            :search.trim()||(cat!=="Tous"&&cat!=="Favoris")
              ?<><div style={{fontSize:14,fontWeight:700,marginBottom:4,color:C.text}}>Aucun produit trouvé</div>
                <div style={{fontSize:12}}>Essayez un autre terme de recherche ou une autre catégorie</div></>
              :<><div style={{fontSize:14,fontWeight:700,marginBottom:4,color:C.text}}>{cat==="Favoris"?"Aucun favori":"Aucun article dans ce magasin"}</div>
                <div style={{fontSize:12}}>{cat==="Favoris"?"Touchez l'étoile d'un article pour l'ajouter ici":"Ajoutez des articles depuis le tableau de bord (Produits) ou scannez un code-barres"}</div></>}</div>}
        {gridSource.length>=SRV_LIMIT&&<div style={{fontSize:11,color:C.textMuted,padding:"2px 2px 8px"}}>Premiers {SRV_LIMIT} résultats — affinez la recherche ou scannez le code-barres.</div>}
        <div data-tour="vente-grille" style={{display:"grid",gridTemplateColumns:"repeat(var(--prod-cols,4),1fr)",gap:"var(--gap,10px)"}}>
        {gridSource.map((p,idx)=>{const ts=(p.variants||[]).reduce((s,v)=>s+v.stock,0);const ha=(p.variants||[]).some(v=>v.stock<=(v.stockAlert||5));
          const cc=CAT_COLORS[p.category]||C.primary;
          return(<div key={p.id} onClick={()=>p.variants.length===1?addToCart(p,p.variants[0]):setVm(p)}
          style={{background:C.surface,borderRadius:16,padding:0,cursor:"pointer",border:`1px solid ${C.border}`,transition:"all 0.2s ease",
            animation:"fadeIn 0.25s ease",overflow:"hidden",boxShadow:`0 1px 3px ${C.shadow}`}}
          onMouseEnter={e=>{e.currentTarget.style.transform="translateY(-3px)";e.currentTarget.style.boxShadow=`0 8px 24px ${C.shadowMd}`;e.currentTarget.style.borderColor=cc+"55";}}
          onMouseLeave={e=>{e.currentTarget.style.transform="translateY(0)";e.currentTarget.style.boxShadow=`0 1px 3px ${C.shadow}`;e.currentTarget.style.borderColor=C.border;}}>
          <div style={{aspectRatio:"1.1",background:`${cc}06`,display:"flex",alignItems:"center",justifyContent:"center",position:"relative",borderBottom:`1px solid ${C.border}`}}>
            {(()=>{const firstV=p.variants[0];const photos=firstV?getVariantPhotos(p,firstV):[];
              return photos.length>0
                ?<img src={photos[0].url} alt="" style={{width:"100%",height:"100%",objectFit:"cover",position:"absolute",inset:0}} loading="lazy"/>
                :<ProductIcon epicerie={epi} name={p.name} category={p.category} color={firstV?.color} fallbackColor={cc} size={76} style={{filter:"drop-shadow(0 3px 6px rgba(15,23,42,0.12))"}}/>;
            })()}
            {ts<=0&&<div style={{position:"absolute",top:6,left:6,zIndex:2}}>
              <Badge color={C.danger}>{ts<0?`Stock ${ts}`:"Rupture"}</Badge></div>}
            {ha&&ts>0&&<div style={{position:"absolute",top:6,left:6}}><div style={{width:8,height:8,borderRadius:4,background:C.warn,boxShadow:`0 0 0 2px ${C.surface}`}}/></div>}
            {p.collection&&<span style={{position:"absolute",top:6,right:6,fontSize:8,background:"rgba(255,255,255,0.9)",color:cc,padding:"2px 6px",borderRadius:8,fontWeight:700,backdropFilter:"blur(4px)",boxShadow:`0 1px 4px ${C.shadow}`}}>{p.collection}</span>}
            <button data-tour={idx===0?"vente-etoile-favori":undefined} onClick={e=>{e.stopPropagation();toggleFavorite(p.id);}} aria-label="Favori" style={{position:"absolute",bottom:6,right:6,background:"rgba(255,255,255,0.9)",border:"none",cursor:"pointer",padding:8,borderRadius:10,boxShadow:`0 1px 4px ${C.shadow}`,transition:"all 0.15s"}}>
              <Star size={13} color={favorites.includes(p.id)?C.accent:C.textLight} fill={favorites.includes(p.id)?C.accent:"none"}/></button></div>
          <div style={{padding:"var(--pad-sm,10px) var(--pad-sm,10px) var(--pad-sm,10px)"}}>
            <div style={{fontSize:12,fontWeight:700,marginBottom:2,lineHeight:1.3,letterSpacing:"-0.2px"}}>{p.name}</div>
            {p.sku&&<div style={{fontSize:11,fontFamily:"'Courier New',monospace",color:C.textMuted,marginBottom:3,letterSpacing:"0.3px"}}>{p.sku}</div>}
            <div style={{display:"flex",alignItems:"center",gap:4,marginBottom:6}}>
              <span style={{fontSize:11,color:cc,fontWeight:600,background:`${cc}10`,padding:"1px 6px",borderRadius:4}}>{p.category}</span>
              <span style={{fontSize:11,color:C.textLight}}>{p.variants.length} var.</span></div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{fontSize:16,fontWeight:800,color:cc,letterSpacing:"-0.5px"}}>{venduAuPoids(p)?libellePrixPoids(p):`${p.price.toFixed(2)}€`}</span>
              <span style={{fontSize:10,fontWeight:600,color:ts>5?C.primary:ts>0?C.warn:C.danger,background:ts>5?C.primaryLight:ts>0?C.warnLight:C.dangerLight,padding:"2px 7px",borderRadius:6}}>{ts}</span></div>
          </div></div>);})}</div></div></div>

    {/* Barre récap panier — téléphone uniquement */}
    {vp.isMobile&&!mobileCartOpen&&cart.length>0&&(
      <div style={{position:"fixed",left:0,right:0,bottom:"var(--bottomnav-h,60px)",zIndex:240,padding:"8px 12px",
        background:C.surface,borderTop:`1px solid ${C.border}`,boxShadow:"0 -4px 18px rgba(15,23,42,0.12)",display:"flex",alignItems:"center",gap:10}}>
        <div style={{position:"relative",width:42,height:42,borderRadius:12,background:C.primary,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,boxShadow:`0 4px 14px ${C.primary}30`}}>
          <ShoppingCart size={19} color="#fff"/>
          <span style={{position:"absolute",top:-5,right:-5,minWidth:18,height:18,padding:"0 4px",borderRadius:9,background:C.accent,color:"#fff",fontSize:10,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center",border:`2px solid ${C.surface}`}}>{cart.reduce((s,i)=>s+i.quantity,0)}</span></div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:11,color:C.textMuted,fontWeight:600}}>{cart.reduce((s,i)=>s+i.quantity,0)} article{cart.reduce((s,i)=>s+i.quantity,0)>1?"s":""}</div>
          <div style={{fontSize:19,fontWeight:900,color:C.primary,letterSpacing:"-0.6px"}}>{totals.tTTC.toFixed(2)}€</div></div>
        <Btn data-tour="vente-encaisser-mobile" onClick={()=>setMobileCartOpen(true)} style={{height:48,padding:"0 18px",fontSize:14,borderRadius:12,background:C.primary}}><Wallet size={16}/> Encaisser</Btn>
      </div>)}

    {/* Cart — inline (desktop/tablette) ou panneau plein écran (téléphone) */}
    {(!vp.isMobile||mobileCartOpen)&&<>
    {vp.isMobile&&<div onClick={()=>setMobileCartOpen(false)} style={{position:"fixed",inset:0,zIndex:250,background:"rgba(15,23,42,0.45)",animation:"fadeIn 0.2s ease"}}/>}
    <div className="cart-panel" style={vp.isMobile
      ?{position:"fixed",inset:0,zIndex:251,width:"100%",background:C.surface,display:"flex",flexDirection:"column",animation:"slideInRight 0.25s cubic-bezier(0.16,1,0.3,1)"}
      :{width:"var(--cart-w,380px)",minWidth:"var(--cart-w,380px)",background:C.surface,borderLeft:`1px solid ${C.border}`,display:"flex",flexDirection:"column",boxShadow:`-4px 0 20px ${C.shadow}`}}>
      {vp.isMobile&&<button onClick={()=>setMobileCartOpen(false)} style={{display:"flex",alignItems:"center",gap:8,padding:"12px 14px",border:"none",borderBottom:`1px solid ${C.border}`,background:C.surfaceAlt,cursor:"pointer",fontFamily:"inherit",fontSize:14,fontWeight:700,color:C.text,flexShrink:0}}>
        <Minus size={0}/><span style={{fontSize:18}}>←</span> Retour aux produits</button>}
      {/* Cart header */}
      <div className="cart-header" style={{padding:"var(--cart-pad,14px 16px 10px)",borderBottom:`1px solid ${C.border}`}}>
        <div style={{display:"flex",alignItems:"center",gap:18,marginBottom:6}}>
          <div style={{width:34,height:34,borderRadius:10,background:C.primary,display:"flex",alignItems:"center",justifyContent:"center",
            boxShadow:`0 4px 14px ${C.primary}25`,flexShrink:0}}><ShoppingCart size={16} color="#fff"/></div>
          <div style={{flex:1,minWidth:0}}><div style={{fontSize:14,fontWeight:800,letterSpacing:"-0.3px"}}>Panier</div>
            <div style={{fontSize:11,color:C.text,fontWeight:800}}>{cart.reduce((s,i)=>s+i.quantity,0)} {epi?"article":"pièce"}{cart.reduce((s,i)=>s+i.quantity,0)>1?"s":""}</div></div>
          {logoMarque&&<img src={logoMarque} alt="" data-testid="logo-panier" style={{height:40,maxWidth:110,objectFit:"contain",flexShrink:0}}/>}
          {perm().canVoid&&<Btn variant="ghost" data-tour="vente-annuler" onClick={()=>{if(cart.length)setConfirmVoid(true);}} disabled={!cart.length} style={{padding:"4px 6px",color:C.danger,borderRadius:8}} title="Annuler"><XOctagon size={12}/></Btn>}
        </div>

        {/* Seller selection + Attente */}
        <div style={{display:"flex",gap:4,marginBottom:5}}>
          <select data-tour="vente-vendeur" value={selSeller||""} onChange={e=>setSelSeller(e.target.value||null)} style={{flex:1,height:34,fontSize:12,padding:"3px 8px",borderRadius:8,border:`1px solid ${C.border}`,fontFamily:"inherit",background:C.surface,color:selSeller?C.text:C.textMuted}}>
            <option value="">Vendeur: {currentUser?.name} (moi)</option>
            {/* Tous les comptes actifs du magasin, admins compris (avant : admins exclus) ; repli hors-ligne
                sur la copie de l'appareil */}
            {(vendeurs.length?vendeurs:users).filter(u=>u.name!==currentUser?.name&&u.active!==false).map(u=>(<option key={u.id} value={u.name}>{u.name}</option>))}
          </select>
          <Btn variant="outline" data-tour="vente-attente" onClick={parkCart} disabled={!cart.length} style={{padding:"0 12px",height:34,borderRadius:8,fontSize:12,fontWeight:700,gap:5,position:"relative",whiteSpace:"nowrap"}} title="Mettre en attente"><Pause size={13}/> Attente
            {parked.length>0&&<span style={{position:"absolute",top:-5,right:-5,width:14,height:14,borderRadius:7,background:C.danger,color:"#fff",fontSize:7,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>{parked.length}</span>}</Btn>
        </div>

        {/* Customer */}
        <button data-tour="vente-client" onClick={()=>setCustModal(true)} style={{display:"flex",alignItems:"center",gap:6,padding:"5px 10px",minHeight:34,borderRadius:8,width:"100%",
          border:`1.5px dashed ${selCust?C.primary:C.border}`,background:selCust?`${C.primary}08`:"transparent",cursor:"pointer",marginBottom:5,
          fontSize:12,fontWeight:600,color:selCust?C.primary:C.textMuted,transition:"all 0.15s"}}
          onMouseEnter={e=>{if(!selCust)e.currentTarget.style.borderColor=C.primary+"66";}} onMouseLeave={e=>{if(!selCust)e.currentTarget.style.borderColor=C.border;}}>
          {selCust?<><div style={{width:22,height:22,borderRadius:11,background:C.primary,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontSize:8,fontWeight:700,flexShrink:0}}>{nomClient(selCust).slice(0,2).toUpperCase()}</div><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{nomClient(selCust)} — {selCust.points}pts</span> <Badge color={C.accent}>{custTier?.name}</Badge></>
          :<><Users size={14}/> Associer un client</>}
        </button>

        {/* Promo code input */}
        <div data-tour="vente-promo" style={{display:"flex",gap:4}}>
          <Input value={codeInput} onChange={e=>setCodeInput(e.target.value)} placeholder="Code promo…" style={{height:34,fontSize:12,padding:"3px 10px",borderRadius:8}}/>
          <Btn variant="outline" data-testid="valider-code-promo" onClick={()=>{const c=codeInput.trim();
            // Retour immédiat (21/11/2026) : avant, un code faux ou inactif ne disait rien
            if(!c){setPromoCode("");return;}
            if(codePromoConnu(activePromos,c)){setPromoCode(c);notify(`Code ${c.toUpperCase()} appliqué`,"success");}
            else{setPromoCode("");notify(`Code « ${c} » inconnu ou promo inactive`,"error");}}} style={{height:34,padding:"0 14px",fontSize:12,borderRadius:8}}>OK</Btn>
        </div>
        {promoCode&&<div data-testid="code-promo-actif" style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:4,padding:"4px 10px",borderRadius:8,background:"#05966914",color:"#059669",fontSize:12,fontWeight:700}}>
          ✓ Code {promoCode.toUpperCase()} appliqué
          <button onClick={()=>{setPromoCode("");setCodeInput("");}} style={{background:"none",border:"none",cursor:"pointer",color:"#059669",fontWeight:800}} aria-label="Retirer le code promo">×</button></div>}
      </div>

      {/* Cart items */}
      <div data-tour="vente-panier" style={{flex:1,overflowY:"auto",padding:"var(--pad-sm,8px) var(--pad-sm,12px)"}}>
        {!cart.length?<div style={{textAlign:"center",padding:"30px 0",color:C.textLight}}>
          {logoMarque?<img src={logoMarque} alt="" style={{width:120,height:120,objectFit:"contain",opacity:.9,marginBottom:8}}/>
          :<div style={{width:44,height:44,borderRadius:12,background:C.surfaceAlt,display:"inline-flex",alignItems:"center",justifyContent:"center",marginBottom:8}}>
            <ScanLine size={20} style={{opacity:.4}}/></div>}
          <div style={{fontSize:12,fontWeight:600,marginBottom:2}}>Panier vide</div>
          <div style={{fontSize:10}}>Scannez ou sélectionnez un produit</div></div>
        :cart.map((i,idx)=>{const t=i.product.price*i.quantity;
          // Part de promo de la ligne (HT dans le calcul) affichée au prix affiché (TTC en mode TTC)
          const promoL=(totals.parLigne?.[idx]||0)*(settings.pricingMode==="HT"?1:1+(i.product.taxRate??0.2));
          const d=Math.max(0,t-lineNetTTC({price:i.product.price,quantity:i.quantity,taxRate:i.product.taxRate,discountPercent:i.discountPercent??i.discount,discountAmount:i.discountAmount,discount:i.discount,discountType:i.discountType},settings.pricingMode));
          const cc=CAT_COLORS[i.product.category]||C.primary;
          const lastP=selCust&&!i.isCustom?getLastPriceForCustomer(selCust.id,i.product.id):null;
          return(
          <div key={`${i.product.id}-${i.variant?.id}`} style={{padding:"var(--cart-item-pad,10px)",borderRadius:"var(--radius-sm,10px)",border:`1px solid ${C.border}`,marginBottom:6,
            background:C.surface,transition:"all 0.15s",boxShadow:`0 1px 3px ${C.shadow}`}}
            onMouseEnter={e=>e.currentTarget.style.boxShadow=`0 3px 10px ${C.shadowMd}`}
            onMouseLeave={e=>e.currentTarget.style.boxShadow=`0 1px 3px ${C.shadow}`}>
            <div style={{display:"flex",gap:6,marginBottom:4}}>
              {(()=>{const photos=!i.isCustom&&i.variant?getVariantPhotos(i.product,i.variant):[];
                return photos.length>0
                  ?<div style={{width:36,height:36,borderRadius:8,overflow:"hidden",flexShrink:0,border:`1px solid ${C.border}`}}>
                    <img src={photos[0].url} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}} loading="lazy"/></div>
                  :<div style={{width:34,height:34,borderRadius:8,background:`${cc}10`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                    {i.isCustom?<span style={{fontSize:14}}>📝</span>:<ProductIcon epicerie={epi} name={i.product.name} category={i.product.category} color={i.variant?.color} fallbackColor={cc} size={24}/>}</div>;
              })()}
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:14,fontWeight:700,lineHeight:1.25,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{i.product.name}{i.isCustom?" (divers)":""}</div>
                {!i.isCustom&&<><div style={{display:"flex",gap:4,marginTop:3,flexWrap:"wrap"}}>
                  {i.variant?.color&&i.variant.color!==SANS_COULEUR&&<span style={{fontSize:12,color:cc,fontWeight:700,background:`${cc}10`,padding:"1px 6px",borderRadius:4}}>{i.variant?.color}</span>}
                  {i.variant?.colorCode&&<span style={{fontSize:11,color:C.accent,fontWeight:600,background:C.accentLight,padding:"1px 5px",borderRadius:4,fontFamily:"monospace"}}>{i.variant.colorCode}</span>}
                  {i.variant?.size&&i.variant.size!==SANS_COULEUR&&<span style={{fontSize:12,color:C.info,fontWeight:700,background:`${C.info}10`,padding:"1px 6px",borderRadius:4}}>{i.variant?.size}</span>}
                  {lastP&&<span style={{fontSize:11,color:C.textMuted,background:C.surfaceAlt,padding:"1px 5px",borderRadius:4}}>Préc. {lastP.toFixed(2)}€</span>}</div>
                <div style={{display:"flex",gap:6,marginTop:2,flexWrap:"wrap"}}>
                  {i.product.sku&&<span style={{fontSize:10,fontFamily:"monospace",color:C.textMuted}}>Réf: {i.product.sku}</span>}
                  {i.variant?.ean&&<span style={{fontSize:10,fontFamily:"monospace",color:C.textLight}}>EAN: {i.variant.ean}</span>}
                </div></>}</div>
              <button data-tour={idx===0?"vente-ligne-supprimer":undefined} onClick={()=>removeFromCart(i.product.id,i.variant?.id)} style={{background:C.dangerLight,border:"none",cursor:"pointer",borderRadius:8,width:36,height:36,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"all 0.15s"}} aria-label="Retirer l'article"
                onMouseEnter={e=>e.currentTarget.style.background=C.danger} onMouseLeave={e=>e.currentTarget.style.background=C.dangerLight}>
                <Trash2 size={16} color={C.danger} style={{transition:"color 0.15s"}}/></button></div>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              {i.variant?.poidsG?<button data-testid="ligne-pesee" onClick={()=>{setPoidsSaisi("");setPesee({product:products.find(x=>x.id===i.product.id)||i.product,variant:i.variant});}}
                title="Peser à nouveau : le poids s'ajoute à la ligne"
                style={{padding:"0 12px",minHeight:36,borderRadius:18,border:`1px solid ${C.border}`,background:C.surfaceAlt,cursor:"pointer",fontSize:13,fontWeight:700}}>⚖️ {i.variant.poidsG} g +</button>
              :<div data-tour={idx===0?"vente-ligne-quantite":undefined} style={{display:"flex",alignItems:"center",gap:2,background:C.surfaceAlt,borderRadius:20,padding:2}}>
                <button onClick={()=>updateQty(i.product.id,i.variant?.id,i.quantity-1)} style={{width:36,height:36,borderRadius:18,border:"none",background:C.surface,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",boxShadow:`0 1px 2px ${C.shadow}`,transition:"all 0.1s"}} aria-label="Diminuer la quantité"><Minus size={16}/></button>
                <span style={{minWidth:28,textAlign:"center",fontSize:15,fontWeight:800}}>{i.quantity}</span>
                <button onClick={()=>updateQty(i.product.id,i.variant?.id,i.quantity+1)} style={{width:36,height:36,borderRadius:18,border:"none",background:C.surface,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",boxShadow:`0 1px 2px ${C.shadow}`,transition:"all 0.1s"}} aria-label="Augmenter la quantité"><Plus size={16}/></button></div>}
              <button data-tour={idx===0?"vente-ligne-remise":undefined} onClick={()=>{setDm({pid:i.product.id,vid:i.variant?.id,item:i});
                setDPct(String(i.discountPercent??(i.discountType==="amount"?0:i.discount)??""));
                setDEur(String(i.discountAmount??(i.discountType==="amount"?(i.discount||0)*i.quantity:0)??""));}} style={{padding:"0 12px",minHeight:32,borderRadius:8,border:`1px solid ${d>0?cc:C.border}`,background:d>0?`${cc}08`:"transparent",cursor:"pointer",fontSize:12,fontWeight:700,color:d>0?cc:C.textMuted,transition:"all 0.15s"}}>
                {d>0?[(i.discountPercent??(i.discountType==="amount"?0:i.discount))>0?`-${i.discountPercent??i.discount}%`:null,
                      (i.discountAmount??(i.discountType==="amount"?(i.discount||0)*i.quantity:0))>0?`-${Number(i.discountAmount??((i.discount||0)*i.quantity)).toFixed(2)}€`:null]
                      .filter(Boolean).join(" ")||"Remise":"Remise"}</button>
              <div style={{textAlign:"right"}}>{(i.discount>0||promoL>=0.005)&&<div style={{fontSize:11,color:C.textLight,textDecoration:"line-through"}}>{t.toFixed(2)}€</div>}
                {promoL>=0.005&&<div data-testid="promo-ligne" style={{fontSize:11,fontWeight:800,color:"#059669"}}>Promo -{promoL.toFixed(2)}€</div>}
                <div style={{fontSize:16,fontWeight:800,color:promoL>=0.005?"#059669":cc,letterSpacing:"-0.3px"}}>{Math.max(0,t-d-promoL).toFixed(2)}€</div></div></div></div>);})}</div>

      {/* Totals & Payment */}
      <div style={{padding:"0 var(--pad-sm,12px) var(--pad-sm,12px)",borderTop:`1px solid ${C.border}`}}>
        <div data-tour="vente-total" style={{background:C.surfaceAlt,borderRadius:"var(--radius-sm,10px)",padding:"var(--total-pad,14px)",margin:"var(--gap-sm,6px) 0",fontSize:10}}>
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{color:C.textMuted}}>Sous-total HT</span><span style={{fontWeight:600}}>{totals.sHT.toFixed(2)}€</span></div>
          {totals.gdTTC>0&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{color:"#059669",display:"flex",alignItems:"center",gap:3}}><Percent size={9}/> Remises & promos</span><span style={{fontWeight:700,color:"#059669"}}>-{totals.gdTTC.toFixed(2)}€</span></div>}
          {totals.applied?.length>0&&<div style={{background:`${C.warn}10`,borderRadius:6,padding:"3px 6px",marginBottom:3,border:`1px solid ${C.warn}15`}}>{totals.applied.map((a,i)=><div key={i} style={{fontSize:11,color:"#92720E",fontWeight:600}}>✓ {a}</div>)}</div>}
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{color:C.textMuted}}>TVA</span><span style={{fontWeight:600}}>{totals.tTVA.toFixed(2)}€</span></div>
          {selectedAvoir&&avoirPayment>0&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:3}}><span style={{color:C.fiscal,display:"flex",alignItems:"center",gap:3}}>
            <RotateCcw size={9}/> Avoir {selectedAvoir.avoirNumber}</span>
            <span style={{display:"flex",alignItems:"center",gap:4}}>
              <span style={{fontWeight:700,color:C.fiscal}}>-{avoirPayment.toFixed(2)}€</span>
              <button onClick={()=>setSelectedAvoir(null)} style={{background:"none",border:"none",cursor:"pointer",padding:2,color:C.danger,fontSize:9,fontWeight:700}} title="Annuler l'avoir">X</button>
            </span></div>}
          {selectedAvoir&&((selectedAvoir.remaining||0)-avoirPayment)>0.001&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:3,background:`${C.fiscal}10`,borderRadius:6,padding:"3px 6px"}}><span style={{color:C.fiscal,display:"flex",alignItems:"center",gap:3,fontWeight:700}}><RotateCcw size={9}/> Reste sur avoir</span><span style={{fontWeight:800,color:C.fiscal}}>{((selectedAvoir.remaining||0)-avoirPayment).toFixed(2)}€</span></div>}
          <div style={{borderTop:`2px solid ${C.border}`,paddingTop:6,marginTop:4,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span style={{fontSize:14,fontWeight:800}}>Total TTC</span>
            <span style={{fontSize:20,fontWeight:900,color:C.primary,letterSpacing:"-0.8px"}}>{totals.tTTC.toFixed(2)}€</span></div></div>

        {/* Rendu affiche seulement s'il y a de la monnaie a rendre (montant exact : pas de ligne « 0,00 € », MCS 03/11/2026) */}
        {change>0.004&&<div style={{background:C.primaryLight,borderRadius:10,padding:"var(--pad-sm,10px)",marginBottom:6,display:"flex",justifyContent:"space-between",alignItems:"center",
          border:`1px solid ${C.primary}15`,boxShadow:`0 2px 8px ${C.primary}10`}}>
          <span style={{fontSize:12,fontWeight:700,color:C.primaryDark}}>Rendu monnaie</span>
          <span style={{fontSize:18,fontWeight:900,color:C.primary,letterSpacing:"-0.5px"}}>{change.toFixed(2)}€</span></div>}

        <div style={{display:"flex",gap:4,marginBottom:5}}>
          <Btn variant="outline" data-tour="vente-remise-globale" onClick={()=>{setGm(true);setGPct(gDiscPct?String(gDiscPct):"");setGEur(gDiscAmt?String(gDiscAmt):"");}}
            style={{flex:1,height:36,fontSize:12,padding:"0 8px",borderRadius:8,borderColor:(gDiscPct||gDiscAmt)?C.accent:undefined,color:(gDiscPct||gDiscAmt)?C.accent:undefined}}><Percent size={14}/>
            {gDiscPct||gDiscAmt?`Remise ${[gDiscPct?`-${gDiscPct}%`:null,gDiscAmt?`-${Number(gDiscAmt).toFixed(2)}€`:null].filter(Boolean).join(" ")}`:"Remise globale"}</Btn>
          <Btn variant="outline" data-testid="bouton-note" data-tour="vente-note" onClick={()=>{setNoteTxt(saleNote||"");setNoteModal(true);}} title={saleNote?`Note : ${saleNote}`:"Ajouter une note au ticket"}
            style={{height:36,fontSize:12,padding:"0 10px",borderRadius:8,gap:4,borderColor:saleNote?C.primary:undefined,color:saleNote?C.primary:undefined}}><StickyNote size={14}/> {saleNote?"Note ✓":"Note"}</Btn>
          <Btn variant="outline" data-testid="bouton-divers" data-tour="vente-divers" onClick={()=>{setDiversNom("");setDiversPrix("");setDiversTva(String(estEpicerie(settings)?0.055:0.2));setDiversModal(true);}} title="Article hors catalogue, prix libre"
            style={{height:36,fontSize:12,padding:"0 10px",borderRadius:8,gap:4}}><Plus size={14}/> Divers</Btn>
          </div>

        {/* TPE en IP qui ne répond plus (vérifié chaque minute) : prévenir AVANT d'encaisser */}
        {tpeEtat?.suivi&&tpeEtat.joignable===false&&<button data-testid="tpe-injoignable" disabled={testTpe} onClick={async()=>{setTestTpe(true);try{const ok=await verifierTpe();notify(ok?"Le TPE répond de nouveau":"Le TPE ne répond toujours pas : vérifiez qu'il est allumé et connecté au wifi","info");}finally{setTestTpe(false);}}}
          style={{width:"100%",display:"flex",alignItems:"center",gap:6,padding:"6px 10px",marginBottom:5,borderRadius:8,border:`1px solid ${C.danger}44`,background:C.dangerLight,color:C.danger,fontSize:11.5,fontWeight:700,cursor:"pointer",fontFamily:"inherit",textAlign:"left"}}>
          <WifiOff size={14}/><span style={{flex:1}}>TPE injoignable{tpeEtat.depuis?` depuis ${new Date(tpeEtat.depuis).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}`:""} — réveillez-le (touche) ou vérifiez son wifi</span>
          <span style={{textDecoration:"underline",whiteSpace:"nowrap"}}>{testTpe?"Test…":"Retester"}</span></button>}
        {selectedAvoir&&totals.tTTC<=0?
          <Btn onClick={async()=>await quickPay("avoir")} disabled={!cart.length||busy} style={{width:"100%",height:"var(--btn-h,52px)",borderRadius:"var(--radius,14px)",background:C.fiscal,fontSize:"var(--btn-font,14px)",gap:6,boxShadow:`0 4px 16px ${C.fiscal}30`,marginBottom:5,letterSpacing:"-0.3px"}}>
            {busy?<span className="spin-loader"/>:<><CheckCircle2 size={16}/> Valider (avoir) — 0.00€</>}</Btn>
        :<Btn data-tour="vente-reglement" onClick={()=>setPayMethodModal(true)} disabled={!cart.length||busy} style={{width:"100%",height:"var(--btn-h,52px)",borderRadius:"var(--radius,14px)",background:C.primary,fontSize:"var(--btn-font,14px)",gap:6,boxShadow:`0 4px 16px ${C.primary}30`,marginBottom:5,letterSpacing:"-0.3px"}}>
          {busy?<span className="spin-loader"/>:<><Wallet size={16}/> Règlement — {totals.tTTC.toFixed(2)}€</>}</Btn>}
        {/* Réservé responsable/admin : masqué pour les vendeurs (avant : affiché puis refusé) */}
        {perm().canVoid&&<Btn variant="outline" data-testid="bouton-cb-deja" data-tour="vente-cb-deja" onClick={ouvrirCbDeja} disabled={!cart.length||busy}
          style={{width:"100%",height:36,fontSize:12,borderRadius:8,gap:6,marginBottom:4,borderColor:"#D97706",color:"#92400E",background:"#FEF3C7"}}>
          <CreditCard size={14}/> CB déjà passée sur le TPE</Btn>}
        <div style={{display:"flex",gap:4}}>
          {!estEpicerie(settings)&&<Btn variant="outline" data-tour="vente-retouche" onClick={()=>setRetoucheModal(true)} style={{flex:1,height:36,fontSize:12,borderRadius:8,gap:4}}><Edit size={14}/> Retouche</Btn>}
          {clavierPhysique&&<Btn variant="outline" data-testid="bouton-raccourcis" onClick={()=>setShowShortcuts(true)} title="Raccourcis clavier (Maj + ?)" style={{height:36,fontSize:12,borderRadius:8,padding:"0 10px"}}><Keyboard size={14}/></Btn>}
          <Btn variant="outline" data-tour="vente-vider" onClick={()=>{if(!cart.length)return;if(!perm().canVoid){notify("Vider le panier : réservé au gérant (ou supprimez les lignes une à une)","error");return;}setConfirmClear(true);}} style={{flex:1,borderColor:`${C.danger}20`,color:C.danger,height:36,fontSize:12,borderRadius:8}}><RotateCcw size={9}/> Vider</Btn>
        </div>
      </div>
    </div>
    </>}

    {/* MODALS */}
    <Modal open={cbDejaModal} onClose={()=>setCbDejaModal(false)} title="CB déjà passée sur le TPE" sub={`Montant : ${totals.tTTC.toFixed(2)}€`}>
      <div style={{fontSize:12,lineHeight:1.5,padding:10,borderRadius:10,background:"#FEF3C7",border:"1px solid #D97706",color:"#92400E",marginBottom:12}}>
        À utiliser uniquement si le client <b>a déjà payé sur le TPE</b> (ticket TPE imprimé) mais que la vente n'est pas enregistrée dans la caisse (coupure).
        Le montant ne sera <b>pas</b> envoyé au TPE.</div>
      {(()=>{const total=totals.tTTC;const arr=v=>Math.round(v*100)/100;
        const m1=cbDejaDeux?arr(parseFloat(cbDejaMontant1)||0):total;const m2=cbDejaDeux?arr(total-m1):0;
        const valide=!!cbDejaAuto.trim()&&(!cbDejaDeux||(m1>0&&m2>0&&!!cbDejaAuto2.trim()));
        const lab={fontSize:11,fontWeight:700,color:C.textMuted,display:"block",marginBottom:4};
        return(<>
      <div style={{display:"flex",gap:8,marginBottom:12}}>
        {[[false,"1 carte"],[true,"2 cartes"]].map(([v,l])=><button key={l} data-testid={v?"cb-deja-deux":"cb-deja-une"} onClick={()=>setCbDejaDeux(v)}
          style={{flex:1,minHeight:44,borderRadius:10,border:`1.5px solid ${cbDejaDeux===v?"#D97706":C.border}`,background:cbDejaDeux===v?"#FEF3C7":"transparent",color:cbDejaDeux===v?"#92400E":C.textMuted,fontSize:13,fontWeight:700,cursor:"pointer"}}>{l}</button>)}</div>
      {cbDejaDeux&&<><label style={lab}>MONTANT DE LA 1RE CARTE (ticket TPE)</label>
        <Input data-testid="cb-deja-montant1" type="number" step="0.01" value={cbDejaMontant1} onChange={e=>setCbDejaMontant1(e.target.value)} placeholder="0.00" style={{marginBottom:10}}/></>}
      <label style={lab}>{cbDejaDeux?"N° D'AUTORISATION DE LA 1RE CARTE":"N° D'AUTORISATION (imprimé sur le ticket TPE)"}</label>
      <Input data-tour="vente-cbdeja-auto" value={cbDejaAuto} onChange={e=>setCbDejaAuto(e.target.value)} placeholder="Ex. 123456" style={{marginBottom:12}}/>
      {cbDejaDeux&&<><div data-testid="cb-deja-montant2" style={{display:"flex",justifyContent:"space-between",padding:"8px 12px",borderRadius:8,background:C.surfaceAlt,marginBottom:10,fontSize:13,fontWeight:700}}>
          <span>2e carte (le reste)</span><span>{m1>0&&m2>0?`${m2.toFixed(2)}€`:"—"}</span></div>
        {m1>0&&m2<=0&&<div style={{fontSize:12,color:C.danger,marginBottom:10}}>Le montant de la 1re carte doit être inférieur au total.</div>}
        <label style={lab}>N° D'AUTORISATION DE LA 2E CARTE</label>
        <Input data-testid="cb-deja-auto2" value={cbDejaAuto2} onChange={e=>setCbDejaAuto2(e.target.value)} placeholder="Ex. 654321" style={{marginBottom:6}}/>
        <div style={{fontSize:11,color:C.textMuted,marginBottom:12}}>Vérifiez que les deux montants sont ceux des tickets du TPE.</div></>}
      <Btn data-testid="valider-cb-deja" data-tour="vente-cbdeja-valider" disabled={busy||!valide||!cart.length} onClick={async()=>{
        const payments=[{method:"card",amount:m1,alreadyCharged:true,authCode:cbDejaAuto.trim()},{method:"card",amount:m2,alreadyCharged:true,authCode:cbDejaAuto2.trim()}].filter(p=>p.amount>0);
        if(avoirPayment>0)payments.push({method:"avoir",amount:avoirPayment});
        setBusy(true);try{const t=await checkout(payments,selSeller);if(t){setLastTk(t);setCbDejaModal(false);setTkModal(true);setSelSeller(null);}}finally{setBusy(false);}}}
        style={{width:"100%",height:44,background:"#D97706"}}><CheckCircle2 size={16}/> Enregistrer la vente — {total.toFixed(2)}€ en CB</Btn>
      </>);})()}
    </Modal>
    <Modal open={!!vm} onClose={()=>setVm(null)} title="Choisir une variante" sub={vm?`${vm.name} — ${vm.price.toFixed(2)}€`:""}>
      {vm&&<>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14,padding:"10px 12px",background:C.surfaceAlt,borderRadius:12}}>
          <ProductIcon epicerie={epi} name={vm.name} category={vm.category} color={vm.variants?.[0]?.color} fallbackColor={CAT_COLORS[vm.category]||C.primary} size={40}/>
          <div><div style={{fontSize:13,fontWeight:700}}>{vm.name}</div>
            <div style={{fontSize:11,color:C.textMuted}}>{vm.category}{epi?(vm.collection?` — ${vm.collection}`:""):` — ${vm.collection||"Sans collection"}`} — TVA {(vm.taxRate*100).toFixed(0)}%</div>
            {vm.sku&&<div style={{fontSize:10,fontFamily:"monospace",color:C.textMuted,marginTop:1}}>Réf: {vm.sku}</div>}</div>
          <div style={{marginLeft:"auto",fontSize:18,fontWeight:800,color:CAT_COLORS[vm.category]||C.primary}}>{vm.price.toFixed(2)}€</div></div>
        <div data-tour="vente-variantes" style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:8}}>
          {vm.variants.map(v=>{const cc=CAT_COLORS[vm.category]||C.primary;return(
            <button key={v.id} onClick={()=>{addToCart(vm,v);setVm(null);}}
              style={{padding:12,borderRadius:14,border:`1.5px solid ${v.stock<=0?C.danger+"30":C.border}`,background:v.stock<=0?C.dangerLight+"15":"transparent",
                cursor:"pointer",textAlign:"left",transition:"all 0.15s"}}
              onMouseEnter={e=>e.currentTarget.style.borderColor=cc} onMouseLeave={e=>e.currentTarget.style.borderColor=v.stock<=0?C.danger+"30":C.border}>
              {v.color!==SANS_COULEUR&&<div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
                <div style={{width:14,height:14,borderRadius:7,background:colorHex(v.color,cc+"30"),border:`1.5px solid ${C.border}`,flexShrink:0}}/>
                <span style={{fontSize:12,fontWeight:700}}>{v.color}</span>
                {v.colorCode&&<span style={{fontSize:9,fontFamily:"monospace",color:C.accent,background:C.accentLight,padding:"1px 5px",borderRadius:4}}>{v.colorCode}</span>}</div>}
              <div style={{fontSize:16,fontWeight:800,color:v.stock>0?C.text:C.danger,marginBottom:4}}>{v.size===SANS_COULEUR?vm.name:v.size}</div>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <span style={{fontSize:11,fontWeight:600,color:v.stock>0?(v.stock<=(v.stockAlert||5)?C.warn:cc):C.danger,
                  background:v.stock>0?(v.stock<=(v.stockAlert||5)?C.warnLight:`${cc}10`):C.dangerLight,padding:"2px 7px",borderRadius:6}}>
                  {v.stock>0?`${v.stock} dispo`:v.stock===0?"Rupture":`${v.stock} (négatif)`}</span>
                {v.ean&&<span style={{fontSize:8,color:C.textLight,fontFamily:"monospace"}}>{v.ean}</span>}</div>
            </button>);})}
        </div>
      </>}</Modal>

    <Modal open={!!dm} onClose={()=>setDm(null)} title="Remise article" sub="Le % s'applique d'abord, puis les euros sur le reste">
      {(()=>{const it=dm?.item;if(!it)return null;
        // Brut TTC (en mode HT, prix x (1 + TVA)) : comparé au net TTC, sinon le % effectif était
        // sous-estimé du taux de TVA et le plafond du rôle contourné.
        const brut=round2(it.product.price*it.quantity*(settings.pricingMode==="HT"?1+(it.product.taxRate??0.20):1));
        const pct=Math.max(0,Math.min(100,parseFloat(dPct)||0));
        const eur=Math.max(0,parseFloat(dEur)||0);
        const net=lineNetTTC({price:it.product.price,quantity:it.quantity,taxRate:it.product.taxRate,discountPercent:pct,discountAmount:eur},settings.pricingMode);
        // Le plafond du role porte sur la remise TOTALE (% + euros), sinon il suffirait
        // de tout passer en euros pour le contourner.
        const pctEffectif=brut>0?round2((brut-net)/brut*100):0;
        const tropDeRemise=pctEffectif>maxDisc+0.01;
        return(<>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
            <div><label style={{fontSize:10,fontWeight:700,color:C.textMuted,display:"block",marginBottom:4}}>REMISE %</label>
              <Input data-tour="vente-remise-ligne-pct" type="number" value={dPct} onChange={e=>setDPct(e.target.value)} placeholder="0" style={{height:40}}/>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:4,marginTop:6}}>
                {[5,10,15,20].map(v=>(<Btn key={v} variant="outline" onClick={()=>setDPct(String(v))} style={{fontSize:11,padding:"4px 0"}}>{v}%</Btn>))}</div></div>
            <div><label style={{fontSize:10,fontWeight:700,color:C.textMuted,display:"block",marginBottom:4}}>PUIS REMISE € (sur la ligne)</label>
              <Input type="number" value={dEur} onChange={e=>setDEur(e.target.value)} placeholder="0.00" style={{height:40}}/>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:4,marginTop:6}}>
                {[2,5,10,20].map(v=>(<Btn key={v} variant="outline" onClick={()=>setDEur(String(v))} style={{fontSize:11,padding:"4px 0"}}>{v}€</Btn>))}</div></div>
          </div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 12px",borderRadius:10,background:C.surfaceAlt,marginBottom:10}}>
            <span style={{fontSize:11,color:C.textMuted}}>Ligne : <s>{brut.toFixed(2)}€</s></span>
            <span style={{fontSize:16,fontWeight:800,color:C.primary}}>{net.toFixed(2)}€
              <span style={{fontSize:11,fontWeight:600,color:C.textMuted,marginLeft:6}}>(-{round2(brut-net).toFixed(2)}€)</span></span></div>
          {tropDeRemise&&<div style={{padding:8,background:C.dangerLight,borderRadius:8,marginBottom:8,fontSize:11,color:C.danger}}>
            Remise max autorisée : {maxDisc}% — ici {pctEffectif.toFixed(1)}% de la ligne</div>}
          <div style={{display:"grid",gridTemplateColumns:"1fr 2fr",gap:8}}>
            <Btn variant="outline" onClick={()=>{updateItemDisc(dm.pid,dm.vid,0,0);setDm(null);}} style={{height:40}}>Supprimer</Btn>
            <Btn data-tour="vente-remise-ligne-appliquer" onClick={()=>{updateItemDisc(dm.pid,dm.vid,pct,eur);setDm(null);}} disabled={tropDeRemise}
              style={{height:40,background:C.primary}}>Appliquer</Btn></div>
        </>);})()}
    </Modal>

    <Modal open={gm} onClose={()=>setGm(false)} title="Remise globale" sub="Le % s'applique d'abord, puis les euros sur le reste">
      {(()=>{const brutTTC=round2(cart.reduce((s2,i)=>s2+lineNetTTC({price:i.product.price,quantity:i.quantity,taxRate:i.product.taxRate,
          discountPercent:i.discountPercent??i.discount,discountAmount:i.discountAmount,discount:i.discount,discountType:i.discountType},settings.pricingMode),0));
        const pct=Math.max(0,Math.min(100,parseFloat(gPct)||0));
        const eur=Math.max(0,parseFloat(gEur)||0);
        const net=Math.max(0,round2(round2(brutTTC*(1-pct/100))-eur));
        return(<>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
            <div><label style={{fontSize:10,fontWeight:700,color:C.textMuted,display:"block",marginBottom:4}}>REMISE %</label>
              <Input data-tour="vente-remise-globale-pct" type="number" value={gPct} onChange={e=>setGPct(e.target.value)} placeholder="0" style={{height:40}}/>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:4,marginTop:6}}>
                {[5,10,15,20].map(v=>(<Btn key={v} variant="outline" onClick={()=>setGPct(String(v))} style={{fontSize:11,padding:"4px 0"}}>{v}%</Btn>))}</div></div>
            <div><label style={{fontSize:10,fontWeight:700,color:C.textMuted,display:"block",marginBottom:4}}>PUIS REMISE € (à payer en moins)</label>
              <Input type="number" value={gEur} onChange={e=>setGEur(e.target.value)} placeholder="0.00" style={{height:40}}/>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:4,marginTop:6}}>
                {[5,10,20,50].map(v=>(<Btn key={v} variant="outline" onClick={()=>setGEur(String(v))} style={{fontSize:11,padding:"4px 0"}}>{v}€</Btn>))}</div></div>
          </div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 12px",borderRadius:10,background:C.surfaceAlt,marginBottom:12}}>
            <span style={{fontSize:11,color:C.textMuted}}>Panier : <s>{brutTTC.toFixed(2)}€</s></span>
            <span style={{fontSize:18,fontWeight:800,color:C.primary}}>{net.toFixed(2)}€
              <span style={{fontSize:11,fontWeight:600,color:C.textMuted,marginLeft:6}}>(-{round2(brutTTC-net).toFixed(2)}€)</span></span></div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
            <Btn variant="outline" onClick={()=>{setCartGD(0,0);setGm(false);}}>Supprimer</Btn>
            {/* Plafond du rôle sur la remise panier (% puis €) — avant : aucun contrôle (-100 % possible) */}
            {brutTTC>0&&round2(brutTTC-net)/brutTTC*100>maxDisc+0.01?
              <Btn variant="success" disabled style={{opacity:0.5}}>Plafond {maxDisc}% dépassé</Btn>:
              <Btn variant="success" data-tour="vente-remise-globale-appliquer" onClick={()=>{setCartGD(pct,eur);setGm(false);}}>Appliquer</Btn>}</div>
        </>);})()}
    </Modal>

    <Modal open={confirmClear} onClose={()=>setConfirmClear(false)} title="Vider le panier">
      <div style={{textAlign:"center",padding:"10px 0"}}>
        <div style={{fontSize:13,color:C.text,marginBottom:14}}>Voulez-vous vraiment vider le panier ? ({cart.length} article{cart.length>1?"s":""})</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          <Btn variant="outline" onClick={()=>setConfirmClear(false)}>Annuler</Btn>
          <Btn variant="danger" onClick={()=>{clearCart();setConfirmClear(false);}}>Vider le panier</Btn></div>
      </div></Modal>

    <Modal open={payModal} onClose={()=>setPayModal(false)} title="Paiement fractionné" sub={`Total: ${totals.tTTC.toFixed(2)}€`}>
      {(()=>{const paid=(parseFloat(payCard)||0)+(parseFloat(payCard2)||0)+(parseFloat(payCash)||0)+(parseFloat(payGC)||0)+(parseFloat(payChq)||0)+(parseFloat(payVir)||0)+(avoirPayment||0);
        const remaining=Math.max(0,totals.tTTC-paid);
        const overpaid=paid>totals.tTTC+0.01;
        // FE-04: helper to cap a payment field so total does not exceed tTTC
        const capPay=(val,setter,otherTotal)=>{const v=parseFloat(val)||0;const max=Math.max(0,Math.round((totals.tTTC-otherTotal)*100)/100);if(v>max){setter(String(max.toFixed(2)));}else{setter(val);}};
        const othersExceptCard=(parseFloat(payCard2)||0)+(parseFloat(payCash)||0)+(parseFloat(payGC)||0)+(parseFloat(payChq)||0)+(parseFloat(payVir)||0)+(avoirPayment||0);
        const othersExceptCard2=(parseFloat(payCard)||0)+othersExceptCard-(parseFloat(payCard2)||0);
        const othersExceptCash=(parseFloat(payCard)||0)+(parseFloat(payCard2)||0)+(parseFloat(payGC)||0)+(parseFloat(payChq)||0)+(parseFloat(payVir)||0)+(avoirPayment||0);
        const othersExceptGC=(parseFloat(payCard)||0)+(parseFloat(payCard2)||0)+(parseFloat(payCash)||0)+(parseFloat(payChq)||0)+(parseFloat(payVir)||0)+(avoirPayment||0);
        const othersExceptChq=(parseFloat(payCard)||0)+(parseFloat(payCard2)||0)+(parseFloat(payCash)||0)+(parseFloat(payGC)||0)+(parseFloat(payVir)||0)+(avoirPayment||0);
        const othersExceptVir=(parseFloat(payCard)||0)+(parseFloat(payCard2)||0)+(parseFloat(payCash)||0)+(parseFloat(payGC)||0)+(parseFloat(payChq)||0)+(avoirPayment||0);
        return(<>
      <div data-tour="vente-fractionne-champs" style={{display:"flex",flexDirection:"column",gap:10,marginBottom:12}}>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"flex",alignItems:"center",gap:4,marginBottom:3}}>
          <CreditCard size={11} color={cardType==="amex"?"#006FCF":C.info}/>
          <span style={{display:"inline-flex",gap:2}}>
            <button onClick={()=>setCardType("card")} style={{padding:"4px 10px",minHeight:28,borderRadius:6,border:`1px solid ${cardType==="card"?C.info:C.border}`,background:cardType==="card"?C.info:"transparent",color:cardType==="card"?"#fff":C.textMuted,fontSize:12,fontWeight:700,cursor:"pointer"}}>CB</button>
            {AMEX_ACTIF&&<button onClick={()=>setCardType("amex")} style={{padding:"4px 10px",minHeight:28,borderRadius:6,border:`1px solid ${cardType==="amex"?"#006FCF":C.border}`,background:cardType==="amex"?"#006FCF":"transparent",color:cardType==="amex"?"#fff":C.textMuted,fontSize:12,fontWeight:700,cursor:"pointer"}}>AMEX</button>}</span>
          <button onClick={()=>setPayCard(String(remaining.toFixed(2)))} style={{marginLeft:"auto",background:C.primaryLight,border:"none",borderRadius:6,padding:"4px 10px",minHeight:28,cursor:"pointer",fontSize:12,color:C.primary,fontWeight:700}}>= Reste</button></label>
          <Input data-testid="montant-carte1" type="number" step="0.01" value={payCard} onChange={e=>capPay(e.target.value,setPayCard,othersExceptCard)} placeholder="0.00"/>
          {/* Coupure : paiement passé au TPE mais vente perdue côté caisse → refaire la vente sans
              renvoyer le montant au TPE (sinon 2e débit). Responsable/admin, journalisé. */}
          {perm().canVoid&&(parseFloat(payCard)||0)>0&&<div style={{marginTop:6,padding:8,borderRadius:8,background:cbDeja?"#FEF3C7":C.surfaceAlt,border:`1px solid ${cbDeja?"#D97706":C.border}`}}>
            <label style={{display:"flex",alignItems:"center",gap:6,fontSize:11,fontWeight:600,cursor:"pointer"}}>
              <input type="checkbox" checked={cbDeja} onChange={e=>setCbDeja(e.target.checked)}/> CB déjà encaissée sur le TPE (coupure)</label>
            {cbDeja&&<><div style={{fontSize:10,color:"#92400E",margin:"4px 0 6px"}}>Le montant ne sera PAS envoyé au TPE. À utiliser seulement si le ticket TPE prouve que le client a déjà payé.</div>
              <Input value={cbAuto} onChange={e=>setCbAuto(e.target.value)} placeholder="N° d'autorisation (ticket TPE)" style={{fontSize:11}}/></>}</div>}
          {/* Deux cartes bancaires : chaque montant est envoyé au TPE l'un après l'autre (_doCheckout) */}
          {!carte2&&<button data-testid="ajouter-carte2" onClick={()=>{setCarte2(true);if((parseFloat(payCard)||0)>0&&remaining>0.01)setPayCard2(remaining.toFixed(2));}}
            style={{marginTop:6,width:"100%",padding:"8px 10px",minHeight:36,borderRadius:8,border:`1px dashed ${C.info}`,background:"transparent",color:C.info,fontSize:12,fontWeight:700,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:4}}><Plus size={13}/> Ajouter une 2e carte bancaire</button>}</div>
        {carte2&&<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"flex",alignItems:"center",gap:4,marginBottom:3}}><CreditCard size={11} color={C.info}/>2E CARTE BANCAIRE
          <button onClick={()=>{setCarte2(false);setPayCard2("");setCbDeja2(false);setCbAuto2("");}} style={{marginLeft:"auto",background:"transparent",border:"none",padding:"4px 8px",minHeight:28,cursor:"pointer",fontSize:12,color:C.textMuted,fontWeight:700}}>Retirer</button>
          <button onClick={()=>setPayCard2(String(Math.max(0,totals.tTTC-othersExceptCard2).toFixed(2)))} style={{background:C.primaryLight,border:"none",borderRadius:6,padding:"4px 10px",minHeight:28,cursor:"pointer",fontSize:12,color:C.primary,fontWeight:700}}>= Reste</button></label>
          <Input data-testid="montant-carte2" type="number" step="0.01" value={payCard2} onChange={e=>capPay(e.target.value,setPayCard2,othersExceptCard2)} placeholder="0.00"/>
          {!cbDeja&&!cbDeja2&&<div style={{fontSize:11,color:C.textMuted,marginTop:4}}>Le TPE demande la 1re carte, puis la 2e.</div>}
          {perm().canVoid&&(parseFloat(payCard2)||0)>0&&<div style={{marginTop:6,padding:8,borderRadius:8,background:cbDeja2?"#FEF3C7":C.surfaceAlt,border:`1px solid ${cbDeja2?"#D97706":C.border}`}}>
            <label style={{display:"flex",alignItems:"center",gap:6,fontSize:11,fontWeight:600,cursor:"pointer"}}>
              <input data-testid="cb-deja-2" type="checkbox" checked={cbDeja2} onChange={e=>setCbDeja2(e.target.checked)}/> 2e carte déjà encaissée sur le TPE</label>
            {cbDeja2&&<Input data-testid="cb-auto-2" value={cbAuto2} onChange={e=>setCbAuto2(e.target.value)} placeholder="N° d'autorisation de la 2e carte (ticket TPE)" style={{fontSize:11,marginTop:6}}/>}</div>}</div>}
        {[{l:"ESPÈCES",v:payCash,s:setPayCash,i:Banknote,c:C.primary,oth:othersExceptCash},{l:"CARTE CADEAU",v:payGC,s:setPayGC,i:Gift,c:C.accent,oth:othersExceptGC},{l:"CHÈQUE",v:payChq||"",s:v=>setPayChq(v),i:FileText,c:"#7B8794",oth:othersExceptChq},{l:"VIREMENT",v:payVir||"",s:v=>setPayVir(v),i:Landmark,c:"#0F766E",oth:othersExceptVir}].map(x=>(
          <div key={x.l}><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"flex",alignItems:"center",gap:4,marginBottom:3}}><x.i size={11} color={x.c}/>{x.l}
            <button onClick={()=>x.s(String(remaining.toFixed(2)))} style={{marginLeft:"auto",background:C.primaryLight,border:"none",borderRadius:6,padding:"4px 10px",minHeight:28,cursor:"pointer",fontSize:12,color:C.primary,fontWeight:700}}>= Reste</button></label>
            <Input type="number" step="0.01" value={x.v} onChange={e=>capPay(e.target.value,x.s,x.oth)} placeholder="0.00"/>
            {x.l==="CARTE CADEAU"&&(parseFloat(payGC)||0)>0&&<div data-tour="vente-carte-cadeau-code" style={{marginTop:6,padding:8,borderRadius:8,background:C.surfaceAlt,border:`1px solid ${C.border}`}}>
              {!gcExterne&&<div style={{display:"flex",gap:6}}>
                <Input value={gcCode} onChange={e=>{setGcCode(e.target.value);setGcSolde(null);}} onKeyDown={e=>{if(e.key==="Enter")verifierCarte(gcCode);}}
                  onBlur={()=>verifierCarte(gcCode)} placeholder="Scanner ou saisir la carte (GC-… ou 202…)" style={{flex:1,fontSize:11}}/>
                <Btn variant="outline" onClick={()=>verifierCarte(gcCode)} style={{fontSize:10,padding:"4px 10px"}}>Solde</Btn></div>}
              {!gcExterne&&gcSolde&&<div style={{fontSize:10,marginTop:4,fontWeight:700,color:gcSolde.erreur?C.danger:"#059669"}}>
                {gcSolde.erreur||`${gcSolde.code} — solde ${gcSolde.solde.toFixed(2)}€`}</div>}
              <label style={{display:"flex",alignItems:"center",gap:6,fontSize:10,marginTop:6,color:C.textMuted,cursor:"pointer"}}>
                <input type="checkbox" checked={gcExterne} onChange={e=>{setGcExterne(e.target.checked);setGcSolde(null);}}/>
                Carte externe (autre organisme) : encaissée sans débit de carte Tech in Cash</label></div>}
          </div>))}
        {selectedAvoir&&avoirPayment>0&&<div><label style={{fontSize:10,fontWeight:600,color:C.fiscal,display:"flex",alignItems:"center",gap:4,marginBottom:3}}>
          <RotateCcw size={11} color={C.fiscal}/> AVOIR {selectedAvoir.avoirNumber}</label>
          <Input type="number" step="0.01" value={avoirPayment} readOnly style={{background:C.surfaceAlt,opacity:0.7}} placeholder="0.00"/></div>}
      </div>
      {overpaid&&<div style={{padding:"6px 12px",borderRadius:8,background:C.dangerLight||"#fee",marginBottom:8,textAlign:"center"}}>
        <span style={{fontSize:11,fontWeight:600,color:C.danger}}>Le total des paiements depasse le montant du</span></div>}
      <div data-tour="vente-fractionne-reste" style={{display:"flex",justifyContent:"space-between",padding:"8px 12px",borderRadius:8,background:remaining>0.01?C.warnLight:C.primaryLight,marginBottom:10}}>
        <span style={{fontSize:11,fontWeight:600,color:remaining>0.01?C.warn:C.primary}}>Reste à payer</span>
        <span style={{fontSize:13,fontWeight:800,color:remaining>0.01?C.warn:C.primary}}>{remaining.toFixed(2)}€</span></div>
      <Btn data-tour="vente-fractionne-valider" onClick={doSplitPay} disabled={busy||remaining>0.01||overpaid} style={{width:"100%",height:44,background:C.fiscal}}><Split size={16}/> Valider</Btn>
      </>);})()}</Modal>

    <Modal open={custModal} onClose={()=>{setCustModal(false);setCustQ("");}} title="Client">
      <div style={{display:"flex",flexDirection:"column",gap:6}}>
        {/* Recherche : nom, prenom, societe, SIREN, email, telephone (chiffres seuls : « 06 12 » trouve 0612…) */}
        <div style={{position:"relative"}}>
          <Search size={15} color={C.textMuted} style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)"}}/>
          <Input data-tour="vente-client-recherche" autoFocus value={custQ} onChange={e=>setCustQ(e.target.value)} placeholder="Rechercher : nom, téléphone, email, société…" style={{paddingLeft:36}}/></div>
        <div style={{display:"flex",gap:6}}>
          <Btn variant="outline" data-tour="vente-client-aucun" onClick={()=>{setSelCust(null);setCustModal(false);setCustQ("");}} style={{flex:1,borderColor:C.danger+"44",color:C.danger}}>Aucun client</Btn>
          <Btn variant="outline" data-tour="vente-client-nouveau" onClick={()=>{setCustModal(false);setCustQ("");setNewCustModal(true);}} style={{flex:1}}><Plus size={14}/> Nouveau client</Btn></div>
        {(()=>{const q=custQ.trim().toLowerCase();const qTel=q.replace(/[^0-9]/g,"");
          const trouves=customers.filter(c=>!q||texteRechercheClient(c).includes(q)||(qTel.length>=3&&String(c.phone||"").replace(/[^0-9]/g,"").includes(qTel)));
          return(<>{q&&!trouves.length&&<div style={{padding:12,fontSize:12,color:C.textMuted,textAlign:"center"}}>Aucun client pour « {custQ.trim()} »</div>}
        {trouves.slice(0,60).map(c=>{const tier=getLoyaltyTier(c.points);return(<button key={c.id} onClick={()=>{setSelCust(c);setCustModal(false);setCustQ("");}} style={{display:"flex",alignItems:"center",gap:10,
          padding:10,borderRadius:10,border:`1.5px solid ${selCust?.id===c.id?C.primary:C.border}`,background:selCust?.id===c.id?C.primaryLight:"transparent",cursor:"pointer"}}>
          <div style={{width:32,height:32,borderRadius:16,background:C.primary,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontWeight:700,fontSize:11}}>{nomClient(c).slice(0,2).toUpperCase()}</div>
          <div style={{flex:1,textAlign:"left"}}><div style={{fontSize:12,fontWeight:600}}>{nomClient(c)}</div>
            <div style={{fontSize:10,color:C.textMuted}}>{[c.phone,c.email].filter(Boolean).join(" — ")}</div></div>
          <div style={{textAlign:"right"}}><Badge color={C.accent}>{tier.name} — {c.points}pts</Badge></div>
        </button>);})}
        {trouves.length>60&&<div style={{fontSize:10,color:C.textMuted,textAlign:"center"}}>{trouves.length-60} autre(s) : affinez la recherche</div>}</>);})()}
      </div></Modal>

    {/* New customer */}
    <Modal open={newCustModal} onClose={()=>setNewCustModal(false)} title="Nouveau client">
      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:12}}>
        <Input data-tour="vente-client-prenom" value={ncF} onChange={e=>setNcF(e.target.value)} placeholder="Prénom"/>
        <Input value={ncL} onChange={e=>setNcL(e.target.value)} placeholder="Nom"/>
        <Input value={ncE} onChange={e=>setNcE(e.target.value)} placeholder="Email"/>
        <Input value={ncP} onChange={e=>setNcP(e.target.value)} placeholder="Téléphone"/></div>
      <Btn onClick={async()=>{if(ncF&&ncL){const c=await addCustomer({firstName:ncF,lastName:ncL,email:ncE,phone:ncP,city:"",notes:""});
        if(c){setSelCust(c);setNewCustModal(false);setNcF("");setNcL("");setNcE("");setNcP("");}}}}
        data-tour="vente-client-creer" style={{width:"100%",height:40,background:C.primary}}>Créer et associer</Btn></Modal>

    {/* Custom item */}

    {/* Parked */}
    <Modal open={parkedModal} onClose={()=>setParkedModal(false)} title="Paniers en attente">
      {!parked.length?<div style={{textAlign:"center",padding:24,color:C.textLight,fontSize:12}}>Aucun panier en attente</div>
      :parked.map((p,idx)=>(<div key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:10,borderRadius:10,border:`1.5px solid ${C.border}`,marginBottom:6}}>
        <Pause size={14} color={C.textMuted}/><div style={{flex:1}}><div style={{fontSize:12,fontWeight:600}}>{p.items.length} art.{p.customer?` — ${p.customer.firstName}`:""}</div>
          <div style={{fontSize:10,color:C.textMuted}}>{new Date(p.date).toLocaleTimeString("fr-FR")}</div></div>
        <Btn data-tour={idx===0?"vente-attente-reprendre":undefined} onClick={()=>{restoreCart(p.id);setParkedModal(false);}} style={{padding:"4px 10px",fontSize:11}}><Play size={12}/> Reprendre</Btn>
        <Btn variant="ghost" onClick={()=>{if(!perm().canVoid){notify("Suppression d'un panier en attente réservée au gérant","error");return;}removeParked(p.id);notify("Panier supprime","info");}} style={{padding:"4px 8px",color:C.danger}}><Trash2 size={12}/></Btn></div>))}</Modal>

    {/* Void confirmation */}
    <Modal open={confirmVoid} onClose={()=>{setConfirmVoid(false);setVoidReason("");}} title="Annuler le panier">
      <div style={{marginBottom:12}}><AlertTriangle size={20} color={C.danger} style={{marginRight:8,verticalAlign:"middle"}}/>
        <span style={{fontSize:13,color:C.textMuted}}>Annuler {cart.length} article(s) pour {totals.tTTC.toFixed(2)}€ ? Irréversible.</span></div>
      <label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:4}}>MOTIF D'ANNULATION (obligatoire NF525)</label>
      <select data-tour="vente-annuler-motif" value={voidReason} onChange={e=>setVoidReason(e.target.value)} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,marginBottom:14,fontFamily:"inherit"}}>
        <option value="">Sélectionner un motif…</option>
        <option value="Erreur de saisie">Erreur de saisie</option>
        <option value="Client annule">Client annule l'achat</option>
        <option value="Produit indisponible">Produit indisponible</option>
        <option value="Erreur de prix">Erreur de prix</option>
        <option value="Autre">Autre</option></select>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}>
        <Btn variant="outline" onClick={()=>{setConfirmVoid(false);setVoidReason("");}}>Annuler</Btn>
        <Btn variant="danger" disabled={!voidReason} onClick={()=>{voidSale(voidReason);setConfirmVoid(false);setVoidReason("");}}>Confirmer l'annulation</Btn></div>
    </Modal>

    {/* Note sur la vente : imprimée sur le ticket et gardée avec la vente */}
    <Modal open={noteModal} onClose={()=>setNoteModal(false)} title="Note sur la vente" sub="Imprimée sur le ticket du client">
      <Input data-testid="saisie-note" data-tour="saisie-note-zone" autoFocus value={noteTxt} maxLength={200} onChange={e=>setNoteTxt(e.target.value)} placeholder="Ex. : à récupérer samedi, cadeau pour Léa…" style={{marginBottom:12}}/>
      <div style={{display:"flex",gap:8}}>
        {saleNote&&<Btn variant="outline" onClick={()=>{setSaleNote("");setNoteModal(false);}} style={{flex:1,color:C.danger}}>Retirer la note</Btn>}
        <Btn data-testid="valider-note" onClick={()=>{setSaleNote(noteTxt.trim());setNoteModal(false);if(noteTxt.trim())notify("Note ajoutée à la vente","success");}} style={{flex:2}}>Enregistrer la note</Btn>
      </div>
    </Modal>

    {/* Article divers : article hors catalogue à prix libre (ligne « DIVERS » du ticket, sans stock) */}
    <Modal open={diversModal} onClose={()=>setDiversModal(false)} title="Article divers" sub="Article hors catalogue, à prix libre">
      <div style={{fontSize:11,fontWeight:600,color:C.textMuted,marginBottom:4}}>Libellé (imprimé sur le ticket)</div>
      <Input data-testid="divers-nom" data-tour="divers-zone" autoFocus value={diversNom} maxLength={60} onChange={e=>setDiversNom(e.target.value)} placeholder="Article divers" style={{marginBottom:10}}/>
      <div style={{fontSize:11,fontWeight:600,color:C.textMuted,marginBottom:4}}>Prix {(settings.pricingMode||"TTC")==="TTC"?"TTC":"HT"} (€)</div>
      <Input data-testid="divers-prix" type="number" inputMode="decimal" step="0.01" min="0" value={diversPrix} onChange={e=>setDiversPrix(e.target.value)} placeholder="0,00" style={{marginBottom:10}}/>
      <div style={{fontSize:11,fontWeight:600,color:C.textMuted,marginBottom:4}}>Taux de TVA</div>
      <select data-testid="divers-tva" value={diversTva} onChange={e=>setDiversTva(e.target.value)} style={{width:"100%",height:40,borderRadius:10,border:`1.5px solid ${C.border}`,padding:"0 10px",fontFamily:"inherit",fontSize:13,marginBottom:12,background:C.surface,color:C.text}}>
        {(tvaRates?.length?tvaRates:[{label:"Normal 20%",rate:0.2},{label:"Réduit 5,5%",rate:0.055}]).map(t=>(<option key={t.rate} value={String(t.rate)}>{t.label}</option>))}
        {!(tvaRates||[]).some(t=>Number(t.rate)===0)&&<option value="0">Exonéré 0%</option>}
      </select>
      <Btn data-testid="valider-divers" disabled={!(parseFloat(String(diversPrix).replace(",","."))>0)} onClick={()=>{
        const prix=round2(parseFloat(String(diversPrix).replace(",","."))||0);if(!(prix>0))return;
        const tva=Number(diversTva)||0;const nom=diversNom.trim()||"Article divers";
        // Même convention que les retouches : le prix saisi est dans le mode de prix du magasin
        addCustomItem(nom,prix,tva);
        addAudit("ARTICLE_DIVERS",`Article divers ajouté au panier : ${nom} — ${prix.toFixed(2)}€ ${(settings.pricingMode||"TTC")} (TVA ${(tva*100).toLocaleString("fr-FR")}%)`);
        setDiversModal(false);notify(`« ${nom} » ajouté au panier (${prix.toFixed(2)}€)`,"success");
      }} style={{width:"100%"}}><Plus size={14}/> Ajouter au panier</Btn>
    </Modal>

    {/* Keyboard shortcuts help */}
    <Modal open={showShortcuts} onClose={()=>setShowShortcuts(false)} title="Raccourcis clavier">
      <div style={{display:"flex",flexDirection:"column",gap:6,fontSize:12}}>
        {[["F2","Paiement rapide CB"],["F3","Paiement rapide Espèces"],["F4","Paiement fractionné"],["F5","Mettre en attente"],["F8","Annuler le panier"],["Shift+?","Afficher les raccourcis"]].map(([k,l])=>(
          <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderBottom:`1px solid ${C.border}`}}>
            <span>{l}</span><kbd style={{background:C.surfaceAlt,padding:"2px 8px",borderRadius:6,fontSize:11,fontWeight:600,border:`1px solid ${C.border}`}}>{k}</kbd></div>))}
      </div></Modal>

    {/* TICKET */}
    <Modal open={tkModal} onClose={()=>setTkModal(false)} title="Vente confirmée" wide>
      {lastTk&&(<>
        <div style={{textAlign:"center",marginBottom:20,animation:"successPulse 0.5s ease"}}>
          <div style={{width:72,height:72,borderRadius:36,background:"#059669",display:"inline-flex",alignItems:"center",justifyContent:"center",
            boxShadow:"0 8px 32px rgba(47,158,85,0.35)",marginBottom:10,border:"3px solid rgba(47,158,85,0.2)"}}><CheckCircle2 size={36} color="#fff"/></div>
          <div style={{fontSize:11,fontWeight:600,color:"#059669",textTransform:"uppercase",letterSpacing:"1px",marginBottom:4}}>Vente confirmée</div>
          <div style={{fontSize:28,fontWeight:900,color:"#059669",letterSpacing:"-1px"}}>{(lastTk.totalTTC||0).toFixed(2)}€</div>
          <div style={{fontSize:12,color:C.textMuted,marginTop:2}}>Paiement {getPaymentLabel(lastTk.paymentMethod,"full")}</div></div>
        <div data-print-receipt style={{fontFamily:"'Courier New',monospace",fontSize:12,fontWeight:500,background:"#FAFAF8",borderRadius:12,padding:18,border:`1px solid ${C.border}`,boxShadow:`inset 0 1px 3px ${C.shadow}`}}>
        <div style={{textAlign:"center",marginBottom:8}}>
          {settings.receiptLogo&&<div style={{marginBottom:4}}><img src={settings.receiptLogo} alt="" style={{maxHeight:40,maxWidth:180,objectFit:"contain"}}/></div>}
          <div style={{fontSize:14,fontWeight:800}}>{settings.name||CO.name}</div>
          {currentStore?.name&&<div style={{fontSize:12,fontWeight:700}}>Magasin: {currentStore.name}</div>}
          <div style={{fontWeight:600}}>{currentStore?.address||settings.address}, {currentStore?.postal_code||settings.postalCode} {currentStore?.city||settings.city}</div>
          {(settings.phone||currentStore?.phone)&&<div style={{fontWeight:600}}>Tél: {currentStore?.phone||settings.phone}</div>}
          <div style={{fontWeight:600}}>SIRET: {settings.siret} — TVA: {settings.tvaIntra}</div></div>
        <div style={{borderTop:"1px dashed #999",margin:"4px 0"}}/>
        <div style={{display:"flex",justifyContent:"space-between",fontWeight:700}}><span>N° {lastTk.ticketNumber}</span><span>{new Date(lastTk.date||lastTk.createdAt||"").toLocaleString("fr-FR")}</span></div>
        <div style={{fontWeight:600}}>Caissier: {lastTk.userName}{lastTk.customerName?` — Client: ${lastTk.customerName}`:""}</div>
        <div style={{borderTop:"1px dashed #999",margin:"4px 0"}}/>
        {(lastTk.items||[]).map((i,k)=>{const sku=i.product?.sku||i.product_sku||"";const ean=i.variant?.ean||i.variant_ean||"";const colorCode=i.variant?.colorCode||i.variant_color_code||i.color_code||"";const isC=i.isCustom||i.is_custom;return(<div key={k}>
          <div style={{display:"flex",justifyContent:"space-between",gap:8}}><span style={{flex:1,wordBreak:"break-word",lineHeight:1.3,fontWeight:600}}>{i.product?.name||i.product_name}{isC||!detailVariante(i.variant?.color||i.variant_color,i.variant?.size||i.variant_size)?"":`(${detailVariante(i.variant?.color||i.variant_color,i.variant?.size||i.variant_size)})`} x{i.quantity}{lineDiscountEuro(i)>0?` (-${lineDiscountEuro(i).toFixed(2)}€)`:""}</span><span style={{whiteSpace:"nowrap",fontWeight:800}}>{(i.lineTTC||i.line_ttc||((i.unit_price||0)*(i.quantity||1))||0).toFixed(2)}€</span></div>
          {!isC&&(sku||ean||colorCode)&&<div style={{fontSize:9,color:"#888",fontWeight:600}}>{sku?`Réf: ${sku}`:""}{sku&&colorCode?" — ":""}{colorCode||""}{(sku||colorCode)&&ean?" — ":""}{ean?`EAN: ${ean}`:""}</div>}
        </div>);})}
        <div style={{borderTop:"1px dashed #999",margin:"4px 0"}}/>
        {lastTk.promosApplied?.length>0&&lastTk.promosApplied.map((a,i)=><div key={i} style={{color:"#059669",fontSize:10,fontWeight:600}}>✓ {a}</div>)}
        {globalDiscountTTC(lastTk)>0&&<div style={{display:"flex",justifyContent:"space-between",color:"#059669",fontWeight:600}}><span>Remise</span><span>-{globalDiscountTTC(lastTk).toFixed(2)}€</span></div>}
        <div style={{display:"flex",justifyContent:"space-between",fontWeight:600}}><span>Total HT</span><span>{(lastTk.totalHT||0).toFixed(2)}€</span></div>
        {tvaParTaux(lastTk).length?tvaParTaux(lastTk).map(v=><div key={v.rate} style={{display:"flex",justifyContent:"space-between",fontWeight:600}}><span>TVA {libelleTaux(v.rate)}</span><span>{v.tva.toFixed(2)}€</span></div>)
          :<div style={{display:"flex",justifyContent:"space-between",fontWeight:600}}><span>TVA</span><span>{(lastTk.totalTVA||0).toFixed(2)}€</span></div>}
        <div style={{display:"flex",justifyContent:"space-between",fontSize:14,fontWeight:800,marginTop:6}}><span>TOTAL TTC</span><span>{(lastTk.totalTTC||0).toFixed(2)}€</span></div>
        <div style={{borderTop:"1px dashed #999",margin:"10px 0"}}/>
        <div style={{fontWeight:700}}>Paiement: {lastTk.payments?.map(p=>`${libellePaiementTicket(p.method)} ${(p.amount||0).toFixed(2)}€`).join(" + ")}</div>
        {lastTk.changeGiven>0&&<div style={{display:"flex",justifyContent:"space-between",fontWeight:700}}><span>Reçu espèces {Number(lastTk.cashGiven).toFixed(2)}€</span><span>Rendu {Number(lastTk.changeGiven).toFixed(2)}€</span></div>}
        <div style={{textAlign:"center",background:C.fiscalLight,padding:6,borderRadius:6,margin:"4px 0"}}>
          <div style={{fontSize:9,color:C.fiscal,fontWeight:800}}>EMPREINTE NF525</div>
          <div style={{fontSize:12,fontWeight:800,color:C.fiscal,letterSpacing:2}}>{lastTk.fingerprint}</div></div>
        <div style={{textAlign:"center",fontSize:11,fontWeight:600,color:C.text,marginTop:4}}>Garantie légale 2 ans</div>
        {lastTk.barcode&&<div style={{marginTop:6,display:"flex",justifyContent:"center"}}><EAN13Svg code={lastTk.barcode} width={160} height={45}/></div>}
        {(settings.footerMsg||CO.footerMsg)&&<div style={{textAlign:"center",fontSize:14,fontWeight:800,color:C.text,marginTop:6,padding:"6px 0"}}>
          {settings.footerMsg||CO.footerMsg}</div>}
        {settings.ticketFreeText&&<div style={{textAlign:"center",fontSize:11,fontWeight:600,color:C.text,marginTop:4,whiteSpace:"pre-line"}}>
          {settings.ticketFreeText}</div>}
        {lastTk.saleNote&&<div style={{textAlign:"center",fontSize:10,fontWeight:600,color:C.text,marginTop:4,fontStyle:"italic"}}>Note: {lastTk.saleNote}</div>}
        {lastTk.customerName&&<div style={{textAlign:"center",fontSize:10,fontWeight:600,color:C.accent,marginTop:4}}>Fidélité: +{pointsFidelite(lastTk)}pts</div>}
        <div style={{textAlign:"center",fontSize:7,color:C.textMuted,marginTop:4}}>{CO.sw} v{CO.ver} — Conforme NF525</div>
      </div>
      {/* Avoir remaining balance after sale */}
      {lastTk.avoirUsed&&lastTk.avoirUsed.remainingAfter>0&&(
        <div style={{background:C.fiscalLight||"#FFF7ED",border:`2px solid ${C.fiscal}`,borderRadius:12,padding:14,marginTop:12,textAlign:"center"}}>
          <div style={{fontSize:11,fontWeight:600,color:C.fiscal,marginBottom:4}}>Solde restant sur avoir {lastTk.avoirUsed.avoirNumber}</div>
          <div style={{fontSize:22,fontWeight:900,color:C.fiscal,letterSpacing:"-0.5px"}}>{lastTk.avoirUsed.remainingAfter.toFixed(2)}EUR</div>
          <Btn onClick={async()=>{
            const av=lastTk.avoirUsed;
            // Même avoir (immuable) : on récupère son code-barres + empreinte NF525 d'origine
            const full=avoirs.find(a=>a.avoirNumber===av.avoirNumber)||{};
            try{
              // L'avoir d'ORIGINE (total, articles, empreinte) avec son nouveau solde — avant, un faux
              // avoir dont le « total » était le solde, sans articles, daté d'aujourd'hui.
              await thermalPrint("avoir",{...full,
                avoirNumber:av.avoirNumber,totalTTC:full.totalTTC??full.total_ttc??av.remainingAfter,
                remaining:av.remainingAfter,barcode:full.barcode||av.barcode||"",
                fingerprint:full.fingerprint||full.hash||"",refundMethod:full.refundMethod||full.refund_method||"avoir",
                reason:full.reason||"Solde restant sur avoir",items:full.items||[]});
            }catch(e){notify(e.message||"Erreur d'impression","danger");}
          }} variant="outline" style={{marginTop:8,borderColor:C.fiscal,color:C.fiscal,borderRadius:10,fontSize:12}}>
            <Printer size={14}/> Imprimer le solde restant</Btn>
        </div>
      )}
      {/* Actions d'après-vente collées en BAS de la fenêtre : sous le long aperçu du ticket, elles
          sortaient de l'écran (768 px) et il fallait défiler pour imprimer ou passer au client suivant. */}
      <div style={{display:"flex",gap:8,marginTop:14,position:"sticky",bottom:-1,background:C.surface,paddingTop:10,paddingBottom:4,boxShadow:`0 -8px 12px -8px ${C.shadow}`,zIndex:2}}>
        <Btn variant="outline" data-tour="vente-ticket-email" onClick={()=>emailTicket(lastTk)} style={{flex:1,borderRadius:12}}><Mail size={14}/> Email</Btn>
        <Btn variant="outline" data-tour="vente-ticket-imprimer" onClick={()=>thermalPrint("receipt",lastTk)} style={{flex:1,borderRadius:12}}><Printer size={14}/> {printerConnected?"Ticket":"Imprimer"}</Btn>
        {/* Ticket cadeau : une pièce = impression directe ; plusieurs = choix des articles par ticket
            (cadeaux pour plusieurs personnes, MCS 11/12/2026) — TicketCadeauDialog */}
        <Btn variant="outline" onClick={async()=>{
          if(piecesCadeau(lastTk?.items)>1){setCadeauTk(lastTk);return;}
          await imprimerTicketsCadeau([ticketCadeau(lastTk,lastTk?.items||[],settings.returnPolicy?.days||30)],{thermalPrint,settings,co:CO});
        }} data-tour="vente-ticket-cadeau" style={{flex:1,borderRadius:12}}><Gift size={14}/> Cadeau</Btn>
        <Btn variant="success" data-tour="vente-ticket-termine" onClick={()=>setTkModal(false)} style={{flex:1,borderRadius:12}}><CheckCircle2 size={14}/> Terminé</Btn>
      </div></>)}
    </Modal>

    {/* CASH NUMPAD MODAL */}
    <Modal open={cashNumpadModal} onClose={()=>setCashNumpadModal(false)} title="Paiement Espèces" sub={`Total: ${totals.tTTC.toFixed(2)}€`}>
      <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",background:C.primaryLight,borderRadius:12,padding:"10px 14px",marginBottom:12}}>
        <span style={{fontSize:13,fontWeight:700,color:C.primaryDark}}>À payer</span>
        <span data-testid="a-payer" style={{fontSize:30,fontWeight:900,color:C.primary,letterSpacing:"-0.5px"}}>{totals.tTTC.toFixed(2)} €</span></div>
      
      <div data-tour="vente-especes-pave" style={{marginBottom:12}}>
        <Numpad value={numpadValue} onChange={setNumpadValue} label="Montant donné par le client"/>
        {parseFloat(numpadValue)-totals.tTTC>0.004&&<div data-testid="rendu-monnaie" style={{background:C.primaryLight,borderRadius:12,padding:14,marginTop:10,
          display:"flex",justifyContent:"space-between",alignItems:"center",border:`1px solid ${C.primary}15`}}>
          <span style={{fontSize:14,fontWeight:700,color:C.primaryDark}}>Rendu monnaie</span>
          <span style={{fontSize:26,fontWeight:900,color:C.primary,letterSpacing:"-0.5px"}}>{(parseFloat(numpadValue)-totals.tTTC).toFixed(2)}€</span></div>}
        <div style={{display:"flex",gap:6,marginTop:10}}>
          {montantsEspeces(totals.tTTC).map(v=>(
            <Btn key={v} variant="outline" onClick={()=>setNumpadValue(String(v))} style={{flex:1,fontSize:11,borderRadius:10}}>{v.toFixed(2)}€</Btn>))}
        </div>
      </div>
      <Btn data-tour="vente-especes-encaisser" onClick={async()=>{setCashNumpadModal(false);await quickPay("cash",numpadValue);}}
        disabled={!numpadValue||parseFloat(numpadValue)<totals.tTTC}
        style={{width:"100%",height:50,fontSize:15,borderRadius:14,background:"#059669",boxShadow:`0 4px 16px ${C.primary}30`}}>
        <Banknote size={18}/> Encaisser {totals.tTTC.toFixed(2)}€</Btn>
    </Modal>

    {/* PAYMENT METHOD MODAL */}
    <Modal open={payMethodModal} onClose={()=>setPayMethodModal(false)} title="Règlement" sub={`Total: ${totals.tTTC.toFixed(2)}€`}>
      <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",background:C.primaryLight,borderRadius:12,padding:"10px 14px",marginBottom:12}}>
        <span style={{fontSize:13,fontWeight:700,color:C.primaryDark}}>À payer</span>
        <span data-testid="a-payer" style={{fontSize:30,fontWeight:900,color:C.primary,letterSpacing:"-0.5px"}}>{totals.tTTC.toFixed(2)} €</span></div>
      
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
        <button data-tour="vente-pay-carte" onClick={async()=>{setPayMethodModal(false);await quickPay("card");}} style={{padding:16,borderRadius:14,border:`2px solid ${C.info}25`,background:`${C.info}06`,cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.borderColor=C.info} onMouseLeave={e=>e.currentTarget.style.borderColor=`${C.info}25`}>
          <CreditCard size={24} color={C.info} style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>Carte bancaire</div><div style={{fontSize:10,color:C.textMuted}}>CB / Visa / Mastercard</div></button>
        {AMEX_ACTIF&&<button data-tour="vente-pay-amex" onClick={async()=>{setPayMethodModal(false);setCardType("amex");await quickPay("amex");}} style={{padding:16,borderRadius:14,border:`2px solid #006FCF25`,background:"#006FCF06",cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.borderColor="#006FCF"} onMouseLeave={e=>e.currentTarget.style.borderColor="#006FCF25"}>
          <CreditCard size={24} color="#006FCF" style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>American Express</div><div style={{fontSize:10,color:C.textMuted}}>AMEX</div></button>}
        <button data-tour="vente-pay-especes" onClick={()=>{setPayMethodModal(false);setNumpadValue("");setCashNumpadModal(true);}} style={{padding:16,borderRadius:14,border:`2px solid ${C.primary}25`,background:`${C.primary}06`,cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.borderColor=C.primary} onMouseLeave={e=>e.currentTarget.style.borderColor=`${C.primary}25`}>
          <Banknote size={24} color={C.primary} style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>Espèces</div><div style={{fontSize:10,color:C.textMuted}}>Avec rendu monnaie</div></button>
        <button data-tour="vente-pay-cheque" onClick={async()=>{setPayMethodModal(false);await quickPay("cheque");}} style={{padding:16,borderRadius:14,border:`2px solid #7B879425`,background:"#7B879406",cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.borderColor="#7B8794"} onMouseLeave={e=>e.currentTarget.style.borderColor="#7B879425"}>
          <FileText size={24} color="#7B8794" style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>Chèque</div><div style={{fontSize:10,color:C.textMuted}}>Paiement par chèque</div></button>
        {/* Virement : reçu HORS caisse (rien n'est envoyé au TPE), la vente est simplement marquée « Virement ». */}
        <button data-testid="payer-virement" data-tour="vente-pay-virement" onClick={async()=>{setPayMethodModal(false);await quickPay("transfer");}} style={{padding:16,borderRadius:14,border:"2px solid #0F766E25",background:"#0F766E06",cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.borderColor="#0F766E"} onMouseLeave={e=>e.currentTarget.style.borderColor="#0F766E25"}>
          <Landmark size={24} color="#0F766E" style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>Virement</div><div style={{fontSize:10,color:C.textMuted}}>Reçu hors caisse (pas de TPE)</div></button>
        <button data-tour="vente-pay-cadeau" onClick={()=>{setPayMethodModal(false);openPay();setPayGC(String(totals.tTTC.toFixed(2)));}} style={{padding:16,borderRadius:14,border:`2px solid ${C.accent}25`,background:`${C.accent}06`,cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.borderColor=C.accent} onMouseLeave={e=>e.currentTarget.style.borderColor=`${C.accent}25`}>
          <Gift size={24} color={C.accent} style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>Carte cadeau</div><div style={{fontSize:10,color:C.textMuted}}>Scanner la carte (ou carte externe)</div></button>
        <button data-tour="vente-pay-avoir" onClick={()=>{setPayMethodModal(false);setAvoirSelectModal(true);}}
          style={{padding:16,borderRadius:14,border:`2px solid ${C.fiscal}25`,background:avoirs.filter(a=>!a.used&&getAvoirRemaining(a)>0).length?`${C.fiscal}06`:`${C.border}08`,cursor:"pointer",textAlign:"center",transition:"all 0.15s",opacity:avoirs.filter(a=>!a.used&&getAvoirRemaining(a)>0).length?1:0.5}}
          onMouseEnter={e=>e.currentTarget.style.borderColor=C.fiscal} onMouseLeave={e=>e.currentTarget.style.borderColor=`${C.fiscal}25`}>
          <RotateCcw size={24} color={C.fiscal} style={{marginBottom:6}}/><div style={{fontSize:13,fontWeight:700,color:C.text}}>Avoir</div>
          <div style={{fontSize:10,color:C.textMuted}}>{avoirs.filter(a=>!a.used&&getAvoirRemaining(a)>0).length} avoir(s) dispo.</div></button>
      </div>
      {/* Coupure : CB passée au TPE mais vente perdue en caisse (responsable/admin) */}
      {perm().canVoid&&<button data-testid="cb-deja-encaissee" data-tour="vente-pay-cbdeja" onClick={ouvrirCbDeja}
        style={{width:"100%",padding:10,borderRadius:12,border:"1.5px dashed #D97706",background:"#FEF3C7",cursor:"pointer",marginBottom:10,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:12,fontWeight:700,color:"#92400E"}}>
        <CreditCard size={16} color="#D97706"/> CB déjà encaissée sur le TPE (coupure)</button>}
      <div style={{borderTop:`1px solid ${C.border}`,paddingTop:10}}>
        <button data-tour="vente-pay-fractionne" onClick={()=>{setPayMethodModal(false);openPay();}} style={{width:"100%",padding:14,borderRadius:14,border:`2px solid ${C.fiscal}25`,background:`${C.fiscal}06`,cursor:"pointer",textAlign:"center",transition:"all 0.15s",display:"flex",alignItems:"center",justifyContent:"center",gap:10}}
          onMouseEnter={e=>e.currentTarget.style.borderColor=C.fiscal} onMouseLeave={e=>e.currentTarget.style.borderColor=`${C.fiscal}25`}>
          <Split size={20} color={C.fiscal}/><div style={{textAlign:"left"}}><div style={{fontSize:13,fontWeight:700,color:C.text}}>Paiement fractionné</div>
            <div style={{fontSize:10,color:C.textMuted}}>Répartir entre plusieurs moyens de paiement</div></div></button>
      </div>
    </Modal>

    {/* AVOIR SELECTION MODAL */}
    <CameraScanner open={scanCamera} onClose={()=>setScanCamera(false)} onCode={codeCamera}/>
    <Modal open={avoirSelectModal} onClose={()=>{setAvoirSelectModal(false);setAvoirSearch("");}} title="Paiement par avoir" sub={`Total: ${totals.tTTC.toFixed(2)}EUR`}>
      {(()=>{const available=avoirs.filter(a=>!a.used&&getAvoirRemaining(a)>0&&!(isAvoirExpired?.(a)));
        const shown=avoirSearch?available.filter(a=>(a.avoirNumber||"").toLowerCase().includes(avoirSearch.toLowerCase())||
          (a.customerName||"").toLowerCase().includes(avoirSearch.toLowerCase())||(a.originalTicket||"").toLowerCase().includes(avoirSearch.toLowerCase())||(a.barcode||"").includes(avoirSearch)):available;
        return<div data-tour="vente-avoir-liste" style={{display:"flex",flexDirection:"column",gap:8}}>
          {available.length>0&&<div style={{position:"relative"}}><Search size={13} style={{position:"absolute",left:10,top:11,color:C.textMuted}}/>
            <Input value={avoirSearch} onChange={e=>setAvoirSearch(e.target.value)} placeholder="Rechercher par numero, client, ticket..." style={{paddingLeft:30,marginBottom:4}}/></div>}
          <div style={{fontSize:11,color:C.textMuted}}>{shown.length} avoir(s) disponible(s){available.length!==shown.length?` sur ${available.length}`:""}</div>
          {shown.length===0&&<div style={{textAlign:"center",padding:20,color:C.textLight}}>
            <RotateCcw size={28} color={C.border} style={{marginBottom:8}}/>
            <div style={{fontSize:13,fontWeight:700,marginBottom:2}}>Aucun avoir{avoirSearch?" pour cette recherche":" disponible"}</div>
            <div style={{fontSize:11}}>Les avoirs sont generes lors des retours en caisse.</div></div>}
          {shown.map(a=>{const rem=getAvoirRemaining(a);const rawTotal=totals.tTTC+avoirPayment;const canApply=Math.min(rem,rawTotal);
            const expiryDate=new Date(new Date(a.date).setMonth(new Date(a.date).getMonth()+(settings.returnPolicy?.avoirExpiryMonths||12)));
            return(<div key={a.avoirNumber} style={{padding:14,borderRadius:14,border:`2px solid ${C.fiscal}25`,background:C.surfaceAlt,display:"flex",alignItems:"center",gap:12}}>
              <div style={{flex:1}}>
                <div style={{fontSize:13,fontWeight:700,fontFamily:"monospace"}}>{a.avoirNumber}</div>
                <div style={{fontSize:10,color:C.textMuted}}>Ticket: {a.originalTicket} -- {new Date(a.date).toLocaleDateString("fr-FR")}</div>
                {a.customerName&&<div style={{fontSize:10,color:C.accent}}>Client: {a.customerName}</div>}
                <div style={{fontSize:10,color:C.textLight}}>Expire: {expiryDate.toLocaleDateString("fr-FR")}</div>
                <div style={{fontSize:12,fontWeight:700,color:C.fiscal,marginTop:4}}>Solde: {rem.toFixed(2)}EUR</div></div>
              <Btn onClick={()=>{
                setSelectedAvoir({avoirNumber:a.avoirNumber,totalTTC:a.totalTTC||0,remaining:rem,applied:canApply});
                setAvoirSelectModal(false);setAvoirSearch("");
                notify(`Avoir ${a.avoirNumber}: ${canApply.toFixed(2)}EUR applique${canApply<rem?`. Solde restant: ${(rem-canApply).toFixed(2)}EUR`:""}${canApply>=totals.tTTC+avoirPayment?". Cliquez sur Valider pour finaliser.":`. Reste a payer: ${(totals.tTTC+avoirPayment-canApply).toFixed(2)}EUR`}`,"info");
                }}
                style={{background:C.fiscal,padding:"10px 16px",fontSize:12}}>
                Appliquer {canApply.toFixed(2)}EUR</Btn>
            </div>);})}
        </div>;})()}
    </Modal>

    {/* RETOUCHE MODAL */}
    {/* Pesée (thé en vrac) : le vendeur pèse sur sa balance et tape le poids, la caisse calcule */}
    <Modal open={!!pesee} onClose={()=>{setPesee(null);setPoidsSaisi("");}} title={pesee?`Peser — ${pesee.product.name}`:"Pesée"}>
      {pesee&&(()=>{const g=Math.round(parseFloat(poidsSaisi)||0);const deja=cart.find(c=>c.product.id===pesee.product.id&&c.variant?.id===pesee.variant?.id)?.variant?.poidsG||0;
        // Stock du vrac en grammes (lot 2) : affiche s'il a deja ete renseigne
        const vStock=products.find(x=>x.id===pesee.product.id)?.variants?.find(x=>x.id===pesee.variant?.id);
        const stockVrac=vStock&&(vStock.stock>0||vStock.deja_stocke!==false)?Number(vStock.stock)||0:null;
        const valider=()=>{if(g>0&&addPeseeAuPanier(pesee.product,pesee.variant,g))setPoidsSaisi("");};
        return<div>
          <div style={{fontSize:13,color:C.textMuted,marginBottom:10}}>Prix : <b style={{color:C.text}}>{libellePrixPoids(pesee.product)}</b>{deja>0&&<> — déjà {deja} g au panier (le poids s'ajoute)</>}
            {stockVrac!=null&&<> — stock : <b style={{color:C.text}}>{affStock(pesee.product,stockVrac)}</b></>}</div>
          {stockVrac!=null&&g>0&&deja+g>stockVrac&&<div data-testid="pesee-stock-court" style={{fontSize:12,fontWeight:600,color:C.warn,background:C.warnLight,padding:"6px 10px",borderRadius:8,marginBottom:8}}>
            Plus que le stock enregistré ({affStock(pesee.product,stockVrac)}) : la vente reste possible, pensez à la réception.</div>}
          <div data-tour="vente-pesee-poids"><Numpad value={poidsSaisi} onChange={v=>setPoidsSaisi(v.replace(/\./g,""))} onEnter={valider} label="Poids en grammes" unit="g"/></div>
          <div data-testid="prix-pese" style={{display:"flex",justifyContent:"space-between",alignItems:"center",margin:"12px 0",fontSize:16,fontWeight:800}}>
            <span>{g>0?`${deja+g} g`:"—"}</span><span style={{color:C.primary}}>{g>0?`${prixPese(pesee.product,deja+g).toFixed(2)}€`:""}</span></div>
          <Btn data-tour="vente-pesee-ajouter" onClick={valider} disabled={!(g>0)} style={{width:"100%",height:44,background:C.primary}}>Ajouter au panier</Btn>
        </div>;})()}
    </Modal>
    <Modal open={retoucheModal} onClose={()=>{setRetoucheModal(false);setRetCustQ("");}} title="Bon de retouche" wide>
      {/* Quick-pick retouche options */}
      <div style={{marginBottom:14}}>
        <label style={{fontSize:10,fontWeight:700,color:C.textMuted,display:"block",marginBottom:6}}>RETOUCHES COURANTES — cliquez pour ajouter</label>
        <div data-tour="vente-retouche-courantes" style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6}}>
          {(settings.retoucheTypes||[{n:"Ourlet pantalon",p:15},{n:"Ourlet manches",p:10},{n:"Cintrer veste",p:20},{n:"Raccourcir robe",p:18},{n:"Changer fermeture",p:25},{n:"Reprendre taille",p:15},{n:"Doublure",p:30},{n:"Ajustement épaules",p:22}]).filter(sv=>sv.n).map(sv=>(
            <button key={sv.n} onClick={()=>setRetForm(f=>{const existing=f.items.filter(i=>(i.desc&&i.desc!==sv.n)||i.price);return{...f,items:[...existing,{desc:sv.n,price:String(sv.p)}]};})}
              style={{padding:"10px 6px",borderRadius:10,border:`1.5px solid ${C.border}`,background:C.surfaceAlt,cursor:"pointer",fontSize:10,fontWeight:600,textAlign:"center",transition:"all 0.12s"}}
              onMouseEnter={e=>{e.currentTarget.style.borderColor=C.primary;e.currentTarget.style.background=C.primaryLight;e.currentTarget.style.transform="translateY(-1px)";}}
              onMouseLeave={e=>{e.currentTarget.style.borderColor=C.border;e.currentTarget.style.background=C.surfaceAlt;e.currentTarget.style.transform="translateY(0)";}}>
              {sv.n}<br/><span style={{color:C.primary,fontWeight:800,fontSize:12}}>{sv.p}€</span></button>))}</div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:12}}>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>NOM DU CLIENT</label>
          <Input value={retForm.client} onChange={e=>setRetForm(f=>({...f,client:e.target.value}))} placeholder="Nom complet"/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>TÉLÉPHONE</label>
          <Input value={retForm.phone} onChange={e=>setRetForm(f=>({...f,phone:e.target.value}))} placeholder="06 XX XX XX XX"/></div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:12}}>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>DATE DE RETRAIT</label>
          <Input type="date" value={retForm.date} onChange={e=>setRetForm(f=>({...f,date:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>ASSOCIER UN CLIENT</label>
          {/* Recherche (19/11/2026) : nom, téléphone, email, société, carte — même règle que le client de la vente */}
          <div style={{position:"relative"}}>
            <Search size={14} color={C.textMuted} style={{position:"absolute",left:11,top:"50%",transform:"translateY(-50%)"}}/>
            <Input data-testid="retouche-recherche-client" value={retCustQ} onChange={e=>setRetCustQ(e.target.value)} placeholder="Rechercher : nom, téléphone, email…" style={{paddingLeft:32}}/>
            {retCustQ.trim()&&(()=>{const q=retCustQ.trim().toLowerCase();const qTel=q.replace(/[^0-9]/g,"");
              const trouves=customers.filter(c=>texteRechercheClient(c).includes(q)||(qTel.length>=3&&String(c.phone||"").replace(/[^0-9]/g,"").includes(qTel))).slice(0,8);
              return(<div style={{position:"absolute",top:"100%",left:0,right:0,zIndex:20,marginTop:4,background:C.surface,border:`1.5px solid ${C.border}`,borderRadius:10,boxShadow:"0 8px 24px rgba(0,0,0,0.12)",maxHeight:240,overflowY:"auto"}}>
                {!trouves.length&&<div style={{padding:10,fontSize:11,color:C.textMuted}}>Aucun client pour « {retCustQ.trim()} »</div>}
                {trouves.map(c=>(<button key={c.id} type="button" onClick={()=>{setRetForm(f=>({...f,client:nomClient(c),phone:c.phone||""}));setRetCustQ("");}}
                  style={{display:"block",width:"100%",textAlign:"left",padding:"8px 10px",border:"none",borderBottom:`1px solid ${C.border}`,background:"transparent",cursor:"pointer",fontFamily:"inherit"}}>
                  <div style={{fontSize:12,fontWeight:600}}>{nomClient(c)}</div>
                  <div style={{fontSize:10,color:C.textMuted}}>{[c.phone,c.email].filter(Boolean).join(" — ")}</div></button>))}
              </div>);})()}
          </div></div>
      </div>
      <div style={{marginBottom:12}}>
        <label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>TRAVAUX DE RETOUCHE (champ libre)</label>
        {retForm.items.map((item,idx)=>(<div key={idx} style={{display:"flex",gap:6,marginBottom:6}}>
          <Input value={item.desc} onChange={e=>{const items=[...retForm.items];items[idx].desc=e.target.value;setRetForm(f=>({...f,items}));}} placeholder="Description (ex: Ourlet pantalon)" style={{flex:2}}/>
          <Input type="number" step="0.01" value={item.price} onChange={e=>{const items=[...retForm.items];items[idx].price=e.target.value;setRetForm(f=>({...f,items}));}} placeholder="Prix €" style={{flex:1}}/>
          {retForm.items.length>1&&<Btn variant="ghost" onClick={()=>{const items=retForm.items.filter((_,i)=>i!==idx);setRetForm(f=>({...f,items}));}} style={{padding:"4px 8px",color:C.danger}}><Trash2 size={12}/></Btn>}
        </div>))}
        <Btn variant="outline" onClick={()=>setRetForm(f=>({...f,items:[...f.items,{desc:"",price:""}]}))} style={{fontSize:10,padding:"4px 12px"}}><Plus size={11}/> Ajouter une ligne</Btn>
      </div>
      <div style={{marginBottom:12}}><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>NOTES</label>
        <textarea value={retForm.notes} onChange={e=>setRetForm(f=>({...f,notes:e.target.value}))} placeholder="Instructions particulières, couleur fil, remarques..."
          style={{width:"100%",minHeight:60,padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit",resize:"vertical"}}/></div>
      {(()=>{const retTotal=retForm.items.reduce((s,i)=>s+(parseFloat(i.price)||0),0);return retTotal>0&&
        <div style={{display:"flex",justifyContent:"space-between",padding:"10px 14px",borderRadius:10,background:C.primaryLight,marginBottom:12}}>
          <span style={{fontSize:13,fontWeight:700}}>Total retouche</span>
          <span style={{fontSize:18,fontWeight:900,color:C.primary}}>{retTotal.toFixed(2)}€</span></div>;})()}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
        <Btn variant="outline" onClick={()=>{
          const retTotal=retForm.items.reduce((s,i)=>s+(parseFloat(i.price)||0),0);
          const tva=(settings.retoucheTVA??20)/100;   // 0 % autorisé (retouches exonérées)
          const pm=settings.pricingMode||"TTC";
          retForm.items.filter(i=>i.desc&&i.price).forEach(i=>{const p=parseFloat(i.price);addCustomItem(`Retouche: ${i.desc}`,pm==="TTC"?p:p/(1+tva),tva);});
          setRetoucheModal(false);notify(`Retouche ajoutée au panier (${retTotal.toFixed(2)}€)`);
        }} disabled={!retForm.items.some(i=>i.desc&&i.price)}>
          <ShoppingCart size={14}/> Ajouter au panier</Btn>
        <Btn onClick={async()=>{
          const retTotal=retForm.items.reduce((s,i)=>s+(parseFloat(i.price)||0),0);
          const bonDraft={client:retForm.client,phone:retForm.phone,dateRetrait:retForm.date,items:retForm.items.filter(i=>i.desc),notes:retForm.notes,total:retTotal,date:new Date().toISOString(),seller:selSeller||currentUser?.name};
          // 1. Create in backend first to get real number + shortCode
          const saved=await addRetoucheBon(bonDraft);
          if(!saved)return;   // refusé par le serveur : ni impression, ni panier (message déjà affiché)
          const bonNum=saved.num||`RET-${Date.now().toString(36).toUpperCase()}`;
          const sc=saved.shortCode||(bonNum.slice(-4));
          const bon={...saved,...bonDraft,num:bonNum,shortCode:sc};
          // 2. Add items to cart
          const tva2=(settings.retoucheTVA??20)/100;
          const pm2=settings.pricingMode||"TTC";
          retForm.items.filter(i=>i.desc&&i.price).forEach(i=>{const p=parseFloat(i.price);addCustomItem(`Retouche: ${i.desc}`,pm2==="TTC"?p:p/(1+tva2),tva2);});
          // 3. Print with real number + shortCode bien visible
          const printed=await thermalPrint("retouche",bon);
          if(!printed){
            const w=window.open("","_blank","width=400,height=600");if(w){w.document.write(`<html><head><title>Bon de retouche ${bonNum}</title><style>body{font-family:'Courier New',monospace;font-size:12px;padding:10px;max-width:300px;margin:0 auto;}h2{text-align:center;font-size:14px;margin:4px 0;}hr{border:none;border-top:1px dashed #333;margin:6px 0;}.row{display:flex;justify-content:space-between;}.center{text-align:center;}.short-code{text-align:center;font-size:32px;font-weight:900;letter-spacing:6px;margin:8px 0;padding:8px;border:3px solid #000;}</style></head><body>`+
              ["CLIENT","BOUTIQUE"].map((ex,k)=>`<div style="${k?"page-break-before:always;":""}">`+
              `<h2>${settings.name||"Tech in Cash"}</h2><div class="center">${settings.address||""} ${settings.postalCode||""} ${settings.city||""}</div><hr>`+
              `<h2>BON DE RETOUCHE</h2><div class="center" style="font-weight:900;margin-bottom:4px;">EXEMPLAIRE ${ex}</div><div class="short-code">${sc}</div><div class="center" style="font-size:10px;margin-bottom:6px;">Ref: ${bonNum}</div><hr>`+
              `<div class="row"><span>Client:</span><strong>${bon.client||"—"}</strong></div>`+
              `<div class="row"><span>Tel:</span><span>${bon.phone||"—"}</span></div>`+
              `<div class="row"><span>Date retrait:</span><span>${new Date(bon.dateRetrait).toLocaleDateString("fr-FR")}</span></div><hr>`+
              bon.items.filter(i=>i.desc).map(i=>`<div class="row"><span>${i.desc}</span><strong>${parseFloat(i.price||0).toFixed(2)}EUR</strong></div>`).join("")+
              `<hr><div class="row"><strong>TOTAL</strong><strong>${retTotal.toFixed(2)}EUR TTC</strong></div><hr>`+
              (bon.notes?`<div><strong>Notes:</strong> ${bon.notes}</div><hr>`:"")+
              `<div class="center" style="font-size:10px;">Vendeur: ${bon.seller}<br>${new Date().toLocaleString("fr-FR")}<br>${settings.name||"Tech in Cash"} — ${settings.siret||""}</div>`+`</div>`).join("")+
              `</body></html>`);w.document.close();setTimeout(()=>{w.print();},300);}}
          setRetoucheModal(false);setRetForm({client:"",phone:"",date:dayKey(),notes:"",items:[{desc:"",price:""}]});
          notify(`Bon de retouche #${sc} (${bonNum}) cree et ajoute au panier`);
          addAudit("RETOUCHE",`Bon ${bonNum} #${sc} — ${bon.client} — ${retTotal.toFixed(2)}EUR`);
        }} disabled={!retForm.items.some(i=>i.desc&&i.price)||!retForm.client}
          data-tour="vente-retouche-imprimer" style={{background:C.primary}}>
          <Printer size={14}/> Imprimer le bon + panier</Btn>
      </div>
    </Modal>

    {/* H8 fix: sync confirm modal instead of native confirm() */}
    <Modal open={syncConfirm} onClose={()=>setSyncConfirm(false)} title="Vider la file de synchronisation ?">
      <p style={{fontSize:12,color:C.textMuted,marginBottom:14}}>{pendingSync.length} action(s) en attente seront supprimées. Les ventes non synchronisées seront perdues.</p>
      <div style={{display:"flex",gap:8}}>
        <Btn variant="outline" onClick={()=>setSyncConfirm(false)} style={{flex:1}}>Annuler</Btn>
        <Btn variant="danger" onClick={()=>{clearPendingSync();setSyncConfirm(false);}} style={{flex:1}}>Vider la file</Btn></div>
    </Modal>

    {/* EMAIL TICKET MODAL */}
    <Modal open={emailModal} onClose={()=>{setEmailModal(false);setEmailSending(false);setEmailSent("");}} title="Envoyer le ticket par email">
      {emailSent?<div data-testid="email-envoye" style={{textAlign:"center",padding:"8px 0"}}>
        <CheckCircle2 size={44} color={C.success||"#059669"}/>
        <div style={{fontSize:16,fontWeight:700,marginTop:8}}>E-mail envoyé</div>
        <div style={{fontSize:13,color:C.textMuted,marginTop:4}}>Le ticket {emailTarget?.ticketNumber} est parti à <strong>{emailSent}</strong>.</div>
        <Btn onClick={()=>{setEmailModal(false);setEmailSent("");}} style={{width:"100%",height:42,marginTop:14}}>OK</Btn>
      </div>:<>
      <div style={{marginBottom:12}}>
        <label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:4}}>ADRESSE EMAIL</label>
        <Input data-tour="vente-email-adresse" value={emailAddr} onChange={e=>setEmailAddr(e.target.value)} placeholder="client@email.com" type="email" style={{height:40,fontSize:14}}
          onKeyDown={e=>{if(e.key==="Enter")sendEmail();}}/>
      </div>
      {emailTarget&&<div style={{background:C.surfaceAlt,borderRadius:10,padding:10,marginBottom:12,fontSize:11,color:C.textMuted}}>
        <div>Ticket: <strong>{emailTarget.ticketNumber}</strong></div>
        <div>Total: <strong style={{color:C.primary}}>{(emailTarget.totalTTC||0).toFixed(2)}€</strong></div>
        <div>Date: {new Date(emailTarget.date||emailTarget.createdAt||"").toLocaleString("fr-FR")}</div>
      </div>}
      <Btn data-tour="vente-email-envoyer" onClick={sendEmail} disabled={!emailAddr||emailSending} style={{width:"100%",height:42,background:C.primary,fontSize:14}}>
        {emailSending?"Envoi en cours…":<><Mail size={16}/> Envoyer</>}</Btn></>}
    </Modal>
    {cadeauTk&&<TicketCadeauDialog ticket={cadeauTk} thermalPrint={thermalPrint} settings={settings} onClose={()=>setCadeauTk(null)}/>}
  </div>);
}

/* ══════════ STATS SCREEN ══════════ */

export default SalesScreen;
export { SalesScreen };
