// ══════════ AIDE GUIDÉE : catalogue des tutoriels + recherche ══════════
//
// Un tutoriel = une suite d'étapes. Chaque étape pointe un élément de l'écran repéré par
// l'attribut HTML data-tour="<cible>" et affiche une bulle à côté.
//
//   { cible: "inv-valider", texte: "…", action: "clic" | "lire", attendre: "<autre cible>" }
//
//   - action "clic"  : l'étape passe toute seule quand l'utilisateur clique sur l'élément.
//   - action "lire"  : (défaut) bouton « Suivant » dans la bulle.
//   - attendre       : l'étape passe toute seule dès que cette autre cible apparaît
//                      (ex. « choisissez un ticket » → passe quand le détail du ticket s'affiche).
//   - nav: "stock"   : raccourci = « cliquez sur Stock dans le menu ». Sautée si l'écran est déjà
//                      ouvert ; sur téléphone, la bulle montre d'abord le bouton « Plus » / menu.
//
// Si l'élément n'est pas à l'écran (panier vide, droit manquant…), la bulle s'affiche au centre
// avec le texte de l'étape et le bouton « Suivant » : le tutoriel ne reste jamais bloqué.
//
// mode : "caisse" (écran de vente), "gestion" (Dashboard) ou "tous" (écran présent dans les deux).
// AJOUTER UN TUTORIEL : une entrée ici + les data-tour sur les boutons concernés. Les cibles
// existantes sont listées dans caissepro-api/docs/06-frontend.md (section « Aide guidée »).

export const TUTORIELS = [
  // ───────── Stock ─────────
  { id: "inventaire", titre: "Faire un inventaire", mode: "tous", icone: "📋",
    resume: "Compter le stock réel, voir les écarts et corriger le stock en une fois.",
    motsCles: ["inventaire", "compter", "comptage", "recompter", "stock reel", "ecart", "corriger le stock", "pause inventaire"],
    etapes: [
      { nav: "stock", texte: "Ouvrez l'écran « Stock »." },
      { cible: "stock-onglet-inventory", action: "clic", texte: "Cliquez sur l'onglet « Inventaire »." },
      { cible: "inv-recherche", texte: "Scannez un article (ou tapez son nom, sa référence ou son code-barres) pour le retrouver dans la liste." },
      { cible: "inv-compte", texte: "Dans la colonne « Stock compté », saisissez la quantité réellement présente en rayon. L'écart avec le stock informatique s'affiche aussitôt (vert = surplus, rouge = manque). Chaque saisie est enregistrée sur le serveur." },
      { cible: "inv-pause", texte: "Pas fini ? « Mettre en pause » garde votre comptage : vous le reprendrez plus tard, sur n'importe quel appareil. Les ventes faites entre-temps seront déduites." },
      { cible: "inv-valider", texte: "Quand tout est compté, « Valider l'inventaire » corrige le stock des articles comptés. Les articles non comptés ne sont pas modifiés." },
    ] },
  { id: "reception", titre: "Réceptionner une livraison", mode: "tous", icone: "📦",
    resume: "Ajouter au stock les articles reçus d'un fournisseur, en scannant les étiquettes.",
    motsCles: ["reception", "livraison", "reassort", "arrivage", "fournisseur", "ajouter du stock", "entree de stock", "commande recue"],
    etapes: [
      { nav: "stock", texte: "Ouvrez l'écran « Stock »." },
      { cible: "stock-onglet-reception", action: "clic", texte: "Cliquez sur l'onglet « Réception »." },
      { cible: "recep-scan", texte: "Scannez chaque article reçu (ou saisissez son code-barres puis Entrée). Chaque scan ajoute une pièce à la réception en cours." },
      { cible: "recep-valider", texte: "Une fois tous les cartons scannés, « Valider la réception » ajoute les quantités au stock." },
    ] },

  // ───────── Vente ─────────
  { id: "vente", titre: "Encaisser une vente", mode: "caisse", icone: "🛒",
    resume: "Ajouter des articles au panier puis encaisser.",
    motsCles: ["vente", "vendre", "encaisser", "panier", "payer", "paiement", "carte bancaire", "especes", "cb", "ticket de caisse"],
    etapes: [
      { nav: "sales", texte: "Ouvrez l'écran « Vente »." },
      { cible: "vente-recherche", texte: "Scannez l'article, ou tapez son nom, sa référence ou son code-barres ici." },
      { cible: "vente-grille", texte: "Vous pouvez aussi toucher un produit dans la grille. S'il a des tailles ou couleurs, choisissez la bonne variante." },
      { cible: "vente-client", texte: "Facultatif : associez un client pour lui faire gagner des points de fidélité." },
      { cible: "vente-reglement", texte: "Cliquez sur « Règlement » puis choisissez le moyen de paiement (carte, espèces, chèque, plusieurs moyens…). Le ticket s'affiche à la fin pour l'imprimer ou l'envoyer par e-mail." },
    ] },
  { id: "remise", titre: "Faire une remise", mode: "caisse", icone: "💸",
    resume: "Remise en % ou en € sur un article ou sur tout le panier.",
    motsCles: ["remise", "reduction", "rabais", "geste commercial", "discount", "pourcentage", "baisser le prix"],
    etapes: [
      { nav: "sales", texte: "Ouvrez l'écran « Vente » et ajoutez les articles au panier." },
      { cible: "vente-panier", texte: "Remise sur UN article : dans le panier, touchez le bouton « Remise » de la ligne." },
      { cible: "vente-remise-globale", texte: "Remise sur TOUT le panier : cliquez sur « Remise globale », choisissez % ou €, puis « Appliquer ». La remise maximale dépend de votre rôle." },
    ] },
  { id: "code-promo", titre: "Appliquer un code promo", mode: "caisse", icone: "🏷️",
    resume: "Saisir le code donné par le client.",
    motsCles: ["code promo", "coupon", "bon de reduction", "promotion", "code"],
    etapes: [
      { nav: "sales", texte: "Ouvrez l'écran « Vente »." },
      { cible: "vente-promo", texte: "Tapez le code donné par le client puis « OK ». La remise apparaît en vert dans le total si le code est valide." },
    ] },
  { id: "client-vente", titre: "Associer un client à la vente", mode: "caisse", icone: "❤️",
    resume: "Lier la vente à un client (fidélité, historique) ou créer un nouveau client.",
    motsCles: ["client", "fidelite", "points", "associer", "carte de fidelite", "nouveau client", "creer un client"],
    etapes: [
      { nav: "sales", texte: "Ouvrez l'écran « Vente »." },
      { cible: "vente-client", action: "clic", texte: "Cliquez sur « Associer un client »." },
      { texte: "Recherchez le client (nom, téléphone, e-mail) et touchez-le. S'il n'existe pas, « + Nouveau client » le crée en même temps. Ses points s'ajoutent à la validation de la vente." },
    ] },
  { id: "attente", titre: "Mettre un panier en attente", mode: "caisse", icone: "⏸️",
    resume: "Garder un panier de côté pour servir un autre client, puis le reprendre.",
    motsCles: ["attente", "pause", "mettre de cote", "reprendre un panier", "panier en attente", "garder le panier"],
    etapes: [
      { nav: "sales", texte: "Ouvrez l'écran « Vente », avec des articles dans le panier." },
      { cible: "vente-attente", texte: "Cliquez sur « Attente » (ou touche F5) : le panier est mis de côté et l'écran se vide pour le client suivant." },
      { cible: "vente-paniers-attente", texte: "Pour le reprendre, cliquez sur ce bouton pause : la liste des paniers en attente s'ouvre, touchez celui à reprendre." },
    ] },

  // ───────── Retours ─────────
  { id: "retour", titre: "Faire un retour ou un échange", mode: "caisse", icone: "↩️",
    resume: "Reprendre un article, rembourser ou faire un avoir.",
    motsCles: ["retour", "echange", "rembourser", "remboursement", "avoir", "reprendre un article", "rendre"],
    etapes: [
      { nav: "returns", texte: "Ouvrez l'écran « Retours »." },
      { cible: "retour-modes", texte: "Choisissez comment retrouver la vente : avec le ticket (le plus courant), par recherche produit, ou retour libre sans ticket." },
      { cible: "retour-recherche", attendre: "retour-remboursement", texte: "Tapez ou scannez le numéro du ticket (ou le nom du client), touchez le ticket trouvé puis cochez les articles rendus." },
      { cible: "retour-remboursement", texte: "Choisissez le remboursement : avoir, espèces, carte, ou échange immédiat." },
      { cible: "retour-valider", texte: "Vérifiez le motif et « Remettre en stock », puis « Valider le retour ». Le ticket de retour est imprimable." },
    ] },

  // ───────── Tickets ─────────
  { id: "reimprimer", titre: "Réimprimer un ticket", mode: "caisse", icone: "🖨️",
    resume: "Retrouver une ancienne vente et réimprimer son ticket (duplicata).",
    motsCles: ["reimprimer", "imprimer", "duplicata", "ancien ticket", "retrouver un ticket", "historique", "ticket perdu", "facture"],
    etapes: [
      { nav: "history", texte: "Ouvrez l'écran « Tickets »." },
      { cible: "hist-recherche", texte: "Recherchez le ticket : numéro, nom du client ou caissier. Vous pouvez aussi filtrer par date." },
      { cible: "hist-ticket", attendre: "hist-imprimer", texte: "Touchez le ticket pour l'ouvrir." },
      { cible: "hist-imprimer", texte: "Cliquez sur « Réimprimer » : un DUPLICATA est imprimé (obligatoire NF525). Les autres boutons permettent l'envoi par e-mail ou le ticket cadeau." },
    ] },

  // ───────── Tiroir-caisse ─────────
  { id: "tiroir", titre: "Ajouter ou retirer des espèces du tiroir", mode: "caisse", icone: "💶",
    resume: "Apport de monnaie, remise en banque, petite dépense…",
    motsCles: ["tiroir", "especes", "apport", "prelevement", "monnaie", "banque", "retirer de l'argent", "fond de caisse", "depense", "sortie de caisse"],
    etapes: [
      { nav: "cashdrawer", texte: "Ouvrez l'écran « Tiroir-caisse »." },
      { cible: "tiroir-apport", texte: "« Apport » : vous AJOUTEZ des espèces (monnaie, fond de caisse…)." },
      { cible: "tiroir-prelevement", texte: "« Prélèvement » : vous RETIREZ des espèces (banque, dépense…). Saisissez le montant et le motif (obligatoire), puis validez. Une erreur se corrige par un mouvement inverse." },
    ] },

  // ───────── Clôture ─────────
  { id: "cloture", titre: "Faire la clôture de fin de journée (Z)", mode: "caisse", icone: "🔐", droit: "canCloseZ",
    resume: "Compter la caisse et clôturer la journée (obligatoire NF525).",
    motsCles: ["cloture", "z", "fin de journee", "fermer la caisse", "compter la caisse", "comptage", "fermeture", "ticket z"],
    etapes: [
      { nav: "closure", texte: "Ouvrez l'écran « Clôture »." },
      { cible: "z-comptage", texte: "Comptez les espèces du tiroir (montant total ou billet par billet) et saisissez le total carte du TPE. L'écart s'affiche." },
      { cible: "z-cloturer", texte: "Cliquez sur « Clôture journalière (Z) ». Attention : c'est définitif (NF525), le Z ne peut être ni annulé ni modifié." },
    ] },

  // ───────── Cartes cadeaux ─────────
  { id: "carte-cadeau", titre: "Vendre une carte cadeau", mode: "tous", icone: "🎁",
    resume: "Créer une carte d'un montant donné et l'imprimer.",
    motsCles: ["carte cadeau", "cheque cadeau", "bon cadeau", "offrir", "cadeau"],
    etapes: [
      { nav: "giftcards", texte: "Ouvrez l'écran « Cartes cadeaux »." },
      { cible: "cadeau-montant", texte: "Saisissez le montant (ou touchez 25, 50, 75, 100 €) et, si vous voulez, le nom du bénéficiaire." },
      { cible: "cadeau-paiement", texte: "Indiquez comment le client paie la carte (espèces, carte bancaire…)." },
      { cible: "cadeau-creer", texte: "« Créer + Étiquette » crée la carte et imprime son code-barres. Le client l'utilisera comme moyen de paiement." },
    ] },

  // ───────── Gestion (Dashboard) ─────────
  { id: "produit", titre: "Créer un produit", mode: "gestion", icone: "👕", droit: "canCreateProduct",
    resume: "Ajouter un article au catalogue avec ses tailles et couleurs.",
    motsCles: ["produit", "article", "creer un produit", "ajouter un article", "nouveau produit", "catalogue", "variante", "taille", "couleur", "reference"],
    etapes: [
      { nav: "products", texte: "Ouvrez « Produits »." },
      { cible: "produits-nouveau", action: "clic", texte: "Cliquez sur « Nouveau »." },
      { texte: "Renseignez le nom, la catégorie, le prix de vente, le prix d'achat et la TVA, puis ajoutez les variantes (taille, couleur, code-barres, stock). Terminez par « Créer le produit »." },
    ] },
  { id: "import-csv", titre: "Importer des produits (fichier Excel/CSV)", mode: "gestion", icone: "📄", droit: "canCreateProduct",
    resume: "Créer ou mettre à jour beaucoup d'articles d'un coup.",
    motsCles: ["import", "importer", "csv", "excel", "fichier", "catalogue", "en masse", "tableur"],
    etapes: [
      { nav: "products", texte: "Ouvrez « Produits »." },
      { cible: "produits-csv", action: "clic", texte: "Cliquez sur « CSV »." },
      { texte: "Choisissez votre fichier, associez chaque colonne au bon champ (nom, prix, code-barres…), vérifiez l'aperçu, puis lancez l'import." },
    ] },
  { id: "etiquettes", titre: "Imprimer des étiquettes", mode: "gestion", icone: "🏷️",
    resume: "Étiquettes code-barres et prix pour les articles.",
    motsCles: ["etiquette", "etiquettes", "code barre", "code-barres", "prix", "imprimer", "etiqueter"],
    etapes: [
      { nav: "labels", texte: "Ouvrez « Étiquettes »." },
      { cible: "etiq-recherche", texte: "Scannez ou cherchez les articles à étiqueter, puis choisissez les quantités." },
      { cible: "etiq-imprimer", texte: "Cliquez sur « Imprimer ». Le format (rouleau, planche) se règle juste au-dessus." },
    ] },
  { id: "promo", titre: "Créer une promotion", mode: "tous", icone: "⚡", droit: "canManagePromos",
    resume: "Soldes, remise sur une collection, 3 pour 2, code promo…",
    motsCles: ["promotion", "promo", "soldes", "creer une promo", "code promo", "3 pour 2", "lot", "remise automatique"],
    etapes: [
      { nav: "promos", texte: "Ouvrez « Promotions »." },
      { cible: "promos-nouvelle", action: "clic", texte: "Cliquez sur « Nouvelle promo »." },
      { texte: "Donnez-lui un nom, choisissez le type (pourcentage, montant, quantité, code…), les articles concernés et les dates, puis enregistrez." },
    ] },
  { id: "client", titre: "Créer une fiche client", mode: "tous", icone: "👥",
    resume: "Ajouter un client au fichier (fidélité, e-mail des tickets).",
    motsCles: ["client", "fiche client", "nouveau client", "creer un client", "fidelite", "contact"],
    etapes: [
      { nav: "customers", texte: "Ouvrez « Clients »." },
      { cible: "clients-nouveau", action: "clic", texte: "Cliquez sur « Nouveau client »." },
      { texte: "Saisissez au minimum le nom, et de préférence le téléphone ou l'e-mail, puis enregistrez." },
    ] },
  { id: "utilisateur", titre: "Ajouter un vendeur (utilisateur)", mode: "gestion", icone: "🧑‍💼",
    resume: "Créer un compte pour un membre de l'équipe avec son code PIN.",
    motsCles: ["utilisateur", "vendeur", "vendeuse", "employe", "equipe", "compte", "pin", "mot de passe", "caissier", "gerant", "acces"],
    etapes: [
      { nav: "users", texte: "Ouvrez « Utilisateurs »." },
      { cible: "users-nouveau", action: "clic", texte: "Cliquez sur « Nouvel utilisateur »." },
      { texte: "Saisissez le nom, choisissez le rôle (caissier, gérant, admin) et un code PIN d'au moins 4 chiffres, puis « Créer »." },
    ] },
];

// ══════════ RECHERCHE ══════════
// « comment faire un inventaire ? » → tutoriel Inventaire. Sans accents, sans mots vides,
// singulier/pluriel et terminaisons de verbes rapprochés (compter / comptage / compté).

const MOTS_VIDES = new Set(("comment faire fait fais faut un une des le la les de du d l je j on pour a au aux et ou en mon ma mes se s ce cet cette " +
  "que qu qui quoi est il elle y peut peux puis veux voudrais dans sur par avec sans tout tous il svp stp aide moi m me est-ce possible quand " +
  "ou-est trouver trouve doit dois").split(/\s+/));

export const normaliser = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();

// Racine grossière : retire pluriel puis terminaisons fréquentes, garde au moins 4 lettres.
export function racine(mot) {
  let m = mot;
  if (m.length > 4 && /[sx]$/.test(m)) m = m.slice(0, -1);
  for (const fin of ["ations", "ation", "ement", "ages", "age", "ions", "ion", "eur", "euse", "ees", "ee", "er", "ez", "e"]) {
    if (m.length - fin.length >= 4 && m.endsWith(fin)) { m = m.slice(0, -fin.length); break; }
  }
  return m;
}

export const motsRecherche = (q) => normaliser(q).split(" ").filter(m => m && !MOTS_VIDES.has(m)).map(racine);

const correspond = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

// Score d'une liste de champs pondérés { texte, poids } pour les mots de la requête.
function scorer(mots, champs) {
  if (!mots.length) return 0;
  const sacs = champs.map(c => ({ poids: c.poids, mots: normaliser(c.texte).split(" ").filter(Boolean).map(racine) }));
  let total = 0, trouves = 0;
  for (const q of mots) {
    let meilleur = 0;
    for (const s of sacs) if (s.poids > meilleur && s.mots.some(w => correspond(q, w))) meilleur = s.poids;
    if (meilleur) { total += meilleur; trouves++; }
  }
  if (!trouves) return 0;
  // Bonus quand TOUS les mots de la question sont trouvés ; pénalité sinon.
  return total * (trouves === mots.length ? 1.5 : trouves / mots.length);
}

export function chercherTutoriels(q, tutoriels = TUTORIELS) {
  const mots = motsRecherche(q);
  return tutoriels.map(t => ({ t, score: scorer(mots, [
    { texte: t.titre, poids: 4 }, { texte: t.motsCles.join(" "), poids: 3 },
    { texte: t.resume, poids: 2 }, { texte: t.etapes.map(e => e.texte).join(" "), poids: 1 },
  ]) })).filter(x => x.score >= 2).sort((a, b) => b.score - a.score).map(x => x.t);
}

// Sections de l'aide classique (HelpCashierScreen / HelpDashboardScreen) : { title, desc, steps }
export function chercherArticles(q, sections = []) {
  const mots = motsRecherche(q);
  return sections.map((s, idx) => ({ idx, s, score: scorer(mots, [
    { texte: s.title, poids: 4 }, { texte: s.desc, poids: 2 }, { texte: (s.steps || []).join(" "), poids: 1 },
  ]) })).filter(x => x.score >= 2).sort((a, b) => b.score - a.score);
}

// Le tutoriel est-il faisable dans le mode affiché ? ("caisse" | "gestion")
export const tutorielDuMode = (t, mode) => t.mode === "tous" || t.mode === mode;
