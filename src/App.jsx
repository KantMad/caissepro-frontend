// ═══════════════════════════════════════════════════════════════
// Tech in Cash — Application Entry Point (Orchestrator)
// ═══════════════════════════════════════════════════════════════
import React,{useState,useEffect,useCallback} from "react";
import AppProvider from "./context.jsx";
import { ErrorBoundary, ToastContainer } from "./ui.jsx";
import { AppContent } from "./nav.jsx";
import { GuideProvider } from "./guide/Guide.jsx";
import { C } from "./constants.jsx";

/* ══════════ Manual Payment Confirmation Modal ══════════ */
function ManualPaymentModal(){
  const[req,setReq]=useState(null);
  useEffect(()=>{
    const handler=(e)=>setReq(e.detail);
    window.addEventListener('caissepro:payment-manual',handler);
    return()=>window.removeEventListener('caissepro:payment-manual',handler);
  },[]);
  const confirm=useCallback(()=>{
    if(req?.resolve)req.resolve({success:true,status:'approved',authCode:'MANUAL',manual:true});
    setReq(null);
  },[req]);
  const cancel=useCallback(()=>{
    if(req?.resolve)req.resolve({success:false,status:'cancelled',error:'Annule par le caissier'});
    setReq(null);
  },[req]);
  if(!req)return null;
  return(<div style={{position:'fixed',inset:0,zIndex:99998,background:'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center',animation:'fadeIn 0.2s ease-out'}}>
    <div style={{background:'#fff',borderRadius:20,padding:32,maxWidth:420,width:'90%',boxShadow:'0 24px 48px rgba(0,0,0,0.2)',animation:'modalPop 0.25s ease-out'}}>
      <div style={{textAlign:'center',marginBottom:24}}>
        <div style={{width:56,height:56,borderRadius:16,background:C.primary+'15',display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 16px'}}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth="2"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
        </div>
        <h3 style={{fontSize:18,fontWeight:700,color:C.text,marginBottom:8}}>{req.type||'Paiement'}</h3>
        <div style={{fontSize:36,fontWeight:800,color:C.primary,marginBottom:8}}>{(req.amount||0).toFixed(2)} EUR</div>
        <p style={{color:C.textLight,fontSize:14,lineHeight:1.5}}>{req.message||'Effectuez le paiement sur le TPE puis confirmez'}</p>
      </div>
      <div style={{display:'flex',gap:12}}>
        <button onClick={cancel} style={{flex:1,padding:'14px 20px',borderRadius:12,border:`1px solid ${C.border}`,background:'#fff',color:C.textLight,fontWeight:600,fontSize:15,cursor:'pointer'}}>{req.raison?'Non passé':'Annuler'}</button>
        <button onClick={confirm} style={{flex:2,padding:'14px 20px',borderRadius:12,border:'none',background:C.primary,color:'#fff',fontWeight:700,fontSize:15,cursor:'pointer',boxShadow:`0 4px 12px ${C.primary}40`}}>{req.raison?(req.type==='Remboursement'?'Remboursé sur le TPE':'Accepté sur le TPE'):'Confirmer le paiement'}</button>
      </div>
    </div>
  </div>);
}

/* ══════════ TPE sans réponse : qu'affiche le TPE ? ══════════ */
// Remplace la confirmation du navigateur « OK / Annuler » (peu claire, CAISSE-25). Voir questionTpe (context.jsx).
export function TpeQuestionModal(){
  const[req,setReq]=useState(null);
  useEffect(()=>{
    const handler=(e)=>{if(e.detail){e.detail.pris=true;setReq(e.detail);}};
    window.addEventListener('caissepro:tpe-question',handler);
    return()=>window.removeEventListener('caissepro:tpe-question',handler);
  },[]);
  if(!req)return null;
  const repondre=(v)=>{req.resolve(v);setReq(null);};
  // Paiement en deux cartes : la suivante n'est pas passée, la première est déjà débitée
  if(req.type==='carte-suivante')return(<div data-testid="carte-suivante" style={{position:'fixed',inset:0,zIndex:99999,background:'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center'}}>
    <div style={{background:'#fff',borderRadius:20,padding:26,maxWidth:440,width:'92%',boxShadow:'0 24px 48px rgba(0,0,0,0.2)'}}>
      <h3 style={{fontSize:18,fontWeight:800,color:C.text,margin:'0 0 4px',textAlign:'center'}}>Carte non passée</h3>
      <div style={{fontSize:30,fontWeight:800,color:C.primary,textAlign:'center',marginBottom:8}}>{(req.montant||0).toFixed(2)} €</div>
      <p style={{color:C.textLight,fontSize:14,lineHeight:1.5,textAlign:'center',margin:'0 0 16px'}}>{req.erreur}<br/><b>{(req.dejaDebite||0).toFixed(2)} € sont déjà payés par l'autre carte.</b></p>
      <button data-testid="carte-reessayer" onClick={()=>repondre(true)} style={{width:'100%',padding:'14px 16px',borderRadius:12,border:'none',background:C.primary,color:'#fff',fontWeight:700,fontSize:15,cursor:'pointer',marginBottom:10,textAlign:'left'}}>
        Réessayer {(req.montant||0).toFixed(2)} €<div style={{fontSize:12,fontWeight:500,opacity:.9}}>Même carte ou une autre. La première carte n'est pas débitée à nouveau</div></button>
      <button data-testid="carte-annuler" onClick={()=>repondre(false)} style={{width:'100%',padding:'14px 16px',borderRadius:12,border:`1.5px solid ${C.border}`,background:'#fff',color:C.text,fontWeight:700,fontSize:15,cursor:'pointer',textAlign:'left'}}>
        Annuler la vente<div style={{fontSize:12,fontWeight:500,color:C.textMuted}}>{(req.dejaDebite||0).toFixed(2)} € à rembourser sur la première carte, le panier reste</div></button>
    </div>
  </div>);
  return(<div data-testid="tpe-question" style={{position:'fixed',inset:0,zIndex:99999,background:'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center'}}>
    <div style={{background:'#fff',borderRadius:20,padding:26,maxWidth:440,width:'92%',boxShadow:'0 24px 48px rgba(0,0,0,0.2)'}}>
      <h3 style={{fontSize:18,fontWeight:800,color:C.text,margin:'0 0 4px',textAlign:'center'}}>{req.titre}</h3>
      <div style={{fontSize:30,fontWeight:800,color:C.primary,textAlign:'center',marginBottom:8}}>{(req.montant||0).toFixed(2)} €</div>
      <p style={{color:C.textLight,fontSize:14,lineHeight:1.5,textAlign:'center',margin:'0 0 16px'}}>Regardez l'écran et le ticket du TPE. Qu'est-ce qu'il affiche ?</p>
      <button data-testid="tpe-accepte" onClick={()=>repondre(true)} style={{width:'100%',padding:'14px 16px',borderRadius:12,border:'none',background:C.primary,color:'#fff',fontWeight:700,fontSize:15,cursor:'pointer',marginBottom:10,textAlign:'left'}}>
        ✓ Paiement accepté<div style={{fontSize:12,fontWeight:500,opacity:.9}}>Le ticket client du TPE est imprimé → la vente est enregistrée</div></button>
      <button data-testid="tpe-non-passe" onClick={()=>repondre(false)} style={{width:'100%',padding:'14px 16px',borderRadius:12,border:`1.5px solid ${C.border}`,background:'#fff',color:C.text,fontWeight:700,fontSize:15,cursor:'pointer',textAlign:'left'}}>
        ✗ Paiement non passé<div style={{fontSize:12,fontWeight:500,color:C.textMuted}}>Refusé, annulé ou rien à l'écran → la vente est abandonnée, le panier reste</div></button>
    </div>
  </div>);
}

/* ══════════ Attente TPE (paiement carte en cours) ══════════ */
// Apres 20 s sans reponse, bouton « Le TPE ne repond pas » : evite d'attendre 3 min (TPE wifi muet).
export function TpeWaitModal(){
  const[req,setReq]=useState(null);
  const[now,setNow]=useState(Date.now());
  useEffect(()=>{
    const handler=(e)=>{setReq(e.detail);setNow(Date.now());};
    window.addEventListener('caissepro:tpe-wait',handler);
    return()=>window.removeEventListener('caissepro:tpe-wait',handler);
  },[]);
  useEffect(()=>{if(!req)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[req]);
  if(!req)return null;
  const s=Math.max(0,Math.floor((now-req.startedAt)/1000));
  return(<div style={{position:'fixed',inset:0,zIndex:99990,background:'rgba(0,0,0,0.45)',display:'flex',alignItems:'center',justifyContent:'center'}}>
    <div style={{background:'#fff',borderRadius:20,padding:28,maxWidth:420,width:'90%',textAlign:'center',boxShadow:'0 24px 48px rgba(0,0,0,0.2)'}}>
      <h3 style={{fontSize:17,fontWeight:700,color:C.text,marginBottom:6}}>Paiement sur le TPE</h3>
      <div style={{fontSize:32,fontWeight:800,color:C.primary,marginBottom:6}}>{(req.amount||0).toFixed(2)} EUR</div>
      <p style={{color:C.textLight,fontSize:13,lineHeight:1.5,marginBottom:4}}>Le client suit les instructions sur le TPE.</p>
      <p style={{color:C.textMuted,fontSize:12}}>En attente depuis {s} s</p>
      {/* Après 5 s (évite un clic involontaire) : le caissier dit ce qu'affiche le TPE sans attendre
          la réponse de la liaison caisse-TPE (MCS 15/12/2026 : liaison qui saute, paiement passé). */}
      {s>=5&&<div style={{display:'flex',flexDirection:'column',gap:8,marginTop:16}}>
        <button data-testid="tpe-deja-passe" onClick={()=>req.abort?.('accepte')} style={{width:'100%',padding:'13px 18px',borderRadius:12,border:'none',background:C.primary,color:'#fff',fontWeight:700,fontSize:14,cursor:'pointer'}}>Paiement déjà passé sur le TPE</button>
        <button data-testid="tpe-non-passe" onClick={()=>req.abort?.('refuse')} style={{width:'100%',padding:'13px 18px',borderRadius:12,border:`1px solid ${C.border}`,background:'#fff',color:C.text,fontWeight:700,fontSize:14,cursor:'pointer'}}>Paiement non passé</button>
        <span style={{fontSize:11,color:C.textMuted}}>Regardez l'écran et le ticket du TPE avant de choisir.</span></div>}
    </div>
  </div>);
}

/* ══════════ APP ══════════ */
export default function App(){
  return(<ErrorBoundary><AppProvider><GuideProvider><AppContent/></GuideProvider><ToastContainer/><TpeWaitModal/><ManualPaymentModal/><TpeQuestionModal/>
    <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;0,9..40,800;0,9..40,900&display=swap');
      *{margin:0;padding:0;box-sizing:border-box}
      :root{--cart-w:380px;--nav-w:72px;--bottomnav-h:0px;--tap:44px;--pad:20px;--pad-sm:14px;--gap:14px;--gap-sm:10px;--radius:14px;--radius-sm:10px;--card-min:155px;--prod-cols:5;--font-base:13px;--topbar-pad:12px 20px;--cart-pad:16px 20px 12px;--cart-item-pad:12px;--total-pad:16px;--btn-h:52px;--btn-font:14px}
      html,body,#root{height:100%;min-height:100vh;background:${C.bg}}
      body{font-family:'DM Sans',system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;color:${C.text};font-size:var(--font-base);letter-spacing:-0.01em}
      ::-webkit-scrollbar{width:5px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:${C.borderDark};border-radius:4px}::-webkit-scrollbar-thumb:hover{background:${C.textLight}}
      @keyframes slideIn{from{transform:translateX(40px);opacity:0}to{transform:translateX(0);opacity:1}}
      @keyframes slideDown{from{transform:translateY(-100%);opacity:0}to{transform:translateY(0);opacity:1}}
      @keyframes slideUp{from{transform:translateY(100%);opacity:0.5}to{transform:translateY(0);opacity:1}}
      @keyframes slideInLeft{from{transform:translateX(-100%)}to{transform:translateX(0)}}
      @keyframes slideInRight{from{transform:translateX(100%)}to{transform:translateX(0)}}
      @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
      @keyframes fadeIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
      @keyframes modalPop{from{opacity:0;transform:scale(0.95) translateY(8px)}to{opacity:1;transform:scale(1) translateY(0)}}
      @keyframes successPulse{0%{transform:scale(0.8);opacity:0}50%{transform:scale(1.05)}100%{transform:scale(1);opacity:1}}
      @keyframes checkDraw{from{stroke-dashoffset:20}to{stroke-dashoffset:0}}
      .spin-loader{display:inline-block;width:15px;height:15px;border:2px solid rgba(255,255,255,0.25);border-top-color:#fff;border-radius:50%;animation:spin 0.6s linear infinite}
      button:active{transform:scale(0.97)!important}button{transition:all 0.2s cubic-bezier(0.16,1,0.3,1)}
      input:focus,select:focus,textarea:focus{outline:none;border-color:${C.primary}!important;box-shadow:0 0 0 3px ${C.primary}10!important}
      ::selection{background:${C.primary}15;color:${C.primaryDark}}
      select{cursor:pointer;font-family:inherit}
      @media print{body *{visibility:hidden!important}[data-print-receipt],[data-print-receipt] *{visibility:visible!important}
        [data-print-receipt]{position:absolute!important;left:0!important;top:0!important;width:72mm!important;padding:4mm!important;background:#fff!important;border:none!important;box-shadow:none!important;border-radius:0!important}
        @page{size:72mm auto;margin:2mm}}
      @media (max-width:1024px){.hide-md{display:none!important}}
      @media (max-width:1366px){:root{--cart-w:340px;--pad:16px;--pad-sm:12px;--gap:10px;--gap-sm:8px;--card-min:140px;--prod-cols:4;--font-base:12px;--topbar-pad:10px 16px;--cart-pad:12px 16px 10px;--cart-item-pad:10px;--total-pad:12px;--btn-h:46px;--btn-font:13px}}
      @media (max-width:1024px){:root{--cart-w:300px;--nav-w:64px;--pad:14px;--pad-sm:10px;--gap:10px;--gap-sm:6px;--radius:10px;--radius-sm:8px;--card-min:130px;--prod-cols:4;--font-base:12px;--topbar-pad:8px 14px;--cart-pad:10px 14px 8px;--cart-item-pad:9px;--total-pad:10px;--btn-h:48px;--btn-font:13px}}
      /* ── Téléphone : nav passe en bas, panier en panneau plein écran ── */
      @media (max-width:640px){:root{--cart-w:100%;--nav-w:0px;--bottomnav-h:60px;--pad:12px;--pad-sm:10px;--gap:10px;--gap-sm:8px;--radius:14px;--radius-sm:10px;--card-min:150px;--prod-cols:2;--font-base:13px;--topbar-pad:10px 12px;--cart-pad:14px 14px 10px;--cart-item-pad:12px;--total-pad:14px;--btn-h:52px;--btn-font:15px}
        input,select,textarea{font-size:16px!important}/* évite le zoom auto iOS sur focus */
        /* ── Tableaux → cartes empilées (.rtable) ── */
        .rtable thead{display:none}
        .rtable,.rtable tbody,.rtable tr,.rtable td{display:block;width:100%}
        .rtable tr{border:1px solid ${C.border};border-radius:12px;margin:0 0 10px;padding:8px 12px;background:${C.surface};box-shadow:0 1px 3px ${C.shadow}}
        .rtable td{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:6px 0!important;border:0!important;text-align:right;min-height:0}
        .rtable td::before{content:attr(data-label);font-weight:600;color:${C.textMuted};font-size:11px;text-align:left;white-space:nowrap;flex-shrink:0}
        .rtable td:first-child{text-align:left;font-size:15px;font-weight:700;border-bottom:1px solid ${C.border}!important;padding-bottom:8px!important;margin-bottom:4px}
        .rtable td:first-child::before{display:none}
        .rtable td:empty{display:none}}
      @media (max-width:380px){:root{--card-min:130px}}
      /* ── Tactile (Sunmi, tablettes) : agrandir les contrôles du panier même sur grand écran ── */
      @media (pointer:coarse){
        .cart-panel button{min-height:42px}
        .cart-panel input,.cart-panel select{min-height:42px;font-size:15px!important}
        /* En-tête panier : contrôles compacts (vendeur, client, code promo, attente) */
        .cart-header button{min-height:32px}
        .cart-header input,.cart-header select{min-height:32px!important;font-size:12px!important}
      }`}</style>
  </AppProvider></ErrorBoundary>);
}
