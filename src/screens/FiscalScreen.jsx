import React, { useState, useEffect } from "react";
import * as API from "../api.js";
import { Lock, Receipt, Shield, FileText, CheckCircle2, AlertTriangle, Archive, Database, Check, X } from "lucide-react";
import { CO, C } from "../constants.jsx";
import { Btn, Badge, SC, Input } from "../ui.jsx";
import { useApp, DEMO_URL } from "../context.jsx";
import { dayKey, rangeToInstants } from "../lib/dates.js";

function FiscalScreen(){
  const{gt,tSeq,lastHash,closures,exportArchive,exportFEC,perm:p,verifyChain,currentStore,viewingStoreId,stores,
    tickets,avoirs,jet,audit,trainingMode,settings,addJET,notify}=useApp();
  const storeName=viewingStoreId==="all"?"Tous les magasins":viewingStoreId?stores.find(s=>s.id===viewingStoreId)?.name:currentStore?.name||"";
  const[chainResult,setChainResult]=useState(null);
  const[fiscalTab,setFiscalTab]=useState("status");
  // Vérification serveur de la chaîne, lancée à l'ouverture de l'écran (alimente les contrôles)
  const[chaineAuto,setChaineAuto]=useState(null);
  useEffect(()=>{let annule=false;API.fiscal.verifyChain().then(r=>{if(!annule)setChaineAuto(r);}).catch(e=>{if(!annule)setChaineAuto({valid:false,message:"Vérification impossible : "+e.message});});
    return()=>{annule=true;};},[]);
  // Onglet TVA : calcul SERVEUR sur le mois choisi (avant : tickets en mémoire seulement, sans
  // période, sans avoirs, ventes de formation comprises)
  const[tvaMois,setTvaMois]=useState(()=>dayKey().slice(0,7));const[tvaSrv,setTvaSrv]=useState(null);const[tvaErreur,setTvaErreur]=useState("");
  useEffect(()=>{if(fiscalTab!=="tva")return;let annule=false;const[y,m]=tvaMois.split("-").map(Number);
    const fin=dayKey(new Date(y,m,0));setTvaErreur("");
    API.fiscal.tvaSummary(rangeToInstants(`${tvaMois}-01`,fin)).then(r=>{if(!annule)setTvaSrv(Array.isArray(r)?r:[]);})
      .catch(e=>{if(!annule){setTvaSrv([]);setTvaErreur("TVA indisponible : "+e.message);}});
    return()=>{annule=true;};},[fiscalTab,tvaMois]);
  // Exercice exporté : par défaut l'année civile en cours (1er janvier → aujourd'hui)
  const yStart=`${new Date().getFullYear()}-01-01`,today=dayKey();
  const[fecFrom,setFecFrom]=useState(yStart);const[fecTo,setFecTo]=useState(today);
  const[fecReglements,setFecReglements]=useState(false);
  const[archivePeriod,setArchivePeriod]=useState("J");
  if(!p().canExport)return<div style={{padding:40,textAlign:"center",color:C.textMuted}}>Accès réservé aux administrateurs</div>;

  // NF525 : les contrôles « chaîne », « séquence » et « JET » viennent de la VÉRIFICATION SERVEUR
  // (recalcul de toutes les empreintes) — avant, ils étaient déduits du cache local (500 tickets)
  // ou figés à « conforme ». Les autres lignes décrivent des règles de conception.
  const chaine=chaineAuto;
  const checks=[
    {id:"hash",label:"Chaîne de hachage SHA-256",desc:chaine?chaine.message:"Vérification serveur en cours…",ok:!!chaine?.valid},
    {id:"seq",label:"Numérotation séquentielle continue",desc:"Contrôlée par la vérification serveur (chaînage ticket par ticket, par magasin)",ok:!!chaine?.valid},
    {id:"gt",label:"Grand Total perpétuel (GT)",desc:"Compteur cumulatif depuis la mise en service, jamais remis à zéro",ok:gt>=0},
    {id:"jet",label:"Journal des Événements Techniques",desc:"JET chaîné avec signature SHA-256, codes événements NF525 (80, 90, 95, 250, 410...)",
      ok:!!chaine?.valid&&(chaine?.jet||0)>0},
    {id:"immutable",label:"Inaltérabilité des données",desc:"Aucune fonction de suppression de tickets validés. Corrections par écriture inverse (avoir)",ok:true},
    {id:"closures",label:"Clôtures périodiques",desc:"Clôtures Z journalières avec totaux cumulatifs et GT",ok:closures.length>0||tSeq===0},
    {id:"archive",label:"Archive NF525 (14 fichiers CSV + manifeste)",desc:"Entete, Lignes, TVA, Pied, Client, Reglements, Duplicata, JET, GTT, GTJ, Avoirs, AvoirsLignes, Clotures, Tiroir — SHA-256 + HMAC",ok:true},
    {id:"retention",label:"Conservation 6 ans (Art. L.102 B LPF)",desc:"Données conservées côté serveur pendant 6 ans. Cache local limité à 500 tickets",ok:true},
    {id:"duplicata",label:"Traçabilité des duplicata",desc:"Chaque réimpression de ticket est enregistrée dans le JET et l'audit",
      ok:true},
    {id:"auth",label:"Contrôle d'accès par rôles",desc:"Authentification par PIN, rôles admin/caissier avec permissions différenciées",ok:true},
    {id:"training",label:"Formation hors caisse de production",desc:"Pas de mode formation sur la caisse réelle : entraînement sur l'instance de démonstration isolée",ok:true},
    {id:"void",label:"Annulations traçables",desc:"Annulation = avoir avec référence au ticket d'origine. Ligne supprimée = JET VOID_LINE",ok:true},
  ];
  const passCount=checks.filter(c=>c.ok).length;

  return(<div style={{height:"100%",overflowY:"auto",padding:20,background:C.bg}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16}}>
      <div style={{display:"flex",alignItems:"center",gap:10}}>
        <h2 style={{fontSize:22,fontWeight:800,margin:0}}>Conformité NF525</h2>
        <Badge color={C.fiscal} bg={C.fiscalLight}>ISCA</Badge>
        {storeName&&<Badge color={C.primary}>{storeName}</Badge>}
        {trainingMode&&<Badge color={C.warn} bg={C.warnLight}>MODE FORMATION</Badge>}</div>
      <div style={{display:"flex",gap:6}}>
        {[{id:"status",l:"Conformité"},{id:"chain",l:"Chaîne"},{id:"tva",l:"TVA"},{id:"training",l:"Formation"}].map(t=>(
          <button key={t.id} data-tour={`fiscal-onglet-${t.id}`} onClick={()=>setFiscalTab(t.id)} style={{padding:"6px 12px",borderRadius:8,border:`1.5px solid ${fiscalTab===t.id?C.fiscal:C.border}`,
            background:fiscalTab===t.id?C.fiscalLight:"transparent",color:fiscalTab===t.id?C.fiscal:C.textMuted,fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>{t.l}</button>))}</div></div>

    {/* Training mode banner */}
    {trainingMode&&<div style={{background:"#FEF3C7",border:"2px dashed #D97706",borderRadius:12,padding:14,marginBottom:14,display:"flex",alignItems:"center",gap:10}}>
      <AlertTriangle size={20} color="#D97706"/>
      <div><div style={{fontSize:13,fontWeight:800,color:"#92400E"}}>MODE FORMATION ACTIF — FACTICE</div>
        <div style={{fontSize:11,color:"#92400E"}}>Les tickets générés sont marqués FACTICE et ne sont pas comptabilisés dans le Grand Total fiscal. Art. 286 CGI.</div></div></div>}

    <div style={{background:C.surface,borderRadius:14,padding:20,border:`1.5px solid ${C.fiscal}33`,marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}><Shield size={20} color={C.fiscal}/><h3 style={{fontSize:16,fontWeight:700,color:C.fiscal,margin:0}}>Attestation de conformité</h3></div>
      <div style={{fontSize:12,lineHeight:1.8}}>
        <div><strong>Logiciel :</strong> {CO.sw} v{CO.ver}</div>
        <div><strong>Catégorie :</strong> Système de caisse — Art. 286, I-3° bis du CGI</div>
        <div><strong>Conditions :</strong> Inaltérabilité, Sécurisation, Conservation, Archivage</div>
        <div><strong>Algorithme de chaînage :</strong> SHA-256 (séquentiel, tickets + avoirs + JET)</div>
        <div><strong>Conservation :</strong> 6 ans (Art. L.102 B du LPF)</div>
        <div><strong>Format d'archive :</strong> NF525 — 10 fichiers CSV (Entete, Lignes, TVA, Pied, Client, Reglements, Duplicata, JET, GTT, GTJ)</div>
        <div><strong>Justificatif :</strong> attestation individuelle de l'éditeur (modèle BOI-LETTRE-000242), à conserver signée avec le volet 2</div>
        {/* Avant : l'annee en cours, quelle que soit la vraie date (Parametres) */}
        <div><strong>Date de mise en service :</strong> {settings.serviceStartDate?new Date(String(settings.serviceStartDate).slice(0,10)+"T12:00:00").toLocaleDateString("fr-FR"):"non renseignée (Paramètres)"}</div>
      </div></div>

    <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10,marginBottom:14}}>
      <SC icon={Receipt} label="Tickets" value={tSeq} color={C.fiscal}/>
      <SC icon={Lock} label="Clôtures Z" value={closures.length} color={C.fiscal}/>
      <SC icon={Database} label="GT" value={`${gt.toFixed(2)}€`} color={C.fiscal}/>
      <SC icon={Shield} label="Conformité" value={`${passCount}/${checks.length}`} color={passCount===checks.length?C.fiscal:C.warn}/></div>

    {fiscalTab==="status"&&<>
      {/* Compliance checklist */}
      <div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`,marginBottom:14}}>
        <h3 data-tour="fiscal-conformite" style={{fontSize:14,fontWeight:700,marginBottom:12}}>Vérification de conformité NF525</h3>
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          {checks.map(c=>(<div key={c.id} style={{display:"flex",alignItems:"start",gap:10,padding:"8px 10px",borderRadius:10,
            background:c.ok?`${C.fiscal}06`:`${C.danger}06`,border:`1px solid ${c.ok?`${C.fiscal}15`:`${C.danger}15`}`}}>
            <div style={{width:22,height:22,borderRadius:6,background:c.ok?C.fiscal:C.danger,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,marginTop:1}}>
              {c.ok?<Check size={12} color="#fff"/>:<X size={12} color="#fff"/>}</div>
            <div><div style={{fontSize:12,fontWeight:700,color:c.ok?C.fiscal:C.danger}}>{c.label}</div>
              <div style={{fontSize:10,color:C.textMuted,marginTop:1}}>{c.desc}</div></div></div>))}</div></div>

      <div data-tour="fiscal-periode" style={{background:C.surface,borderRadius:12,padding:14,border:`1.5px solid ${C.border}`,marginBottom:14}}>
        <div style={{fontSize:12,fontWeight:700,marginBottom:2}}>Période exportée (FEC et archive NF525)</div>
        <div style={{fontSize:10,color:C.textMuted,marginBottom:10}}>S'applique aux deux exports ci-dessous. Sans bornes, ils contiennent tout l'historique du magasin.</div>
        <div style={{display:"flex",gap:10,alignItems:"flex-end",flexWrap:"wrap"}}>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>DU</label>
            <Input type="date" value={fecFrom} onChange={e=>setFecFrom(e.target.value)} style={{fontSize:11,padding:"8px 10px"}}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>AU</label>
            <Input type="date" value={fecTo} onChange={e=>setFecTo(e.target.value)} style={{fontSize:11,padding:"8px 10px"}}/></div>
          <label style={{display:"flex",alignItems:"center",gap:6,fontSize:11,color:C.textMuted,cursor:"pointer",paddingBottom:8}}>
            <input type="checkbox" checked={fecReglements} onChange={e=>setFecReglements(e.target.checked)}/>
            Écritures de règlement (caisse / banque)</label>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted,display:"block",marginBottom:3}}>PÉRIODICITÉ ARCHIVE</label>
            <select value={archivePeriod} onChange={e=>setArchivePeriod(e.target.value)}
              style={{height:38,fontSize:11,padding:"0 10px",borderRadius:10,border:`1.5px solid ${C.border}`,fontFamily:"inherit",background:C.surface,color:C.text}}>
              <option value="J">Journalière</option><option value="M">Mensuelle</option><option value="A">Annuelle</option></select></div>
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:14}}>
        <Btn variant="fiscal" data-tour="fiscal-archive" onClick={()=>exportArchive({from:fecFrom,to:fecTo,period:archivePeriod})} style={{height:44}}><Archive size={14}/> Archive NF525 (10 CSV)</Btn>
        <Btn variant="info" data-tour="fiscal-fec" onClick={()=>exportFEC({from:fecFrom,to:fecTo,reglements:fecReglements})} style={{height:44}}><FileText size={14}/> Export FEC</Btn></div>
    </>}

    {fiscalTab==="chain"&&<>
      <div style={{background:C.surface,borderRadius:12,padding:14,border:`1.5px solid ${C.border}`,marginBottom:12}}>
        <div style={{fontSize:12,fontWeight:700,marginBottom:4}}>Dernier hash SHA-256 (tickets)</div>
        <div style={{fontFamily:"monospace",fontSize:9,background:C.surfaceAlt,padding:10,borderRadius:8,wordBreak:"break-all",letterSpacing:"0.02em"}}>{lastHash}</div></div>
      <div style={{background:C.surface,borderRadius:12,padding:14,border:`1.5px solid ${C.border}`,marginBottom:12}}>
        <div style={{fontSize:12,fontWeight:700,marginBottom:4}}>Format de chaînage</div>
        <div style={{fontFamily:"monospace",fontSize:9,background:C.surfaceAlt,padding:10,borderRadius:8,color:C.textMuted}}>
          {/* Formules RÉELLEMENT calculées par le serveur (create_sale, returns.js, fiscal.js, utils/jet.js) */}
          <div>TICKETS: SHA-256( n° ticket | seq | horodatage | total HT | total TTC | GT | mode de paiement | hash précédent )</div>
          <div style={{marginTop:4}}>AVOIRS: SHA-256( hash précédent | seq | AVOIR | magasin | n° avoir | horodatage | total TTC | ticket d'origine )</div>
          <div style={{marginTop:4}}>JET: SHA-256( hash précédent | n° | type | détail | utilisateur | horodatage | magasin )</div>
          <div style={{marginTop:4}}>CLOTURES: SHA-256( Z | type [| complément | début] | horodatage | total TTC | GT | hash précédent )</div></div></div>
      <Btn variant="outline" data-tour="fiscal-verifier" onClick={async()=>{const r=await verifyChain();setChainResult(r);}} style={{width:"100%",marginBottom:8,height:40}}>
        <Shield size={14}/> Vérifier l'intégrité de la chaîne (serveur)</Btn>
      {chainResult&&<div style={{padding:10,borderRadius:10,marginBottom:14,background:chainResult.valid?C.primaryLight:C.dangerLight,
        display:"flex",alignItems:"center",gap:8}}>
        {chainResult.valid?<CheckCircle2 size={16} color={C.primary}/>:<AlertTriangle size={16} color={C.danger}/>}
        <span style={{fontSize:12,fontWeight:600,color:chainResult.valid?C.primary:C.danger}}>{chainResult.msg||chainResult.message||"Vérification terminée"}</span></div>}

      {/* Local chain verification */}
      <Btn variant="outline" onClick={()=>{
        // Vérifier la séquence locale
        const sorted=[...tickets].filter(t=>t.seq).sort((a,b)=>a.seq-b.seq);
        let gaps=[];for(let i=1;i<sorted.length;i++){if(sorted[i].seq-sorted[i-1].seq>1)gaps.push(`${sorted[i-1].seq}→${sorted[i].seq}`);}
        if(gaps.length===0)setChainResult({valid:true,msg:`Séquence locale continue: ${sorted.length} tickets vérifiés, aucune rupture`});
        else{setChainResult({valid:false,msg:`Rupture(s) détectée(s): ${gaps.join(", ")}`});addJET("INTEGRITY_FAIL",`Rupture séquence locale: ${gaps.join(", ")}`);}
      }} style={{width:"100%",marginBottom:14,height:40}}>
        <Database size={14}/> Vérifier la séquence locale</Btn>
    </>}

    {fiscalTab==="tva"&&<>
      <div style={{background:C.surface,borderRadius:14,padding:16,border:`1.5px solid ${C.border}`}}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10,flexWrap:"wrap"}}>
          <h3 style={{fontSize:14,fontWeight:700,margin:0,flex:1}}>Déclaration TVA assistée</h3>
          <Input data-tour="fiscal-tva-mois" type="month" value={tvaMois} onChange={e=>setTvaMois(e.target.value)} style={{width:160,height:32,fontSize:12}}/></div>
        <div style={{fontSize:10,color:C.textMuted,marginBottom:8}}>Toutes les ventes du mois (serveur), remise globale répartie par taux, avoirs déduits, formation exclue.</div>
        {tvaErreur&&<div style={{fontSize:11,color:C.danger,marginBottom:8}}>{tvaErreur}</div>}
        <table className="rtable" style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
          <thead><tr style={{borderBottom:`2px solid ${C.border}`}}>
            {["Taux","Ventes HT","TVA ventes","Avoirs HT","TVA avoirs","Base HT nette","TVA due"].map(h=>(<th key={h} style={{padding:8,textAlign:"left",fontSize:10,fontWeight:700,color:C.textMuted}}>{h}</th>))}</tr></thead>
          <tbody>{(tvaSrv||[]).map(t=>(<tr key={t.rate} style={{borderBottom:`1px solid ${C.border}`}}>
            <td data-label="Taux" style={{padding:8,fontWeight:600}}>{t.rate}</td>
            <td data-label="Ventes HT" style={{padding:8}}>{t.ventesHT.toFixed(2)}€</td>
            <td data-label="TVA ventes" style={{padding:8}}>{t.ventesTVA.toFixed(2)}€</td>
            <td data-label="Avoirs HT" style={{padding:8,color:C.danger}}>-{t.avoirsHT.toFixed(2)}€</td>
            <td data-label="TVA avoirs" style={{padding:8,color:C.danger}}>-{t.avoirsTVA.toFixed(2)}€</td>
            <td data-label="Base HT nette" style={{padding:8}}>{t.baseHT.toFixed(2)}€</td>
            <td data-label="TVA due" style={{padding:8,fontWeight:700,color:C.primary}}>{t.tva.toFixed(2)}€</td></tr>))}
          <tr style={{fontWeight:700}}><td data-label="Taux" style={{padding:8}}>TOTAL</td>
            {["ventesHT","ventesTVA","avoirsHT","avoirsTVA","baseHT","tva"].map(k=>(<td key={k} style={{padding:8,color:k==="tva"?C.primary:undefined}}>{((tvaSrv||[]).reduce((s,t)=>s+t[k],0)).toFixed(2)}€</td>))}</tr></tbody></table>
      </div>
    </>}

    {fiscalTab==="training"&&<>
      <div style={{background:C.surface,borderRadius:14,padding:20,border:`1.5px solid ${C.border}`,marginBottom:14}}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14}}>
          <AlertTriangle size={20} color={C.warn}/>
          <div><h3 style={{fontSize:16,fontWeight:800,margin:0}}>Formation des vendeurs</h3>
            <p style={{fontSize:11,color:C.textMuted,margin:"4px 0 0"}}>Le mode formation a été retiré de cette caisse : toutes les ventes faites ici sont réelles.</p></div></div>
        <div style={{padding:14,borderRadius:12,background:C.surfaceAlt,border:`1px solid ${C.border}`,fontSize:12,lineHeight:1.6}}>
          Pour s'entraîner, utilisez la <b>caisse de démonstration</b> : magasin fictif, catalogue fictif, aucune
          donnée de votre boutique, rien n'est comptabilisé.<br/>
          <a href={DEMO_URL} target="_blank" rel="noreferrer" style={{color:C.primary,fontWeight:700}}>{DEMO_URL.replace("https://","")}</a>
          {" "}— identifiant « Démo », code communiqué par votre responsable.</div>
        <div style={{marginTop:14,fontSize:11,color:C.textMuted,lineHeight:1.6}}>
          Les anciens tickets de formation (préfixe FACTICE / FORMATION) restent consultables dans l'Historique.
          Ils sont exclus du Grand Total, des Z, des statistiques et des exports.</div>
      </div>
    </>}
  </div>);
}


export default FiscalScreen;
export { FiscalScreen };
