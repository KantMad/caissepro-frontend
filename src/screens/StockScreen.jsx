import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Search, RotateCcw, CheckCircle2, AlertTriangle, Save, Upload, Trash2, User, Filter, Printer } from "lucide-react";
import Papa from "papaparse";
import * as API from "../api.js";
import { C, CO } from "../constants.jsx";
import { norm, EAN13Svg } from "../utils.jsx";
import { Modal, Btn, Input, Badge } from "../ui.jsx";
import { useApp } from "../context.jsx";
import { tauxMarque } from "../lib/formatters.js";
import { sortSizes } from "./_shared.js";
import VentesClassement from "./VentesClassement.jsx";
import { affStock, venduAuPoids, quantiteValorisee, estEpicerie, etatLot, joursRestants, libelleDate, coffretsPossibles } from "../metier.js";
import { detailVariante } from "../lib/formatters.js";
import { indexerVariantes, trouverVariante } from "../stockCsvMatch.js";

// Catalogue importe (gestlog/TIO : ~50 000 variantes chez MCS) : une liste deroulante de
// 10 000 articles ou un tableau de 50 000 lignes figeait la tablette (Inventaire : 20 s a
// l'ouverture, 1,5 s par chiffre tape). On n'affiche que les premiers resultats de la recherche,
// plus l'article deja choisi ; le scan EAN reste le moyen direct.
const MAX_LISTE=100,MAX_LIGNES=200;
const indexRecherche=new WeakMap();
function filtrerProduits(products,q,garder,max=MAX_LISTE){
  let idx=indexRecherche.get(products);
  if(!idx){idx=products.map(p=>`${p.name||""} ${p.sku||""} ${(p.variants||[]).map(v=>v.ean||"").join(" ")}`.toLowerCase());indexRecherche.set(products,idx);}
  q=(q||"").trim().toLowerCase();const liste=[];let total=0;
  for(let i=0;i<products.length;i++){if(q&&!idx[i].includes(q))continue;total++;if(liste.length<max)liste.push(products[i]);}
  if(garder&&!liste.some(p=>p.id===garder)){const g=products.find(p=>p.id===garder);if(g)liste.unshift(g);}
  return{liste,reste:Math.max(0,total-max)};}
const optionsProduits=r=><>{r.liste.map(p=>(<option key={p.id} value={p.id}>{p.name} ({p.sku})</option>))}
  {r.reste>0&&<option disabled value="__reste">… {r.reste} autre(s) article(s) : affinez la recherche ou scannez</option>}</>;
const champRecherche={marginBottom:4,height:28,fontSize:10,padding:"2px 8px"};

function StockScreen(){
  const{products,setProducts,stockAlerts,stockMoves,receiveStock,receiveBatchStock,adjustStockLot,receiveStockLot,stockAging,reorderSuggestions,adjustStock,notify,findByEAN,users,addStockMove,addAudit,settings,perm,defectiveStock,loadDefectiveStock,lots,loadLots,retirerLot,receiveDefectiveStock,adjustDefectiveStock,setScanOverride,clearScanOverride,mode,thermalPrint,printReceiptOnly,currentStore,currentUser,stores,refreshProducts}=useApp();
  // Valorisation du stock au PRIX D'ACHAT (cost_price de l'import) — DASHBOARD uniquement
  // Prix d'achat : saisi HT (confirmé le 27/10/2026), utilisé tel quel.
  const coutHT=(p)=>parseFloat(p.costPrice)||0;
  const stockValuation=useMemo(()=>{let value=0,units=0,valued=0,unvalued=0;
    (products||[]).forEach(p=>{const cost=coutHT(p);(p.variants||[]).forEach(v=>{const st=parseInt(v.stock)||0;if(st<=0)return;
      // Vrac : stock en grammes, valorise au prix d'achat de la quantite de reference ; pas compte en pieces
      if(venduAuPoids(p)){if(cost>0)value+=quantiteValorisee(p,st)*cost;return;}
      units+=st;if(cost>0){value+=st*cost;valued+=st;}else unvalued+=st;});});
    return{value:Math.round(value*100)/100,units,valued,unvalued};
  },[products,settings?.pricingMode]);// eslint-disable-line react-hooks/exhaustive-deps
  const isDashboard=mode!=="cashier";
  if(!perm().canCreateProduct)return<div style={{padding:40,textAlign:"center",color:"#94a3b8",fontSize:16,fontWeight:600}}>Accès réservé aux administrateurs</div>;
  const[sel,setSel]=useState(products[0]?.id||"");const[tab,setTab]=useState("matrix");
  const epicerie=estEpicerie(settings);
  // Dates limites (epicerie) : lots encore en stock, du plus urgent au plus lointain
  const[datesTout,setDatesTout]=useState(false);
  useEffect(()=>{if(tab==="dates")loadLots();},[tab]);// eslint-disable-line react-hooks/exhaustive-deps
  const lotsAffiches=useMemo(()=>(lots||[]).map(l=>({...l,etat:etatLot(l),jours:joursRestants(l.date_limite)}))
    .filter(l=>datesTout||l.etat!=="ok"),[lots,datesTout]);
  const majLigne=(i,champ,val)=>setBatchItems(prev=>{const next=[...prev];next[i]={...next[i],[champ]:val};return next;});
  const[invVu,setInvVu]=useState({});   // inventaire : stock affiché au moment de la saisie du comptage
  // Ouverture de l'Inventaire : catalogue rechargé (stocks à jour avant de compter)
  useEffect(()=>{if(tab==="inventory")refreshProducts();},[tab]);// eslint-disable-line react-hooks/exhaustive-deps
  // Mouvements : rechargés depuis le SERVEUR à l'ouverture de l'onglet, et normalisés (les lignes
  // serveur ont d'autres noms de champs : l'onglet affichait « Invalid Date » et des colonnes vides).
  const[mvServeur,setMvServeur]=useState(null);
  useEffect(()=>{if(tab!=="moves")return;let annule=false;
    API.stock.movements({limit:200}).then(r=>{if(!annule&&Array.isArray(r))setMvServeur(r);}).catch(()=>{});
    return()=>{annule=true;};},[tab]);
  const mouvementsAffiches=useMemo(()=>(mvServeur||stockMoves||[]).map((m,i)=>({id:m.id||i,
    date:m.created_at||m.date,type:m.movement_type||m.type,productName:m.product_name||m.productName||"",
    variantColor:m.color||m.variant_color||m.variantColor||"",variantSize:m.size||m.variant_size||m.variantSize||"",
    qty:Number(m.quantity??m.qty)||0,ref:m.reference||m.ref||"",user:m.user_name||m.user||""})),[mvServeur,stockMoves]);
  // Vieillissement : date de dernière vente prise sur TOUTES les ventes (serveur), et non
  // dans les 200 derniers tickets en mémoire (tout le reste paraissait « jamais vendu »).
  const[derniereVente,setDerniereVente]=useState(null);
  useEffect(()=>{if(tab!=="aging"||derniereVente)return;
    API.sales.lastSold().then(rows=>{const m={};(rows||[]).forEach(r=>{m[r.product_id]=r.last_sold_at;});setDerniereVente(m);}).catch(()=>{});
  },[tab]);// eslint-disable-line react-hooks/exhaustive-deps
  const agingRows=useMemo(()=>{if(!derniereVente)return stockAging;
    return(products||[]).map(p=>{const totalStock=(p.variants||[]).reduce((s,v)=>s+(parseInt(v.stock)||0),0);
      const d=derniereVente[p.id];
      const daysSinceLastSale=d?Math.floor((Date.now()-new Date(d).getTime())/86400000):999;
      return{...p,totalStock,totalValue:quantiteValorisee(p,totalStock)*coutHT(p),daysSinceLastSale};})
      .filter(p=>p.totalStock>0).sort((a,b)=>b.daysSinceLastSale-a.daysSinceLastSale||b.totalValue-a.totalValue);
  },[derniereVente,products,stockAging,settings?.pricingMode]);// eslint-disable-line react-hooks/exhaustive-deps
  const[rcModal,setRcModal]=useState(false);const[rcProd,setRcProd]=useState("");const[rcVar,setRcVar]=useState("");const[rcQty,setRcQty]=useState("");const[rcSup,setRcSup]=useState("");
  // Batch reception state
  const[batchItems,setBatchItems]=useState([]);const[batchSupplier,setBatchSupplier]=useState("");const[batchSaving,setBatchSaving]=useState(false);
  const batchScanRef=useRef(null);const batchLastScan=useRef(0);
  const batchAddByEAN=useCallback((ean)=>{
    const found=findByEAN(ean);if(!found){notify("Code-barres inconnu: "+ean,"warn");return;}
    const{product:p,variant:v}=found;
    setBatchItems(prev=>{const idx=prev.findIndex(i=>i.variantId===v.id);
      if(idx>=0){const next=[...prev];next[idx]={...next[idx],qty:next[idx].qty+1};return next;}
      return[...prev,{productId:p.id,variantId:v.id,name:p.name,sku:p.sku,color:v.color,size:v.size,ean:v.ean,currentStock:v.stock,price:p.price,qty:1}];});
    // Audio feedback
    try{const ac=new(window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator();const g=ac.createGain();o.connect(g);g.connect(ac.destination);o.frequency.value=1200;g.gain.value=0.08;o.start();o.stop(ac.currentTime+0.08);}catch(e){}
  },[findByEAN,notify]);
  // EAN scan helper: resolves an EAN to productId+variantId
  const resolveEAN=useCallback((ean)=>{const found=findByEAN(ean);if(!found)return null;return{productId:found.product.id,variantId:found.variant.id,product:found.product,variant:found.variant};},[findByEAN]);
  const[adjProd,setAdjProd]=useState("");const[adjVar,setAdjVar]=useState("");const[adjQty,setAdjQty]=useState("");const[adjReason,setAdjReason]=useState("INVENTAIRE");
  const[invSearch,setInvSearch]=useState("");const[invCounts,setInvCounts]=useState({});
  const[invComptesSeuls,setInvComptesSeuls]=useState(false);
  const invLignes=useMemo(()=>{const lignes=[];let total=0;
    const garder=invComptesSeuls?(p,v)=>{const x=invCounts[`${p.id}_${v.id}`];return x!==undefined&&x!=="";}:null;
    for(const p of filtrerProduits(products,invSearch,null,Infinity).liste)for(const v of p.variants||[]){if(garder&&!garder(p,v))continue;total++;if(lignes.length<MAX_LIGNES)lignes.push({p,v});}
    return{lignes,reste:total-lignes.length};},[products,invSearch,invComptesSeuls,invCounts]);
  // ══ Inventaire en pause / reprise ══
  // Le comptage est enregistre sur le SERVEUR au fil de la saisie (envoi groupe ~1 s apres la
  // derniere frappe) : quitter l'onglet, fermer la caisse ou changer d'appareil ne le perd plus.
  // Avant, il ne vivait que dans l'ecran. Plusieurs appareils peuvent compter en meme temps.
  const[invSession,setInvSession]=useState(null);const[invEtat,setInvEtat]=useState("");// "", "envoi", "ok", "erreur"
  const invAEnvoyer=useRef({});const invMinuterie=useRef(null);
  const invEnvoyer=useCallback(async()=>{clearTimeout(invMinuterie.current);invMinuterie.current=null;
    const lot=invAEnvoyer.current;if(!Object.keys(lot).length)return true;invAEnvoyer.current={};
    setInvEtat("envoi");
    try{const s=await API.stock.saveInventorySession(lot);setInvSession(s?.id?s:null);setInvEtat("ok");return true;}
    catch(e){invAEnvoyer.current={...lot,...invAEnvoyer.current};setInvEtat("erreur");return false;}},[]);
  const invNoter=(key,val,vu)=>{const n=parseInt(val,10);
    invAEnvoyer.current[key]=val===""||!Number.isFinite(n)?null:{c:Math.max(0,n),s:vu};
    clearTimeout(invMinuterie.current);invMinuterie.current=setTimeout(invEnvoyer,1000);};
  const invRaz=()=>{setInvCounts({});setInvVu({});setInvSession(null);invAEnvoyer.current={};setInvEtat("");};
  // Ouverture de l'onglet : reprise de l'inventaire en cours ; sortie : envoi immediat du reste
  useEffect(()=>{if(tab!=="inventory")return;let annule=false;
    API.stock.inventorySession().then(s=>{if(annule||!s?.id)return;setInvSession(s);
      const c={},vu={};for(const[k,x]of Object.entries(s.counts||{})){c[k]=String(x.c);vu[k]=x.s;}
      const local=invAEnvoyer.current;// saisie pas encore envoyee : prioritaire
      for(const[k,x]of Object.entries(local)){if(x===null){delete c[k];delete vu[k];}else{c[k]=String(x.c);vu[k]=x.s;}}
      setInvCounts(c);setInvVu(vu);}).catch(()=>{});
    return()=>{annule=true;invEnvoyer();};},[tab]);// eslint-disable-line react-hooks/exhaustive-deps
  const[rechDef,setRechDef]=useState("");const[rechDefAdj,setRechDefAdj]=useState("");const[rechTr,setRechTr]=useState("");
  const[stSearchMatrix,setStSearchMatrix]=useState("");const[stSearchReceipt,setStSearchReceipt]=useState("");const[stSearchAdj,setStSearchAdj]=useState("");
  const[csvStockModal,setCsvStockModal]=useState(false);const[csvStStep,setCsvStStep]=useState(0);const[csvStData,setCsvStData]=useState([]);const[csvStHeaders,setCsvStHeaders]=useState([]);const[csvStMapping,setCsvStMapping]=useState({});const[csvStPreview,setCsvStPreview]=useState([]);
  const[csvStMode,setCsvStMode]=useState("add");// "add" = ajouter au stock, "replace" = remplacer
  const[csvStMatchField,setCsvStMatchField]=useState("ean");// champ de matching: ean, sku, name_color_size
  const ouvrirImportCsv=()=>{setCsvStockModal(true);setCsvStStep(0);setCsvStData([]);setCsvStPreview([]);setCsvStResult(null);setCsvStMode("add");setCsvStMatchField("ean");};
  const[csvStImporting,setCsvStImporting]=useState(false);const[csvStResult,setCsvStResult]=useState(null);
  const[defProd,setDefProd]=useState("");const[defVar,setDefVar]=useState("");const[defQty,setDefQty]=useState("");const[defReason,setDefReason]=useState("");
  const[defAdjProd,setDefAdjProd]=useState("");const[defAdjVar,setDefAdjVar]=useState("");const[defAdjQty,setDefAdjQty]=useState("");const[defAdjReason,setDefAdjReason]=useState("");
  const[defSearch,setDefSearch]=useState("");
  useEffect(()=>{if(tab==="defective")loadDefectiveStock();},[tab]);// eslint-disable-line react-hooks/exhaustive-deps
  // ══ Tenues: multi-scan list ══
  const[tenUser,setTenUser]=useState("");
  const[tenItems,setTenItems]=useState([]); // [{productId,variantId,name,sku,color,size,ean,qty}]
  const[tenSaving,setTenSaving]=useState(false);
  const[tenHistoryFilter,setTenHistoryFilter]=useState(""); // filter history by employee
  const tenScanRef=useRef(null);
  const tenAddByEAN=useCallback((ean)=>{
    const found=findByEAN(ean);if(!found){notify("EAN inconnu: "+ean,"warn");return;}
    const{product:p,variant:v}=found;
    setTenItems(prev=>{const idx=prev.findIndex(i=>i.variantId===v.id);
      if(idx>=0){const next=[...prev];next[idx]={...next[idx],qty:next[idx].qty+1};return next;}
      return[...prev,{productId:p.id,variantId:v.id,name:p.name,sku:p.sku,color:v.color,size:v.size,ean:v.ean||"",stock:v.stock,qty:1}];});
    try{const ac=new(window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator();const g=ac.createGain();o.connect(g);g.connect(ac.destination);o.frequency.value=1200;g.gain.value=0.08;o.start();o.stop(ac.currentTime+0.08);}catch(e){}
    notify(`${p.name} ${v.color}/${v.size} ajouté`,"info");
  },[findByEAN,notify]);
  const[trProd,setTrProd]=useState("");const[trVar,setTrVar]=useState("");const[trQty,setTrQty]=useState("1");const[trDest,setTrDest]=useState("");const[trRef,setTrRef]=useState("");
  // Destination = un magasin Tech in Cash (stock ajouté là-bas) ou « autre » (texte libre, sortie seule)
  const[trCible,setTrCible]=useState("");
  // Destinations : TOUS les magasins de l'enseigne (un gérant peut envoyer partout), pas
  // seulement ceux où il est affecté. Repli sur ses magasins hors connexion.
  const[cibles,setCibles]=useState(null);
  useEffect(()=>{let ok=true;API.stores.transferTargets().then(r=>{if(ok&&Array.isArray(r))setCibles(r);}).catch(()=>{});return()=>{ok=false;};},[]);
  const autresMagasins=(cibles||stores||[]).filter(st=>st.id&&st.id!==currentStore?.id&&st.active!==false);
  // ── Bon de transfert multi-articles (sortie de stock vers une destination) ──
  const[trLines,setTrLines]=useState([]);const[trHist,setTrHist]=useState([]);const[trPreview,setTrPreview]=useState(null);const[trBusy,setTrBusy]=useState(false);
  const trAddLine=useCallback((product,variant,qty)=>{
    const q=Math.max(1,parseInt(qty)||1);
    setTrLines(prev=>{const i=prev.findIndex(l=>l.variantId===variant.id);
      if(i>=0){const n=[...prev];n[i]={...n[i],quantity:n[i].quantity+q};return n;}
      return[...prev,{productId:product.id,variantId:variant.id,productName:product.name,sku:product.sku,color:variant.color,size:variant.size,ean:variant.ean,stock:Number(variant.stock)||0,quantity:q}];});
  },[]);
  const trScan=useCallback(async(code)=>{
    let r=resolveEAN(code);
    if(!r){try{const row=await API.products.findByEAN(code);
      if(row&&row.variant_id)r={product:{id:row.id,name:row.name,sku:row.sku},variant:{id:row.variant_id,color:row.color,size:row.size,ean:row.ean,stock:Number(row.stock||0)}};}catch(e){/* inconnu */}}
    if(!r){notify("EAN inconnu: "+code,"warn");return;}
    trAddLine(r.product,r.variant,1);notify(`${r.product.name} ${r.variant.color}/${r.variant.size} ajouté au bon`,"info");
  },[resolveEAN,trAddLine,notify]);
  const loadTrHist=useCallback(async()=>{try{setTrHist((await API.stock.transfers({limit:30}))||[]);}catch(e){setTrHist([]);}},[]);
  useEffect(()=>{if(tab==="transfers")loadTrHist();},[tab,loadTrHist]);
  const trTotal=trLines.reduce((s,l)=>s+(parseInt(l.quantity)||0),0);
  const trSubmit=async()=>{
    if(!trLines.length){notify("Ajoutez au moins un article","error");return;}
    if(!trCible&&!trDest.trim()){notify("Indiquez la destination","error");return;}
    if(!trRef.trim()){notify("Indiquez la référence / le motif","error");return;}
    const over=trLines.find(l=>l.quantity>l.stock);
    if(over){notify(`Stock insuffisant : ${over.productName} ${over.color}/${over.size} (${over.stock} dispo)`,"error");return;}
    setTrBusy(true);
    try{
      const t=await API.stock.transferOut({destination:trCible?"":trDest.trim(),targetStoreId:trCible||undefined,note:trRef.trim(),
        items:trLines.map(l=>({productId:l.productId,variantId:l.variantId,quantity:parseInt(l.quantity)}))});
      // Décrément local (pas de rechargement complet du catalogue)
      setProducts(prev=>prev.map(p=>{const ls=trLines.filter(l=>l.productId===p.id);if(!ls.length)return p;
        return{...p,variants:(p.variants||[]).map(v=>{const l=ls.find(x=>x.variantId===v.id);return l?{...v,stock:Math.max(0,(v.stock||0)-l.quantity)}:v;})};}));
      setTrPreview(t);setTrLines([]);setTrDest("");setTrCible("");setTrRef("");loadTrHist();
      notify(`Bon ${t.number} — ${t.totalQty} pièce(s) → ${t.destination}`,"success");
      try{await thermalPrint("transfer",t);}catch(e){console.warn("Impression bon de transfert:",e.message);}
    }catch(e){notify("Transfert refusé : "+e.message,"error");}
    finally{setTrBusy(false);}
  };
  const p=products.find(x=>x.id===sel);
  const sizes=[...new Set(p?.variants.map(v=>v.size)||[])].sort(sortSizes);const colors=[...new Set(p?.variants.map(v=>v.color)||[])].sort();
  return(<div style={{height:"100%",overflowY:"auto",padding:"var(--pad,16px)",background:C.bg}}>
    <div style={{display:"flex",alignItems:"center",gap:"var(--gap,10px)",marginBottom:10}}>
      <h2 style={{fontSize:20,fontWeight:800,margin:0}}>Stock</h2>
      {stockAlerts.length>0&&<Badge color={C.danger}>{stockAlerts.length} alertes</Badge>}
      <div style={{flex:1}}/>
      <Btn variant="outline" onClick={()=>setTab("reception")}><Upload size={14}/> Réception</Btn></div>
    {isDashboard&&<div data-tour="stock-valeur" style={{display:"flex",alignItems:"center",gap:16,flexWrap:"wrap",background:`${C.primary}0D`,border:`1.5px solid ${C.primary}22`,borderRadius:12,padding:"12px 16px",marginBottom:12}}>
      <div><div style={{fontSize:10,fontWeight:700,color:C.textMuted,textTransform:"uppercase",letterSpacing:"0.5px"}}>Valeur du stock (prix d'achat HT)</div>
        <div style={{fontSize:24,fontWeight:900,color:C.primary,letterSpacing:"-0.6px"}}>{stockValuation.value.toFixed(2)}€</div></div>
      <div style={{height:34,width:1,background:C.border}}/>
      <div><div style={{fontSize:10,fontWeight:700,color:C.textMuted}}>Unités en stock</div><div style={{fontSize:16,fontWeight:800}}>{stockValuation.units}</div></div>
      {stockValuation.unvalued>0&&<div style={{fontSize:10,color:C.warn||"#B45309",fontWeight:600,maxWidth:220}}>⚠ {stockValuation.unvalued} unité(s) sans prix d'achat renseigné (non valorisées). Complétez le coût à l'import.</div>}
    </div>}
    <div style={{display:"flex",gap:6,marginBottom:12}}>
      {[{id:"matrix",l:"Matrice"},{id:"reception",l:"Réception"},{id:"alerts",l:"Alertes"},{id:"moves",l:"Mouvements"},{id:"inventory",l:"Inventaire"},{id:"adjust",l:"Ajustement"},{id:"defective",l:"Défectueux"},{id:"tenues",l:"Tenues"},{id:"transfers",l:"Transferts"},{id:"aging",l:"Vieillissement"},{id:"ventes",l:"Ventes"},...(epicerie?[{id:"dates",l:"Dates limites"},{id:"coffrets",l:"Coffrets"}]:[])].map(t=>(
        <button key={t.id} data-tour={`stock-onglet-${t.id}`} onClick={()=>setTab(t.id)} style={{padding:"0 14px",minHeight:34,borderRadius:8,border:`1.5px solid ${tab===t.id?C.primary:C.border}`,
          background:tab===t.id?C.primary:"transparent",color:tab===t.id?"#fff":C.text,fontSize:12,fontWeight:600,cursor:"pointer"}}>{t.l}</button>))}</div>

    {tab==="matrix"&&<><Input data-tour="stock-matrice-recherche" value={stSearchMatrix} onChange={e=>{setStSearchMatrix(e.target.value);}} placeholder="Rechercher produit (nom, SKU, EAN)..." style={{marginBottom:6,height:32,fontSize:11,padding:"4px 10px"}}
        onKeyDown={e=>{if(e.key==="Enter"){const r=resolveEAN(stSearchMatrix.trim());if(r){setSel(r.productId);setStSearchMatrix("");notify(`${r.product.name} — ${r.variant.color}/${r.variant.size}`,"info");}}}}/>
      <select data-tour="stock-matrice-produit" value={sel} onChange={e=>setSel(e.target.value)} style={{padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:12,marginBottom:12,fontFamily:"inherit"}}>
      {optionsProduits(filtrerProduits(products,stSearchMatrix,sel))}</select>
    {p&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`,overflowX:"auto"}}>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
        <thead><tr><th style={{padding:8,textAlign:"left",borderBottom:`2px solid ${C.border}`,fontSize:10}}>Couleur\Taille</th>
          {sizes.map(s=>(<th key={s} style={{padding:8,textAlign:"center",borderBottom:`2px solid ${C.border}`,fontWeight:700}}>{s}</th>))}</tr></thead>
        <tbody>{colors.map(c=>(<tr key={c}><td style={{padding:8,fontWeight:600,borderBottom:`1px solid ${C.border}`}}>{c}</td>
          {sizes.map(s=>{const v=p.variants.find(v=>v.color===c&&v.size===s);const st=v?.stock||0;
            const bg=st===0?C.dangerLight:st<=(v?.stockAlert||5)?C.warnLight:C.primaryLight;
            return(<td key={s} style={{padding:8,textAlign:"center",borderBottom:`1px solid ${C.border}`,background:bg,fontWeight:700,
              color:st===0?C.danger:st<=(v?.stockAlert||5)?C.warn:C.primary}}>{v?st:"—"}</td>);})}</tr>))}</tbody></table>
      <div style={{marginTop:10,fontSize:11,color:C.textMuted}}>Prix: {p.price.toFixed(2)}€ — Coût: {p.costPrice?.toFixed(2)||"—"}€ — Marge: {tauxMarque(p,settings?.pricingMode||"TTC")!=null?tauxMarque(p,settings?.pricingMode||"TTC").toFixed(1)+"%":"—"} — TVA: {(p.taxRate*100).toFixed(0)}% — Collection: {p.collection||"—"}</div>
    </div>}</>}

    {tab==="reception"&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
        <h3 style={{fontSize:14,fontWeight:700,margin:0}}>Réception réassort</h3>
        <Badge color={C.primary}>{batchItems.reduce((s,i)=>s+i.qty,0)} pièces — {batchItems.length} réf</Badge>
        <div style={{flex:1}}/>
        {/* Import d'un fichier de stock (ajout ou remplacement, par EAN/SKU) : la fenetre n'etait plus
            ouverte par aucun bouton depuis le passage de la Reception au scan en continu */}
        <Btn variant="outline" data-tour="stock-import-csv" onClick={ouvrirImportCsv} style={{fontSize:10,padding:"4px 10px"}}><Upload size={11}/> Import CSV stock</Btn>
        {batchItems.length>0&&<Btn variant="outline" onClick={()=>{if(confirm("Vider la réception en cours ?"))setBatchItems([]);}} style={{fontSize:10,padding:"4px 10px",color:C.danger,borderColor:C.danger}}>Vider</Btn>}
      </div>

      {/* Scanner input — always visible, auto-focused */}
      <div style={{display:"flex",gap:8,marginBottom:12}}>
        <div style={{flex:1,position:"relative"}}>
          <Input data-tour="recep-scan" ref={batchScanRef} autoFocus placeholder="Scanner un code-barres ou saisir EAN..."
            style={{height:44,fontSize:15,fontWeight:600,paddingLeft:12,paddingRight:12,borderColor:C.primary,borderWidth:2}}
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();const v=e.target.value.trim();if(v){batchAddByEAN(v);e.target.value="";e.target.focus();}}}}/>
          <div style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50)",fontSize:9,color:C.textLight,pointerEvents:"none"}}>ENTREE pour ajouter</div>
        </div>
        <Input data-tour="recep-fournisseur" value={batchSupplier} onChange={e=>setBatchSupplier(e.target.value)} placeholder="Fournisseur"
          style={{width:160,height:44,fontSize:12}}/></div>

      {/* Batch items list */}
      {batchItems.length===0&&<div style={{textAlign:"center",padding:40,color:C.textLight}}>
        <Upload size={32} style={{marginBottom:8,opacity:0.3}}/>
        <div style={{fontSize:13,fontWeight:600}}>Scannez les codes-barres pour commencer</div>
        <div style={{fontSize:11,marginTop:4}}>Chaque scan ajoute +1. Vous pouvez aussi modifier la quantité manuellement.</div></div>}

      {batchItems.length>0&&<div style={{maxHeight:400,overflowY:"auto",marginBottom:12}}>
        <table className="rtable" style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
          <thead><tr style={{borderBottom:`2px solid ${C.border}`,position:"sticky",top:0,background:C.surface}}>
            {["Produit","Variante","EAN","Prix TTC","Stock actuel","Qté reçue",...(epicerie?["Date limite","N° de lot"]:[]),""].map(h=>(
              <th key={h} style={{padding:6,textAlign:"left",fontSize:9,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
          <tbody>{batchItems.map((item,i)=>(<tr key={item.variantId} style={{borderBottom:`1px solid ${C.border}`,background:i===batchItems.length-1?`${C.primary}08`:"transparent"}}>
            <td data-label="Produit" style={{padding:6,fontWeight:600}}>{item.name} <span style={{color:C.textMuted,fontSize:9}}>({item.sku})</span></td>
            <td data-label="Variante" style={{padding:6}}>{item.color}/{item.size}</td>
            <td data-label="EAN" style={{padding:6,fontSize:9,color:C.textMuted,fontFamily:"monospace"}}>{item.ean||"—"}</td>
            {/* Prix de vente TTC affiche a la reception (demande MCS, 03/11/2026 : verifier l'etiquette) */}
            <td data-label="Prix TTC" style={{padding:6,fontWeight:700}}>{Number(item.price)>0?`${Number(item.price).toFixed(2)} €`:"—"}</td>
            <td data-label="Stock actuel" style={{padding:6,color:C.textMuted}}>{item.currentStock}</td>
            <td data-label="Qté reçue" style={{padding:6}}>
              <div style={{display:"flex",alignItems:"center",gap:4}}>
                <button onClick={()=>setBatchItems(prev=>{const next=[...prev];if(next[i].qty>1)next[i]={...next[i],qty:next[i].qty-1};else next.splice(i,1);return next;})}
                  style={{width:24,height:24,borderRadius:6,border:`1.5px solid ${C.border}`,background:"transparent",cursor:"pointer",fontSize:14,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>-</button>
                <input type="number" min="1" value={item.qty} onChange={e=>{const val=parseInt(e.target.value);if(val>0)setBatchItems(prev=>{const next=[...prev];next[i]={...next[i],qty:val};return next;});}}
                  style={{width:50,textAlign:"center",padding:4,borderRadius:6,border:`1.5px solid ${C.primary}`,fontWeight:700,fontSize:13,color:C.primary,background:`${C.primary}08`}}/>
                <button onClick={()=>setBatchItems(prev=>{const next=[...prev];next[i]={...next[i],qty:next[i].qty+1};return next;})}
                  style={{width:24,height:24,borderRadius:6,border:`1.5px solid ${C.primary}`,background:`${C.primary}10`,cursor:"pointer",fontSize:14,fontWeight:700,color:C.primary,display:"flex",alignItems:"center",justifyContent:"center"}}>+</button>
              </div></td>
            {epicerie&&<td data-label="Date limite" style={{padding:6}}>
              <div style={{display:"flex",gap:4,alignItems:"center"}}>
                <select value={item.typeDate||"DDM"} onChange={e=>majLigne(i,"typeDate",e.target.value)} data-testid="reception-type-date"
                  title="DLC : à consommer jusqu'au (plus vendable après). DDM : de préférence avant (reste vendable)."
                  style={{padding:4,borderRadius:6,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
                  <option value="DDM">DDM</option><option value="DLC">DLC</option></select>
                <input type="date" value={item.dateLimite||""} onChange={e=>majLigne(i,"dateLimite",e.target.value)} data-testid="reception-date-limite"
                  style={{padding:4,borderRadius:6,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}/></div></td>}
            {epicerie&&<td data-label="N° de lot" style={{padding:6}}>
              <input value={item.lot||""} onChange={e=>majLigne(i,"lot",e.target.value)} placeholder="Facultatif"
                style={{width:90,padding:4,borderRadius:6,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}/></td>}
            <td style={{padding:6}}>
              <button onClick={()=>setBatchItems(prev=>prev.filter((_,j)=>j!==i))}
                style={{background:"transparent",border:"none",cursor:"pointer",color:C.danger,fontSize:14}}>✕</button></td>
          </tr>))}</tbody></table></div>}

      {/* Summary + validate */}
      {batchItems.length>0&&<div style={{display:"flex",alignItems:"center",gap:12,padding:12,borderRadius:10,background:C.primaryLight,border:`1.5px solid ${C.primary}33`}}>
        <div style={{flex:1}}>
          <div style={{fontSize:13,fontWeight:700,color:C.primary}}>{batchItems.reduce((s,i)=>s+i.qty,0)} pièces — {batchItems.length} référence{batchItems.length>1?"s":""}</div>
          <div style={{fontSize:10,color:C.textMuted}}>{batchSupplier?`Fournisseur: ${batchSupplier}`:"Aucun fournisseur renseigné"}</div></div>
        <Btn onClick={async()=>{
          setBatchSaving(true);
          try{const payload=batchItems.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.qty,
              ...(epicerie&&i.dateLimite?{dateLimite:i.dateLimite,typeDate:i.typeDate||"DDM",lot:i.lot||""}:{})}));
            const res=await receiveBatchStock(payload,batchSupplier||"Non spécifié");
            const totalQty=batchItems.reduce((s,i)=>s+i.qty,0);
            notify(`Réception validée: ${totalQty} pièces, ${batchItems.length} réf`,"success");
            setBatchItems([]);setBatchSupplier("");
            if(batchScanRef.current)batchScanRef.current.focus();
          }catch(e){}finally{setBatchSaving(false);}
        }} data-tour="recep-valider" disabled={batchSaving} style={{height:40,minWidth:160,background:C.primary,fontSize:13,fontWeight:700}}>
          {batchSaving?"Enregistrement...":"Valider la réception"}</Btn>
      </div>}
    </div>}

    {tab==="dates"&&epicerie&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:6}}>
        <h3 style={{fontSize:14,fontWeight:700,margin:0}}>Dates limites</h3>
        <div style={{flex:1}}/>
        <label data-tour="dates-tous" style={{fontSize:11,display:"flex",gap:4,alignItems:"center",cursor:"pointer"}}>
          <input type="checkbox" checked={datesTout} onChange={e=>setDatesTout(e.target.checked)}/> Tous les lots en stock</label></div>
      <div style={{fontSize:10,color:C.textMuted,marginBottom:10}}>
        DLC dépassée = interdit à la vente : retirez le lot. DDM dépassée = encore vendable. Alerte 7 jours avant une DLC, 30 jours avant une DDM.
        Le reste de chaque lot est estimé à partir du stock : le lot qui expire en premier est supposé vendu en premier.</div>
      {lotsAffiches.length===0&&<div style={{textAlign:"center",padding:30,color:C.textLight,fontSize:12}} data-testid="dates-vide">
        {datesTout?"Aucun lot en stock. Saisissez la date limite à la réception.":"Aucune date limite proche ou dépassée."}</div>}
      {lotsAffiches.map((l,idxLot)=>{const coul=l.etat==="depassee"?C.danger:l.etat==="ok"?C.textMuted:(C.warn||"#B45309");
        const p0={poidsRefG:l.poids_ref_g};
        return(<div key={l.id} data-testid="lot-date" style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",borderBottom:`1px solid ${C.border}`}}>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12,fontWeight:700}}>{l.product_name} <span style={{fontWeight:400,color:C.textMuted}}>{detailVariante(l.color,l.size)}</span></div>
            <div style={{fontSize:10,color:C.textMuted}}>Lot {l.numero||"sans n°"} — reste {affStock(p0,l.restant)} sur {affStock(p0,l.quantite)}</div></div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:12,fontWeight:800,color:coul}}>{l.type_date} {libelleDate(l.date_limite)}</div>
            <div style={{fontSize:10,fontWeight:600,color:coul}}>{l.etat==="depassee"?"DLC dépassée — ne plus vendre":l.etat==="ddm_passee"?"DDM dépassée — vendable":l.jours===0?"Aujourd'hui":`Dans ${l.jours} j`}</div></div>
          <Btn variant="outline" data-testid="retirer-lot" data-tour={idxLot===0?"dates-retirer":undefined} style={{fontSize:10,padding:"4px 10px",color:C.danger,borderColor:C.danger}}
            onClick={async()=>{if(!confirm(`Retirer du stock ${affStock(p0,l.restant)} de ${l.product_name} (lot ${l.numero||"sans n°"}) ?`))return;
              const r=await retirerLot(l,l.etat==="depassee"||l.etat==="ddm_passee"?"Périmé":"Retrait lot");
              if(r)notify(`Lot retiré : ${affStock(p0,r.retire)} sortis du stock`,"success");}}>Retirer</Btn>
        </div>);})}
    </div>}

    {tab==="alerts"&&<div style={{display:"flex",flexDirection:"column",gap:6}}>
      {stockAlerts.length===0&&<div style={{textAlign:"center",padding:30,color:C.textLight}}>Aucune alerte</div>}
      {stockAlerts.length>MAX_LIGNES&&<div style={{fontSize:11,color:C.textMuted,padding:"2px 4px"}}>{stockAlerts.length} alertes — affichage des {MAX_LIGNES} premières</div>}
      {stockAlerts.slice(0,MAX_LIGNES).map((a,i)=>(<div key={i} data-tour={i===0?"stock-alerte":undefined} style={{display:"flex",alignItems:"center",gap:10,padding:10,borderRadius:10,
        background:a.level==="rupture"?C.dangerLight:C.warnLight,border:`1.5px solid ${a.level==="rupture"?C.danger+"44":C.warn+"44"}`}}>
        <AlertTriangle size={16} color={a.level==="rupture"?C.danger:C.warn}/>
        <div style={{flex:1}}><div style={{fontSize:12,fontWeight:600}}>{a.product.name} — {a.variant.color}/{a.variant.size}</div>
          <div style={{fontSize:10,color:C.textMuted}}>Stock: {affStock(a.product,a.variant.stock)} | Seuil: {affStock(a.product,a.variant.stockAlert)}{a.product.sku?` | Réf: ${a.product.sku}`:""}{a.variant.ean?` | EAN: ${a.variant.ean}`:""}</div></div>
        <Badge color={a.level==="rupture"?C.danger:C.warn}>{a.level==="rupture"?"RUPTURE":"BAS"}</Badge></div>))}</div>}

    {tab==="moves"&&<div data-tour="stock-mouvements" style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <table className="rtable" style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
        <thead><tr style={{borderBottom:`2px solid ${C.border}`}}>
          {["Date","Type","Produit","Variante","Qté","Réf","User"].map(h=>(
            <th key={h} style={{padding:6,textAlign:"left",fontSize:9,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
        <tbody>{mouvementsAffiches.slice(0,100).map(m=>(<tr key={m.id} style={{borderBottom:`1px solid ${C.border}`}}>
          <td data-label="Date" style={{padding:6,fontSize:10}}>{new Date(m.date).toLocaleString("fr-FR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})}</td>
          <td data-label="Type" style={{padding:6}}><Badge color={m.qty>0?"#059669":C.danger}>{m.type}</Badge></td>
          <td data-label="Produit" style={{padding:6,fontWeight:600}}>{m.productName}</td>
          <td data-label="Variante" style={{padding:6,color:C.textMuted}}>{m.variantColor}/{m.variantSize}</td>
          <td data-label="Qté" style={{padding:6,fontWeight:700,color:m.qty>0?"#059669":C.danger}}>{m.qty>0?"+":""}{m.qty}</td>
          <td data-label="Réf" style={{padding:6,color:C.textMuted,fontSize:9}}>{m.ref}</td>
          <td data-label="User" style={{padding:6,color:C.textMuted}}>{m.user}</td></tr>))}</tbody></table>
      {stockMoves.length===0&&<div style={{textAlign:"center",padding:20,color:C.textLight}}>Aucun mouvement</div>}
    </div>}

    {tab==="ventes"&&<VentesClassement/>}
    {tab==="aging"&&<div data-tour="stock-vieillissement" style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <h3 style={{fontSize:14,fontWeight:700,marginBottom:10}}>Vieillissement du stock</h3>
      <table className="rtable" style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
        <thead><tr style={{borderBottom:`2px solid ${C.border}`}}>
          {["Produit","Stock","Valeur (achat HT)","Jours sans vente","Statut"].map(h=>(
            <th key={h} style={{padding:8,textAlign:"left",fontSize:9,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
        <tbody>{agingRows.slice(0,50).map(p=>(<tr key={p.id} style={{borderBottom:`1px solid ${C.border}`}}>
          <td data-label="Produit" style={{padding:8,fontWeight:600}}>{p.name} <span style={{color:C.textMuted,fontSize:10}}>({p.sku})</span></td>
          <td data-label="Stock" style={{padding:8}}>{p.totalStock}</td>
          <td data-label="Valeur" style={{padding:8,color:C.primary,fontWeight:600}}>{p.totalValue.toFixed(2)}€</td>
          <td data-label="Jours sans vente" style={{padding:8,fontWeight:700,color:p.daysSinceLastSale>30?C.danger:p.daysSinceLastSale>14?C.warn:C.primary}}>{p.daysSinceLastSale===999?"Jamais vendu":p.daysSinceLastSale+"j"}</td>
          <td data-label="Statut" style={{padding:8}}><Badge color={p.daysSinceLastSale>60?C.danger:p.daysSinceLastSale>30?C.warn:"#059669"}>{p.daysSinceLastSale>60?"Critique":p.daysSinceLastSale>30?"À surveiller":"OK"}</Badge></td>
        </tr>))}</tbody></table></div>}


    {tab==="defective"&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <h3 style={{fontSize:14,fontWeight:700,marginBottom:10}}>Stock défectueux ({defectiveStock.length} variante{defectiveStock.length>1?"s":""})</h3>
      <p style={{fontSize:11,color:C.textMuted,marginBottom:12}}>Produits signalés comme défectueux lors de réceptions ou retours.</p>

      {/* Receive defective */}
      <div style={{background:C.bg,borderRadius:10,padding:12,marginBottom:14,border:`1.5px solid ${C.border}`}}>
        <div style={{fontSize:12,fontWeight:700,marginBottom:8,color:C.danger}}>Réception défectueux</div>
        <Input data-tour="def-scan" placeholder="Scanner EAN ou saisir code-barres..." style={{marginBottom:8,height:34,fontSize:12,borderColor:C.danger}}
          onKeyDown={e=>{if(e.key==="Enter"){const r=resolveEAN(e.target.value.trim());if(r){setDefProd(r.productId);setDefVar(r.variantId);setDefQty(prev=>prev&&defProd===r.productId&&defVar===r.variantId?String(parseInt(prev)+1):"1");e.target.value="";notify(`${r.product.name} ${r.variant.color}/${r.variant.size}`,"info");}else{notify("EAN inconnu: "+e.target.value,"warn");e.target.value="";}}}}/>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>PRODUIT</label>
            <Input value={rechDef} onChange={e=>setRechDef(e.target.value)} placeholder="Rechercher (nom, SKU, EAN)..." style={champRecherche}/>
            <select value={defProd} onChange={e=>{setDefProd(e.target.value);setDefVar("");setDefQty("");}} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
              <option value="">Sélectionner…</option>{optionsProduits(filtrerProduits(products,rechDef,defProd))}</select></div>
          {defProd&&<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>VARIANTE</label>
            <select value={defVar} onChange={e=>setDefVar(e.target.value)} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
              <option value="">Sélectionner…</option>{products.find(x=>x.id===defProd)?.variants.map(v=>(<option key={v.id} value={v.id}>{v.color}/{v.size} (stock: {v.stock}, def: {v.defective||0})</option>))}</select></div>}
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>QUANTITE</label>
            <Input type="number" min="1" value={defQty} onChange={e=>setDefQty(e.target.value)} placeholder="Qte defectueuse"/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>MOTIF</label>
            <Input value={defReason} onChange={e=>setDefReason(e.target.value)} placeholder="Ex: produit abime a la reception"/></div></div>
        <Btn onClick={()=>{if(defProd&&defVar&&parseInt(defQty)>0){receiveDefectiveStock(defProd,defVar,parseInt(defQty),defReason);setDefProd("");setDefVar("");setDefQty("");setDefReason("");}}}
          disabled={!defProd||!defVar||!defQty||parseInt(defQty)<=0} data-tour="def-valider" style={{height:34,background:C.danger,fontSize:11}}>
          <AlertTriangle size={12}/> Enregistrer reception defectueux</Btn></div>

      {/* Adjust defective inventory */}
      <div style={{background:C.bg,borderRadius:10,padding:12,marginBottom:14,border:`1.5px solid ${C.border}`}}>
        <div style={{fontSize:12,fontWeight:700,marginBottom:8,color:C.warn}}>Inventaire / Ajustement defectueux</div>
        <Input data-tour="def-ajust-scan" placeholder="Scanner EAN ou saisir code-barres..." style={{marginBottom:8,height:34,fontSize:12,borderColor:C.warn}}
          onKeyDown={e=>{if(e.key==="Enter"){const r=resolveEAN(e.target.value.trim());if(r){setDefAdjProd(r.productId);setDefAdjVar(r.variantId);setDefAdjQty(String(r.variant.defective||0));e.target.value="";notify(`${r.product.name} ${r.variant.color}/${r.variant.size}`,"info");}else{notify("EAN inconnu: "+e.target.value,"warn");e.target.value="";}}}}/>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>PRODUIT</label>
            <Input value={rechDefAdj} onChange={e=>setRechDefAdj(e.target.value)} placeholder="Rechercher (nom, SKU, EAN)..." style={champRecherche}/>
            <select value={defAdjProd} onChange={e=>{setDefAdjProd(e.target.value);setDefAdjVar("");setDefAdjQty("");}} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
              <option value="">Sélectionner…</option>{optionsProduits(filtrerProduits(products,rechDefAdj,defAdjProd))}</select></div>
          {defAdjProd&&<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>VARIANTE</label>
            <select value={defAdjVar} onChange={e=>{setDefAdjVar(e.target.value);const pr=products.find(x=>x.id===defAdjProd);const v=pr?.variants.find(x=>x.id===e.target.value);if(v)setDefAdjQty(String(v.defective||0));}} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
              <option value="">Sélectionner…</option>{products.find(x=>x.id===defAdjProd)?.variants.map(v=>(<option key={v.id} value={v.id}>{v.color}/{v.size} (stock: {v.stock}, def: {v.defective||0})</option>))}</select></div>}
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>NOUVEAU QTÉ DÉFECTUEUX</label>
            <Input type="number" min="0" value={defAdjQty} onChange={e=>setDefAdjQty(e.target.value)} placeholder="Qté réelle défectueuse"/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>MOTIF</label>
            <Input value={defAdjReason} onChange={e=>setDefAdjReason(e.target.value)} placeholder="Ex: inventaire, réparation…"/></div></div>
        {defAdjProd&&defAdjVar&&defAdjQty!==""&&(()=>{const pr=products.find(x=>x.id===defAdjProd);const v=pr?.variants.find(x=>x.id===defAdjVar);
          const diff=parseInt(defAdjQty)-(v?.defective||0);
          return diff!==0?<div style={{padding:6,borderRadius:6,background:diff>0?C.dangerLight:C.primaryLight,marginBottom:8,fontSize:10,fontWeight:600,
            color:diff>0?C.danger:C.primary}}>{diff>0?`+${diff}`:diff} — Défectueux actuel: {v?.defective||0} → Nouveau: {defAdjQty}</div>:
            <div style={{padding:6,borderRadius:6,background:C.surfaceAlt,marginBottom:8,fontSize:10,color:C.textMuted}}>Aucun changement</div>;})()}
        <Btn onClick={()=>{if(defAdjProd&&defAdjVar&&defAdjQty!==""&&parseInt(defAdjQty)>=0){adjustDefectiveStock(defAdjProd,defAdjVar,parseInt(defAdjQty),defAdjReason);setDefAdjProd("");setDefAdjVar("");setDefAdjQty("");setDefAdjReason("");}}}
          disabled={!defAdjProd||!defAdjVar||defAdjQty===""} data-tour="def-ajust-valider" style={{height:34,background:C.warn,fontSize:11}}>
          <Save size={12}/> Enregistrer ajustement défectueux</Btn></div>

      {/* Defective stock list */}
      <Input data-tour="def-liste" value={defSearch} onChange={e=>setDefSearch(e.target.value)} placeholder="Rechercher dans les défectueux..." style={{marginBottom:8,height:30,fontSize:11,padding:"4px 10px"}}/>
      {defectiveStock.length===0&&<div style={{textAlign:"center",padding:20,color:C.textLight}}>Aucun stock défectueux enregistré</div>}
      {defectiveStock.length>0&&<table className="rtable" style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
        <thead><tr style={{borderBottom:`2px solid ${C.border}`}}>
          {["Produit","Variante","EAN","Stock sain","Défectueux","Coût"].map(h=>(
            <th key={h} style={{padding:6,textAlign:"left",fontSize:9,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
        <tbody>{defectiveStock.filter(d=>!defSearch||d.name.toLowerCase().includes(defSearch.toLowerCase())||d.sku?.toLowerCase().includes(defSearch.toLowerCase())||(d.ean||"").includes(defSearch)).map((d,i)=>(<tr key={i} style={{borderBottom:`1px solid ${C.border}`}}>
          <td data-label="Produit" style={{padding:6,fontWeight:600}}>{d.name} <span style={{color:C.textMuted,fontSize:9}}>({d.sku})</span></td>
          <td data-label="Variante" style={{padding:6}}>{d.color}/{d.size}</td>
          <td data-label="EAN" style={{padding:6,fontSize:9,color:C.textMuted}}>{d.ean||"—"}</td>
          <td data-label="Stock sain" style={{padding:6}}>{d.stock}</td>
          <td data-label="Défectueux" style={{padding:6,fontWeight:700,color:C.danger}}>{d.defective}</td>
          <td data-label="Coût" style={{padding:6,color:C.textMuted}}>{d.cost_price?`${(d.defective*parseFloat(d.cost_price)).toFixed(2)}€`:"—"}</td>
        </tr>))}</tbody></table>}
      {defectiveStock.length>0&&<div style={{marginTop:8,fontSize:10,color:C.textMuted,fontWeight:600}}>
        Total défectueux: {defectiveStock.reduce((s,d)=>s+d.defective,0)} unités
        {defectiveStock.some(d=>d.cost_price)&&` — Valeur: ${defectiveStock.reduce((s,d)=>s+d.defective*parseFloat(d.cost_price||0),0).toFixed(2)}€`}</div>}
    </div>}

    {tab==="adjust"&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <h3 style={{fontSize:14,fontWeight:700,marginBottom:10}}>Ajustement de stock manuel</h3>
      <p style={{fontSize:11,color:C.textMuted,marginBottom:12}}>Inventaire, casse, perte, correction d'erreur…</p>
      <Input data-tour="ajust-scan" placeholder="Scanner EAN ou saisir code-barres..." style={{marginBottom:10,height:36,fontSize:12,borderColor:C.primary,borderWidth:2}}
        onKeyDown={e=>{if(e.key==="Enter"){const r=resolveEAN(e.target.value.trim());if(r){setAdjProd(r.productId);setAdjVar(r.variantId);setAdjQty(String(r.variant.stock));setStSearchAdj("");e.target.value="";notify(`${r.product.name} ${r.variant.color}/${r.variant.size} — stock: ${r.variant.stock}`,"info");}else{notify("EAN inconnu: "+e.target.value,"warn");e.target.value="";}}}}/>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:12}}>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>PRODUIT</label>
          <Input value={stSearchAdj} onChange={e=>setStSearchAdj(e.target.value)} placeholder="Rechercher (nom, SKU, EAN)..." style={{marginBottom:4,height:28,fontSize:10,padding:"2px 8px"}}/>
          <select value={adjProd} onChange={e=>{setAdjProd(e.target.value);setAdjVar("");setAdjQty("");}} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
            <option value="">Sélectionner…</option>{optionsProduits(filtrerProduits(products,stSearchAdj,adjProd))}</select></div>
        {adjProd&&<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>VARIANTE</label>
          <select value={adjVar} onChange={e=>{setAdjVar(e.target.value);const pr=products.find(x=>x.id===adjProd);const v=pr?.variants.find(x=>x.id===e.target.value);if(v)setAdjQty(String(v.stock));}} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
            <option value="">Sélectionner…</option>{products.find(x=>x.id===adjProd)?.variants.map(v=>(<option key={v.id} value={v.id}>{detailVariante(v.color,v.size)||"—"} (stock: {affStock(products.find(x=>x.id===adjProd),v.stock)})</option>))}</select></div>}
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>NOUVEAU STOCK</label>
          <Input data-tour="ajust-nouveau-stock" type="number" value={adjQty} onChange={e=>setAdjQty(e.target.value)} placeholder="Quantité réelle"/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>MOTIF</label>
          <select data-tour="ajust-motif" value={adjReason} onChange={e=>setAdjReason(e.target.value)} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
            <option value="INVENTAIRE">Inventaire</option><option value="CASSE">Casse</option>
            <option value="PERTE">Perte</option><option value="VOL">Vol</option>
            <option value="CORRECTION">Correction d'erreur</option><option value="AUTRE">Autre</option></select></div></div>
      {adjProd&&adjVar&&adjQty&&(()=>{const pr=products.find(x=>x.id===adjProd);const v=pr?.variants.find(x=>x.id===adjVar);
        const diff=parseInt(adjQty)-v.stock;
        return diff!==0?<div style={{padding:8,borderRadius:8,background:diff>0?C.primaryLight:C.dangerLight,marginBottom:10,fontSize:11,fontWeight:600,
          color:diff>0?C.primary:C.danger}}>{diff>0?"+":""}{venduAuPoids(pr)?`${diff} g`:`${diff} unité(s)`} — Stock actuel: {affStock(pr,v.stock)} → Nouveau: {affStock(pr,parseInt(adjQty)||0)}</div>:
          <div style={{padding:8,borderRadius:8,background:C.surfaceAlt,marginBottom:10,fontSize:11,color:C.textMuted}}>Aucun changement</div>;})()}
      <Btn onClick={()=>{if(adjProd&&adjVar&&adjQty!==""){adjustStock(adjProd,adjVar,parseInt(adjQty),adjReason);setAdjProd("");setAdjVar("");setAdjQty("");}}}
        disabled={!adjProd||!adjVar||adjQty===""} data-tour="ajust-valider" style={{width:"100%",height:40,background:C.primary}}>
        <Save size={14}/> Enregistrer l'ajustement</Btn>
    </div>}

    {/* Inventory tab */}
    {tab==="inventory"&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:10,flexWrap:"wrap"}}>
        <h3 style={{fontSize:14,fontWeight:700}}>Inventaire complet</h3>
        <span data-testid="inv-etat" style={{fontSize:10,fontWeight:600,color:invEtat==="erreur"?C.danger:C.textMuted}}>
          {invEtat==="envoi"?"Enregistrement…":invEtat==="erreur"?"Non enregistré (connexion) — nouvel essai à la prochaine saisie ou à la pause":invEtat==="ok"?"Comptage enregistré":""}</span></div>
      {invSession&&<div data-testid="inv-reprise" data-tour="inv-reprise" style={{fontSize:11,padding:"8px 10px",borderRadius:8,background:C.primaryLight,border:`1px solid ${C.primary}33`,marginBottom:10}}>
        Inventaire en cours depuis le {new Date(invSession.created_at).toLocaleString("fr-FR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
        {invSession.created_by_name?` (${invSession.created_by_name})`:""} — <b>{Object.keys(invSession.counts||{}).length} article(s) compté(s)</b>
        {invSession.updated_at?`, dernière saisie le ${new Date(invSession.updated_at).toLocaleString("fr-FR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}${invSession.updated_by_name?` par ${invSession.updated_by_name}`:""}`:""}.
        Les ventes faites pendant la pause seront déduites à la validation.</div>}
      <label data-tour="inv-comptes-seuls" style={{display:"flex",alignItems:"center",gap:6,fontSize:11,marginBottom:8,cursor:"pointer"}}>
        <input type="checkbox" checked={invComptesSeuls} onChange={e=>setInvComptesSeuls(e.target.checked)}/> Afficher seulement les articles déjà comptés</label>
      <Input data-tour="inv-recherche" value={invSearch} onChange={e=>setInvSearch(e.target.value)} placeholder="Rechercher produit (nom, SKU, EAN)..." style={{marginBottom:10,height:32,fontSize:11,padding:"4px 10px"}}
        onKeyDown={e=>{if(e.key==="Enter"){const r=resolveEAN(invSearch.trim());if(r){setInvSearch(r.product.name);notify(`${r.product.name} ${r.variant.color}/${r.variant.size}`,"info");}}}}/>
      <div style={{maxHeight:400,overflowY:"auto",marginBottom:12}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
          <thead><tr style={{borderBottom:`2px solid ${C.border}`,position:"sticky",top:0,background:C.surface}}>
            {["Produit","Variante","EAN","Stock actuel","Stock compté","Écart"].map(h=>(<th key={h} style={{padding:6,textAlign:"left",fontSize:9,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
          <tbody>{invLignes.lignes.map(({p,v},idxL)=>{const key=`${p.id}_${v.id}`;const counted=invCounts[key];const diff=counted!==undefined&&counted!==""?parseInt(counted)-(invVu[key]??v.stock):null;
              return(<tr key={key} style={{borderBottom:`1px solid ${C.border}`,background:diff!==null&&diff!==0?(diff>0?C.primaryLight:C.dangerLight):"transparent"}}>
                <td style={{padding:6,fontWeight:600}}>{p.name} <span style={{color:C.textMuted,fontSize:9}}>({p.sku})</span></td>
                <td style={{padding:6}}>{v.color}/{v.size}</td>
                <td style={{padding:6,fontFamily:"monospace",fontSize:9}}>{v.ean||"—"}</td>
                <td style={{padding:6,fontWeight:700}}>{affStock(p,v.stock)}</td>
                <td style={{padding:6}}><input data-tour={idxL===0?"inv-compte":undefined} type="number" min="0" value={invCounts[key]??""}
                  onChange={e=>{const val=e.target.value;setInvCounts(prev=>({...prev,[key]:val}));
                    // stock vu au moment du comptage : à la validation, une vente faite depuis
                    // (inventaire en pause) est déduite au lieu d'être effacée
                    const vu=invVu[key]??v.stock;setInvVu(prev=>key in prev?prev:{...prev,[key]:vu});invNoter(key,val,vu);}}
                  style={{width:60,padding:"3px 6px",borderRadius:6,border:`1.5px solid ${C.border}`,fontSize:11,textAlign:"center",fontFamily:"inherit"}}/></td>
                <td style={{padding:6,fontWeight:700,color:diff===null||diff===0?C.textMuted:diff>0?"#059669":C.danger}}>
                  {diff!==null?(diff>0?`+${diff}`:diff):"—"}</td></tr>);})}</tbody></table>
        {invLignes.reste>0&&<div style={{padding:8,fontSize:11,color:C.textMuted,textAlign:"center"}}>… {invLignes.reste} autre(s) variante(s) : recherchez ou scannez un article pour le compter</div>}</div>
      <div style={{display:"flex",gap:8,marginBottom:8}}>
        <Btn variant="outline" data-testid="inv-pause" data-tour="inv-pause" onClick={async()=>{
          const ok=await invEnvoyer();
          if(!ok){notify("Comptage non enregistré : vérifiez la connexion avant de quitter","error");return;}
          if(!invSession&&!Object.values(invCounts).some(v=>v!==""&&v!==undefined)){notify("Aucun article compté","info");return;}
          notify("Inventaire en pause : reprenez-le quand vous voulez depuis l'onglet Inventaire, sur n'importe quel appareil","success");setTab("matrix");}}
          style={{flex:1,height:40}}>Mettre en pause</Btn>
        <Btn variant="outline" onClick={async()=>{
          if(!confirm("Abandonner l'inventaire en cours ? Les quantités comptées seront effacées, le stock ne sera pas modifié."))return;
          clearTimeout(invMinuterie.current);invAEnvoyer.current={};
          try{await API.stock.closeInventorySession("abandoned");invRaz();notify("Inventaire abandonné","info");}
          catch(e){notify("Abandon impossible : "+e.message,"error");}}}
          disabled={!invSession&&!Object.values(invCounts).some(v=>v!==""&&v!==undefined)} data-tour="inv-abandonner"
          style={{height:40,color:C.danger,borderColor:C.danger}}><Trash2 size={14}/> Abandonner</Btn></div>
      <Btn onClick={async()=>{
        // On ATTEND chaque ajustement et on compte les vrais succes. Chaque ligne part avec la
        // quantite comptee ET le stock vu au comptage : le serveur deduit ce qui a ete vendu ou
        // recu depuis (inventaire mis en pause puis repris).
        await invEnvoyer();
        const aFaire=[];Object.entries(invCounts).forEach(([key,val])=>{if(val===""||val===undefined)return;
          const[pid,vid]=key.split("_");const pr=products.find(x=>x.id===pid);const vr=pr?.variants.find(x=>x.id===vid);
          const vu=invVu[key]??vr?.stock;
          if(pr&&vr&&parseInt(val)!==vu)aFaire.push({key,variantId:vid,counted:parseInt(val),seenStock:vu});});
        const{ok,ko,erreurs}=await adjustStockLot(aFaire,"INVENTAIRE");
        if(ko){// lignes refusees : gardees dans l'inventaire en cours, le reste est retire
          const refuses=new Set(erreurs.map(x=>x.variantId).filter(Boolean));
          const patch={};aFaire.forEach(l=>{if(!refuses.has(l.variantId))patch[l.key]=null;});
          Object.entries(invCounts).forEach(([key,val])=>{if(!aFaire.some(l=>l.key===key)&&val!=="")patch[key]=null;});
          try{const s=await API.stock.saveInventorySession(patch);setInvSession(s?.id?s:null);
            const c={},vu={};for(const[k,x]of Object.entries(s?.counts||{})){c[k]=String(x.c);vu[k]=x.s;}setInvCounts(c);setInvVu(vu);}catch(e){}
          notify(`${ok} ajustement(s) enregistré(s), ${ko} refusé(s) — restés dans l'inventaire en cours`,"error");}
        else{try{await API.stock.closeInventorySession("done");}catch(e){}invRaz();notify(`${ok} ajustement(s) enregistré(s)`,"success");}}}
        disabled={!Object.values(invCounts).some(v=>v!==""&&v!==undefined)}
        data-tour="inv-valider" style={{width:"100%",height:40,background:C.primary}}><Save size={14}/> Valider l'inventaire</Btn>
    </div>}

    {/* Stock receipt modal */}
    <Modal open={rcModal} onClose={()=>setRcModal(false)} title="Réception de marchandise">
      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:12}}>
        <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}><Btn variant="outline" onClick={ouvrirImportCsv} style={{fontSize:10,padding:"4px 10px"}}><Upload size={11}/> Import CSV stock</Btn></div>
        <Input value={stSearchReceipt} onChange={e=>setStSearchReceipt(e.target.value)} placeholder="Rechercher produit..." style={{height:28,fontSize:10,padding:"2px 8px"}}/>
        <select value={rcProd} onChange={e=>{setRcProd(e.target.value);setRcVar("");}} style={{padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
          <option value="">Sélectionner un produit</option>{optionsProduits(filtrerProduits(products,stSearchReceipt,rcProd))}</select>
        {rcProd&&<select value={rcVar} onChange={e=>setRcVar(e.target.value)} style={{padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
          <option value="">Variante</option>{products.find(x=>x.id===rcProd)?.variants.map(v=>(<option key={v.id} value={v.id}>{detailVariante(v.color,v.size)||"—"} (stock: {affStock(products.find(x=>x.id===rcProd),v.stock)})</option>))}</select>}
        <Input type="number" value={rcQty} onChange={e=>setRcQty(e.target.value)} placeholder="Quantité reçue"/>
        <Input value={rcSup} onChange={e=>setRcSup(e.target.value)} placeholder="Fournisseur"/></div>
      <Btn onClick={()=>{if(rcProd&&rcVar&&rcQty){receiveStock(rcProd,rcVar,parseInt(rcQty),rcSup||"Non spécifié");setRcModal(false);setRcQty("");setRcSup("");}}}
        style={{width:"100%",height:40,background:C.primary}}><Upload size={14}/> Enregistrer la réception</Btn></Modal>

    {/* CSV Stock Import Modal — matching configurable + mode add/replace */}
    <Modal open={csvStockModal} onClose={()=>{setCsvStockModal(false);setCsvStStep(0);setCsvStResult(null);}} title="Import CSV stock" wide>
      {/* STEP 0: Upload + config */}
      {csvStStep===0&&<div>
        <div data-tour="stock-csv-mode" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:14}}>
          <div style={{padding:12,borderRadius:12,border:`2px solid ${csvStMode==="add"?C.primary:C.border}`,background:csvStMode==="add"?`${C.primary}08`:"transparent",cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
            onClick={()=>setCsvStMode("add")}>
            <Upload size={20} color={csvStMode==="add"?C.primary:C.textMuted} style={{marginBottom:4}}/>
            <div style={{fontSize:12,fontWeight:700,color:csvStMode==="add"?C.primary:C.text}}>Ajouter au stock</div>
            <div style={{fontSize:10,color:C.textMuted}}>Les quantites du CSV s'ajoutent au stock existant</div></div>
          <div style={{padding:12,borderRadius:12,border:`2px solid ${csvStMode==="replace"?"#D97706":C.border}`,background:csvStMode==="replace"?"#FEF3C710":"transparent",cursor:"pointer",textAlign:"center",transition:"all 0.15s"}}
            onClick={()=>setCsvStMode("replace")}>
            <RotateCcw size={20} color={csvStMode==="replace"?"#D97706":C.textMuted} style={{marginBottom:4}}/>
            <div style={{fontSize:12,fontWeight:700,color:csvStMode==="replace"?"#D97706":C.text}}>Remplacer le stock</div>
            <div style={{fontSize:10,color:C.textMuted}}>Le stock est ecrase par la quantite du CSV</div></div></div>
        <div style={{marginBottom:12}}>
          <label style={{fontSize:10,fontWeight:700,color:C.textMuted,display:"block",marginBottom:4}}>CHAMP DE CORRESPONDANCE</label>
          <select data-tour="stock-csv-correspondance" value={csvStMatchField} onChange={e=>setCsvStMatchField(e.target.value)}
            style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
            <option value="ean">Code-barres EAN</option>
            <option value="sku">Reference / SKU</option>
            <option value="name_color_size">Nom produit + Couleur + Taille</option></select>
          <div style={{fontSize:9,color:C.textLight,marginTop:3}}>Le champ utilise pour faire correspondre les lignes CSV avec les variantes existantes</div>
          {csvStMatchField==="sku"&&<div style={{fontSize:9,color:C.warn,marginTop:3}}>La reference est commune a toutes les tailles d'un produit : ajoutez les colonnes Couleur et Taille pour viser la bonne variante.</div>}</div>
        <div data-tour="stock-csv-fichier" style={{textAlign:"center",padding:14,border:`2px dashed ${C.border}`,borderRadius:12,marginBottom:8}}>
          <Upload size={28} color={C.primary} style={{marginBottom:6}}/>
          <p style={{fontSize:11,color:C.textMuted,marginBottom:8}}>CSV avec colonnes correspondant au champ choisi + quantite</p>
          <input type="file" accept=".csv,.txt,.xls,.xlsx" onChange={e=>{const file=e.target.files[0];if(!file)return;
            Papa.parse(file,{header:true,skipEmptyLines:true,complete:(r)=>{if(!r.data.length){notify("Fichier vide","error");return;}
              setCsvStHeaders(r.meta.fields||[]);setCsvStData(r.data);
              // Auto-mapping intelligent
              const map={};(r.meta.fields||[]).forEach(h=>{const hl=h.toLowerCase().trim().replace(/[^a-z0-9]/g,"");
                if(["sku","ref","reference","code","codearticle","refarticle","codeproduit"].includes(hl))map[h]="sku";
                else if(["ean","ean13","barcode","codebarre","codebarres","gtin"].includes(hl))map[h]="ean";
                else if(["quantity","quantite","qty","qte","stock","stockqty","enstock","quantiteenstock"].includes(hl))map[h]="stock";
                else if(["nom","name","produit","product","designation","libelle","article","nomproduit"].includes(hl))map[h]="name";
                else if(["couleur","color","colour","coloris"].includes(hl))map[h]="color";
                else if(["taille","size","pointure","dimension"].includes(hl))map[h]="size";
                else if(["supplier","fournisseur","source"].includes(hl))map[h]="supplier";});
              setCsvStMapping(map);setCsvStStep(1);}});}} style={{fontSize:11}}/></div></div>}

      {/* STEP 1: Column mapping */}
      {csvStStep===1&&<div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
          <div style={{fontSize:12,fontWeight:700}}>Associer les colonnes ({csvStData.length} lignes)</div>
          <div style={{display:"flex",gap:6,alignItems:"center"}}>
            <Badge color={csvStMode==="add"?C.primary:"#D97706"}>{csvStMode==="add"?"Ajout":"Remplacement"}</Badge>
            <Badge color={C.info}>{csvStMatchField==="ean"?"EAN":csvStMatchField==="sku"?"SKU":"Nom+Couleur+Taille"}</Badge></div></div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:12}}>
          {csvStHeaders.map(h=>(<div key={h} style={{display:"flex",alignItems:"center",gap:6,padding:8,borderRadius:8,background:csvStMapping[h]?`${C.primary}08`:C.surfaceAlt,
            border:`1.5px solid ${csvStMapping[h]?C.primary+"30":C.border}`}}>
            <span style={{fontSize:11,fontWeight:600,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={h}>{h}</span>
            <select value={csvStMapping[h]||""} onChange={e=>{const v=e.target.value;setCsvStMapping(p=>{const n={...p};if(!v)delete n[h];else n[h]=v;return n;});}}
              style={{padding:4,borderRadius:6,border:`1px solid ${C.border}`,fontSize:10,fontFamily:"inherit",minWidth:100}}>
              <option value="">-- ignorer --</option>
              <option value="ean">EAN / Code-barres</option>
              <option value="sku">SKU / Reference</option>
              <option value="name">Nom produit</option>
              <option value="color">Couleur</option>
              <option value="size">Taille</option>
              <option value="stock">Quantite / Stock</option>
              <option value="supplier">Fournisseur</option></select></div>))}</div>
        {/* Apercu premiere ligne */}
        {csvStData.length>0&&<div style={{padding:8,background:C.surfaceAlt,borderRadius:8,marginBottom:10,fontSize:10}}>
          <div style={{fontWeight:700,marginBottom:4,color:C.textMuted}}>Apercu 1ere ligne :</div>
          {Object.entries(csvStMapping).filter(([,v])=>v).map(([col,role])=>(<span key={col} style={{display:"inline-block",marginRight:10}}>
            <span style={{color:C.textMuted}}>{role}:</span> <span style={{fontWeight:600}}>{csvStData[0][col]||"(vide)"}</span></span>))}</div>}
        <div style={{display:"flex",gap:6}}>
          <Btn variant="outline" onClick={()=>setCsvStStep(0)} style={{flex:1}}>Retour</Btn>
          <Btn onClick={()=>{
            // Validation
            const hasStock=Object.values(csvStMapping).includes("stock");
            if(!hasStock){notify("Associez au moins une colonne 'Quantite / Stock'","error");return;}
            const matchField=csvStMatchField;
            if(matchField==="ean"&&!Object.values(csvStMapping).includes("ean")){notify("Associez une colonne EAN (mode matching EAN)","error");return;}
            if(matchField==="sku"&&!Object.values(csvStMapping).includes("sku")){notify("Associez une colonne SKU (mode matching SKU)","error");return;}
            if(matchField==="name_color_size"&&(!Object.values(csvStMapping).includes("name")||!Object.values(csvStMapping).includes("color")||!Object.values(csvStMapping).includes("size"))){
              notify("Associez les colonnes Nom, Couleur et Taille (mode matching Nom+Couleur+Taille)","error");return;}
            // Build preview
            const getF=(row,f)=>{const h=Object.entries(csvStMapping).find(([,v])=>v===f);return h?(row[h[0]]??"").toString().trim():"";};
            // Index construit UNE fois (catalogue ~50 000 variantes). En mode SKU, la reference est celle du
            // PRODUIT : Couleur/Taille departagent ses variantes (sinon ligne « a preciser »), cf. stockCsvMatch.js.
            const index=indexerVariantes(products,matchField);
            const rows=csvStData.map(row=>{
              const ean=getF(row,"ean");const sku=getF(row,"sku");const name=getF(row,"name");const color=getF(row,"color");const size=getF(row,"size");
              const stockVal=parseInt(getF(row,"stock"));const qty=isNaN(stockVal)?null:stockVal;const sup=getF(row,"supplier");
              // Matching
              const{match,ambigu}=trouverVariante(index,matchField,{ean,sku,name,color,size});
              const currentStock=match?match.variant.stock:null;
              const newStock=match&&qty!==null?(csvStMode==="add"?currentStock+qty:qty):null;
              const diff=match&&newStock!==null?newStock-currentStock:null;
              return{ean,sku,name:name||match?.product.name||"",color:color||match?.variant.color||"",size:size||match?.variant.size||"",
                qty,supplier:sup,match,ambigu,currentStock,newStock,diff,status:match?(qty!==null?"found":"no_qty"):ambigu?"ambiguous":"not_found"};});
            setCsvStPreview(rows);setCsvStStep(2);}}
            style={{flex:2,height:36,background:C.primary}}><Search size={12}/> Analyser et previsualiser</Btn></div></div>}

      {/* STEP 2: Preview + confirm */}
      {csvStStep===2&&!csvStResult&&<div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
          <div style={{fontSize:12,fontWeight:700}}>Previsualisation</div>
          <div style={{display:"flex",gap:6}}>
            <Badge color="#059669">{csvStPreview.filter(r=>r.status==="found").length} trouves</Badge>
            <Badge color={C.danger}>{csvStPreview.filter(r=>r.status==="not_found").length} non trouves</Badge>
            {csvStPreview.some(r=>r.status==="ambiguous")&&<Badge color={C.warn}>{csvStPreview.filter(r=>r.status==="ambiguous").length} a preciser (taille)</Badge>}
            {csvStPreview.some(r=>r.status==="no_qty")&&<Badge color={C.warn}>{csvStPreview.filter(r=>r.status==="no_qty").length} sans qte</Badge>}</div></div>
        {csvStMode==="replace"&&<div style={{padding:8,background:"#FEF3C7",border:"1.5px solid #D97706",borderRadius:8,marginBottom:8,fontSize:10,color:"#92400E",display:"flex",alignItems:"center",gap:6}}>
          <AlertTriangle size={14} color="#D97706"/> Le stock existant sera ecrase par les valeurs du CSV pour les lignes trouvees.</div>}
        <div style={{maxHeight:340,overflowY:"auto",marginBottom:10,border:`1px solid ${C.border}`,borderRadius:10}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:10}}>
            <thead><tr style={{borderBottom:`2px solid ${C.border}`,position:"sticky",top:0,background:C.surface}}>
              {["Ref","Produit","Variante","Stock actuel",csvStMode==="add"?"+ Ajout":"Nouveau stock","Resultat","Statut"].map(h=>(
                <th key={h} style={{padding:"6px 4px",textAlign:"left",fontSize:9,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
            <tbody>{csvStPreview.map((r,i)=>{
              const bgColor=r.status==="found"?"transparent":r.status==="no_qty"?`${C.warn}10`:C.dangerLight+"40";
              return(<tr key={i} style={{borderBottom:`1px solid ${C.border}`,background:bgColor}}>
                <td style={{padding:4,fontFamily:"monospace",fontSize:9}}>{r.ean||r.sku||"—"}</td>
                <td style={{padding:4,fontWeight:600,maxWidth:120,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={r.name}>{r.name||"—"}</td>
                <td style={{padding:4}}>{r.match?`${r.match.variant.color} / ${r.match.variant.size}`:(r.color&&r.size?`${r.color} / ${r.size}`:"—")}</td>
                <td style={{padding:4,fontFamily:"monospace",textAlign:"center"}}>{r.currentStock!==null?r.currentStock:"—"}</td>
                <td style={{padding:4,fontFamily:"monospace",textAlign:"center",fontWeight:700,color:csvStMode==="add"?C.primary:"#D97706"}}>{r.qty!==null?(csvStMode==="add"?`+${r.qty}`:r.qty):"—"}</td>
                <td style={{padding:4,fontFamily:"monospace",textAlign:"center",fontWeight:700}}>
                  {r.newStock!==null?<span style={{color:r.diff>0?"#059669":r.diff<0?C.danger:C.text}}>{r.newStock} ({r.diff>0?"+":""}{r.diff})</span>:"—"}</td>
                <td style={{padding:4}}>{r.status==="found"?<Badge color="#059669">OK</Badge>:r.status==="no_qty"?<Badge color={C.warn}>Sans qte</Badge>:r.status==="ambiguous"?<span title={`${r.ambigu} tailles/couleurs pour cette reference : associez les colonnes Couleur et Taille`}><Badge color={C.warn}>Preciser taille</Badge></span>:<Badge color={C.danger}>Non trouve</Badge>}</td>
              </tr>);})}</tbody></table></div>
        <div style={{display:"flex",gap:6}}>
          <Btn variant="outline" onClick={()=>setCsvStStep(1)} style={{flex:1}}>Retour</Btn>
          <Btn onClick={async()=>{
            const toProcess=csvStPreview.filter(r=>r.status==="found"&&r.qty!==null&&r.match);
            if(!toProcess.length){notify("Aucune ligne a traiter","warn");return;}
            setCsvStImporting(true);
            // Par lots de 200 (une requête par ligne dépassait la limite de l'API) ; compte réel des lignes acceptées
            const{ok,ko:err}=csvStMode==="add"
              ?await receiveStockLot(toProcess.map(r=>({productId:r.match.product.id,variantId:r.match.variant.id,quantity:r.qty,supplier:r.supplier||"Import CSV"})))
              :await adjustStockLot(toProcess.map(r=>({variantId:r.match.variant.id,newStock:r.qty})),"Import CSV - remplacement stock");
            setCsvStImporting(false);
            setCsvStResult({ok,err,total:toProcess.length});
            addAudit("STOCK",`Import CSV stock (${csvStMode}) — ${ok}/${toProcess.length} lignes traitees`);
          }} data-tour="stock-csv-valider" disabled={csvStImporting||!csvStPreview.some(r=>r.status==="found"&&r.qty!==null)}
            style={{flex:2,height:40,background:csvStMode==="add"?C.primary:"#D97706"}}>
            {csvStImporting?<span className="spin-loader"/>:<><Upload size={14}/> {csvStMode==="add"?"Ajouter":"Remplacer"} le stock — {csvStPreview.filter(r=>r.status==="found"&&r.qty!==null).length} ligne(s)</>}</Btn></div></div>}

      {/* STEP 2b: Result */}
      {csvStResult&&<div style={{textAlign:"center",padding:20}}>
        <CheckCircle2 size={40} color="#059669" style={{marginBottom:10}}/>
        <div style={{fontSize:16,fontWeight:800,marginBottom:6}}>Import termine</div>
        <div style={{fontSize:13,color:C.textMuted,marginBottom:14}}>
          <span style={{color:"#059669",fontWeight:700}}>{csvStResult.ok}</span> ligne(s) traitee(s) sur {csvStResult.total}
          {csvStResult.err>0&&<span style={{color:C.danger,marginLeft:8}}>{csvStResult.err} erreur(s)</span>}</div>
        <Btn onClick={()=>{setCsvStockModal(false);setCsvStStep(0);setCsvStResult(null);setCsvStPreview([]);setCsvStData([]);}}
          style={{width:"100%",height:40,background:C.primary}}>Fermer</Btn></div>}
    </Modal>

    {tab==="coffrets"&&epicerie&&<CoffretsTab products={products} notify={notify} refreshProducts={refreshProducts}/>}
    {tab==="tenues"&&<TenuesTab products={products} setProducts={setProducts} users={users} tenUser={tenUser} setTenUser={setTenUser}
      tenItems={tenItems} setTenItems={setTenItems} tenSaving={tenSaving} setTenSaving={setTenSaving}
      tenHistoryFilter={tenHistoryFilter} setTenHistoryFilter={setTenHistoryFilter}
      tenScanRef={tenScanRef} tenAddByEAN={tenAddByEAN} resolveEAN={resolveEAN}
      stockMoves={stockMoves} addStockMove={addStockMove} addAudit={addAudit} notify={notify}
      setScanOverride={setScanOverride} clearScanOverride={clearScanOverride} findByEAN={findByEAN}/>}

    {tab==="transfers"&&<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
      <h3 style={{fontSize:14,fontWeight:700,marginBottom:10}}>Bon de transfert</h3>
      <div style={{padding:10,background:C.primaryLight,borderRadius:8,marginBottom:12,fontSize:11,color:C.primaryDark,border:`1px solid ${C.primary}22`}}>
        Vers un magasin Tech in Cash : le stock est retiré d'ici et ajouté là-bas en une seule opération. Vers une autre destination (site web, dépôt…) : sortie de stock seule. Scannez ou ajoutez les articles, puis validez : un ticket récapitulatif est imprimé.</div>
      <Input data-tour="trf-scan" placeholder="Scanner EAN ou saisir code-barres puis Entrée..." style={{marginBottom:10,height:36,fontSize:12,borderColor:C.info,borderWidth:2}}
        onKeyDown={e=>{if(e.key==="Enter"){const c=e.target.value.trim();e.target.value="";if(c)trScan(c);}}}/>
      <div style={{display:"grid",gridTemplateColumns:"2fr 1.4fr 70px auto",gap:8,alignItems:"end",marginBottom:12}}>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>PRODUIT</label>
          <Input value={rechTr} onChange={e=>setRechTr(e.target.value)} placeholder="Rechercher (nom, SKU, EAN)..." style={champRecherche}/>
          <select value={trProd} onChange={e=>{setTrProd(e.target.value);setTrVar("");}} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
            <option value="">Sélectionner…</option>
            {optionsProduits(filtrerProduits(products,rechTr,trProd))}</select></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>VARIANTE</label>
          <select value={trVar} onChange={e=>setTrVar(e.target.value)} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit"}}>
            <option value="">Sélectionner…</option>
            {(products.find(p=>p.id===trProd)?.variants||[]).map(v=>(<option key={v.id} value={v.id}>{v.color} / {v.size} (stock: {v.stock})</option>))}</select></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>QTÉ</label>
          <Input type="number" value={trQty} onChange={e=>setTrQty(e.target.value)} min="1" style={{height:36}}/></div>
        <Btn variant="outline" data-tour="trf-ajouter" style={{height:36}} onClick={()=>{const prod=products.find(p=>p.id===trProd);const vari=prod?.variants.find(v=>v.id===trVar);
          if(!prod||!vari){notify("Choisissez un produit et une variante","error");return;}trAddLine(prod,vari,trQty);setTrVar("");setTrQty("1");}}>+ Ajouter</Btn></div>
      {trLines.length===0?<div style={{padding:14,textAlign:"center",color:C.textLight,fontSize:11,border:`1px dashed ${C.border}`,borderRadius:8,marginBottom:12}}>Aucun article dans le bon</div>:
      <div style={{border:`1px solid ${C.border}`,borderRadius:8,marginBottom:12,overflow:"hidden"}}>
        {trLines.map((l,i)=>(<div key={l.variantId} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 10px",borderTop:i?`1px solid ${C.border}`:"none",fontSize:12}}>
          <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{l.productName}</div>
            <div style={{fontSize:10,color:C.textMuted}}>{l.color} / {l.size} · {l.sku} · stock {l.stock}</div></div>
          <input type="number" min="1" value={l.quantity} onChange={e=>{const q=Math.max(1,parseInt(e.target.value)||1);setTrLines(prev=>prev.map(x=>x.variantId===l.variantId?{...x,quantity:q}:x));}}
            style={{width:56,padding:5,borderRadius:6,border:`1.5px solid ${l.quantity>l.stock?C.danger:C.border}`,fontSize:12,textAlign:"center",fontFamily:"inherit"}}/>
          <button onClick={()=>setTrLines(prev=>prev.filter(x=>x.variantId!==l.variantId))} style={{border:"none",background:"none",cursor:"pointer",color:C.danger,padding:4}}><Trash2 size={14}/></button></div>))}
        <div style={{display:"flex",justifyContent:"space-between",padding:"8px 10px",background:C.surfaceAlt,fontWeight:700,fontSize:12}}><span>Total</span><span>{trTotal} pièce{trTotal>1?"s":""}</span></div></div>}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:12}}>
        <div data-tour="trf-destination"><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>DESTINATION *</label>
          {autresMagasins.length>0&&<select value={trCible} onChange={e=>setTrCible(e.target.value)} style={{width:"100%",padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:11,fontFamily:"inherit",marginBottom:6}}>
            <option value="">Autre destination (site web, dépôt…) — sortie seule</option>
            {autresMagasins.map(st=>(<option key={st.id} value={st.id}>Magasin {st.name} — stock ajouté à l'arrivée</option>))}</select>}
          {!trCible&&<Input value={trDest} onChange={e=>setTrDest(e.target.value)} placeholder="Site web, Dépôt, autre enseigne…" style={{height:36}}/>}
          {trCible&&<div style={{fontSize:10,color:"#059669",fontWeight:600}}>Les pièces seront retirées d'ici ET ajoutées au stock du magasin destinataire.</div>}</div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>RÉFÉRENCE / MOTIF *</label>
          <Input data-tour="trf-reference" value={trRef} onChange={e=>setTrRef(e.target.value)} placeholder="N° bon, motif du transfert…" style={{height:36}}/></div></div>
      <Btn onClick={trSubmit} data-tour="trf-valider" disabled={trBusy} style={{width:"100%",height:44,background:C.info}}><Printer size={15}/> {trBusy?"Transfert en cours…":`Valider le transfert et imprimer (${trTotal} pièce${trTotal>1?"s":""})`}</Btn>
      <div data-tour="trf-historique" style={{marginTop:18,fontSize:12,fontWeight:700,marginBottom:8}}>Historique des bons de transfert</div>
      {trHist.length===0&&<div style={{color:C.textLight,fontSize:11}}>Aucun bon de transfert</div>}
      {trHist.map(t=>(<div key={t.number} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 4px",borderBottom:`1px solid ${C.border}`,fontSize:11}}>
        <span style={{color:C.primary,fontWeight:700,whiteSpace:"nowrap"}}>{t.number}</span>
        <span style={{color:C.textMuted,fontSize:10,whiteSpace:"nowrap"}}>{new Date(t.date).toLocaleDateString("fr-FR")}</span>
        <span style={{flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>→ <b>{t.destination}</b> · {t.note}</span>
        <span style={{fontWeight:700,color:C.info,whiteSpace:"nowrap"}}>{t.totalQty} pce</span>
        <Btn variant="outline" style={{height:26,fontSize:10,padding:"0 8px"}} onClick={()=>setTrPreview(t)}><Printer size={11}/> Voir</Btn></div>))}</div>}

    {/* ══ Justificatif imprimable ══ */}
    <Modal open={!!trPreview} onClose={()=>setTrPreview(null)} title={`Bon de transfert ${trPreview?.number||""}`}>
      {trPreview&&<>
        <div data-print-receipt style={{fontFamily:"'Courier New',monospace",fontSize:12,fontWeight:500,background:"#FAFAF8",borderRadius:10,padding:16,border:`1px solid ${C.border}`,maxWidth:340,margin:"0 auto"}}>
          <div style={{textAlign:"center",fontWeight:800,fontSize:14}}>{settings?.name||CO.name||"Ma Boutique"}</div>
          <div style={{borderTop:"1px dashed #999",margin:"6px 0"}}/>
          <div style={{textAlign:"center",fontWeight:800,fontSize:14}}>BON DE TRANSFERT</div>
          <div style={{borderTop:"1px dashed #999",margin:"6px 0"}}/>
          {[["N°",trPreview.number],["Date",new Date(trPreview.date).toLocaleString("fr-FR")],["Opérateur",trPreview.userName||"—"],["Origine",trPreview.storeName||currentStore?.name||settings?.name||"—"]].map(([k,v])=>(
            <div key={k} style={{display:"flex",justifyContent:"space-between",gap:8}}><span>{k}</span><span style={{textAlign:"right"}}>{v}</span></div>))}
          <div style={{display:"flex",justifyContent:"space-between",gap:8,fontWeight:800}}><span>Destination</span><span style={{textAlign:"right"}}>{trPreview.destination}</span></div>
          <div>Réf/Motif : {trPreview.note||"—"}</div>
          <div style={{borderTop:"1px dashed #999",margin:"6px 0"}}/>
          {(trPreview.items||[]).map((it,i)=>(<div key={i} style={{marginBottom:4}}>
            <div style={{fontWeight:700}}>{it.productName}</div>
            <div style={{display:"flex",justifyContent:"space-between"}}><span>{it.color}/{it.size}{it.sku?` | Réf: ${it.sku}`:""}</span><span style={{fontWeight:800}}>x{it.quantity}</span></div>
            {it.ean&&<div style={{fontSize:10,color:"#666"}}>EAN: {it.ean}</div>}</div>))}
          <div style={{borderTop:"1px dashed #999",margin:"6px 0"}}/>
          <div style={{display:"flex",justifyContent:"space-between",fontWeight:800,fontSize:14}}><span>TOTAL PIÈCES</span><span>{trPreview.totalQty}</span></div>
          <div style={{borderTop:"1px dashed #999",margin:"6px 0"}}/>
          <div style={{marginTop:10}}>Signature origine :</div><div style={{borderBottom:"1px solid #000",margin:"20px 0 6px"}}/>
          <div style={{marginTop:10}}>Signature destination :</div><div style={{borderBottom:"1px solid #000",margin:"20px 0 6px"}}/>
          <div style={{textAlign:"center",fontSize:10,color:"#666",marginTop:6}}>Mouvement de stock — hors CA</div>
        </div>
        <div style={{display:"flex",gap:8,marginTop:12}}>
          <Btn onClick={async()=>{try{await thermalPrint("transfer",trPreview);}catch(e){notify("Impression : "+e.message,"error");}}} style={{flex:1,gap:6}}><Printer size={14}/> Imprimante caisse</Btn>
          <Btn variant="outline" onClick={()=>printReceiptOnly()} style={{flex:1,gap:6}}><Printer size={14}/> Navigateur</Btn>
        </div></>}
    </Modal>

  </div>);
}

/* ══════════ TENUES TAB ══════════ */
/* ══════════ COFFRETS (épicerie) : composition + montage à l'avance ══════════ */
// Un coffret est un produit normal de la catégorie « Coffrets ». On décrit ce qu'il contient, puis
// « Monter » retire les articles du stock et ajoute les coffrets ; en caisse il se vend comme un autre.
function CoffretsTab({products,notify,refreshProducts}){
  const[compos,setCompos]=useState(null);const[sel,setSel]=useState("");const[lignes,setLignes]=useState([]);
  const[modifie,setModifie]=useState(false);const[busy,setBusy]=useState(false);
  const[q,setQ]=useState("");const[ajP,setAjP]=useState("");const[ajV,setAjV]=useState("");const[ajQ,setAjQ]=useState("");
  const[varCoffret,setVarCoffret]=useState("");const[nombre,setNombre]=useState("1");
  const charger=useCallback(async()=>{try{setCompos(await API.stock.coffrets()||[]);}catch(e){notify("Coffrets : "+e.message,"error");setCompos([]);}},[notify]);
  useEffect(()=>{charger();},[charger]);
  const composes=useMemo(()=>new Set((compos||[]).map(c=>c.product_id)),[compos]);
  const coffrets=useMemo(()=>products.filter(p=>!venduAuPoids(p)&&(p.category==="Coffrets"||composes.has(p.id)))
    .sort((a,b)=>a.name.localeCompare(b.name)),[products,composes]);
  const coffret=products.find(p=>p.id===sel);
  const stockDe=useCallback((variantId)=>{for(const p of products){const v=p.variants?.find(x=>x.id===variantId);if(v)return v.stock||0;}return 0;},[products]);
  const trouve=useCallback((variantId)=>{for(const p of products){const v=p.variants?.find(x=>x.id===variantId);if(v)return{p,v};}return null;},[products]);
  useEffect(()=>{if(!sel)return;setLignes((compos||[]).filter(c=>c.product_id===sel).map(c=>({variant_id:c.variant_id,quantite:c.quantite})));
    setModifie(false);setVarCoffret(products.find(p=>p.id===sel)?.variants?.[0]?.id||"");},[sel,compos]);// eslint-disable-line react-hooks/exhaustive-deps
  const possibles=coffretsPossibles(lignes,stockDe);
  const unite=(p)=>venduAuPoids(p)?"g":"pièce(s)";
  const ajouter=()=>{const n=parseInt(ajQ,10);if(!ajV||!(n>0))return;
    if(products.find(p=>p.id===sel)?.variants?.some(v=>v.id===ajV)){notify("Un coffret ne peut pas se contenir lui-même","warn");return;}
    setLignes(prev=>{const i=prev.findIndex(l=>l.variant_id===ajV);if(i>=0){const n2=[...prev];n2[i]={...n2[i],quantite:n2[i].quantite+n};return n2;}return[...prev,{variant_id:ajV,quantite:n}];});
    setModifie(true);setAjV("");setAjQ("");};
  const enregistrer=async()=>{setBusy(true);
    try{await API.stock.definirCoffret(sel,lignes.map(l=>({variantId:l.variant_id,quantite:l.quantite})));await charger();notify("Composition enregistrée","success");}
    catch(e){notify("Composition refusée : "+e.message,"error");}finally{setBusy(false);}};
  const monter=async(signe)=>{const n=parseInt(nombre,10);if(!(n>0)||!varCoffret)return;
    if(signe<0&&!confirm(`Défaire ${n} coffret(s) ? Les articles reviennent en stock.`))return;
    setBusy(true);
    try{await API.stock.monterCoffrets(varCoffret,signe*n);await refreshProducts();
      notify(signe>0?`${n} coffret(s) monté(s) : articles retirés du stock`:`${n} coffret(s) défait(s) : articles remis en stock`,"success");}
    catch(e){notify(e.message,"error");}finally{setBusy(false);}};
  const sty={padding:8,borderRadius:8,border:`1.5px solid ${C.border}`,fontSize:12,fontFamily:"inherit"};
  return(<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
    <h3 style={{fontSize:14,fontWeight:700,margin:"0 0 4px"}}>Coffrets</h3>
    <div style={{fontSize:10,color:C.textMuted,marginBottom:10}}>Créez d'abord le coffret comme un produit de la catégorie « Coffrets ». Indiquez ici ce qu'il contient,
      puis « Monter » retire les articles du stock et ajoute les coffrets. En caisse, le coffret se vend comme un produit normal.</div>
    {compos===null?<div style={{fontSize:12,color:C.textLight}}>Chargement…</div>:<>
    <select value={sel} onChange={e=>setSel(e.target.value)} data-testid="coffret-choix" data-tour="coffret-choix" style={{...sty,width:"100%",marginBottom:12}}>
      <option value="">{coffrets.length?"Choisir un coffret":"Aucun produit dans la catégorie Coffrets"}</option>
      {coffrets.map(p=>(<option key={p.id} value={p.id}>{p.name} ({p.sku}){composes.has(p.id)?"":" — sans composition"}</option>))}</select>
    {coffret&&<>
      <div style={{fontSize:12,fontWeight:700,marginBottom:6}}>Contenu d'un coffret</div>
      {lignes.length===0&&<div style={{fontSize:11,color:C.textLight,marginBottom:8}}>Aucun article : ajoutez-les ci-dessous.</div>}
      {lignes.map((l,i)=>{const t=trouve(l.variant_id);return(<div key={l.variant_id} data-testid="coffret-ligne" style={{display:"flex",alignItems:"center",gap:8,padding:"6px 0",borderBottom:`1px solid ${C.border}`}}>
        <div style={{flex:1,fontSize:12}}><b>{t?.p.name||"Article supprimé"}</b> <span style={{color:C.textMuted}}>{t?detailVariante(t.v.color,t.v.size):""}</span>
          <div style={{fontSize:10,color:C.textMuted}}>Stock : {t?affStock(t.p,t.v.stock||0):"—"}</div></div>
        <input type="number" min="1" value={l.quantite} onChange={e=>{const n=parseInt(e.target.value,10);if(n>0){setLignes(prev=>{const x=[...prev];x[i]={...x[i],quantite:n};return x;});setModifie(true);}}}
          style={{width:70,padding:4,borderRadius:6,border:`1.5px solid ${C.border}`,textAlign:"center"}}/>
        <span style={{fontSize:10,color:C.textMuted,width:50}}>{t?unite(t.p):""}</span>
        <button onClick={()=>{setLignes(prev=>prev.filter((_,j)=>j!==i));setModifie(true);}} style={{background:"transparent",border:"none",cursor:"pointer",color:C.danger,fontSize:14}}>✕</button></div>);})}
      <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",margin:"10px 0"}}>
        <Input value={q} onChange={e=>setQ(e.target.value)} placeholder="Rechercher un article…" style={{width:160,height:34,fontSize:11}}/>
        <select value={ajP} onChange={e=>{setAjP(e.target.value);setAjV(products.find(p=>p.id===e.target.value)?.variants?.[0]?.id||"");}} style={{...sty,flex:1,minWidth:160}}>
          <option value="">Article</option>{optionsProduits(filtrerProduits(products.filter(p=>p.id!==sel),q,ajP))}</select>
        {ajP&&(products.find(p=>p.id===ajP)?.variants?.length||0)>1&&<select value={ajV} onChange={e=>setAjV(e.target.value)} style={sty}>
          {products.find(p=>p.id===ajP).variants.map(v=>(<option key={v.id} value={v.id}>{detailVariante(v.color,v.size)||"—"}</option>))}</select>}
        <Input type="number" value={ajQ} onChange={e=>setAjQ(e.target.value)} placeholder={ajP&&venduAuPoids(products.find(p=>p.id===ajP))?"Grammes":"Quantité"} style={{width:90,height:34,fontSize:11}}/>
        <Btn variant="outline" data-tour="coffret-ajouter" onClick={ajouter} disabled={!ajV||!(parseInt(ajQ,10)>0)} style={{fontSize:11}}>Ajouter</Btn></div>
      <Btn onClick={enregistrer} disabled={busy||!modifie} data-testid="coffret-enregistrer" data-tour="coffret-enregistrer" style={{width:"100%",height:38,background:C.primary,marginBottom:14}}>
        <Save size={14}/> Enregistrer la composition</Btn>
      <div style={{padding:12,borderRadius:10,background:C.primaryLight,border:`1.5px solid ${C.primary}33`}}>
        <div style={{fontSize:12,fontWeight:700,color:C.primary,marginBottom:6}}>
          Coffrets en stock : {(coffret.variants||[]).reduce((s,v)=>s+(v.stock||0),0)} — possibles avec le stock actuel : <span data-testid="coffrets-possibles">{possibles}</span></div>
        {modifie&&<div style={{fontSize:10,color:C.warn||"#B45309",marginBottom:6}}>Enregistrez la composition avant de monter.</div>}
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          {(coffret.variants||[]).length>1&&<select value={varCoffret} onChange={e=>setVarCoffret(e.target.value)} style={sty}>
            {coffret.variants.map(v=>(<option key={v.id} value={v.id}>{detailVariante(v.color,v.size)||"—"}</option>))}</select>}
          <Input type="number" value={nombre} onChange={e=>setNombre(e.target.value)} style={{width:80,height:36}}/>
          <Btn onClick={()=>monter(1)} disabled={busy||modifie||!composes.has(sel)||!(parseInt(nombre,10)>0)} data-testid="coffret-monter" data-tour="coffret-monter" style={{background:C.primary}}>Monter</Btn>
          <Btn variant="outline" onClick={()=>monter(-1)} disabled={busy||modifie||!composes.has(sel)||!(parseInt(nombre,10)>0)}>Défaire</Btn></div></div>
    </>}</>}
  </div>);
}

function TenuesTab({products,setProducts,users,tenUser,setTenUser,tenItems,setTenItems,tenSaving,setTenSaving,
  tenHistoryFilter,setTenHistoryFilter,tenScanRef,tenAddByEAN,resolveEAN,
  stockMoves,addStockMove,addAudit,notify,setScanOverride,clearScanOverride,findByEAN}){

  const{addTenue,tenues,reloadTenues,thermalPrint,printerConnected,settings:appSettings}=useApp();
  const[manualSearch,setManualSearch]=useState("");
  const[ticketModal,setTicketModal]=useState(null);   // tenue affichée en justificatif
  const[histSearch,setHistSearch]=useState("");

  // Charger l'historique des tenues depuis le backend à l'ouverture de l'onglet
  useEffect(()=>{reloadTenues();},[reloadTenues]);

  // Register scan override when this tab is active
  useEffect(()=>{
    setScanOverride((code)=>{
      // Si le code-barres correspond à un bon de tenue existant → ouvrir le justificatif
      const found=(tenues||[]).find(t=>t.barcode===code);
      if(found){setTicketModal(found);notify(`Bon tenue ${found.num} — ${found.employee}`,"info");return;}
      if(!tenUser){notify("Sélectionnez d'abord un employé avant de scanner","warn");return;}
      tenAddByEAN(code);
    });
    return()=>clearScanOverride();
  },[setScanOverride,clearScanOverride,tenAddByEAN,tenUser,notify,tenues]);

  // Focus scan input on mount
  useEffect(()=>{if(tenScanRef.current)tenScanRef.current.focus();},[]);

  // Manual search results
  const searchResults=useMemo(()=>{if(!manualSearch||manualSearch.length<2)return[];const q=manualSearch.toLowerCase();
    return products.filter(p=>p.name.toLowerCase().includes(q)||p.sku.toLowerCase().includes(q)||(p.variants||[]).some(v=>(v.ean||"").includes(q)||(v.color||"").toLowerCase().includes(q))).slice(0,8);
  },[products,manualSearch]);

  const addManualItem=(prod,vari)=>{
    setTenItems(prev=>{const idx=prev.findIndex(i=>i.variantId===vari.id);
      if(idx>=0){const next=[...prev];next[idx]={...next[idx],qty:next[idx].qty+1};return next;}
      return[...prev,{productId:prod.id,variantId:vari.id,name:prod.name,sku:prod.sku,color:vari.color,colorCode:vari.colorCode||"",size:vari.size,ean:vari.ean||"",stock:vari.stock,qty:1}];});
    notify(`${prod.name} ${vari.color}/${vari.size} ajouté`,"info");
    setManualSearch("");
  };

  const filteredTenues=(tenues||[]).filter(t=>{if(!histSearch.trim())return true;const q=histSearch.toLowerCase();
    return (t.employee||"").toLowerCase().includes(q)||(t.num||"").toLowerCase().includes(q)||(t.barcode||"").includes(histSearch.trim());});

  const validateAll=async()=>{
    if(!tenUser){notify("Sélectionnez un employé","error");return;}
    if(tenItems.length===0){notify("Ajoutez au moins un article","error");return;}
    setTenSaving(true);
    try{
      const items=tenItems.map(item=>{const prod=products.find(p=>p.id===item.productId);
        return{productId:item.productId,variantId:item.variantId,productName:item.name||prod?.name||"",
          variantColor:item.color||"",variantSize:item.size||"",ean:item.ean||"",sku:item.sku||prod?.sku||"",
          quantity:item.qty,unitCost:parseFloat(prod?.costPrice)||0};});
      const saved=await addTenue(tenUser,items,"");
      // Décrément stock local immédiat (déjà fait côté backend)
      setProducts(prev=>prev.map(p=>{const its=tenItems.filter(i=>i.productId===p.id);if(!its.length)return p;
        return{...p,variants:p.variants.map(v=>{const mi=its.find(i=>i.variantId===v.id);return mi?{...v,stock:Math.max(0,v.stock-mi.qty)}:v;})};}));
      addAudit("TENUE",`Bon ${saved.num} — ${tenUser} — ${tenItems.reduce((s,i)=>s+i.qty,0)} pièce(s)`);
      notify(`Bon tenue ${saved.num} créé pour ${tenUser}`,"success");
      // Articles pris alors que la caisse les croyait à 0 : le bon est créé quand même
      // (le vêtement est bien sorti), mais le stock est à recompter.
      const manquants=saved.stockInsuffisant||[];
      if(manquants.length)notify(`Stock insuffisant sur ${manquants.length} article(s) — à recompter : `
        +manquants.slice(0,3).map(m=>`${m.productName} ${m.variantColor}/${m.variantSize}`).join(", ")
        +(manquants.length>3?"…":""),"warn");
      setTicketModal(saved);     // ouvrir le justificatif imprimable
      setTenItems([]);
      try{const prods=await API.products.list();setProducts(norm.products(prods));}catch(e){}
    }catch(e){notify("Erreur création bon tenue: "+e.message,"error");}
    finally{setTenSaving(false);}
  };

  return(<div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
    <h3 style={{fontSize:14,fontWeight:700,marginBottom:10}}>Sortie stock — Tenue employé</h3>
    <div style={{padding:10,background:C.warnLight,borderRadius:8,marginBottom:12,fontSize:11,color:"#92400E",border:`1px solid ${C.warn}33`}}>
      1. Sélectionnez un employé — 2. Scannez ou recherchez les articles — 3. Validez la liste</div>

    {/* Employé selector */}
    <div style={{marginBottom:12}}>
      <label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3,textTransform:"uppercase",letterSpacing:"0.5px"}}>EMPLOYÉ</label>
      <select data-tour="tenue-employe" value={tenUser} onChange={e=>setTenUser(e.target.value)} style={{width:"100%",padding:10,borderRadius:8,border:`1.5px solid ${tenUser?C.accent:C.danger}`,fontSize:12,fontWeight:600,fontFamily:"inherit",background:tenUser?C.accentLight+"40":"transparent"}}>
        <option value="">Sélectionner un employé…</option>
        {(users||[]).map(u=>(<option key={u.id} value={u.name}>{u.name}</option>))}</select>
    </div>

    {/* EAN scan input */}
    <Input data-tour="tenue-scan" ref={tenScanRef} placeholder={tenUser?"Scanner EAN ou saisir code-barres...":"Sélectionnez d'abord un employé"} disabled={!tenUser}
      style={{marginBottom:8,height:40,fontSize:13,borderColor:tenUser?C.accent:C.border,borderWidth:2,fontWeight:600}}
      onKeyDown={e=>{if(e.key==="Enter"&&e.target.value.trim()){tenAddByEAN(e.target.value.trim());e.target.value="";}}}/>

    {/* Manual search — no barcode */}
    <div style={{marginBottom:12}}>
      <Input data-tour="tenue-recherche" value={manualSearch} onChange={e=>setManualSearch(e.target.value)} disabled={!tenUser}
        placeholder={tenUser?"Rechercher par nom, réf, couleur...":""}
        style={{height:36,fontSize:12,borderColor:C.border}}/>
      {searchResults.length>0&&<div style={{border:`1.5px solid ${C.border}`,borderRadius:10,marginTop:4,maxHeight:220,overflowY:"auto",background:C.surface}}>
        {searchResults.map(p=>(
          <div key={p.id}>
            <div style={{padding:"6px 10px",background:C.surfaceAlt,fontSize:11,fontWeight:700,display:"flex",gap:6,alignItems:"center",borderBottom:`1px solid ${C.border}`}}>
              <span>{p.name}</span>
              <span style={{fontSize:9,fontFamily:"monospace",color:C.textMuted}}>Réf: {p.sku}</span>
            </div>
            <div style={{display:"flex",flexWrap:"wrap",gap:4,padding:"6px 10px"}}>
              {(p.variants||[]).map(v=>(
                <button key={v.id} onClick={()=>addManualItem(p,v)}
                  style={{padding:"4px 8px",borderRadius:6,border:`1px solid ${C.border}`,background:"transparent",cursor:"pointer",
                    fontSize:10,fontWeight:600,display:"flex",alignItems:"center",gap:4,transition:"all 0.12s"}}
                  onMouseEnter={e=>{e.currentTarget.style.borderColor=C.accent;e.currentTarget.style.background=C.accentLight+"40";}}
                  onMouseLeave={e=>{e.currentTarget.style.borderColor=C.border;e.currentTarget.style.background="transparent";}}>
                  <span style={{color:C.accent}}>{v.color}</span>
                  {v.colorCode&&<span style={{fontSize:8,fontFamily:"monospace",color:C.textMuted}}>{v.colorCode}</span>}
                  <span style={{color:C.info,fontWeight:700}}>{v.size}</span>
                  <span style={{fontSize:8,color:v.stock>0?C.textMuted:C.danger}}>{v.stock>0?`stk:${v.stock}`:"Rupture"}</span>
                </button>))}
            </div>
          </div>))}
      </div>}
    </div>

    {/* Items list */}
    {tenItems.length>0&&<div style={{marginBottom:12,border:`1.5px solid ${C.accent}33`,borderRadius:10,overflow:"hidden"}}>
      <div style={{background:C.accentLight+"30",padding:"6px 10px",display:"flex",justifyContent:"space-between",alignItems:"center",borderBottom:`1px solid ${C.accent}22`}}>
        <span style={{fontSize:11,fontWeight:700,color:C.accent}}>{tenItems.length} article(s) — {tenItems.reduce((s,i)=>s+i.qty,0)} pièce(s)</span>
        <button onClick={()=>setTenItems([])} style={{background:"none",border:"none",cursor:"pointer",color:C.danger,fontSize:10,fontWeight:600,display:"flex",alignItems:"center",gap:3}}>
          <Trash2 size={11}/> Vider</button></div>
      <div style={{maxHeight:200,overflowY:"auto"}}>
        {tenItems.map((item,i)=>(<div key={item.variantId} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 10px",borderBottom:`1px solid ${C.border}`,fontSize:11}}>
          <div style={{flex:1}}>
            <span style={{fontWeight:600}}>{item.name}</span>
            <span style={{color:C.textMuted,marginLeft:6}}>{item.color}/{item.size}</span>
            {item.sku&&<span style={{color:C.textMuted,marginLeft:4,fontSize:9}}>({item.sku})</span>}
          </div>
          <div style={{display:"flex",alignItems:"center",gap:4}}>
            <button onClick={()=>setTenItems(prev=>prev.map((x,j)=>j===i?{...x,qty:Math.max(1,x.qty-1)}:x))}
              style={{width:22,height:22,borderRadius:6,border:`1px solid ${C.border}`,background:"transparent",cursor:"pointer",fontSize:12,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>−</button>
            <span style={{fontWeight:700,minWidth:20,textAlign:"center"}}>{item.qty}</span>
            <button onClick={()=>setTenItems(prev=>prev.map((x,j)=>j===i?{...x,qty:x.qty+1}:x))}
              style={{width:22,height:22,borderRadius:6,border:`1px solid ${C.border}`,background:"transparent",cursor:"pointer",fontSize:12,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>+</button>
          </div>
          <span style={{fontSize:9,color:C.textMuted}}>stk:{item.stock}</span>
          <button onClick={()=>setTenItems(prev=>prev.filter((_,j)=>j!==i))}
            style={{background:"none",border:"none",cursor:"pointer",color:C.danger,padding:2}}><Trash2 size={12}/></button>
        </div>))}
      </div>
    </div>}

    {tenItems.length===0&&tenUser&&<div style={{padding:20,textAlign:"center",color:C.textMuted,fontSize:12,border:`1.5px dashed ${C.border}`,borderRadius:10,marginBottom:12}}>
      Scannez ou recherchez les articles pour les ajouter à la liste</div>}

    <Btn onClick={validateAll} data-tour="tenue-valider" disabled={tenSaving||!tenUser||tenItems.length===0}
      style={{width:"100%",height:44,background:C.accent,opacity:(!tenUser||tenItems.length===0)?0.5:1}}>
      {tenSaving?"Enregistrement...":tenItems.length>0?`Valider ${tenItems.reduce((s,i)=>s+i.qty,0)} pièce(s) pour ${tenUser||"…"}`:"Sortir en tenue employé"}</Btn>

    {/* ══ Bons de tenue (backend) — recherche + scan ══ */}
    <div style={{marginTop:20,borderTop:`1.5px solid ${C.border}`,paddingTop:14}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10,flexWrap:"wrap"}}>
        <h4 style={{fontSize:13,fontWeight:700,margin:0}}>Bons de tenue</h4>
        <span style={{fontSize:10,color:C.textMuted}}>({filteredTenues.length})</span>
        <div style={{flex:1,minWidth:160}}>
          <Input data-tour="tenue-historique" value={histSearch} onChange={e=>setHistSearch(e.target.value)}
            placeholder="Rechercher (employé, n°) ou scanner le code-barres…" style={{height:34,fontSize:11}}/>
        </div>
      </div>
      {filteredTenues.length===0&&<div style={{color:C.textLight,fontSize:11,textAlign:"center",padding:10}}>Aucun bon de tenue{histSearch?` pour "${histSearch}"`:""}</div>}
      <div style={{maxHeight:320,overflowY:"auto",display:"flex",flexDirection:"column",gap:4}}>
        {filteredTenues.slice(0,80).map(t=>(
          <button key={t.id||t.num} onClick={()=>setTicketModal(t)}
            style={{display:"flex",alignItems:"center",gap:8,padding:"8px 10px",borderRadius:8,border:`1px solid ${C.border}`,background:C.surface,cursor:"pointer",fontSize:11,textAlign:"left",fontFamily:"inherit"}}
            onMouseEnter={e=>e.currentTarget.style.borderColor=C.accent} onMouseLeave={e=>e.currentTarget.style.borderColor=C.border}>
            <span style={{color:C.textMuted,fontSize:9,minWidth:62}}>{t.date?new Date(t.date).toLocaleDateString("fr-FR",{day:"2-digit",month:"2-digit",year:"2-digit"}):"—"}</span>
            <span style={{fontFamily:"monospace",fontWeight:700,color:C.accent,minWidth:96}}>{t.num}</span>
            <User size={11} color={C.accent}/>
            <span style={{fontWeight:600,flex:1}}>{t.employee}</span>
            <Badge color={C.info}>{t.totalQty} pc</Badge>
            <Printer size={12} color={C.textMuted}/>
          </button>))}
      </div>
    </div>

    <Modal open={!!ticketModal} onClose={()=>setTicketModal(null)} title={`Bon de tenue ${ticketModal?.num||""}`}>
      {ticketModal&&<>
        <div data-print-receipt style={{fontFamily:"'Courier New',monospace",fontSize:12,fontWeight:500,background:"#FAFAF8",borderRadius:10,padding:16,border:`1px solid ${C.border}`}}>
          <div style={{textAlign:"center",fontWeight:800,fontSize:14,marginBottom:4}}>{appSettings?.name||CO.name}</div>
          {(appSettings?.siret||CO.siret)&&<div style={{textAlign:"center",fontSize:10,color:C.textMuted}}>SIRET: {appSettings?.siret||CO.siret}</div>}
          <div style={{borderTop:`1px dashed ${C.border}`,margin:"6px 0"}}/>
          <div style={{textAlign:"center",fontWeight:800,fontSize:13}}>BON DE TENUE EMPLOYÉ</div>
          <div style={{borderTop:`1px dashed ${C.border}`,margin:"6px 0"}}/>
          <div>N° {ticketModal.num}</div>
          <div>Date: {ticketModal.date?new Date(ticketModal.date).toLocaleString("fr-FR"):"—"}</div>
          <div>Employé: <strong>{ticketModal.employee}</strong></div>
          <div style={{borderTop:`1px dashed ${C.border}`,margin:"6px 0"}}/>
          {(ticketModal.items||[]).map((it,k)=>(<div key={k} style={{marginBottom:3}}>
            <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontWeight:600}}>{it.productName}{(it.variantColor||it.variantSize)?` (${it.variantColor}/${it.variantSize})`:""}</span><span style={{fontWeight:700}}>x{it.quantity}</span></div>
            {(it.sku||it.ean)&&<div style={{fontSize:9,color:C.textMuted}}>{it.sku?`Réf: ${it.sku}`:""}{it.sku&&it.ean?" — ":""}{it.ean?`EAN: ${it.ean}`:""}</div>}
          </div>))}
          <div style={{borderTop:`1px dashed ${C.border}`,margin:"6px 0"}}/>
          <div style={{display:"flex",justifyContent:"space-between",fontWeight:800}}><span>TOTAL</span><span>{ticketModal.totalQty} pièce(s)</span></div>
          {ticketModal.totalValue>0&&<div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:C.textMuted}}><span>Valeur (coût)</span><span>{Number(ticketModal.totalValue).toFixed(2)}€</span></div>}
          <div style={{textAlign:"center",fontSize:10,color:C.textMuted,marginTop:6}}>Justificatif de sortie de stock</div>
          {ticketModal.barcode&&<div style={{marginTop:8,display:"flex",justifyContent:"center"}}><EAN13Svg code={ticketModal.barcode} width={180} height={50}/></div>}
        </div>
        <Btn onClick={()=>thermalPrint("tenue",ticketModal)} style={{width:"100%",marginTop:12,background:C.accent,height:44}}><Printer size={14}/> {printerConnected?"Imprimer le ticket":"Imprimer / Aperçu"}</Btn>
      </>}
    </Modal>
  </div>);
}

export default StockScreen;
export { StockScreen };
