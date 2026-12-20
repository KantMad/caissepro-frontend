import React, { useState, useEffect, useCallback, lazy, Suspense } from "react";
import {
  ShoppingCart, Lock, User as UserIcon, Store, LayoutDashboard, LogOut, Wallet,
  BarChart3, Package, Receipt, RotateCcw, Users, TrendingUp, DollarSign, Euro,
  Shield, Download, FileText, Settings, CheckCircle2, AlertTriangle, Save,
  Archive, Activity, Bell, Plus, Trash2, HelpCircle, Grid, Gift, Percent, Zap, Truck, Tag, Heart, Scissors, Globe, ExternalLink, PackageMinus
} from "lucide-react";
import * as API from "./api.js";
import { CO, PERMS, C, initUsers } from "./constants.jsx";
import { hashPin, verifyPin } from "./utils.jsx";
import { Modal, Btn, Input, Badge, SC, ErrorBoundary, ToastContainer, ConfirmDialog } from "./ui.jsx";
import { useApp, SYNC_CRITIQUE } from "./context.jsx";
import { useViewport } from "./useViewport.js";
import logo from "./assets/logo.png";
import { formatAmount, libelleRole } from "./lib/formatters.js";
import { dayKey, rangeToInstants } from "./lib/dates.js";
import { estEpicerie } from "./metier.js";
import { LoginScreen } from "./screens/LoginScreen.jsx";
import { CashRegControl } from "./screens/CashRegControl.jsx";
import { SalesScreen } from "./screens/SalesScreen.jsx";
import { StockScreen } from "./screens/StockScreen.jsx";
import { HistoryScreen } from "./screens/HistoryScreen.jsx";
import { ReturnScreen } from "./screens/ReturnScreen.jsx";
import { ClosureScreen } from "./screens/ClosureScreen.jsx";
import { CustomersScreen } from "./screens/CustomersScreen.jsx";
import { GiftCardScreen } from "./screens/GiftCardScreen.jsx";
import { PromosScreen } from "./screens/PromosScreen.jsx";
import { TechInTouchScreen } from "./screens/TechInTouchScreen.jsx";
import TiroirCaisseScreen from "./screens/TiroirCaisseScreen.jsx";
import MobileStatsScreen from "./screens/MobileStatsScreen.jsx";

// Site PRIVE : la fenetre est ouverte TOUT DE SUITE (sinon le bloqueur de fenetres l'interdit apres
// l'attente de l'API), puis envoyee sur le lien signe ; sans lien, elle se referme.
export async function ouvrirSitePrive(cible, ouvrir = window.open, demander = API.siteAcces) {
  const w = ouvrir("about:blank", "_blank");
  try {
    const { url } = await demander(cible);
    if (w) { w.opener = null; w.location.href = url; } else ouvrir(url, "_blank", "noopener");
  } catch (e) {
    if (w) w.close();
    window.alert?.(e?.message || "Impossible d'ouvrir le site");
  }
}

// Ecrans de GESTION chargés à la demande : le caissier ne les ouvre presque jamais, la caisse
// démarre sans eux (graphiques, paramètres, NF525, exports, aides…). Si le fichier a disparu du
// serveur (mise à jour pendant que la caisse était ouverte), on recharge l'application une fois.
const differe = (charger, nom) => lazy(() => charger().then(m => {
  try { sessionStorage.removeItem("caissepro_rechargement_ecran"); } catch (e) { /* stockage indisponible */ }
  return { default: m[nom] || m.default };
}).catch(err => {
  let deja = false;
  try { deja = sessionStorage.getItem("caissepro_rechargement_ecran") === "1"; sessionStorage.setItem("caissepro_rechargement_ecran", "1"); } catch (e) { /* idem */ }
  if (!deja && typeof window !== "undefined") { window.location.reload(); return new Promise(() => {}); }
  throw err;
}));
const StatsScreen = differe(() => import("./screens/StatsScreen.jsx"), "StatsScreen");
const FiscalScreen = differe(() => import("./screens/FiscalScreen.jsx"), "FiscalScreen");
const AuditScreen = differe(() => import("./screens/AuditScreen.jsx"), "AuditScreen");
const ProductsScreen = differe(() => import("./screens/ProductsScreen.jsx"), "ProductsScreen");
const LabelsScreen = differe(() => import("./screens/LabelsScreen.jsx"), "LabelsScreen");
const ReturnsHistoryScreen = differe(() => import("./screens/ReturnsHistoryScreen.jsx"), "ReturnsHistoryScreen");
const SettingsScreen = differe(() => import("./screens/SettingsScreen.jsx"), "SettingsScreen");
const FootfallScreen = differe(() => import("./screens/FootfallScreen.jsx"), "FootfallScreen");
const HelpCashierScreen = differe(() => import("./screens/HelpCashierScreen.jsx"), "HelpCashierScreen");
const HelpDashboardScreen = differe(() => import("./screens/HelpDashboardScreen.jsx"), "HelpDashboardScreen");
const ExportsScreen = differe(() => import("./screens/ExportsScreen.jsx"), "ExportsScreen");
const GestlogDeliveriesScreen = differe(() => import("./screens/GestlogDeliveriesScreen.jsx"), "GestlogDeliveriesScreen");
const VentesEnLigneScreen = differe(() => import("./screens/VentesEnLigneScreen.jsx"), "VentesEnLigneScreen");
const CashMovementsScreen = differe(() => import("./screens/CashMovementsScreen.jsx"), "default");
const RegisterSessionsScreen = differe(() => import("./screens/RegisterSessionsScreen.jsx"), "default");
const PrestatairesScreen = differe(() => import("./screens/PrestatairesScreen.jsx"), "default");
const RetoursDepotScreen = differe(() => import("./screens/RetoursDepotScreen.jsx"), "default");
const ChargementEcran = () => <div style={{padding:40,textAlign:"center",color:"#64748B",fontSize:13}}>Chargement…</div>;

function CashierNav({active,onNav}){
  const{currentUser,logout,isOnline,stockAlerts,clockIn,clockOut,pendingSync,clearPendingSync,openCustomerDisplay,currentStore,settings,perm}=useApp();
  const vp=useViewport();
  const[moreOpen,setMoreOpen]=useState(false);
  const items=[{id:"sales",l:"Vente",i:ShoppingCart},{id:"returns",l:"Retours",i:RotateCcw},{id:"stats",l:"Stats",i:BarChart3},{id:"stock",l:"Stock",i:Grid},...(perm?.().canExport?[{id:"retoursdepot",l:"Retours dépôt",i:PackageMinus}]:[]),
    {id:"cashdrawer",l:"Tiroir-caisse",i:Wallet},{id:"history",l:"Tickets",i:Receipt},{id:"customers",l:"Clients",i:Users},{id:"giftcards",l:"Cadeaux",i:Gift},
    {id:"promos",l:"Promos",i:Zap},...(settings?.titEnabled&&perm?.().canVoid?[{id:"tit",l:"Tech in touch",i:Heart}]:[]),{id:"closure",l:"Cloture",i:Lock},{id:"footfall",l:"Entrees",i:Activity},
    {id:"audit",l:"Audit",i:Activity},{id:"fiscal",l:"NF525",i:Shield},{id:"settings",l:"Reglages",i:Settings},{id:"help",l:"Aide",i:HelpCircle}];

  // ══ TÉLÉPHONE : barre d'onglets en bas (zone du pouce) + tiroir « Plus » ══
  if(vp.isMobile){
    const primary=[{id:"sales",l:"Vente",i:ShoppingCart},{id:"cashdrawer",l:"Tiroir",i:Wallet},{id:"history",l:"Tickets",i:Receipt},{id:"returns",l:"Retours",i:RotateCcw}];
    const moreItems=items.filter(it=>!primary.find(p=>p.id===it.id));
    const moreActive=moreItems.some(m=>m.id===active);
    const tab=(on)=>({flex:1,minWidth:0,height:"100%",border:"none",background:"transparent",cursor:"pointer",display:"flex",flexDirection:"column",
      alignItems:"center",justifyContent:"center",gap:3,color:on?"#fff":"rgba(255,255,255,0.5)",fontFamily:"inherit",position:"relative"});
    return(<>
      <div style={{position:"fixed",left:0,right:0,bottom:0,height:"var(--bottomnav-h,60px)",zIndex:300,background:"#0F172A",
        display:"flex",alignItems:"stretch",borderTop:"1px solid rgba(255,255,255,0.08)",boxShadow:"0 -4px 20px rgba(0,0,0,0.3)",
        paddingBottom:"env(safe-area-inset-bottom,0px)"}}>
        {primary.map(({id,l,i:I})=>(<button key={id} data-tour={`nav-${id}`} data-actif={active===id?"1":"0"} onClick={()=>onNav(id)} style={tab(active===id)}>
          <I size={21}/><span style={{fontSize:10,fontWeight:active===id?700:500,letterSpacing:"-0.01em"}}>{l}</span>
          {active===id&&<div style={{position:"absolute",top:0,width:28,height:3,borderRadius:2,background:C.primary}}/>}
        </button>))}
        <button data-tour="nav-plus" onClick={()=>setMoreOpen(true)} style={tab(moreActive)}>
          <Grid size={21}/><span style={{fontSize:10,fontWeight:moreActive?700:500}}>Plus</span>
          {stockAlerts.length>0&&<span style={{position:"absolute",top:6,right:"22%",width:8,height:8,borderRadius:4,background:C.danger}}/>}
        </button>
      </div>
      {moreOpen&&<div onClick={()=>setMoreOpen(false)} style={{position:"fixed",inset:0,zIndex:320,background:"rgba(15,23,42,0.5)",display:"flex",alignItems:"flex-end",animation:"fadeIn 0.2s ease"}}>
        <div onClick={e=>e.stopPropagation()} style={{width:"100%",background:C.surface,borderRadius:"22px 22px 0 0",padding:"10px 16px calc(20px + env(safe-area-inset-bottom,0px))",maxHeight:"82vh",overflowY:"auto",animation:"slideUp 0.25s cubic-bezier(0.16,1,0.3,1)"}}>
          <div style={{width:40,height:4,borderRadius:2,background:C.border,margin:"0 auto 14px"}}/>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <div style={{width:38,height:38,borderRadius:11,background:C.primary,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontWeight:700,fontSize:15}}>{currentUser?.name?.[0]}</div>
              <div><div style={{fontSize:14,fontWeight:700,color:C.text}}>{currentUser?.name}</div>
                {currentStore&&<div style={{fontSize:11,color:C.textMuted}}>{currentStore.name}</div>}</div></div>
            <div style={{display:"flex",alignItems:"center",gap:5}}>
              <div style={{width:8,height:8,borderRadius:4,background:isOnline?"#34D399":"#F87171"}}/>
              <span style={{fontSize:11,color:C.textMuted,fontWeight:600}}>{isOnline?"En ligne":"Offline"}</span></div>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginBottom:14}}>
            {moreItems.map(({id,l,i:I})=>(<button key={id} data-tour={`nav-${id}`} data-actif={active===id?"1":"0"} onClick={()=>{onNav(id);setMoreOpen(false);}} style={{position:"relative",border:`1px solid ${active===id?C.primary:C.border}`,
              background:active===id?C.primaryLight:C.surfaceAlt,borderRadius:14,minHeight:72,cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:6,
              color:active===id?C.primary:C.text,fontFamily:"inherit"}}>
              <I size={22}/><span style={{fontSize:11,fontWeight:600}}>{l}</span>
              {id==="stock"&&stockAlerts.length>0&&<span style={{position:"absolute",top:6,right:6,minWidth:16,height:16,padding:"0 4px",borderRadius:8,background:C.danger,color:"#fff",fontSize:9,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>{stockAlerts.length}</span>}
            </button>))}
          </div>
          <div style={{display:"flex",gap:8,marginBottom:8}}>
            <button onClick={()=>{clockIn();setMoreOpen(false);}} style={{flex:1,minHeight:48,borderRadius:12,border:"none",cursor:"pointer",background:"rgba(52,211,153,0.12)",color:"#059669",fontSize:13,fontWeight:700,fontFamily:"inherit"}}>Pointer entrée</button>
            <button onClick={()=>{clockOut();setMoreOpen(false);}} style={{flex:1,minHeight:48,borderRadius:12,border:"none",cursor:"pointer",background:"rgba(248,113,113,0.12)",color:C.danger,fontSize:13,fontWeight:700,fontFamily:"inherit"}}>Pointer sortie</button>
          </div>
          <div style={{display:"flex",gap:8}}>
            <button onClick={()=>{openCustomerDisplay();setMoreOpen(false);}} style={{flex:1,minHeight:48,borderRadius:12,border:"none",cursor:"pointer",background:"rgba(56,189,248,0.1)",color:"#0369A1",fontSize:13,fontWeight:700,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}><LayoutDashboard size={15}/> Écran client</button>
            <button data-tour="caisse-sortir" onClick={()=>{logout();}} style={{flex:1,minHeight:48,borderRadius:12,border:"none",cursor:"pointer",background:"rgba(248,113,113,0.1)",color:C.danger,fontSize:13,fontWeight:700,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:6}}><LogOut size={15}/> Déconnexion</button>
          </div>
          {pendingSync.length>0&&<button onClick={()=>{if(confirm("Vider la file de synchronisation ? (les ventes et opérations fiscales sont conservées)")){clearPendingSync();setMoreOpen(false);}}} style={{width:"100%",marginTop:8,minHeight:40,borderRadius:10,border:"none",cursor:"pointer",background:C.warnLight,color:"#92400E",fontSize:12,fontWeight:600,fontFamily:"inherit"}}>{pendingSync.length} synchro(s) en attente — vider</button>}
        </div>
      </div>}
    </>);
  }

  return(<div style={{width:"var(--nav-w,72px)",minWidth:"var(--nav-w,72px)",background:"#0F172A",display:"flex",flexDirection:"column",alignItems:"center",padding:"10px 0",gap:1}}>
    <div style={{width:38,height:38,borderRadius:10,background:C.primary,display:"flex",alignItems:"center",justifyContent:"center",
      color:"#fff",fontWeight:700,fontSize:14,marginBottom:4}}>{currentUser?.name?.[0]}</div>
    {currentStore&&<div style={{fontSize:7,color:"rgba(255,255,255,0.6)",fontWeight:600,textAlign:"center",marginBottom:2,
      maxWidth:60,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",lineHeight:1.2}} title={currentStore.name}>
      <Store size={8} style={{marginRight:2,verticalAlign:"middle"}}/>{currentStore.name}</div>}
    <div style={{display:"flex",alignItems:"center",gap:3,marginBottom:4}}>
      <div style={{width:6,height:6,borderRadius:3,background:isOnline?"#34D399":"#F87171"}}/>
      <span style={{fontSize:8,color:"rgba(255,255,255,0.5)",fontWeight:500}}>{isOnline?"En ligne":"Offline"}</span></div>
    {pendingSync.length>0&&(()=>{const bloq=pendingSync.filter(a=>SYNC_CRITIQUE.includes(a.type)&&(a.retries||0)>=3);
      return <div onClick={()=>{if(confirm(bloq.length?`${bloq.length} vente(s)/opération(s) refusée(s) par le serveur : ${bloq[0].lastError||""}\n\nElles restent conservées sur cet appareil. Vider les autres éléments de la file ?`:"Vider la file de synchronisation ? (les ventes et opérations fiscales sont conservées)"))clearPendingSync();}}
        style={{fontSize:8,color:bloq.length?"#F87171":"#FBBF24",fontWeight:bloq.length?800:600,marginBottom:2,cursor:"pointer"}} title={bloq.length?`Refusé par le serveur : ${bloq[0].lastError||""}`:"Synchronisations en attente"}>{bloq.length?`${bloq.length} REFUSÉE(S)`:`${pendingSync.length} sync`}</div>;})()}
    <div style={{display:"flex",gap:3,marginBottom:10}}>
      <button onClick={clockIn} title="Pointer entree" style={{width:26,height:22,borderRadius:6,border:"none",cursor:"pointer",background:"rgba(52,211,153,0.15)",color:"#34D399",fontSize:8,fontWeight:600,display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.15s"}}>IN</button>
      <button onClick={clockOut} title="Pointer sortie" style={{width:26,height:22,borderRadius:6,border:"none",cursor:"pointer",background:"rgba(248,113,113,0.15)",color:"#F87171",fontSize:8,fontWeight:600,display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.15s"}}>OUT</button></div>
    <div style={{flex:1,display:"flex",flexDirection:"column",gap:1,overflowY:"auto",width:"100%",padding:"0 8px"}}>
      {items.map(({id,l,i:I})=>(<button key={id} data-tour={`nav-${id}`} data-actif={active===id?"1":"0"} onClick={()=>onNav(id)} title={l} style={{width:"100%",height:42,borderRadius:8,border:"none",cursor:"pointer",
        display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:2,
        background:active===id?"rgba(255,255,255,0.1)":"transparent",
        color:active===id?"#fff":"rgba(255,255,255,0.45)",position:"relative",
        transition:"all 0.2s cubic-bezier(0.16,1,0.3,1)",fontFamily:"inherit"}}
        onMouseEnter={e=>{if(active!==id)e.currentTarget.style.background="rgba(255,255,255,0.06)";e.currentTarget.style.color="rgba(255,255,255,0.8)";}}
        onMouseLeave={e=>{if(active!==id)e.currentTarget.style.background="transparent";e.currentTarget.style.color=active===id?"#fff":"rgba(255,255,255,0.45)";}}>
        <I size={16}/><span style={{fontSize:8,fontWeight:active===id?600:500,lineHeight:1,letterSpacing:"-0.01em"}}>{l}</span>
        {id==="stock"&&stockAlerts.length>0&&<span style={{position:"absolute",top:4,right:6,width:14,height:14,borderRadius:7,
          background:C.danger,color:"#fff",fontSize:8,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>{stockAlerts.length}</span>}
      </button>))}</div>
    <div style={{borderTop:"1px solid rgba(255,255,255,0.06)",paddingTop:8,width:"100%",display:"flex",flexDirection:"column",alignItems:"center",gap:4}}>
      <button onClick={openCustomerDisplay} title="Écran client" style={{width:"calc(100% - 16px)",height:34,borderRadius:8,border:"none",cursor:"pointer",
        display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:2,
        background:"rgba(56,189,248,0.08)",color:"#38BDF8",fontFamily:"inherit",transition:"all 0.15s",fontSize:8,fontWeight:500}}
        onMouseEnter={e=>e.currentTarget.style.background="rgba(56,189,248,0.15)"} onMouseLeave={e=>e.currentTarget.style.background="rgba(56,189,248,0.08)"}>
        <LayoutDashboard size={13}/><span>Écran client</span></button>
      <button data-tour="caisse-sortir" onClick={logout} title="Deconnexion" style={{width:"calc(100% - 16px)",height:40,borderRadius:8,border:"none",cursor:"pointer",
        display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:3,
        background:"rgba(248,113,113,0.08)",color:"#F87171",fontFamily:"inherit",transition:"all 0.15s"}}
        onMouseEnter={e=>e.currentTarget.style.background="rgba(248,113,113,0.15)"} onMouseLeave={e=>e.currentTarget.style.background="rgba(248,113,113,0.08)"}>
        <LogOut size={14}/><span style={{fontSize:8,fontWeight:500}}>Sortir</span></button></div></div>);
}

// Bandeau mode formation : visible en permanence sur tous les ecrans de caisse.
// Avant, l'etat n'etait affiche que dans les ecrans Fiscal et Cloture : la caissiere
// ne voyait pas, en vendant, si ses tickets etaient reels ou d'entrainement.
function TrainingBanner(){
  const{trainingMode,trainingInfo}=useApp();
  if(!trainingMode)return null;
  const fin=trainingInfo?.expiresAt?new Date(trainingInfo.expiresAt).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"}):null;
  return(<div role="alert" data-testid="training-banner" style={{background:"repeating-linear-gradient(45deg,#F59E0B,#F59E0B 12px,#FBBF24 12px,#FBBF24 24px)",
    color:"#451A03",fontWeight:800,fontSize:13,padding:"7px 14px",textAlign:"center",letterSpacing:"0.02em",flexShrink:0}}>
    MODE FORMATION — les ventes ne sont PAS comptabilisées{fin?` · retour automatique en production à ${fin}`:""}
  </div>);
}

// Bandeau ADMIN : serveur en état dégradé (migrations en échec au démarrage). Le 27/10/2026, les
// migrations 034 à 042 étaient bloquées depuis des semaines sans que rien ne le montre.
export function ServerHealthBanner(){
  const{currentUser}=useApp();
  const[etat,setEtat]=useState(null);
  useEffect(()=>{if(currentUser?.role!=="admin")return;let ok=true;
    const lire=()=>Promise.resolve().then(()=>API.health()).then(h=>{if(ok)setEtat(h);}).catch(()=>{});
    lire();const t=setInterval(lire,5*60000);return()=>{ok=false;clearInterval(t);};},[currentUser?.role]);
  if(!etat||etat.status!=="degraded")return null;
  return(<div role="alert" data-testid="server-health-banner" style={{background:"#B91C1C",color:"#fff",fontWeight:700,fontSize:12,padding:"7px 14px",textAlign:"center",flexShrink:0}}>
    Serveur en état dégradé — {etat.migrations||"mise à jour incomplète"}. Lancer « node scripts/diagnostic-nf525.js » sur le serveur.
  </div>);
}

// Rappel des CLÔTURES en retard (gérant/admin) : journées passées sans Z et Z mensuel du mois
// terminé. Avant, seul le contrôle d'instance lancé sur le serveur le disait (MCS, octobre 2026 :
// 4 journées et le Z de septembre restés en attente).
export function ClotureRappelBanner(){
  const{perm,currentStore,closures}=useApp();
  const[att,setAtt]=useState(null);
  const peut=!!perm?.().canCloseZ;
  useEffect(()=>{if(!peut||!currentStore?.id)return;let ok=true;
    Promise.resolve().then(()=>API.fiscal.pendingClosures()).then(r=>{if(ok)setAtt(r);}).catch(()=>{});
    return()=>{ok=false;};},[peut,currentStore?.id,closures?.length]);
  if(!att)return null;
  const passees=(att.days||[]).filter(d=>d.day<att.today);
  const m=att.monthly;
  if(!passees.length&&!m)return null;
  const jour=(d)=>new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR",{day:"2-digit",month:"2-digit"});
  const parties=[];
  if(passees.length)parties.push(`${passees.length} journée(s) sans Z (${passees.slice(0,4).map(d=>jour(d.day)).join(", ")}${passees.length>4?"…":""})`);
  if(m)parties.push(`Z mensuel ${m.complement?"complémentaire ":""}de ${new Date(`${m.periode}-15T12:00:00`).toLocaleDateString("fr-FR",{month:"long"})}`);
  return(<div role="status" data-testid="cloture-rappel" style={{background:"#FEF3C7",color:"#78350F",fontWeight:700,fontSize:12,padding:"6px 14px",textAlign:"center",flexShrink:0,borderBottom:"1px solid #FCD34D"}}>
    À clôturer : {parties.join(" · ")} — écran Clôture (mode caisse)
  </div>);
}

function CashierInterface(){
  const{cashReg}=useApp();
  const vp=useViewport();
  const[sr,setSr]=useState(()=>{try{return!localStorage.getItem("caissepro_cashreg");}catch(e){return true;}});
  const[sc,setScRaw]=useState(()=>{try{return sessionStorage.getItem("caissepro_screen")||"sales";}catch(e){return"sales";}});
  const setSc=useCallback((v)=>{setScRaw(v);try{sessionStorage.setItem("caissepro_screen",v);}catch(e){}},[]);
  if(sr&&!cashReg)return<CashRegControl onSkip={()=>setSr(false)} onDone={()=>setSr(false)}/>;
  const S={sales:SalesScreen,returns:ReturnScreen,stats:StatsScreen,stock:StockScreen,history:HistoryScreen,customers:CustomersScreen,
    giftcards:GiftCardScreen,promos:PromosScreen,tit:TechInTouchScreen,cashdrawer:TiroirCaisseScreen,retoursdepot:RetoursDepotScreen,closure:ClosureScreen,footfall:FootfallScreen,audit:AuditScreen,fiscal:FiscalScreen,settings:SettingsScreen,help:HelpCashierScreen};
  const Sc=S[sc]||SalesScreen;
  return(<div style={{display:"flex",flexDirection:"column",height:"100vh",fontFamily:"'DM Sans',system-ui,sans-serif"}}>
    <TrainingBanner/><ClotureRappelBanner/>
    <div style={{display:"flex",flex:1,minHeight:0}}><CashierNav active={sc} onNav={setSc}/>
      <div style={{flex:1,overflow:"hidden",paddingBottom:vp.isMobile?"var(--bottomnav-h,60px)":0}}><ErrorBoundary><Suspense fallback={<ChargementEcran/>}><Sc/></Suspense></ErrorBoundary></div></div></div>);
}

/* ══════════ USERS SCREEN ══════════ */
function UsersScreen(){
  const{users,setUsers,notify,isOnline,addPendingSync}=useApp();
  const[editUser,setEditUser]=useState(null);const[newModal,setNewModal]=useState(false);
  const[form,setForm]=useState({name:"",role:"cashier",pin:""});
  const[confirmDel,setConfirmDel]=useState(null);
  const openEdit=(u)=>{setForm({name:u.name,role:u.role,pin:""});setEditUser(u);};
  const saveUser=async()=>{
    if(!form.name){notify("Nom requis","error");return;}
    // Pour un nouvel utilisateur, le PIN est obligatoire. Pour une modification, il est optionnel.
    if(!editUser&&!form.pin){notify("Nom et PIN requis","error");return;}
    if(form.pin&&form.pin.length<4){notify("PIN : 4 caractères minimum","error");return;}
    // Hash PIN before storing locally (server receives plaintext for its own hashing)
    const hashedPin=form.pin?await hashPin(form.pin):null;
    // Construire les données API — n'envoyer le password que s'il a été modifié
    const apiData={name:form.name,role:form.role};
    if(form.pin)apiData.password=form.pin;
    if(editUser){
      setUsers(p=>p.map(u=>u.id===editUser.id?{...u,name:form.name,role:form.role,...(hashedPin?{pin:hashedPin}:{})}:u));
      // Sync modification avec l'API
      try{await API.auth.updateUser(editUser.id,apiData);
        setEditUser(null);notify("Utilisateur modifié et synchronisé","success");
      }catch(e){
        console.error("updateUser error:",e.message,editUser.id,apiData);
        setEditUser(null);
        if(!isOnline||e.message?.includes("fetch")||e.message?.includes("network")||e.message?.includes("Failed")){
          addPendingSync({type:"updateUser",userId:editUser.id,data:apiData});
          notify("Hors ligne — synchro en attente","warn");
        }else{notify(`Erreur serveur: ${e.message}`,"error");}
      }
    }else{
      try{
        const apiUser=await API.auth.createUser(apiData);
        setUsers(p=>[...p,{id:apiUser.id||("u"+Date.now()),name:form.name,role:form.role,pin:hashedPin,apiSynced:true}]);
        setNewModal(false);notify("Utilisateur créé et synchronisé","success");
      }catch(e){
        console.error("createUser error:",e.message,apiData);
        if(!isOnline||e.message?.includes("fetch")||e.message?.includes("network")||e.message?.includes("Failed")){
          const localId="u"+Date.now();
          setUsers(p=>[...p,{id:localId,name:form.name,role:form.role,pin:hashedPin,pendingSync:true}]);
          addPendingSync({type:"createUser",data:apiData,localId});
          setNewModal(false);notify("Hors ligne — synchro en attente","warn");
        }else{setNewModal(false);notify(`Erreur serveur: ${e.message}`,"error");}
      }
    }
    setForm({name:"",role:"cashier",pin:""});};
  return(<div style={{height:"100%",overflowY:"auto",padding:20,background:C.bg}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
      <h2 style={{fontSize:22,fontWeight:800,margin:0}}>Utilisateurs ({users.length})</h2>
      <Btn data-tour="users-nouveau" onClick={()=>{setForm({name:"",role:"cashier",pin:""});setNewModal(true);}} style={{fontSize:11,background:C.primary}}><Plus size={12}/> Nouvel utilisateur</Btn></div>
    <div style={{display:"flex",flexDirection:"column",gap:6}}>
      {users.map(u=>(<div key={u.id} style={{display:"flex",alignItems:"center",gap:10,padding:12,borderRadius:12,background:C.surface,border:`1.5px solid ${C.border}`}}>
        <div style={{width:36,height:36,borderRadius:18,background:u.role==="admin"?C.accent:C.primary,
          display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontWeight:700,fontSize:13}}>{u.name[0]}</div>
        <div style={{flex:1}}><div style={{fontSize:13,fontWeight:600}}>{u.name}</div>
          <div style={{fontSize:10,color:C.textMuted}}>{libelleRole(u.role)} — PIN: ****</div></div>
        <Badge color={u.role==="admin"?C.accent:u.role==="manager"?C.info:C.primary}>{libelleRole(u.role)}</Badge>
        {u.pendingSync&&<Badge color={C.warn}>⏳ Synchro en attente</Badge>}
        <Btn variant="outline" data-tour={u.id===users[0]?.id?"users-modifier":undefined} onClick={()=>openEdit(u)} style={{fontSize:12,padding:"0 12px",minHeight:30}}><Settings size={13}/> Modifier</Btn>
        <Btn variant="ghost" data-tour={u.id===users[0]?.id?"users-supprimer":undefined} onClick={()=>setConfirmDel(u)} aria-label="Désactiver l'utilisateur" style={{color:C.danger,padding:"0 10px",minHeight:30}}><Trash2 size={14}/></Btn>
      </div>))}</div>
    <Modal open={newModal||!!editUser} onClose={()=>{setNewModal(false);setEditUser(null);}} title={editUser?"Modifier l'utilisateur":"Nouvel utilisateur"}>
      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:12}}>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>NOM</label><Input value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>RÔLE</label>
          <select data-tour="users-role" value={form.role} onChange={e=>setForm(p=>({...p,role:e.target.value}))} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
            <option value="admin">Administrateur</option><option value="manager">Gérant(e)</option><option value="cashier">Caissier(e)</option></select>
          <div style={{fontSize:10,color:"#64748B",marginTop:4,lineHeight:1.5}}>
            {form.role==="admin"?"Tous les droits, y compris Paramètres et Utilisateurs."
             :form.role==="manager"?"Produits et prix, stock, promotions, clôtures Z, exports, marges. Pas les Paramètres ni les Utilisateurs."
             :"Vente, retours (sous validation au-delà du plafond), remise limitée à 20 %. Ne modifie ni produits ni prix."}</div></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>CODE PIN {editUser?"(laisser vide pour ne pas changer)":""}</label><Input data-tour="users-pin" type="password" value={form.pin} onChange={e=>setForm(p=>({...p,pin:e.target.value}))} placeholder={editUser?"Nouveau PIN (optionnel)":"1234"}/></div></div>
      <Btn data-tour="users-creer" onClick={saveUser} style={{width:"100%",height:40,background:C.primary}}><Save size={14}/> {editUser?"Enregistrer":"Créer"}</Btn></Modal>
    <ConfirmDialog open={!!confirmDel} onClose={()=>setConfirmDel(null)} onConfirm={async()=>{
      setUsers(p=>p.filter(u=>u.id!==confirmDel.id));
      try{await API.auth.deleteUser(confirmDel.id);notify("Utilisateur supprimé et synchronisé","warn");
      }catch(e){addPendingSync({type:"deleteUser",userId:confirmDel.id});notify("Utilisateur supprimé localement — synchro en attente","warn");}}}
      title="Supprimer cet utilisateur ?" message={`Supprimer ${confirmDel?.name} ?`}/>
  </div>);
}

function DashboardNav({active,onNav,vp,mobileOpen,onCloseMobile}){
  const{logout,currentUser,stores,viewingStoreId,switchViewingStore,currentStore,settings}=useApp();
  const sections=[
    {title:"",items:[{id:"resume",l:"Résumé",i:TrendingUp},{id:"overview",l:"Dashboard",i:LayoutDashboard}]},
    // ⛔ « Livraisons gestlog » : SPECIFIQUE MCS. settings.gestlogEnabled vient de l'API
    // (false des qu'aucun secret gestlog n'est configure) -> invisible chez un client.
    {title:"Commerce",items:[{id:"products",l:"Produits",i:Package},{id:"labels",l:"Étiquettes",i:Tag},{id:"stock",l:"Stock",i:Grid},{id:"retoursdepot",l:"Retours dépôt",i:PackageMinus},...(settings?.gestlogEnabled?[{id:"gestlog",l:"Livraisons gestlog",i:Truck}]:[]),{id:"stats",l:"Statistiques",i:BarChart3},...(settings?.siteSyncEnabled?[{id:"ventesenligne",l:"Ventes en ligne",i:Globe}]:[]),{id:"returns",l:"Retours & Avoirs",i:RotateCcw},{id:"cashmovements",l:"Tiroir-caisse",i:Wallet},{id:"registersessions",l:"Ouv./Ferm. caisse",i:Lock},{id:"exports",l:"Exports & Factures",i:Download},...(estEpicerie(settings)?[]:[{id:"prestataires",l:"Prestataires",i:Scissors}])]},
    {title:"Relations",items:[{id:"customers",l:"Clients",i:Users},{id:"users",l:"Utilisateurs",i:UserIcon},{id:"giftcards",l:"Cartes cadeaux",i:Gift},{id:"promos",l:"Promotions",i:Zap},...(settings?.titEnabled?[{id:"tit",l:"Tech in touch",i:Heart}]:[]),{id:"footfall",l:"Entrees",i:Activity}]},
    // Site internet de la boutique (Parametres > Image de marque) : liens externes, nouvel onglet
    ...((settings?.siteUrl||settings?.siteAdminUrl)?[{title:"Site internet",items:[
      // Site PRIVE (settings.siteAccesPrive) : l'API fabrique un lien signe de 2 min, seul moyen d'entrer
      ...(settings.siteUrl?[{id:"site-web",l:"Voir le site",i:Globe,href:settings.siteUrl,prive:settings.siteAccesPrive?"site":null}]:[]),
      ...(settings.siteAdminUrl?[{id:"site-admin",l:"Gérer le site",i:ExternalLink,href:settings.siteAdminUrl,prive:settings.siteAccesPrive?"admin":null}]:[])]}]:[]),
    {title:"Systeme",items:[{id:"storesMgmt",l:"Magasins",i:Store},{id:"tva",l:"Taux de TVA",i:Percent},{id:"settings",l:"Parametres",i:Settings},{id:"fiscal",l:"Fiscal NF525",i:Shield},{id:"audit",l:"Journal d'audit",i:Activity},{id:"help",l:"Aide",i:HelpCircle}]}];
  const inner=(<>
    <div style={{padding:"20px 20px 16px",borderBottom:"1px solid rgba(255,255,255,0.06)"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
        <img src={logo} alt="Tech in Cash" style={{width:34,height:34,objectFit:"contain"}}/>
        <div><div style={{color:"#fff",fontSize:14,fontWeight:700,letterSpacing:"-0.3px"}}>Tech in Cash</div>
          <div style={{color:"rgba(255,255,255,0.4)",fontSize:10}}>v{CO.ver}</div></div></div>
      <div style={{padding:"10px 12px",borderRadius:10,background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.06)",display:"flex",alignItems:"center",gap:10}}>
        <div style={{width:30,height:30,borderRadius:8,background:"rgba(255,255,255,0.1)",display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontSize:12,fontWeight:600}}>{currentUser?.name?.[0]}</div>
        <div><div style={{color:"#fff",fontSize:12,fontWeight:500}}>{currentUser?.name}</div>
          <div style={{color:"rgba(255,255,255,0.35)",fontSize:10}}>{libelleRole(currentUser?.role)}</div></div></div>
      {/* ══ Store selector ══ */}
      {stores.length>1&&<div style={{marginTop:10}}>
        <div style={{fontSize:9,fontWeight:500,color:"rgba(255,255,255,0.35)",marginBottom:4,letterSpacing:"0.03em"}}>MAGASIN</div>
        <select data-tour="magasin-selecteur" value={viewingStoreId||currentStore?.id||""} onChange={e=>switchViewingStore(e.target.value)}
          style={{width:"100%",padding:"7px 10px",borderRadius:8,border:"1px solid rgba(255,255,255,0.1)",background:"rgba(255,255,255,0.06)",color:"#fff",fontSize:11,fontWeight:500,fontFamily:"inherit",cursor:"pointer",appearance:"none",
            backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='rgba(255,255,255,0.4)'/%3E%3C/svg%3E")`,backgroundRepeat:"no-repeat",backgroundPosition:"right 10px center"}}>
          {currentUser?.role==="admin"&&<option value="all">Tous les magasins</option>}
          {stores.map(s=>(<option key={s.id} value={s.id}>{s.name}</option>))}
        </select></div>}
      {stores.length<=1&&currentStore&&<div style={{marginTop:8,padding:"6px 10px",borderRadius:8,background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.06)"}}>
        <div style={{fontSize:9,fontWeight:500,color:"rgba(255,255,255,0.35)",marginBottom:2}}>MAGASIN</div>
        <div style={{color:"#fff",fontSize:11,fontWeight:500}}>{currentStore.name}</div></div>}
    </div>
    <nav style={{flex:1,padding:"12px 12px",overflowY:"auto"}}>
      {sections.map((sec,si)=>(<div key={si} style={{marginBottom:sec.title?16:8}}>
        {sec.title&&<div style={{fontSize:10,fontWeight:500,color:"rgba(255,255,255,0.3)",padding:"0 10px",marginBottom:6,letterSpacing:"0.02em"}}>{sec.title}</div>}
        {sec.items.map(({id,l,i:I,href,prive})=>(<button key={id} data-tour={`nav-${id}`} data-actif={active===id?"1":"0"} onClick={()=>prive?ouvrirSitePrive(prive):href?window.open(href,"_blank","noopener"):onNav(id)} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:8,border:"none",cursor:"pointer",marginBottom:1,
      background:active===id?"rgba(255,255,255,0.08)":"transparent",color:active===id?"#fff":"rgba(255,255,255,0.5)",fontSize:12,fontWeight:active===id?500:400,textAlign:"left",
      transition:"all 0.15s",fontFamily:"inherit"}}
      onMouseEnter={e=>{if(active!==id){e.currentTarget.style.background="rgba(255,255,255,0.04)";e.currentTarget.style.color="rgba(255,255,255,0.8)";}}}
      onMouseLeave={e=>{if(active!==id){e.currentTarget.style.background="transparent";e.currentTarget.style.color="rgba(255,255,255,0.5)";}}}><I size={15}/>{l}</button>))}</div>))}</nav>
    <div style={{padding:"12px 12px",borderTop:"1px solid rgba(255,255,255,0.06)"}}>
      <button data-tour="dash-deconnexion" onClick={logout} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderRadius:8,border:"none",cursor:"pointer",
        background:"rgba(248,113,113,0.06)",color:"#F87171",fontSize:12,fontWeight:500,textAlign:"left",fontFamily:"inherit",transition:"all 0.15s"}}
        onMouseEnter={e=>e.currentTarget.style.background="rgba(248,113,113,0.12)"} onMouseLeave={e=>e.currentTarget.style.background="rgba(248,113,113,0.06)"}>
        <LogOut size={14}/> Deconnexion</button></div></>);
  // Téléphone/tablette portrait : tiroir overlay coulissant
  if(vp?.isMobile){
    if(!mobileOpen)return null;
    return(<div onClick={onCloseMobile} style={{position:"fixed",inset:0,zIndex:320,background:"rgba(15,23,42,0.5)",display:"flex",animation:"fadeIn 0.2s ease"}}>
      <div onClick={e=>e.stopPropagation()} style={{width:268,maxWidth:"84%",background:"#0F172A",height:"100%",display:"flex",flexDirection:"column",animation:"slideInLeft 0.25s cubic-bezier(0.16,1,0.3,1)"}}>{inner}</div></div>);
  }
  return(<div style={{width:240,minWidth:240,background:"#0F172A",height:"100vh",display:"flex",flexDirection:"column"}}>{inner}</div>);
}

// « Premiers pas » : ce qui manque encore pour vendre en règle sur ce magasin (instance neuve,
// nouveau magasin comme Nation). Admin uniquement ; disparaît quand tout est prêt.
export function etapesPremiersPas({settings,products,users}){
  const s=settings||{};
  const siret=String(s.siret||"").replace(/\s/g,"");
  return[
    {id:"identite",l:"Identité du magasin (nom, adresse, SIRET, n° TVA)",ok:!!(s.name&&s.address&&s.postalCode&&s.city&&/^\d{14}$/.test(siret)&&s.tvaIntra),ecran:"settings",
      aide:"Imprimés sur chaque ticket : obligatoires"},
    {id:"legal",l:"Forme juridique et capital",ok:!!(s.legalForm&&s.capital),ecran:"settings",aide:"Mentions légales des factures"},
    {id:"service",l:"Date de mise en service",ok:!!s.serviceStartDate,ecran:"settings",aide:"Borne les Z et le FEC : ventes d'essai exclues"},
    {id:"catalogue",l:"Premiers articles",ok:(products||[]).length>0,ecran:"products",aide:"Création, import CSV ou transfert depuis un autre magasin"},
    {id:"equipe",l:"Comptes de l'équipe (vendeurs, gérant)",ok:(users||[]).some(u=>u.role&&u.role!=="admin"),ecran:"users",aide:"Chacun vend sous son nom (NF525)"},
  ];
}
function PremiersPas({onNav}){
  const{settings,products,users,perm:p}=useApp();
  if(!p().canSettings)return null;
  const etapes=etapesPremiersPas({settings,products,users});
  const reste=etapes.filter(e=>!e.ok);
  if(!reste.length)return null;
  return(<div data-testid="premiers-pas" data-tour="dash-premiers-pas" style={{background:C.surface,border:`1.5px solid ${C.accent}55`,borderRadius:14,padding:16,marginBottom:18}}>
    <div style={{display:"flex",alignItems:"baseline",gap:10,marginBottom:10}}>
      <div style={{fontSize:15,fontWeight:800}}>Premiers pas</div>
      <div style={{fontSize:12,color:C.textMuted}}>{etapes.length-reste.length}/{etapes.length} prêts — à compléter avant de vendre en règle</div></div>
    {etapes.map(e=><div key={e.id} style={{display:"flex",alignItems:"center",gap:10,padding:"7px 0",borderTop:`1px solid ${C.border}`}}>
      <span style={{width:20,height:20,borderRadius:10,flexShrink:0,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,
        background:e.ok?"#DCFCE7":C.surfaceAlt,color:e.ok?"#15803D":C.textMuted}}>{e.ok?"✓":""}</span>
      <div style={{flex:1}}><div style={{fontSize:13,fontWeight:600,color:e.ok?C.textMuted:C.text,textDecoration:e.ok?"line-through":"none"}}>{e.l}</div>
        {!e.ok&&<div style={{fontSize:11,color:C.textMuted}}>{e.aide}</div>}</div>
      {!e.ok&&onNav&&<Btn variant="outline" onClick={()=>onNav(e.ecran)} style={{minHeight:30,fontSize:12}}>Compléter</Btn>}
    </div>)}
  </div>);
}

function DashOverview({onNav}){
  const{gt,tickets,closures,stockAlerts,bestSellers,perm:p}=useApp();
  const[apiStats,setApiStats]=useState(null);const[apiBest,setApiBest]=useState(null);
  const[apiToday,setApiToday]=useState(null);
  useEffect(()=>{
    API.sales.stats().then(d=>setApiStats(d)).catch(()=>{});
    // CA du jour : demande au SERVEUR sur la journee LOCALE (minuit -> 23h59 ici).
    // Avant, on filtrait les 200 derniers tickets sur la date UTC : les ventes
    // d'apres minuit tombaient la veille et un gros volume depassait la fenetre.
    API.sales.stats(rangeToInstants(dayKey(),dayKey())).then(d=>setApiToday(d)).catch(()=>{});
    API.sales.bestSellers().then(d=>setApiBest(Array.isArray(d)?d:[])).catch(()=>{});
  },[]);
  // Use backend stats if available, fallback to local computation
  // Chiffres nets des retours et echanges (voir statsNettes, StatsScreen)
  const margin=apiStats?parseFloat(apiStats.net_margin??apiStats.total_margin)||0:tickets.reduce((s,t)=>s+(parseFloat(t.margin)||0),0);
  const todayStr=dayKey();
  const todayTk=tickets.filter(t=>dayKey(new Date(t.date||t.createdAt||t.created_at||0))===todayStr);
  const todayCA=apiToday?parseFloat(apiToday.net_ttc??apiToday.total_ttc)||0:todayTk.reduce((s,t)=>s+(t.totalTTC||parseFloat(t.total_ttc)||0),0);
  const todayCount=apiToday?parseInt(apiToday.net_ticket_count??apiToday.ticket_count)||0:todayTk.length;
  const todayAvg=todayCount?todayCA/todayCount:0;
  const totalTickets=apiStats?parseInt(apiStats.net_ticket_count??apiStats.ticket_count)||tickets.length:tickets.length;
  const totalCA=apiStats?parseFloat(apiStats.grand_total)||parseFloat(gt)||0:parseFloat(gt)||0;
  const displayBest=apiBest&&apiBest.length?apiBest:bestSellers;
  return(<div style={{height:"100%",overflowY:"auto",padding:24,background:C.bg}}>
    <PremiersPas onNav={onNav}/>
    <div style={{marginBottom:24}}>
      <h2 style={{fontSize:20,fontWeight:700,margin:"0 0 4px",letterSpacing:"-0.4px",color:C.text}}>Dashboard</h2>
      <p style={{fontSize:13,color:C.textMuted}}>{new Date().toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</p></div>

    {/* Today's summary */}
    <div data-tour="dash-jour" style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:2,marginBottom:20,background:C.surface,borderRadius:14,overflow:"hidden",
      boxShadow:`0 1px 3px ${C.shadow}, 0 0 0 1px ${C.border}`}}>
      <div style={{padding:"18px 20px",borderRight:`1px solid ${C.border}`}}>
        <div style={{fontSize:11,color:C.textMuted,marginBottom:4,fontWeight:500}}>Ventes aujourd'hui</div>
        <div style={{fontSize:26,fontWeight:700,letterSpacing:"-0.5px",color:C.text}}>{todayCount}</div></div>
      <div style={{padding:"18px 20px",borderRight:`1px solid ${C.border}`}}>
        <div style={{fontSize:11,color:C.textMuted,marginBottom:4,fontWeight:500}}>CA du jour</div>
        <div style={{fontSize:26,fontWeight:700,letterSpacing:"-0.5px",color:C.primary}}>{formatAmount(todayCA)}€</div></div>
      <div style={{padding:"18px 20px"}}>
        <div style={{fontSize:11,color:C.textMuted,marginBottom:4,fontWeight:500}}>Panier moyen</div>
        <div style={{fontSize:26,fontWeight:700,letterSpacing:"-0.5px",color:C.text}}>{todayAvg.toFixed(1)}€</div></div></div>

    <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:20}}>
      <SC icon={Euro} label="CA total (GT)" value={`${formatAmount(totalCA)}€`} color={C.primary}/>
      {p().canViewMargin&&<SC icon={TrendingUp} label="Marge" value={`${formatAmount(margin)}€`} color="#059669"/>}
      <SC icon={Receipt} label="Tickets" value={totalTickets} color={C.info}/>
      <SC icon={AlertTriangle} label="Alertes stock" value={stockAlerts.length} color={stockAlerts.length>0?C.danger:C.textLight}/></div>
    {stockAlerts.length>0&&<div style={{background:C.surface,borderRadius:12,padding:14,marginBottom:16,border:`1px solid ${C.border}`,borderLeft:`3px solid ${C.warn}`}}>
      <div style={{fontSize:12,fontWeight:600,color:C.text,marginBottom:8,display:"flex",alignItems:"center",gap:6}}><Bell size={14} color={C.warn}/> Alertes de stock</div>
      <div style={{display:"flex",flexWrap:"wrap",gap:4}}>{stockAlerts.slice(0,8).map((a,i)=>(<Badge key={i} color={a.level==="rupture"?C.danger:C.warn}>{a.product.name} {a.variant.color}/{a.variant.size}: {a.variant.stock}</Badge>))}</div></div>}
    {displayBest.length>0&&<div data-tour="dash-meilleures" style={{background:C.surface,borderRadius:14,padding:20,boxShadow:`0 1px 3px ${C.shadow}, 0 0 0 1px ${C.border}`}}>
      <div style={{fontSize:14,fontWeight:600,marginBottom:12,color:C.text}}>Meilleures ventes</div>
      {displayBest.slice(0,5).map((b,i)=>(<div key={b.sku||b.product_name||i} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 0",borderBottom:i<4?`1px solid ${C.surfaceAlt}`:"none"}}>
        <span style={{fontSize:12,fontWeight:700,color:i<3?C.primary:C.textLight,width:22,height:22,borderRadius:6,background:i<3?C.primaryLight:C.surfaceAlt,display:"flex",alignItems:"center",justifyContent:"center"}}>{i+1}</span>
        <span style={{flex:1,fontSize:13,fontWeight:500,color:C.text}}>{b.name||b.product_name}</span>
        <span style={{fontSize:12,color:C.textMuted}}>{b.qty||b.total_qty} vendus</span>
        <span style={{fontSize:13,fontWeight:600,color:C.primary}}>{formatAmount(parseFloat(b.revenue)||0)}€</span></div>))}</div>}
  </div>);
}

/* ══════════ TVA MANAGEMENT ══════════ */
function TVAScreen(){
  const{tvaRates,setTvaRates:setTvaRatesLocal,addAudit,notify,settings,saveSettingsNotify}=useApp();
  // Taux enregistrés côté serveur (réglages du magasin) — avant : état React seul, perdus au rechargement
  const setTvaRates=(f)=>{const next=typeof f==="function"?f(tvaRates):f;setTvaRatesLocal(next);saveSettingsNotify({...settings,tvaRates:next},"Taux de TVA");};
  const[newLabel,setNewLabel]=useState("");const[newRate,setNewRate]=useState("");
  const[editId,setEditId]=useState(null);const[editLabel,setEditLabel]=useState("");const[editRate,setEditRate]=useState("");
  const addRate=()=>{if(!newLabel||!newRate)return;const r=parseFloat(newRate);if(isNaN(r))return;
    const id=`tva-${Date.now()}`;setTvaRates(p=>[...p,{id,label:newLabel,rate:r>1?r/100:r}]);
    setNewLabel("");setNewRate("");addAudit("TVA",`Ajout taux: ${newLabel}`);notify("Taux TVA ajouté");};
  const saveEdit=()=>{if(!editLabel||!editRate)return;const r=parseFloat(editRate);if(isNaN(r))return;
    setTvaRates(p=>p.map(t=>t.id===editId?{...t,label:editLabel,rate:r>1?r/100:r}:t));
    setEditId(null);addAudit("TVA",`Modification taux: ${editLabel}`);notify("Taux TVA modifié");};
  const removeRate=(id)=>{if(tvaRates.length<=1){notify("Au moins un taux requis","warn");return;}
    setTvaRates(p=>p.filter(t=>t.id!==id));addAudit("TVA","Suppression taux TVA");notify("Taux supprimé","warn");};
  return(<div style={{height:"100%",overflowY:"auto",padding:20,background:C.bg}}>
    <h2 style={{fontSize:22,fontWeight:800,marginBottom:16}}>Gestion des taux de TVA</h2>
    <div style={{maxWidth:600}}>
      <div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`,marginBottom:14}}>
        <div data-tour="tva-liste" style={{fontSize:14,fontWeight:700,marginBottom:12}}>Taux de TVA actifs ({tvaRates.length})</div>
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          {tvaRates.map(t=>(
            <div key={t.id} style={{display:"flex",alignItems:"center",gap:8,padding:10,borderRadius:10,border:`1.5px solid ${C.border}`,background:editId===t.id?C.primaryLight:"transparent"}}>
              {editId===t.id?<>
                <Input value={editLabel} onChange={e=>setEditLabel(e.target.value)} style={{flex:1,height:34,fontSize:12}} placeholder="Libellé"/>
                <Input type="number" step="0.01" value={editRate} onChange={e=>setEditRate(e.target.value)} style={{width:80,height:34,fontSize:12,textAlign:"center"}} placeholder="%"/>
                <Btn variant="success" onClick={saveEdit} style={{height:34,fontSize:10,padding:"0 10px"}}><Save size={11}/></Btn>
                <Btn variant="outline" onClick={()=>setEditId(null)} style={{height:34,fontSize:10,padding:"0 10px"}}>✕</Btn>
              </>:<>
                <div style={{flex:1}}>
                  <span style={{fontSize:13,fontWeight:600}}>{t.label}</span>
                  <span style={{fontSize:11,color:C.textMuted,marginLeft:8}}>({(t.rate*100).toFixed(2)}%)</span></div>
                <Badge color={C.primary}>{(t.rate*100).toFixed(t.rate*100%1===0?0:1)}%</Badge>
                <button data-tour={t.id===tvaRates[0]?.id?"tva-modifier":undefined} onClick={()=>{setEditId(t.id);setEditLabel(t.label);setEditRate(String(t.rate*100));}} style={{background:"transparent",border:`1px solid ${C.primary}40`,borderRadius:8,padding:"0 10px",minHeight:28,cursor:"pointer",color:C.primary,fontSize:12,fontWeight:600}}>Modifier</button>
                <button onClick={()=>removeRate(t.id)} aria-label="Supprimer le taux" style={{background:"transparent",border:`1px solid ${C.danger}40`,borderRadius:8,width:30,height:28,display:"inline-flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:C.danger}}><Trash2 size={14}/></button>
              </>}
            </div>))}</div></div>

      <div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`,marginBottom:14}}>
        <div style={{fontSize:14,fontWeight:700,marginBottom:10}}>Ajouter un taux</div>
        <div data-tour="tva-ajout" style={{display:"flex",gap:8,alignItems:"end"}}>
          <div style={{flex:1}}><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>LIBELLÉ</label>
            <Input value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="Ex: Super réduit 2,1%"/></div>
          <div style={{width:100}}><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>TAUX (%)</label>
            <Input type="number" step="0.01" value={newRate} onChange={e=>setNewRate(e.target.value)} placeholder="2.1"/></div>
          <Btn onClick={addRate} disabled={!newLabel||!newRate} style={{height:42,background:C.primary}}><Plus size={14}/> Ajouter</Btn>
        </div></div>

      <div style={{background:C.surfaceAlt,borderRadius:12,padding:14,border:`1px solid ${C.border}`}}>
        <div style={{fontSize:12,fontWeight:700,marginBottom:6}}>ℹ️ Taux de TVA légaux en France</div>
        <div style={{fontSize:10,color:C.textMuted,lineHeight:1.6}}>
          <strong>20%</strong> — Taux normal ({estEpicerie(settings)?"alcool, accessoires, arts de la table, etc.":"vêtements, accessoires, etc."})<br/>
          <strong>10%</strong> — Taux intermédiaire (restauration sur place, transports)<br/>
          <strong>5,5%</strong> — Taux réduit (alimentation, livres, énergie)<br/>
          <strong>2,1%</strong> — Taux super réduit (presse, médicaments remboursés)<br/>
          Les produits existants ne sont pas modifiés. Changez la TVA de chaque produit individuellement.</div></div>
    </div></div>);
}

/* ══════════ STORES MANAGEMENT ══════════ */
function StoresManagementScreen(){
  const{stores,setStores,users,notify,currentUser}=useApp();
  const[editStore,setEditStore]=useState(null);const[newModal,setNewModal]=useState(false);
  const[form,setForm]=useState({name:"",address:"",postalCode:"",city:"",phone:"",siret:""});
  const[storeUsers,setStoreUsers]=useState({});const[viewUsersId,setViewUsersId]=useState(null);
  const[assignModal,setAssignModal]=useState(null);const[assignUserId,setAssignUserId]=useState("");const[assignRole,setAssignRole]=useState("cashier");
  const[loading,setLoading]=useState(false);
  // Magasins DÉSACTIVÉS : affichés à part avec « Réactiver » (avant : invisibles, il fallait du SQL)
  const[inactifs,setInactifs]=useState([]);
  const chargerInactifs=useCallback(()=>{API.stores.listAvecInactifs().then(r=>setInactifs((r||[]).filter(x=>x.active===false))).catch(()=>{});},[]);
  useEffect(()=>{chargerInactifs();},[chargerInactifs,stores.length]);
  const reactiver=async(st)=>{
    if(!confirm(`Réactiver le magasin « ${st.name} » ?\n\nIl réapparaît dans la caisse ; affectez-y ensuite les vendeurs et vérifiez sa date de mise en service (Paramètres).`))return;
    try{await API.stores.reactivate(st.id);const tous=await API.stores.list();setStores(tous);chargerInactifs();notify(`Magasin ${st.name} réactivé`,"success");}
    catch(e){notify("Réactivation impossible : "+e.message,"error");}};

  // Load users for a specific store
  const loadStoreUsers=async(storeId)=>{
    try{const data=await API.stores.users(storeId);setStoreUsers(p=>({...p,[storeId]:data}));setViewUsersId(storeId);}catch(e){notify(e.message,"error");}};

  // Load users for all stores on mount
  useEffect(()=>{stores.forEach(s=>{API.stores.users(s.id).then(data=>setStoreUsers(p=>({...p,[s.id]:data}))).catch(()=>{});});},[stores]);

  const saveStore=async()=>{
    if(!form.name){notify("Nom requis","error");return;}
    setLoading(true);
    try{
      if(editStore){
        const updated=await API.stores.update(editStore.id,form);
        setStores(p=>p.map(s=>s.id===editStore.id?updated:s));
        setEditStore(null);notify("Magasin modifié","success");
      }else{
        const created=await API.stores.create(form);
        setStores(p=>[...p,created]);
        setNewModal(false);notify("Magasin créé","success");
      }
    }catch(e){notify(e.message,"error");}
    setLoading(false);};

  const deleteStore=async(id)=>{
    if(!confirm("Désactiver ce magasin ?\n\nIl disparaît de la caisse. Ses ventes et Z restent conservés (NF525) et il pourra être réactivé plus bas, dans « Magasins désactivés »."))return;
    try{await API.stores.remove(id);setStores(p=>p.filter(s=>s.id!==id));chargerInactifs();notify("Magasin désactivé","warn");}catch(e){notify(e.message,"error");}};

  const assignUser=async()=>{
    if(!assignUserId){notify("Sélectionnez un utilisateur","error");return;}
    try{
      const storeId=assignModal;
      await API.stores.assignUser(storeId,{userId:assignUserId,role:assignRole,isPrimary:false});
      // Reload users for this store
      const data=await API.stores.users(storeId);
      setStoreUsers(p=>({...p,[storeId]:data}));
      notify("Utilisateur assigné","success");setAssignModal(null);
    }catch(e){notify(e.message,"error");}};

  const removeUserFromStore=async(storeId,userId)=>{
    try{await API.stores.removeUser(storeId,userId);setStoreUsers(p=>({...p,[storeId]:(p[storeId]||[]).filter(u=>u.id!==userId)}));notify("Utilisateur retiré","warn");}catch(e){notify(e.message,"error");}};

  const openEdit=(s)=>{setForm({name:s.name||"",address:s.address||"",postalCode:s.postal_code||"",city:s.city||"",phone:s.phone||"",siret:s.siret||""});setEditStore(s);};
  const openNew=()=>{setForm({name:"",address:"",postalCode:"",city:"",phone:"",siret:""});setNewModal(true);};

  if(currentUser?.role!=="admin")return(<div style={{padding:40,textAlign:"center",color:C.textMuted}}>
    <Shield size={40} style={{marginBottom:12,opacity:0.4}}/><p style={{fontSize:14}}>Accès réservé aux administrateurs</p></div>);

  const formUI=(<div style={{display:"flex",flexDirection:"column",gap:10}}>
    <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>NOM DU MAGASIN *</label>
      <Input value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))} placeholder="Ex: Boutique Paris 11"/></div>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>ADRESSE</label>
        <Input value={form.address} onChange={e=>setForm(p=>({...p,address:e.target.value}))} placeholder="12 rue..."/></div>
      <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>CODE POSTAL</label>
        <Input value={form.postalCode} onChange={e=>setForm(p=>({...p,postalCode:e.target.value}))} placeholder="75011"/></div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>VILLE</label>
        <Input value={form.city} onChange={e=>setForm(p=>({...p,city:e.target.value}))} placeholder="Paris"/></div>
      <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>TÉLÉPHONE</label>
        <Input value={form.phone} onChange={e=>setForm(p=>({...p,phone:e.target.value}))} placeholder="01 23 45 67 89"/></div>
    </div>
    <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>SIRET</label>
      <Input value={form.siret} onChange={e=>setForm(p=>({...p,siret:e.target.value}))} placeholder="123 456 789 00012"/></div>
    <Btn onClick={saveStore} disabled={loading} style={{marginTop:6,background:C.primary}}>{loading?<span className="spin-loader"/>:editStore?"Enregistrer":"Créer le magasin"}</Btn>
  </div>);

  return(<div style={{height:"100%",overflowY:"auto",padding:24,background:C.bg}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20}}>
      <div><h2 style={{fontSize:20,fontWeight:700,letterSpacing:"-0.4px",color:C.text,margin:0}}>Gestion des magasins</h2>
        <p style={{fontSize:12,color:C.textMuted,marginTop:2}}>{stores.length} magasin{stores.length>1?"s":""} configuré{stores.length>1?"s":""}</p></div>
      <Btn data-tour="magasins-nouveau" onClick={openNew} style={{background:C.primary}}><Plus size={14}/> Nouveau magasin</Btn></div>

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(320px,1fr))",gap:16}}>
      {stores.map(s=>(<div key={s.id} style={{background:C.surface,borderRadius:14,border:`1.5px solid ${C.border}`,overflow:"hidden",transition:"all 0.2s",boxShadow:`0 1px 3px ${C.shadow}`}}>
        <div style={{padding:"16px 18px",borderBottom:`1px solid ${C.border}`}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <div style={{width:34,height:34,borderRadius:9,background:C.primaryLight,display:"flex",alignItems:"center",justifyContent:"center"}}><Store size={16} color={C.primary}/></div>
              <div><div style={{fontSize:14,fontWeight:600,color:C.text}}>{s.name}</div>
                {s.city&&<div style={{fontSize:11,color:C.textMuted}}>{s.address?`${s.address}, `:""}{s.city}</div>}</div></div>
            <div style={{display:"flex",gap:4}}>
              <button data-tour={s.id===stores[0]?.id?"magasins-modifier":undefined} onClick={()=>openEdit(s)} title="Modifier" style={{width:28,height:28,borderRadius:7,border:"none",cursor:"pointer",background:C.surfaceAlt,color:C.primary,display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.15s"}}
                onMouseEnter={e=>e.currentTarget.style.background=C.primaryLight} onMouseLeave={e=>e.currentTarget.style.background=C.surfaceAlt}><Settings size={13}/></button>
              <button onClick={()=>deleteStore(s.id)} title="Supprimer" style={{width:28,height:28,borderRadius:7,border:"none",cursor:"pointer",background:C.surfaceAlt,color:C.danger,display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.15s"}}
                onMouseEnter={e=>e.currentTarget.style.background="rgba(239,68,68,0.1)"} onMouseLeave={e=>e.currentTarget.style.background=C.surfaceAlt}><Trash2 size={13}/></button></div></div></div>
        <div style={{padding:"12px 18px",display:"flex",gap:8,flexWrap:"wrap"}}>
          {s.phone&&<span style={{fontSize:10,color:C.textMuted,background:C.surfaceAlt,padding:"3px 8px",borderRadius:6}}>{s.phone}</span>}
          {s.siret&&<span style={{fontSize:10,color:C.textMuted,background:C.surfaceAlt,padding:"3px 8px",borderRadius:6}}>SIRET: {s.siret}</span>}</div>
        {/* Users assigned to this store — always visible */}
        <div style={{padding:"0 18px 14px"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:600,color:C.textMuted}}><Users size={11} style={{marginRight:4,verticalAlign:"middle"}}/>Utilisateurs ({(storeUsers[s.id]||[]).length})</div>
            <button data-tour={s.id===stores[0]?.id?"magasins-ajouter-vendeur":undefined} onClick={()=>{setAssignModal(s.id);setAssignUserId("");setAssignRole("cashier");}} style={{fontSize:12,color:"#059669",background:"rgba(5,150,105,0.08)",padding:"0 12px",minHeight:30,borderRadius:8,border:"none",cursor:"pointer",fontWeight:600,fontFamily:"inherit"}}>
              <Plus size={13} style={{marginRight:3,verticalAlign:"middle"}}/>Ajouter</button></div>
          {(storeUsers[s.id]||[]).length===0?<div style={{fontSize:11,color:C.textMuted,padding:"6px 0",fontStyle:"italic"}}>Aucun utilisateur assigné</div>:
          <div style={{display:"flex",flexDirection:"column",gap:4}}>
            {(storeUsers[s.id]||[]).map(u=>(<div key={u.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",borderRadius:8,background:C.surfaceAlt}}>
              <div style={{width:24,height:24,borderRadius:6,background:C.primaryLight,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,color:C.primary}}>{u.name?.[0]}</div>
              <span style={{flex:1,fontSize:12,fontWeight:500}}>{u.name}</span>
              <Badge color={u.store_role==="admin"?C.primary:C.info}>{u.store_role||u.global_role}</Badge>
              {u.is_primary&&<Badge color="#059669">Principal</Badge>}
              <button onClick={()=>removeUserFromStore(s.id,u.id)} title="Retirer du magasin" aria-label="Retirer du magasin" style={{background:"transparent",border:`1px solid ${C.danger}30`,borderRadius:8,width:30,height:28,display:"inline-flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:C.danger}}><Trash2 size={14}/></button>
            </div>))}</div>}</div>
      </div>))}</div>

    {/* Edit modal */}
    {editStore&&<Modal open={true} title={`Modifier — ${editStore.name}`} onClose={()=>setEditStore(null)}>{formUI}</Modal>}
    {/* New modal */}
    {inactifs.length>0&&<div data-testid="magasins-inactifs" style={{marginTop:20}}>
      <div style={{fontSize:13,fontWeight:800,color:C.textMuted,marginBottom:8}}>Magasins désactivés ({inactifs.length})</div>
      {inactifs.map(st=><div key={st.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",borderRadius:12,border:`1.5px dashed ${C.border}`,marginBottom:6,background:C.surfaceAlt}}>
        <Store size={16} color={C.textMuted}/>
        <div style={{flex:1}}><div style={{fontSize:13,fontWeight:700,color:C.textMuted}}>{st.name}</div>
          <div style={{fontSize:11,color:C.textLight}}>{[st.address,st.postal_code,st.city].filter(Boolean).join(" ")||"Adresse non renseignée"}</div></div>
        <Btn variant="outline" onClick={()=>reactiver(st)} style={{minHeight:32,fontSize:12}}>Réactiver</Btn></div>)}
    </div>}
    {newModal&&<Modal open={true} title="Nouveau magasin" onClose={()=>setNewModal(false)}>{formUI}</Modal>}
    {/* Assign user modal */}
    {assignModal&&<Modal open={true} title={`Ajouter un utilisateur — ${stores.find(s=>s.id===assignModal)?.name||""}`} onClose={()=>setAssignModal(null)}>
      <div style={{display:"flex",flexDirection:"column",gap:12}}>
        {(()=>{const assignedIds=(storeUsers[assignModal]||[]).map(u=>u.id);const available=users.filter(u=>!assignedIds.includes(u.id));
          return available.length===0?<div style={{padding:12,textAlign:"center",color:C.textMuted,fontSize:13}}>Tous les utilisateurs sont déjà assignés à ce magasin</div>:
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>UTILISATEUR</label>
          <select value={assignUserId} onChange={e=>setAssignUserId(e.target.value)} style={{width:"100%",padding:"10px 12px",borderRadius:10,border:`1.5px solid ${C.border}`,fontSize:13,fontFamily:"inherit",background:C.surface}}>
            <option value="">Choisir un utilisateur...</option>
            {available.map(u=>(<option key={u.id} value={u.id}>{u.name} ({u.role})</option>))}
          </select></div>;})()}
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>RÔLE DANS CE MAGASIN</label>
          <select value={assignRole} onChange={e=>setAssignRole(e.target.value)} style={{width:"100%",padding:"10px 12px",borderRadius:10,border:`1.5px solid ${C.border}`,fontSize:13,fontFamily:"inherit",background:C.surface}}>
            <option value="cashier">Caissier</option>
            <option value="admin">Admin magasin</option>
          </select></div>
        <Btn onClick={assignUser} style={{background:C.primary}}>Assigner</Btn>
      </div></Modal>}
  </div>);
}

function DashboardInterface(){
  const vp=useViewport();
  const[drawerOpen,setDrawerOpen]=useState(false);
  const[sc,setScRaw]=useState(()=>{try{const saved=sessionStorage.getItem("caissepro_dash_screen");if(saved)return saved;}catch(e){}return(typeof window!=="undefined"&&window.innerWidth<=640)?"resume":"overview";});
  const setSc=useCallback((v)=>{setScRaw(v);try{sessionStorage.setItem("caissepro_dash_screen",v);}catch(e){}setDrawerOpen(false);},[]);
  const S={resume:MobileStatsScreen,overview:DashOverview,products:ProductsScreen,stock:StockScreen,gestlog:GestlogDeliveriesScreen,ventesenligne:VentesEnLigneScreen,stats:StatsScreen,returns:ReturnsHistoryScreen,customers:CustomersScreen,
    labels:LabelsScreen,users:UsersScreen,storesMgmt:StoresManagementScreen,tva:TVAScreen,giftcards:GiftCardScreen,promos:PromosScreen,tit:TechInTouchScreen,footfall:FootfallScreen,settings:SettingsScreen,fiscal:FiscalScreen,audit:AuditScreen,help:HelpDashboardScreen,exports:ExportsScreen,cashmovements:CashMovementsScreen,registersessions:RegisterSessionsScreen,prestataires:PrestatairesScreen,retoursdepot:RetoursDepotScreen};
  const Sc=S[sc]||DashOverview;
  const titles={resume:"Résumé",overview:"Dashboard",products:"Produits",stock:"Stock",gestlog:"Livraisons gestlog",ventesenligne:"Ventes en ligne",stats:"Statistiques",returns:"Retours & Avoirs",customers:"Clients",users:"Utilisateurs",storesMgmt:"Magasins",tva:"Taux de TVA",giftcards:"Cartes cadeaux",promos:"Promotions",tit:"Tech in touch",footfall:"Entrées",settings:"Paramètres",fiscal:"Fiscal NF525",audit:"Journal d'audit",help:"Aide",exports:"Exports & Factures",cashmovements:"Tiroir-caisse",registersessions:"Ouvertures & fermetures de caisse",prestataires:"Prestataires",retoursdepot:"Retours dépôt"};
  if(vp.isMobile){
    return(<div style={{display:"flex",flexDirection:"column",height:"100vh",fontFamily:"'DM Sans',system-ui,sans-serif"}}>
      <div style={{display:"flex",alignItems:"center",gap:12,padding:"10px 14px",background:"#0F172A",flexShrink:0,boxShadow:"0 2px 12px rgba(0,0,0,0.2)"}}>
        <button data-tour="nav-menu" onClick={()=>setDrawerOpen(true)} style={{width:44,height:44,borderRadius:11,border:"none",cursor:"pointer",background:"rgba(255,255,255,0.08)",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"inherit"}}><Grid size={20}/></button>
        <img src={logo} alt="" style={{width:28,height:28,objectFit:"contain"}}/>
        <div style={{color:"#fff",fontSize:16,fontWeight:700,letterSpacing:"-0.3px"}}>{titles[sc]||"Tech in Cash"}</div>
      </div>
      <TrainingBanner/><ServerHealthBanner/><ClotureRappelBanner/>
      <DashboardNav active={sc} onNav={setSc} vp={vp} mobileOpen={drawerOpen} onCloseMobile={()=>setDrawerOpen(false)}/>
      <div style={{flex:1,overflow:"hidden"}}><ErrorBoundary><Suspense fallback={<ChargementEcran/>}><Sc onNav={setSc}/></Suspense></ErrorBoundary></div></div>);
  }
  return(<div style={{display:"flex",flexDirection:"column",height:"100vh",fontFamily:"'DM Sans',system-ui,sans-serif"}}><TrainingBanner/><ServerHealthBanner/><ClotureRappelBanner/>
    <div style={{display:"flex",flex:1,minHeight:0}}><DashboardNav active={sc} onNav={setSc} vp={vp}/><div style={{flex:1,overflow:"hidden"}}><ErrorBoundary><Suspense fallback={<ChargementEcran/>}><Sc onNav={setSc}/></Suspense></ErrorBoundary></div></div></div>);
}

function AppContent(){const{currentUser,mode}=useApp();if(!currentUser)return<LoginScreen/>;return mode==="cashier"?<CashierInterface/>:<DashboardInterface/>;}

export { TrainingBanner, CashierNav, CashierInterface, UsersScreen, DashboardNav, DashOverview, TVAScreen, DashboardInterface, AppContent };
