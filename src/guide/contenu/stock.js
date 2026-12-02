// Aide « Stock, produits et promotions » : tutoriels guidés (bulles) + fiches de l'aide classique.
// Format et règles : voir ../tutoriels.js (en-tête). Fiche : { id, mode, icon, title, desc, steps, si?, tutoriel? }.
export const THEME = { id: "stock", titre: "Stock, produits et promotions", icone: "📦" };

export const TUTORIELS = [
  {
    "id": "inventaire",
    "titre": "Faire un inventaire",
    "mode": "tous",
    "icone": "📋",
    "resume": "Compter le stock réel, voir les écarts et corriger le stock en une fois.",
    "motsCles": [
      "inventaire",
      "compter",
      "comptage",
      "recompter",
      "stock reel",
      "ecart",
      "corriger le stock",
      "pause inventaire"
    ],
    "etapes": [
      {
        "nav": "stock",
        "texte": "Ouvrez l'écran « Stock »."
      },
      {
        "cible": "stock-onglet-inventory",
        "action": "clic",
        "texte": "Cliquez sur l'onglet « Inventaire »."
      },
      {
        "cible": "inv-recherche",
        "texte": "Scannez un article (ou tapez son nom, sa référence ou son code-barres) pour le retrouver dans la liste."
      },
      {
        "cible": "inv-compte",
        "texte": "Dans la colonne « Stock compté », saisissez la quantité réellement présente en rayon. L'écart avec le stock informatique s'affiche aussitôt (vert = surplus, rouge = manque). Chaque saisie est enregistrée sur le serveur."
      },
      {
        "cible": "inv-pause",
        "texte": "Pas fini ? « Mettre en pause » garde votre comptage : vous le reprendrez plus tard, sur n'importe quel appareil. Les ventes faites entre-temps seront déduites."
      },
      {
        "cible": "inv-valider",
        "texte": "Quand tout est compté, « Valider l'inventaire » corrige le stock des articles comptés. Les articles non comptés ne sont pas modifiés."
      }
    ]
  },
  {
    "id": "reception",
    "titre": "Réceptionner une livraison",
    "mode": "tous",
    "icone": "📦",
    "resume": "Ajouter au stock les articles reçus d'un fournisseur, en scannant les étiquettes.",
    "motsCles": [
      "reception",
      "livraison",
      "reassort",
      "arrivage",
      "fournisseur",
      "ajouter du stock",
      "entree de stock",
      "commande recue"
    ],
    "etapes": [
      {
        "nav": "stock",
        "texte": "Ouvrez l'écran « Stock »."
      },
      {
        "cible": "stock-onglet-reception",
        "action": "clic",
        "texte": "Cliquez sur l'onglet « Réception »."
      },
      {
        "cible": "recep-scan",
        "texte": "Scannez chaque article reçu (ou saisissez son code-barres puis Entrée). Chaque scan ajoute une pièce à la réception en cours."
      },
      {
        "cible": "recep-valider",
        "texte": "Une fois tous les cartons scannés, « Valider la réception » ajoute les quantités au stock."
      }
    ]
  },
  {
    "id": "produit",
    "titre": "Créer un produit",
    "mode": "gestion",
    "icone": "👕",
    "droit": "canCreateProduct",
    "resume": "Ajouter un article au catalogue avec ses tailles et couleurs.",
    "motsCles": [
      "produit",
      "article",
      "creer un produit",
      "ajouter un article",
      "nouveau produit",
      "catalogue",
      "variante",
      "taille",
      "couleur",
      "reference"
    ],
    "etapes": [
      {
        "nav": "products",
        "texte": "Ouvrez « Produits »."
      },
      {
        "cible": "produits-nouveau",
        "action": "clic",
        "texte": "Cliquez sur « Nouveau »."
      },
      {
        "texte": "Renseignez le nom, la catégorie, le prix de vente, le prix d'achat et la TVA, puis ajoutez les variantes (taille, couleur, code-barres, stock). Terminez par « Créer le produit »."
      }
    ]
  },
  {
    "id": "import-csv",
    "titre": "Importer des produits (fichier Excel/CSV)",
    "mode": "gestion",
    "icone": "📄",
    "droit": "canCreateProduct",
    "resume": "Créer ou mettre à jour beaucoup d'articles d'un coup.",
    "motsCles": [
      "import",
      "importer",
      "csv",
      "excel",
      "fichier",
      "catalogue",
      "en masse",
      "tableur"
    ],
    "etapes": [
      {
        "nav": "products",
        "texte": "Ouvrez « Produits »."
      },
      {
        "cible": "produits-csv",
        "action": "clic",
        "texte": "Cliquez sur « CSV »."
      },
      {
        "texte": "Choisissez votre fichier, associez chaque colonne au bon champ (nom, prix, code-barres…), vérifiez l'aperçu, puis lancez l'import."
      }
    ]
  },
  {
    "id": "etiquettes",
    "titre": "Imprimer des étiquettes",
    "mode": "gestion",
    "icone": "🏷️",
    "resume": "Étiquettes code-barres et prix pour les articles.",
    "motsCles": [
      "etiquette",
      "etiquettes",
      "code barre",
      "code-barres",
      "prix",
      "imprimer",
      "etiqueter"
    ],
    "etapes": [
      {
        "nav": "labels",
        "texte": "Ouvrez « Étiquettes »."
      },
      {
        "cible": "etiq-recherche",
        "texte": "Scannez ou cherchez les articles à étiqueter, puis choisissez les quantités."
      },
      {
        "cible": "etiq-imprimer",
        "texte": "Cliquez sur « Imprimer ». Le format (rouleau, planche) se règle juste au-dessus."
      }
    ]
  },
  {
    "id": "promo",
    "titre": "Créer une promotion",
    "mode": "tous",
    "icone": "⚡",
    "droit": "canManagePromos",
    "resume": "Soldes, remise sur une collection, 3 pour 2, code promo…",
    "motsCles": [
      "promotion",
      "promo",
      "soldes",
      "creer une promo",
      "code promo",
      "3 pour 2",
      "lot",
      "remise automatique"
    ],
    "etapes": [
      {
        "nav": "promos",
        "texte": "Ouvrez « Promotions »."
      },
      {
        "cible": "promos-nouvelle",
        "action": "clic",
        "texte": "Cliquez sur « Nouvelle promo »."
      },
      {
        "texte": "Donnez-lui un nom, choisissez le type (pourcentage, montant, quantité, code…), les articles concernés et les dates, puis enregistrez."
      }
    ]
  }
];

export const FICHES = [
  {
    "id": "consulter-le-stock",
    "mode": "caisse",
    "icon": "📦",
    "title": "Consulter le stock",
    "desc": "Voir les niveaux de stock et les alertes.",
    "steps": [
      "Cliquez sur « Stock » dans la barre latérale gauche (4ème bouton, icône grille).",
      "Un badge rouge sur l'icône Stock indique le nombre d'alertes de stock (rupture ou stock bas).",
      "L'écran affiche tous les produits avec le stock par variante (taille/couleur).",
      "Les variantes en rupture (stock = 0) sont en rouge. Les stocks bas sont en orange.",
      "Utilisez la barre de recherche pour trouver un produit spécifique.",
      "Pour ajuster un stock : cliquez sur le produit, modifiez la quantité de la variante et enregistrez.",
      "Les alertes de stock apparaissent aussi dans le bandeau vert « Aujourd'hui » en haut de l'écran de vente."
    ]
  },
  {
    "id": "gerer-les-produits-mode-caisse",
    "mode": "caisse",
    "icon": "📦",
    "title": "Gérer les produits (mode caisse)",
    "desc": "Voir, modifier et ajouter des produits depuis la caisse.",
    "steps": [
      "Cliquez sur « Produits » dans la barre latérale gauche (5ème bouton, icône colis).",
      "La liste de tous les produits s'affiche avec nom, SKU, catégorie, prix, nombre de variantes et stock total.",
      "Cliquez sur un produit pour ouvrir sa fiche complète.",
      "Vous pouvez modifier le nom, le prix, la catégorie, la TVA, le coût d'achat, et les variantes.",
      "Pour chaque variante : modifiez la taille, la couleur, le code EAN et le stock.",
      "Cliquez « Enregistrer » pour sauvegarder. « Étiquettes » pour imprimer des étiquettes code-barres. « Supprimer » pour supprimer le produit.",
      "Bouton « + Nouveau produit » en haut pour créer un nouveau produit directement depuis la caisse.",
      "Bouton « Dupliquer » pour copier un produit existant."
    ]
  },
  {
    "id": "consulter-les-promotions",
    "mode": "caisse",
    "icon": "🏷️",
    "title": "Consulter les promotions",
    "desc": "Voir les promotions actives et les appliquer.",
    "steps": [
      "Cliquez sur « Promos » dans la barre latérale gauche (9ème bouton, icône éclair).",
      "Les promotions actives sont affichées avec un badge vert. Les inactives en gris.",
      "3 types de promos : « Collection » (s'applique à une catégorie entière), « Quantité » (ex : 3 pour le prix de 2), « Code promo » (le client donne un code).",
      "Les promos « Collection » et « Quantité » s'appliquent automatiquement lors de l'encaissement.",
      "Les promos « Code promo » nécessitent de saisir le code dans le champ « Code promo… » en haut du panier.",
      "Pour créer ou modifier des promotions, il faut passer en mode Dashboard → Promotions."
    ]
  },
  {
    "id": "gestion-des-produits-gestion",
    "mode": "gestion",
    "icon": "📦",
    "title": "Gestion des produits",
    "desc": "Ajouter, modifier, dupliquer et supprimer des produits.",
    "steps": [
      "Cliquez sur « Produits » dans la barre latérale gauche (2ème élément, icône colis).",
      "La liste de tous vos produits s'affiche avec le nom, la catégorie, le prix et le nombre de variantes.",
      "AJOUTER un produit : cliquez sur le bouton « + Nouveau produit » en haut à droite.",
      "  • Remplissez les champs : Nom, SKU (référence), Catégorie, Prix de vente TTC (ou HT selon votre réglage), Prix d'achat (coût), Taux de TVA.",
      "  • Pour ajouter une variante : dans la section « Variantes », cliquez « + Ajouter une variante ». Renseignez la taille, la couleur, le code EAN et le stock initial.",
      "  • Cliquez « Enregistrer » pour sauvegarder le produit.",
      "MODIFIER un produit : cliquez sur la ligne du produit dans la liste. La fiche s'ouvre. Modifiez les champs souhaités puis cliquez « Enregistrer ».",
      "DUPLIQUER un produit : dans la fiche produit, cliquez sur le bouton « Dupliquer ». Une copie est créée avec le suffixe « (copie) ».",
      "IMPRIMER DES ÉTIQUETTES : dans la fiche produit, cliquez sur le bouton « Étiquettes » (entre « Enregistrer » et « Supprimer »). Sélectionnez le format et les variantes à imprimer.",
      "SUPPRIMER un produit : dans la fiche produit, cliquez sur le bouton « Supprimer » (en rouge). Confirmez la suppression.",
      "⚠️ La suppression est définitive. Pour les produits ayant un historique de vente, préférez les désactiver plutôt que les supprimer."
    ]
  },
  {
    "id": "import-csv-de-produits-gestion",
    "mode": "gestion",
    "icon": "📄",
    "title": "Import CSV de produits",
    "desc": "Importer des produits en masse depuis un fichier Excel/CSV.",
    "steps": [
      "Cliquez sur « Produits » dans la barre latérale gauche, puis sur le bouton « Importer CSV » en haut de l'écran.",
      "Cliquez sur « Choisir un fichier » et sélectionnez votre fichier .csv (séparateur virgule ou point-virgule).",
      "L'aperçu des colonnes détectées s'affiche. Pour chaque colonne de votre fichier, sélectionnez le champ Tech in Cash correspondant dans le menu déroulant :",
      "  • Colonnes disponibles : Nom, SKU, Prix de vente, Prix d'achat, Catégorie, TVA, Taille, Couleur, EAN, Stock.",
      "Si vos colonnes portent des noms standard (name, price, sku, etc.), le mapping est automatique.",
      "Vérifiez l'aperçu des premières lignes en bas de l'écran. Les données doivent correspondre aux bons champs.",
      "Cliquez « Importer » pour lancer l'import. Une barre de progression s'affiche.",
      "À la fin, un résumé indique le nombre de produits créés et les éventuelles erreurs."
    ]
  },
  {
    "id": "promotions-gestion",
    "mode": "gestion",
    "icon": "🏷️",
    "title": "Promotions",
    "desc": "Créer, activer et gérer les promotions.",
    "steps": [
      "Cliquez sur « Promotions » dans la barre latérale gauche (10ème élément, icône éclair).",
      "La liste des promotions s'affiche. Les promos actives ont un badge vert, les inactives un badge gris.",
      "CRÉER une promo : cliquez « + Nouvelle promotion » en haut à droite.",
      "  • Choisissez le type : « Collection » (s'applique à une catégorie), « Quantité » (ex : 3 pour le prix de 2), ou « Code promo » (le client doit saisir un code).",
      "  • Saisissez le nom, la valeur de la remise (en %), les dates de début et fin.",
      "  • Pour « Collection » : sélectionnez la catégorie concernée.",
      "  • Pour « Code promo » : définissez le code que le client devra donner (ex : SOLDES20).",
      "  • Cliquez « Créer » pour enregistrer.",
      "ACTIVER / DÉSACTIVER : cliquez sur le bouton toggle à droite de chaque promo pour l'activer ou la désactiver instantanément.",
      "Les promos actives s'appliquent automatiquement en caisse si les conditions sont remplies."
    ]
  },
  {
    "id": "gestion-du-stock-gestion",
    "mode": "gestion",
    "icon": "📦",
    "title": "Gestion du stock",
    "desc": "Suivre les niveaux de stock et gérer les alertes.",
    "steps": [
      "Cliquez sur « Stock » dans la barre latérale gauche (3ème élément, icône grille).",
      "La liste de tous les produits s'affiche avec le stock actuel de chaque variante (taille/couleur).",
      "Les variantes en rupture (stock = 0) sont surlignées en rouge. Les variantes en stock bas sont en orange.",
      "AJUSTER un stock : cliquez sur le produit, modifiez la quantité de la variante et enregistrez.",
      "RÉCEPTION de marchandise : utilisez le bouton « Réception » pour ajouter du stock (livraison fournisseur).",
      "Les alertes de stock apparaissent aussi sur le Dashboard (encadré orange) et dans le badge rouge sur l'icône « Stock » en mode caisse."
    ]
  }
];
