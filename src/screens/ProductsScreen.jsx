import React, { useState, useRef } from "react";
import { Trash2, Plus, Download, Save, Upload, Zap, ScanLine, Edit, X, Camera, Image, RotateCcw } from "lucide-react";
import * as API from "../api.js";
import { DEFAULT_TVA_RATES, C } from "../constants.jsx";
import { norm, printBarcodeLabels } from "../utils.jsx";
import { Modal, Btn, Input, Badge, ConfirmDialog } from "../ui.jsx";
import { useApp } from "../context.jsx";
import { tauxMarque } from "../lib/formatters.js";
import { sortVariantsBySize } from "./_shared.js";
import CSVImportWizard from "./CSVImportWizard.jsx";
import { estEpicerie, produitParDefaut, couleurVariante, tailleVariante, libelleTaille, libelleCollection, venduAuPoids, libellePrixPoids, affStock } from "../metier.js";

// Mode de vente (epicerie) : a l'unite, ou au poids avec le prix pour N grammes
const MODES_VENTE=[{v:"",l:"À l'unité"},{v:"100",l:"Au poids — prix pour 100 g"},{v:"50",l:"Au poids — prix pour 50 g"},{v:"1000",l:"Au poids — prix au kg"}];
const libellePrix=(ref,pm)=>ref?`PRIX ${pm} POUR ${Number(ref)>=1000?"1 KG":`${ref} G`} (€)`:`PRIX VENTE ${pm} (€)`;
const ChoixVente=({value,onChange})=>(<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>VENTE</label>
  <select data-testid="mode-vente" value={value||""} onChange={e=>onChange(e.target.value)} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
    {MODES_VENTE.map(m=>(<option key={m.v} value={m.v}>{m.l}</option>))}</select></div>);
// Balance étiquetteuse : code article du produit dans la balance (imprimé dans le code-barres de l'étiquette)
const ChampCodeBalance=({value,onChange})=>(<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>CODE BALANCE</label>
  <Input data-testid="code-balance" inputMode="numeric" value={value||""} placeholder="ex. 123" onChange={e=>onChange(e.target.value.replace(/\D/g,"").slice(0,6))}/></div>);
const codeBalanceEnvoye=(v)=>String(v||"").trim()||null;
import { detailVariante } from "../lib/formatters.js";

function ProductsScreen(){
  const{products,setProducts,refreshProducts,addProduct,addAudit,notify,perm:p,exportCatalog,duplicateProduct,
    updateProduct,deleteProduct,addVariantToProduct,deleteVariant,reorderVariants,updateProductPrice,settings,tvaRates,allCategories,productPhotos,reloadProductPhotos}=useApp();
  const categories=allCategories;
  const pm=settings.pricingMode||"TTC";
  const epi=estEpicerie(settings);   // epicerie : contenance seule, pas de couleur
  const npVide=()=>({name:"",sku:"",price:"",costPrice:"",...produitParDefaut(settings)});
  const[search,setSearch]=useState("");const[importWizardOpen,setImportWizardOpen]=useState(false);
  const[photoModal,setPhotoModal]=useState(false);const[uploading,setUploading]=useState(false);const[uploadResult,setUploadResult]=useState(null);
  const photoFileRef=useRef(null);
  const[createModal,setCreateModal]=useState(false);
  const[editModal,setEditModal]=useState(null);
  const[addVarModal,setAddVarModal]=useState(null);
  const[confirmDel,setConfirmDel]=useState(null);
  // Produits supprimes (retires du catalogue, gardes pour les anciens tickets) : liste + « Remettre au catalogue »
  const[supprimes,setSupprimes]=useState(null);const[reactivation,setReactivation]=useState(null);
  const ouvrirSupprimes=async()=>{setSupprimes([]);try{setSupprimes(await API.products.supprimes()||[]);}catch(e){notify("Erreur: "+e.message,"error");setSupprimes(null);}};
  const reactiver=async(prod)=>{setReactivation(prod.id);
    try{await API.products.reactiver(prod.id);addAudit("PRODUCT",`Remis au catalogue: ${prod.name} (${prod.sku||"—"})`);
      setSupprimes(l=>(l||[]).filter(x=>x.id!==prod.id));await refreshProducts();notify(`« ${prod.name} » est de retour dans le catalogue`,"success");}
    catch(e){notify("Erreur: "+e.message,"error");}finally{setReactivation(null);}};
  const[np,setNp]=useState(npVide);
  const[nv,setNv]=useState({color:"",colorCode:"",size:"",ean:"",stock:"",stockAlert:"5"});
  const[ep,setEp]=useState({});
  const[newVar,setNewVar]=useState({color:"",colorCode:"",size:"",ean:"",stock:"0",stockAlert:"5"});
  const filtered=products.filter(q=>!search||q.name.toLowerCase().includes(search.toLowerCase())||q.sku.toLowerCase().includes(search.toLowerCase()));

  const openEdit=(prod)=>{setEp({name:prod.name,sku:prod.sku,price:String(prod.price),costPrice:String(prod.costPrice||""),
    taxRate:String(prod.taxRate),category:prod.category,subcategory:prod.subcategory||"",collection:prod.collection||"",poidsRefG:prod.poidsRefG?String(prod.poidsRefG):"",codeBalance:prod.codeBalance||""});setEditModal(prod);};

  return(<div style={{height:"100%",overflowY:"auto",padding:"var(--pad,16px)",background:C.bg}}>
    {/* Sous-categories deja utilisees : proposees a la saisie (fiche et creation) */}
    <datalist id="sous-categories">{[...new Set(products.map(x=>x.subcategory).filter(Boolean))].sort((x,y)=>x.localeCompare(y,"fr")).map(x=>(<option key={x} value={x}/>))}</datalist>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
      <h2 style={{fontSize:20,fontWeight:800,margin:0}}>Produits ({products.length})</h2>
      <div style={{display:"flex",gap:6}}>
        <Btn variant="outline" data-tour="produits-csv" onClick={()=>setImportWizardOpen(true)} style={{fontSize:11}}><Upload size={12}/> CSV</Btn>
        {!epi&&<Btn variant="outline" data-tour="produits-photos" onClick={()=>setPhotoModal(true)} style={{fontSize:11}}><Image size={12}/> Photos</Btn>}
        <Btn variant="outline" data-tour="produits-export" onClick={exportCatalog} style={{fontSize:11}}><Download size={12}/> Export</Btn>
        {p().canCreateProduct&&<Btn variant="outline" onClick={async()=>{
          let count=0;for(const prod of products){
            if(prod.variants.length<2)continue;
            const sorted=sortVariantsBySize(prod.variants);
            const ids=sorted.map(v=>v.id);
            const changed=ids.some((id,i)=>id!==prod.variants[i]?.id);
            if(changed){await API.products.reorderVariants(prod.id,ids);count++;}
          }
          if(count>0){await refreshProducts();notify(`${count} produit(s) réordonné(s)`,"success");}
          else notify("Tous les produits sont déjà dans le bon ordre","info");
        }} data-tour="produits-reordonner" style={{fontSize:11,color:C.info,borderColor:C.info+"44"}}><Zap size={12}/> {epi?"Réordonner contenances":"Réordonner tailles"}</Btn>}
        {p().canCreateProduct&&<Btn variant="outline" data-tour="produits-supprimes" onClick={ouvrirSupprimes} style={{fontSize:11}}><RotateCcw size={12}/> Supprimés</Btn>}
        {p().canCreateProduct&&<Btn data-tour="produits-nouveau" onClick={()=>{setNp(npVide());setCreateModal(true);}} style={{fontSize:11,background:C.primary}}><Plus size={12}/> Nouveau</Btn>}</div></div>
    <Input data-tour="produits-recherche" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher par nom ou SKU…" style={{marginBottom:12,height:36,maxWidth:300}}/>
    <div style={{background:C.surface,borderRadius:14,border:`1.5px solid ${C.border}`,overflow:"hidden"}}>
      <table className="rtable" style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
        <thead><tr style={{background:C.surfaceAlt}}>
          {["Produit","SKU",epi?"Type / origine":"Collection",`Prix ${pm}`,"Coût","Marge","TVA","Stock",epi?"Cont.":"Var.","Actions"].map(h=>(
            <th key={h} style={{padding:"8px 10px",textAlign:"left",fontWeight:700,color:C.textMuted,fontSize:11,borderBottom:`2px solid ${C.border}`}}>{h}</th>))}</tr></thead>
        <tbody>{filtered.map((q,idx)=>{const ts=q.variants.reduce((s,v)=>s+v.stock,0);const mg=tauxMarque(q,pm)??0;
          return(<tr key={q.id} style={{borderBottom:`1px solid ${C.border}`,cursor:"pointer"}} onClick={()=>openEdit(q)}>
            <td data-label="Produit" style={{padding:"6px 10px",fontWeight:600}}>{q.name}</td>
            <td data-label="SKU" style={{padding:"6px 10px",fontFamily:"monospace",color:C.textMuted}}>{q.sku}</td>
            <td data-label={epi?"Type / origine":"Collection"} style={{padding:"6px 10px"}}><Badge color={C.info}>{q.collection||"—"}</Badge></td>
            <td data-label={`Prix ${pm}`} style={{padding:"6px 10px",fontWeight:700,color:C.primary}}>{venduAuPoids(q)?libellePrixPoids(q):`${q.price.toFixed(2)}€`}</td>
            <td data-label="Coût" style={{padding:"6px 10px",color:C.textMuted}}>{q.costPrice?.toFixed(2)||"—"}€</td>
            <td data-label="Marge" style={{padding:"6px 10px"}}><Badge color={mg>50?"#059669":mg>30?C.accent:C.danger}>{mg.toFixed(0)}%</Badge></td>
            <td data-label="TVA" style={{padding:"6px 10px"}}>{(q.taxRate*100).toFixed(0)}%</td>
            <td data-label="Stock" style={{padding:"6px 10px",fontWeight:700,color:ts<=(venduAuPoids(q)?250:5)?C.danger:C.text}}>{affStock(q,ts)}</td>
            <td data-label={epi?"Contenances":"Variantes"} style={{padding:"6px 10px"}}>{q.variants.length}</td>
            <td data-label="Actions" style={{padding:"6px 10px"}} onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",gap:8}}>
                <button data-tour={idx===0?"produits-modifier":undefined} onClick={()=>openEdit(q)} style={{background:"transparent",border:`1px solid ${C.primary}40`,borderRadius:8,padding:"0 10px",minHeight:28,cursor:"pointer",color:C.primary,fontSize:12,fontWeight:600}}>Modifier</button>
                <button data-tour={idx===0?"produits-dupliquer":undefined} onClick={()=>duplicateProduct(q.id)} style={{background:"transparent",border:`1px solid ${C.info}40`,borderRadius:8,padding:"0 10px",minHeight:28,cursor:"pointer",color:C.info,fontSize:12,fontWeight:600}}>Dupliquer</button>
                <button data-tour={idx===0?"produits-supprimer":undefined} onClick={()=>setConfirmDel(q)} style={{background:"transparent",border:`1px solid ${C.danger}40`,borderRadius:8,padding:"0 10px",minHeight:28,cursor:"pointer",color:C.danger,fontSize:12,fontWeight:600}}>Supprimer</button>
              </div></td></tr>);})}</tbody></table></div>

    {/* Edit product modal */}
    <Modal open={!!editModal} onClose={()=>setEditModal(null)} title={`Modifier — ${editModal?.name}`} wide>
      {editModal&&<>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:12}}>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>NOM</label><Input value={ep.name||""} onChange={e=>setEp(p=>({...p,name:e.target.value}))}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>SKU</label><Input value={ep.sku||""} onChange={e=>setEp(p=>({...p,sku:e.target.value}))}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{libellePrix(ep.poidsRefG,pm)}</label><Input type="number" step="0.01" value={ep.price||""} onChange={e=>setEp(p=>({...p,price:e.target.value}))}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>PRIX ACHAT (€)</label><Input type="number" step="0.01" value={ep.costPrice||""} onChange={e=>setEp(p=>({...p,costPrice:e.target.value}))}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>TVA</label>
            <select value={ep.taxRate||"0.20"} onChange={e=>setEp(p=>({...p,taxRate:e.target.value}))} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
              {(tvaRates||DEFAULT_TVA_RATES).map(t=>(<option key={t.id} value={t.rate}>{t.label}</option>))}</select></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>CATÉGORIE</label>
            <select value={ep.category||""} onChange={e=>setEp(p=>({...p,category:e.target.value}))} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
              {categories.filter(c=>c!=="Tous").map(c=>(<option key={c} value={c}>{c}</option>))}</select></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>SOUS-CATÉGORIE</label><Input list="sous-categories" data-testid="edit-subcategory" value={ep.subcategory||""} placeholder={epi?"Ex. Thé vert":"Ex. Chino"} onChange={e=>setEp(p=>({...p,subcategory:e.target.value}))}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{libelleCollection(settings)}</label><Input value={ep.collection||""} onChange={e=>setEp(p=>({...p,collection:e.target.value}))}/></div>
          {(epi||ep.poidsRefG)&&<ChoixVente value={ep.poidsRefG} onChange={v=>setEp(p=>({...p,poidsRefG:v}))}/>}
          {epi&&ep.poidsRefG&&<ChampCodeBalance value={ep.codeBalance} onChange={v=>setEp(p=>({...p,codeBalance:v}))}/>}</div>

        {/* Variants list */}
        <div style={{fontSize:12,fontWeight:700,marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span>{epi?"Contenances":"Variantes"} ({editModal.variants.length})</span>
          <div style={{display:"flex",gap:6}}>
          {editModal.variants.some(v=>!v.ean)&&<Btn variant="outline" onClick={async()=>{
            // Article sans EAN fournisseur : la caisse lui attribue ses propres codes-barres
            try{const r=await API.products.generateEans(editModal.id);
              const parId=Object.fromEntries((r.variants||[]).map(x=>[x.variantId,x.ean]));
              setEditModal(m=>m?{...m,variants:m.variants.map(v=>parId[v.id]?{...v,ean:parId[v.id]}:v)}:m);
              await refreshProducts();
              notify(`${r.count} code(s)-barres créé(s) — vous pouvez imprimer les étiquettes`,"success");}
            catch(e){notify("Génération impossible : "+e.message,"error");}}}
            data-tour="produit-codes-barres" style={{fontSize:10,padding:"4px 10px",color:C.accent,borderColor:C.accent+"55"}}>
            Générer les codes-barres ({editModal.variants.filter(v=>!v.ean).length})</Btn>}
          <Btn variant="outline" data-tour="produit-ajout-variante" onClick={()=>{setAddVarModal(editModal.id);setNewVar({color:"",colorCode:"",size:"",ean:"",stock:"0",stockAlert:"5"});}} style={{fontSize:10,padding:"4px 10px"}}><Plus size={11}/> {epi?"Contenance":"Variante"}</Btn></div></div>
        <div style={{display:"flex",flexDirection:"column",gap:4,marginBottom:14}}>
          {editModal.variants.map(v=>(<div key={v.id} style={{display:"flex",alignItems:"center",gap:8,padding:6,borderRadius:8,border:`1px solid ${C.border}`,fontSize:11}}>
            {!epi&&<Badge color={C.primary}>{v.color}</Badge>}{!epi&&v.colorCode&&<span style={{fontSize:8,fontFamily:"monospace",color:C.accent,background:C.accentLight,padding:"1px 4px",borderRadius:4}}>{v.colorCode}</span>}{(!epi||detailVariante("",v.size))&&<Badge color={C.info}>{v.size}</Badge>}
            <span style={{color:C.textMuted,fontFamily:"monospace",fontSize:9}}>{v.ean||"—"}</span>
            <span style={{marginLeft:"auto",fontWeight:700,color:v.stock<=0?C.danger:v.stock<=(v.stockAlert||5)?C.warn:C.primary}}>Stock: {affStock(editModal,v.stock)}</span>
            <button onClick={async()=>{if(await deleteVariant(editModal.id,v.id)){
              setEditModal(prev=>prev?{...prev,variants:prev.variants.filter(x=>x.id!==v.id)}:null);}}}
              style={{background:"none",border:"none",cursor:"pointer",color:C.danger,fontSize:9}}>
              <Trash2 size={11}/></button>
          </div>))}</div>

        {/* Bouton réordonner les tailles selon le ranking global */}
        <Btn variant="outline" onClick={async()=>{
          const sorted=sortVariantsBySize(editModal.variants);
          const ids=sorted.map(v=>v.id);
          const ok=await reorderVariants(editModal.id,ids);
          if(ok){setEditModal(prev=>prev?{...prev,variants:sorted.map((v,i)=>({...v,sort_order:i}))}:null);}
        }} data-tour="produit-reordonner-tailles" style={{width:"100%",height:36,fontSize:11,marginBottom:10,color:C.info,borderColor:C.info+"44"}}>
          <Zap size={13}/> {epi?"Réordonner les contenances (selon réglages)":"Réordonner les tailles (selon réglages)"}</Btn>

        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
          <Btn variant="success" onClick={async()=>{
            const newPrice=parseFloat(ep.price);const oldPrice=editModal.price;
            const okFiche=await updateProduct(editModal.id,{name:ep.name,sku:ep.sku,costPrice:parseFloat(ep.costPrice)||0,
              taxRate:parseFloat(ep.taxRate),category:ep.category,subcategory:(ep.subcategory||"").trim(),collection:ep.collection,poidsRefG:parseInt(ep.poidsRefG)||null,
              ...(epi?{codeBalance:ep.poidsRefG?codeBalanceEnvoye(ep.codeBalance):null}:{})});
            if(okFiche===false)return;   // refus serveur (message déjà affiché) : on garde la fiche ouverte
            // Le prix part separement : la route enregistre aussi l'historique et l'audit
            if(newPrice&&newPrice!==oldPrice){
              const ok=await updateProductPrice(editModal.id,newPrice);
              if(ok)notify(`Prix mis a jour : ${oldPrice.toFixed(2)}€ → ${newPrice.toFixed(2)}€`,"success");
            }
            setEditModal(null);}} data-tour="produit-enregistrer" style={{height:40}}>
            <Save size={14}/> Enregistrer</Btn>
          <Btn variant="outline" data-tour="produit-etiquettes" onClick={()=>{printBarcodeLabels(editModal,settings);notify("Impression étiquettes lancée","success");}} style={{height:40,color:C.accent,borderColor:C.accent+"44"}}>
            <ScanLine size={14}/> Étiquettes</Btn>
          <Btn variant="danger" data-tour="produit-supprimer" onClick={()=>{setEditModal(null);setConfirmDel(editModal);}} style={{height:40}}>
            <Trash2 size={14}/> Supprimer</Btn></div>
      </>}
    </Modal>

    {/* Add variant modal */}
    <Modal open={!!addVarModal} onClose={()=>setAddVarModal(null)} title={epi?"Ajouter une contenance":"Ajouter une variante"}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:12}}>
        {!epi&&<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>COULEUR</label><Input value={newVar.color} onChange={e=>setNewVar(v=>({...v,color:e.target.value}))}/></div>}
        {!epi&&<div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>CODE COULEUR</label><Input value={newVar.colorCode} onChange={e=>setNewVar(v=>({...v,colorCode:e.target.value}))} placeholder="ex: BLK, NVY, 001"/></div>}
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{libelleTaille(settings)}</label><Input value={newVar.size} placeholder={epi?"ex : 250 g, 500 g, 1 L":""} onChange={e=>setNewVar(v=>({...v,size:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>EAN</label><Input value={newVar.ean} placeholder="Vide = code interne généré" onChange={e=>setNewVar(v=>({...v,ean:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{venduAuPoids(products.find(x=>x.id===addVarModal))?"STOCK INITIAL (g)":"STOCK INITIAL"}</label><Input type="number" value={newVar.stock} onChange={e=>setNewVar(v=>({...v,stock:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{venduAuPoids(products.find(x=>x.id===addVarModal))?"SEUIL ALERTE (g)":"SEUIL ALERTE"}</label><Input type="number" value={newVar.stockAlert} onChange={e=>setNewVar(v=>({...v,stockAlert:e.target.value}))}/></div></div>
      <Btn onClick={()=>{if(epi?newVar.size.trim():(newVar.color&&newVar.size)){
        addVariantToProduct(addVarModal,{color:couleurVariante(settings,newVar.color),colorCode:epi?"":(newVar.colorCode||""),size:newVar.size.trim(),ean:newVar.ean||"",stock:parseInt(newVar.stock)||0,stockAlert:parseInt(newVar.stockAlert)||5});
        setAddVarModal(null);}}} data-tour="variante-ajouter" style={{width:"100%",height:40,background:C.primary}}>Ajouter la variante</Btn></Modal>

    {/* Delete confirmation */}
    <ConfirmDialog open={!!confirmDel} onClose={()=>setConfirmDel(null)} onConfirm={()=>{if(confirmDel)deleteProduct(confirmDel.id);}}
      title="Supprimer ce produit ?" message={`Retirer "${confirmDel?.name}" (${confirmDel?.sku}) du catalogue ? Il disparaît de la vente, des recherches et du scan ; les anciens tickets restent intacts. Le stock doit être à 0. Vous pourrez le remettre avec le bouton « Supprimés ».`}/>

    {/* Produits supprimes : remise au catalogue */}
    <Modal open={supprimes!==null} onClose={()=>setSupprimes(null)} title="Produits supprimés" wide>
      <div style={{fontSize:11,color:C.textMuted,marginBottom:10}}>Produits retirés du catalogue. « Remettre au catalogue » les rend de nouveau vendables, avec leurs {epi?"contenances":"tailles/couleurs"} (stock à 0).</div>
      {supprimes&&supprimes.length===0&&<div style={{textAlign:"center",padding:20,color:C.textLight}}>Aucun produit supprimé</div>}
      <div style={{maxHeight:420,overflowY:"auto"}}>{(supprimes||[]).map((x,i)=>(<div key={x.id} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 4px",borderBottom:`1px solid ${C.border}`}}>
        <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,fontSize:12}}>{x.name}</div>
          <div style={{fontSize:10,color:C.textMuted}}>{x.sku||"—"}{x.category?` · ${x.category}`:""} · {x.variantes} déclinaison(s){x.updated_at?` · retiré le ${new Date(x.updated_at).toLocaleDateString("fr-FR")}`:""}</div></div>
        <Btn data-tour={i===0?"produits-reactiver":undefined} variant="outline" disabled={reactivation===x.id} onClick={()=>reactiver(x)} style={{fontSize:11,color:C.primary,borderColor:C.primary+"44"}}><RotateCcw size={12}/> Remettre au catalogue</Btn></div>))}</div>
    </Modal>

    {/* Create product modal */}
    <Modal open={createModal} onClose={()=>setCreateModal(false)} title="Nouveau produit" wide>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:12}}>
        <div data-tour="produit-nom"><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>NOM</label><Input value={np.name} onChange={e=>setNp(p=>({...p,name:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>SKU</label><Input value={np.sku} onChange={e=>setNp(p=>({...p,sku:e.target.value}))}/></div>
        <div data-tour="produit-prix"><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{libellePrix(np.poidsRefG,pm)}</label><Input type="number" step="0.01" value={np.price} onChange={e=>setNp(p=>({...p,price:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>PRIX ACHAT (€)</label><Input type="number" step="0.01" value={np.costPrice} onChange={e=>setNp(p=>({...p,costPrice:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>TVA</label>
          <select value={np.taxRate} onChange={e=>setNp(p=>({...p,taxRate:e.target.value}))} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
            {(tvaRates||DEFAULT_TVA_RATES).map(t=>(<option key={t.id} value={t.rate}>{t.label}</option>))}</select></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>CATÉGORIE</label>
          <select value={np.category} onChange={e=>setNp(p=>({...p,category:e.target.value}))} style={{width:"100%",padding:10,borderRadius:10,border:`2px solid ${C.border}`,fontSize:12,fontFamily:"inherit"}}>
            {categories.filter(c=>c!=="Tous").map(c=>(<option key={c} value={c}>{c}</option>))}</select></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>SOUS-CATÉGORIE</label><Input list="sous-categories" data-testid="new-subcategory" value={np.subcategory||""} placeholder={epi?"Ex. Thé vert":"Ex. Chino"} onChange={e=>setNp(p=>({...p,subcategory:e.target.value}))}/></div>
        <div><label style={{fontSize:10,fontWeight:600,color:C.textMuted}}>{libelleCollection(settings)}</label><Input value={np.collection} onChange={e=>setNp(p=>({...p,collection:e.target.value}))}/></div>
        {epi&&<ChoixVente value={np.poidsRefG} onChange={v=>setNp(p=>({...p,poidsRefG:v}))}/>}
        {epi&&np.poidsRefG&&<ChampCodeBalance value={np.codeBalance} onChange={v=>setNp(p=>({...p,codeBalance:v}))}/>}</div>
      <div style={{fontSize:12,fontWeight:700,marginBottom:8}}>{epi?"Première contenance":"Première variante"}</div>
      <div data-tour="produit-variante" style={{display:"grid",gridTemplateColumns:epi?"1fr 1fr 1fr 1fr":"1fr 1fr 1fr 1fr 1fr 1fr",gap:6,marginBottom:14}}>
        {!epi&&<div><label style={{fontSize:9,color:C.textMuted}}>COULEUR</label><Input value={nv.color} onChange={e=>setNv(v=>({...v,color:e.target.value}))}/></div>}
        {!epi&&<div><label style={{fontSize:9,color:C.textMuted}}>CODE COULEUR</label><Input value={nv.colorCode} onChange={e=>setNv(v=>({...v,colorCode:e.target.value}))} placeholder="BLK"/></div>}
        <div><label style={{fontSize:9,color:C.textMuted}}>{libelleTaille(settings)}</label><Input value={nv.size} placeholder={epi?"250 g":""} onChange={e=>setNv(v=>({...v,size:e.target.value}))}/></div>
        <div><label style={{fontSize:9,color:C.textMuted}}>EAN</label><Input value={nv.ean} placeholder="Vide = code interne généré" onChange={e=>setNv(v=>({...v,ean:e.target.value}))}/></div>
        <div><label style={{fontSize:9,color:C.textMuted}}>{np.poidsRefG?"STOCK (g)":"STOCK"}</label><Input type="number" value={nv.stock} onChange={e=>setNv(v=>({...v,stock:e.target.value}))}/></div>
        <div><label style={{fontSize:9,color:C.textMuted}}>{np.poidsRefG?"ALERTE (g)":"ALERTE"}</label><Input type="number" value={nv.stockAlert} onChange={e=>setNv(v=>({...v,stockAlert:e.target.value}))}/></div></div>
      <Btn onClick={()=>{
        // Avant : rien ne se passait (sans message) quand un champ obligatoire manquait.
        const manque=[!String(np.name||"").trim()&&"Nom",!String(np.sku||"").trim()&&"SKU",!np.price&&"Prix de vente"].filter(Boolean);
        if(manque.length){notify(`À remplir avant de créer : ${manque.join(", ")}`,"error");return;}
        {
        addProduct({name:np.name,sku:np.sku,price:parseFloat(np.price),costPrice:parseFloat(np.costPrice)||0,
          taxRate:parseFloat(np.taxRate),category:np.category,subcategory:(np.subcategory||"").trim(),collection:np.collection,poidsRefG:parseInt(np.poidsRefG)||null,
          ...(epi&&np.poidsRefG&&codeBalanceEnvoye(np.codeBalance)?{codeBalance:codeBalanceEnvoye(np.codeBalance)}:{}),
          variants:[{id:`v${Date.now()}`,color:couleurVariante(settings,nv.color),colorCode:epi?"":(nv.colorCode||""),size:np.poidsRefG&&!nv.size.trim()?"Vrac":tailleVariante(settings,nv.size),ean:nv.ean||"",
            stock:parseInt(nv.stock)||0,defective:0,// vrac : seuil par defaut 250 g (5 grammes n'a pas de sens)
            stockAlert:np.poidsRefG&&String(nv.stockAlert)==="5"?250:(parseInt(nv.stockAlert)||5)}]});
        setCreateModal(false);setNp(npVide());
        setNv({color:"",colorCode:"",size:"",ean:"",stock:"",stockAlert:"5"});}}}
        data-tour="produit-creer" style={{width:"100%",height:44,background:C.primary}}>Créer le produit</Btn></Modal>

    {/* CSV Import Wizard */}
    <CSVImportWizard open={importWizardOpen} onClose={()=>setImportWizardOpen(false)} existingProducts={products} settings={settings}
      onImportComplete={(apiProds,localProds,localUpdates,res)=>{
        if(apiProds){setProducts(norm.products(apiProds));}
        else{
          setProducts(p=>{let updated=[...p];
            // Apply local updates to existing products
            if(localUpdates){localUpdates.forEach(lu=>{const idx=updated.findIndex(x=>x.id===lu.id);if(idx>=0)updated[idx]=norm.product(lu);});}
            // Add new products
            if(localProds)updated=[...updated,...localProds.map(norm.product)];
            return updated;
          });
        }
        // L'assistant reste ouvert sur son écran de résultat (créés / mis à jour / erreurs) ;
        // avant, il était fermé aussitôt et un « Import CSV terminé » vert masquait les échecs.
        const nbErr=res?.errors?.length||0;
        addAudit("IMPORT",`Import CSV : ${res?.created||0} créé(s), ${res?.updated||0} mis à jour, ${nbErr} erreur(s)${res?.local?" (hors-ligne)":""}`);
        if(res?.local)notify("Serveur injoignable : import enregistré sur cet appareil seulement","warn");
        else if(nbErr)notify(`Import CSV terminé avec ${nbErr} erreur(s) — voir le détail`,"warn");
        else notify("Import CSV terminé","success");
      }}/>

    {/* Photos produits */}
    <Modal open={photoModal} onClose={()=>setPhotoModal(false)} title="Photos produits" wide>
      {(()=>{
        const grouped={};
        for(const p of (productPhotos||[])){const k=`${p.skuBase}|${p.colorKey}`;if(!grouped[k])grouped[k]={skuBase:p.skuBase,colorKey:p.colorKey,photos:[]};grouped[k].photos.push(p);}
        for(const k of Object.keys(grouped))grouped[k].photos.sort((a,b)=>a.sortOrder-b.sortOrder);
        const groups=Object.values(grouped).sort((a,b)=>a.skuBase.localeCompare(b.skuBase)||a.colorKey.localeCompare(b.colorKey));
        const totalPhotos=(productPhotos||[]).length;
        const totalProducts=new Set((productPhotos||[]).map(p=>p.skuBase)).size;
        const handleUpload=async()=>{
          const files=photoFileRef.current?.files;if(!files?.length){notify("Selectionnez des fichiers JPEG","warn");return;}
          setUploading(true);setUploadResult(null);
          try{const result=await API.productPhotos.upload(files);setUploadResult(result);
            notify(`${result.imported} photo(s) importee(s)${result.skipped?`, ${result.skipped} ignoree(s)`:""}`,"success");
            await reloadProductPhotos();
          }catch(e){notify("Erreur upload: "+e.message,"error");}
          setUploading(false);if(photoFileRef.current)photoFileRef.current.value="";
        };
        const handleDelete=async(id)=>{try{await API.productPhotos.remove(id);notify("Photo supprimee","success");await reloadProductPhotos();}catch(e){notify("Erreur: "+e.message,"error");}};
        const handleDeleteGroup=async(skuBase,colorKey)=>{try{await API.productPhotos.removeBulk(skuBase,colorKey);notify("Photos supprimees","success");await reloadProductPhotos();}catch(e){notify("Erreur: "+e.message,"error");}};
        return<div>
          <div style={{background:C.surfaceAlt,borderRadius:14,padding:16,border:`1.5px solid ${C.primary}22`,marginBottom:14}}>
            <div style={{fontSize:14,fontWeight:700,marginBottom:8}}>Import de photos produits</div>
            <div style={{fontSize:11,color:C.textMuted,marginBottom:10,lineHeight:1.5}}>
              Nommez vos fichiers: <code style={{background:C.bg,padding:"2px 6px",borderRadius:4,fontWeight:600}}>SKU-COULEUR-NUMERO.jpg</code><br/>
              Exemple: <code style={{background:C.bg,padding:"2px 6px",borderRadius:4}}>QMCHML_C001-752-1.jpg</code> = produit QMCHML_C001, couleur 752, photo 1/6<br/>
              Format: JPEG, 1200x800px recommande, max 5 Mo/photo, max 6 photos par couleur
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
              <input data-tour="photos-fichiers" ref={photoFileRef} type="file" accept=".jpg,.jpeg" multiple style={{fontSize:11,flex:1}}/>
              <Btn onClick={handleUpload} data-tour="photos-importer" disabled={uploading} style={{height:36,background:C.primary,minWidth:120}}>
                {uploading?<span className="spin-loader"/>:<><Upload size={14}/> Importer</>}
              </Btn>
            </div>
            {uploadResult&&<div style={{marginTop:10,fontSize:11,padding:10,borderRadius:8,background:uploadResult.errors?.length?C.dangerLight:C.primaryLight,border:`1px solid ${uploadResult.errors?.length?C.danger+"33":C.primary+"33"}`}}>
              <div style={{fontWeight:700}}>{uploadResult.imported} importee(s), {uploadResult.skipped} ignoree(s)</div>
              {uploadResult.errors?.map((e,i)=><div key={i} style={{color:C.danger,marginTop:2}}>{e}</div>)}
            </div>}
          </div>
          <div style={{fontSize:13,fontWeight:700,marginBottom:8}}>{totalPhotos} photo(s) pour {totalProducts} produit(s)</div>
          {groups.length===0&&<div style={{textAlign:"center",padding:40,color:C.textMuted,fontSize:13}}>Aucune photo importee. Selectionnez des fichiers JPEG ci-dessus.</div>}
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            {groups.map(g=>{
              const product=products.find(p=>p.sku===g.skuBase);
              return<div key={`${g.skuBase}-${g.colorKey}`} style={{background:C.surface,borderRadius:12,padding:12,border:`1px solid ${C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <div>
                    <span style={{fontWeight:700,fontSize:12}}>{g.skuBase}</span>
                    <span style={{margin:"0 6px",color:C.textMuted}}>—</span>
                    <span style={{fontWeight:600,fontSize:12,color:C.primary}}>Couleur {g.colorKey}</span>
                    {product&&<span style={{fontSize:10,color:C.textMuted,marginLeft:8}}>{product.name}</span>}
                  </div>
                  <button onClick={()=>handleDeleteGroup(g.skuBase,g.colorKey)} style={{background:C.dangerLight,border:`1px solid ${C.danger}33`,color:C.danger,borderRadius:8,padding:"3px 8px",fontSize:10,fontWeight:600,cursor:"pointer"}}>
                    <Trash2 size={11}/> Tout supprimer
                  </button>
                </div>
                <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  {g.photos.map(p=>(
                    <div key={p.id} style={{position:"relative",width:100,height:67,borderRadius:8,overflow:"hidden",border:`1px solid ${C.border}`}}>
                      <img src={`${API.productPhotos.apiUrl}/uploads/products/${p.filename}`} alt={p.originalName||""} loading="lazy"
                        style={{width:"100%",height:"100%",objectFit:"cover"}}/>
                      <button onClick={()=>handleDelete(p.id)} style={{position:"absolute",top:2,right:2,background:"rgba(0,0,0,0.6)",color:"#fff",border:"none",borderRadius:"50%",width:18,height:18,fontSize:10,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>
                        <X size={10}/>
                      </button>
                      <div style={{position:"absolute",bottom:2,left:2,background:"rgba(0,0,0,0.6)",color:"#fff",borderRadius:4,padding:"1px 4px",fontSize:8,fontWeight:700}}>{p.sortOrder}</div>
                    </div>
                  ))}
                </div>
              </div>;
            })}
          </div>
        </div>;
      })()}
    </Modal>
  </div>);
}

/* ══════════ SETTINGS ══════════ */

export default ProductsScreen;
export { ProductsScreen };
