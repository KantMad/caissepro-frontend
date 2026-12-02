// Aide « Vente et encaissement » : tutoriels guidés (bulles) + fiches de l'aide classique.
// Format et règles : voir ../tutoriels.js (en-tête). Fiche : { id, mode, icon, title, desc, steps, si?, tutoriel? }.
export const THEME = { id: "vente", titre: "Vente et encaissement", icone: "🛒" };

export const TUTORIELS = [
  {
    "id": "vente",
    "titre": "Encaisser une vente",
    "mode": "caisse",
    "icone": "🛒",
    "resume": "Ajouter des articles au panier puis encaisser.",
    "motsCles": [
      "vente",
      "vendre",
      "encaisser",
      "panier",
      "payer",
      "paiement",
      "carte bancaire",
      "especes",
      "cb",
      "ticket de caisse"
    ],
    "etapes": [
      {
        "nav": "sales",
        "texte": "Ouvrez l'écran « Vente »."
      },
      {
        "cible": "vente-recherche",
        "texte": "Scannez l'article, ou tapez son nom, sa référence ou son code-barres ici."
      },
      {
        "cible": "vente-grille",
        "texte": "Vous pouvez aussi toucher un produit dans la grille. S'il a des tailles ou couleurs, choisissez la bonne variante."
      },
      {
        "cible": "vente-client",
        "texte": "Facultatif : associez un client pour lui faire gagner des points de fidélité."
      },
      {
        "cible": "vente-reglement",
        "texte": "Cliquez sur « Règlement » puis choisissez le moyen de paiement (carte, espèces, chèque, plusieurs moyens…). Le ticket s'affiche à la fin pour l'imprimer ou l'envoyer par e-mail."
      }
    ]
  },
  {
    "id": "remise",
    "titre": "Faire une remise",
    "mode": "caisse",
    "icone": "💸",
    "resume": "Remise en % ou en € sur un article ou sur tout le panier.",
    "motsCles": [
      "remise",
      "reduction",
      "rabais",
      "geste commercial",
      "discount",
      "pourcentage",
      "baisser le prix"
    ],
    "etapes": [
      {
        "nav": "sales",
        "texte": "Ouvrez l'écran « Vente » et ajoutez les articles au panier."
      },
      {
        "cible": "vente-panier",
        "texte": "Remise sur UN article : dans le panier, touchez le bouton « Remise » de la ligne."
      },
      {
        "cible": "vente-remise-globale",
        "texte": "Remise sur TOUT le panier : cliquez sur « Remise globale », choisissez % ou €, puis « Appliquer ». La remise maximale dépend de votre rôle."
      }
    ]
  },
  {
    "id": "code-promo",
    "titre": "Appliquer un code promo",
    "mode": "caisse",
    "icone": "🏷️",
    "resume": "Saisir le code donné par le client.",
    "motsCles": [
      "code promo",
      "coupon",
      "bon de reduction",
      "promotion",
      "code"
    ],
    "etapes": [
      {
        "nav": "sales",
        "texte": "Ouvrez l'écran « Vente »."
      },
      {
        "cible": "vente-promo",
        "texte": "Tapez le code donné par le client puis « OK ». La remise apparaît en vert dans le total si le code est valide."
      }
    ]
  },
  {
    "id": "client-vente",
    "titre": "Associer un client à la vente",
    "mode": "caisse",
    "icone": "❤️",
    "resume": "Lier la vente à un client (fidélité, historique) ou créer un nouveau client.",
    "motsCles": [
      "client",
      "fidelite",
      "points",
      "associer",
      "carte de fidelite",
      "nouveau client",
      "creer un client"
    ],
    "etapes": [
      {
        "nav": "sales",
        "texte": "Ouvrez l'écran « Vente »."
      },
      {
        "cible": "vente-client",
        "action": "clic",
        "texte": "Cliquez sur « Associer un client »."
      },
      {
        "texte": "Recherchez le client (nom, téléphone, e-mail) et touchez-le. S'il n'existe pas, « + Nouveau client » le crée en même temps. Ses points s'ajoutent à la validation de la vente."
      }
    ]
  },
  {
    "id": "attente",
    "titre": "Mettre un panier en attente",
    "mode": "caisse",
    "icone": "⏸️",
    "resume": "Garder un panier de côté pour servir un autre client, puis le reprendre.",
    "motsCles": [
      "attente",
      "pause",
      "mettre de cote",
      "reprendre un panier",
      "panier en attente",
      "garder le panier"
    ],
    "etapes": [
      {
        "nav": "sales",
        "texte": "Ouvrez l'écran « Vente », avec des articles dans le panier."
      },
      {
        "cible": "vente-attente",
        "texte": "Cliquez sur « Attente » (ou touche F5) : le panier est mis de côté et l'écran se vide pour le client suivant."
      },
      {
        "cible": "vente-paniers-attente",
        "texte": "Pour le reprendre, cliquez sur ce bouton pause : la liste des paniers en attente s'ouvre, touchez celui à reprendre."
      }
    ]
  }
];

export const FICHES = [
  {
    "id": "encaisser-une-vente",
    "mode": "caisse",
    "icon": "🛒",
    "title": "Encaisser une vente",
    "desc": "Ajouter des articles au panier et finaliser un paiement.",
    "steps": [
      "Vous êtes sur l'écran « Vente » (1er bouton de la barre latérale gauche, icône caddie).",
      "L'écran est divisé en 2 colonnes : la grille des produits à droite, et le panier à gauche.",
      "Pour ajouter un article : tapez le nom, la référence SKU ou le code-barres dans la barre de recherche en haut de la grille produits.",
      "Cliquez sur la carte du produit dans la grille. Si le produit a des variantes (taille/couleur), une popup s'ouvre : cliquez sur la variante souhaitée. Le stock disponible est affiché pour chaque variante.",
      "L'article apparaît dans le panier (colonne de gauche). Pour modifier la quantité, cliquez sur les boutons « + » et « − » à côté de l'article.",
      "Pour supprimer un article du panier, cliquez sur l'icône corbeille rouge à droite de la ligne de l'article.",
      "En bas du panier se trouve le récapitulatif : sous-total HT, remises, TVA et total TTC.",
      "Pour payer, cliquez sur un des boutons de paiement :",
      "  • « Carte » (bleu) → Paiement carte bancaire. Le paiement est enregistré immédiatement.",
      "  • « Espèces » (vert) → Un pavé numérique s'ouvre. Saisissez le montant remis par le client. Le rendu de monnaie se calcule automatiquement. Des boutons rapides proposent le montant exact, 5€, 10€, 50€, 100€.",
      "  • « Cadeau » (doré) → Paiement par carte cadeau.",
      "  • « Chèque » (gris) → Paiement par chèque.",
      "  • « Fractionné » (violet) → Répartir entre plusieurs moyens de paiement (voir section dédiée).",
      "  • « CB déjà passée sur le TPE » (orange, sous Règlement) → Après une coupure : le client a payé sur le TPE (ticket TPE imprimé) mais la vente n'est pas dans la caisse. Refaites le panier, cliquez ce bouton, saisissez le n° d'autorisation du ticket TPE, puis « Enregistrer la vente ». Rien n'est renvoyé au TPE (pas de double débit). Réservé au responsable ou à l'admin, noté dans le journal.",
      "Après validation, le ticket s'affiche avec l'empreinte NF525. Cliquez « Imprimer » pour l'impression thermique, « Email » pour l'envoyer au client, ou « Terminé » pour revenir à l'écran de vente."
    ]
  },
  {
    "id": "filtrer-les-produits-et-favoris",
    "mode": "caisse",
    "icon": "🔍",
    "title": "Filtrer les produits et favoris",
    "desc": "Trouver rapidement un produit par catégorie ou favoris.",
    "steps": [
      "Sur l'écran « Vente », sous la barre de recherche, vous voyez les onglets de catégories : « Tous », puis chaque catégorie de vos produits.",
      "Cliquez sur une catégorie pour afficher uniquement les produits de cette catégorie.",
      "Cliquez sur « Favoris » (icône étoile, tout à droite) pour afficher uniquement vos produits favoris.",
      "Pour ajouter un produit en favori : cliquez sur l'icône étoile (☆) en bas à droite de la carte du produit dans la grille. L'étoile se remplit (★).",
      "Pour retirer un favori : recliquez sur l'étoile pleine.",
      "Les favoris sont pratiques pour accéder rapidement aux produits les plus vendus sans chercher."
    ]
  },
  {
    "id": "article-divers-services",
    "mode": "caisse",
    "icon": "📝",
    "title": "Article divers / Services",
    "desc": "Ajouter un article libre ou un service rapide au panier.",
    "steps": [
      "Sur l'écran « Vente », cliquez sur l'icône crayon (✏️) en haut à droite, à côté du bouton pause.",
      "Une popup « Article divers / Services » s'ouvre.",
      "SERVICES RAPIDES : 4 boutons prédéfinis sont proposés — « Retouche bas de manches » (10€), « Retouche bas d'ourlet » (15€), « Retouche ajustement » (20€), « Emballage cadeau » (5€). Cliquez sur un bouton pour l'ajouter directement au panier.",
      "ARTICLE PERSONNALISÉ : en bas de la popup, saisissez une description (ex : « Retouche ceinture ») et un prix TTC, puis cliquez « Ajouter au panier ».",
      "L'article apparaît dans le panier avec la mention « (divers) » et l'icône 📝."
    ]
  },
  {
    "id": "appliquer-une-remise",
    "mode": "caisse",
    "icon": "💸",
    "title": "Appliquer une remise",
    "desc": "Remise sur un article ou sur tout le panier.",
    "steps": [
      "REMISE sur UN article : dans le panier (colonne gauche), cliquez sur le bouton « Remise » à droite de l'article (il affiche « Remise » si aucune remise, ou « -10% » si une remise est déjà appliquée).",
      "Une popup s'ouvre. Choisissez le type : « % » (pourcentage) ou « € » (montant fixe en euros).",
      "Saisissez la valeur (ex : 10 pour 10% ou 5 pour 5€). Des boutons rapides sont proposés : 5%, 10%, 15%, 20% (ou 2€, 5€, 10€, 20€ en mode montant).",
      "Cliquez « Appliquer ». Le prix barré et le nouveau prix apparaissent sur la ligne de l'article.",
      "REMISE GLOBALE sur tout le panier : cliquez sur « Remise globale » (icône %) sous la liste des articles dans le panier, juste au-dessus des boutons de paiement.",
      "Choisissez % ou €, saisissez la valeur, puis « Appliquer ». Pour supprimer la remise globale, cliquez « Supprimer » dans la popup.",
      "⚠️ La remise maximale autorisée dépend de votre rôle. Si vous dépassez la limite, un message rouge apparaît et le bouton « Appliquer » est désactivé."
    ]
  },
  {
    "id": "code-promo-et-promotions",
    "mode": "caisse",
    "icon": "🏷️",
    "title": "Code promo et promotions",
    "desc": "Saisir un code promo ou voir les promos actives.",
    "steps": [
      "Sur l'écran « Vente », en haut du panier (colonne gauche), sous le bouton client, vous voyez le champ « Code promo… ».",
      "Saisissez le code promo donné par le client (ex : SOLDES20) et cliquez « OK ».",
      "Si le code est valide et actif, la remise s'applique automatiquement au panier. Le détail apparaît en vert dans le récapitulatif (ex : « ✓ Promo SOLDES20 »).",
      "Les promotions actives sont aussi affichées dans un bandeau jaune au-dessus de la grille produits (ex : « Promos actives: Soldes été »).",
      "Les promos de type « collection » ou « quantité » s'appliquent automatiquement sans code — elles sont calculées quand les conditions sont remplies.",
      "Pour voir toutes les promos disponibles : cliquez sur « Promos » dans la barre latérale gauche (9ème bouton, icône éclair)."
    ]
  },
  {
    "id": "paiement-fractionne-multi-moyens",
    "mode": "caisse",
    "icon": "💳",
    "title": "Paiement fractionné (multi-moyens)",
    "desc": "Payer une partie en CB, une partie en espèces, etc.",
    "steps": [
      "Depuis l'écran « Vente », avec des articles dans le panier, cliquez sur le bouton violet « Fractionné » en bas du panier.",
      "La popup de paiement fractionné s'ouvre. Le montant total est affiché en haut.",
      "5 champs de paiement sont disponibles :",
      "  • CB/AMEX : deux boutons « CB » et « AMEX » permettent de choisir le type de carte. Saisissez le montant.",
      "  • Espèces : saisissez le montant payé en liquide.",
      "  • Carte cadeau : saisissez le montant à débiter de la carte cadeau.",
      "  • Chèque : saisissez le montant du chèque.",
      "  • Avoir client : saisissez le montant d'un avoir à utiliser.",
      "Le bouton « = Reste » à côté de chaque champ remplit automatiquement le montant restant à payer. Pratique pour le dernier moyen.",
      "Le bandeau « Reste à payer » en bas se met à jour en temps réel. Quand il affiche 0,00€ (fond vert), le bouton « Valider » devient actif.",
      "Cliquez « Valider » pour finaliser. Le ticket affichera le détail de chaque moyen utilisé (ex : « CB 30,00€ + ESP 15,50€ »)."
    ]
  },
  {
    "id": "choisir-un-vendeur",
    "mode": "caisse",
    "icon": "👤",
    "title": "Choisir un vendeur",
    "desc": "Attribuer la vente à un autre vendeur.",
    "steps": [
      "Sur l'écran « Vente », en bas du panier, juste au-dessus du bouton « Vider le panier », vous voyez un menu déroulant « Vendeur: [votre nom] (moi) ».",
      "Cliquez sur ce menu pour sélectionner un autre vendeur parmi la liste des utilisateurs actifs.",
      "La vente sera attribuée au vendeur sélectionné dans les statistiques et le ticket de caisse.",
      "À côté du menu vendeur, un champ « Note… » permet d'ajouter une note libre à la vente (ex : « Cadeau anniversaire »). Cette note apparaîtra sur le ticket."
    ]
  },
  {
    "id": "annuler-une-vente-vider-le-panier",
    "mode": "caisse",
    "icon": "❌",
    "title": "Annuler une vente / Vider le panier",
    "desc": "Annuler le panier en cours avec un motif NF525.",
    "steps": [
      "Pour vider le panier simplement : cliquez sur le bouton rouge « Vider le panier » tout en bas du panier, ou appuyez sur F8.",
      "Si le panier contient des articles, une popup de confirmation apparaît.",
      "Sélectionnez un motif d'annulation dans le menu déroulant (obligatoire NF525) : « Erreur de saisie », « Client annule l'achat », « Produit indisponible », « Erreur de prix », « Autre ».",
      "Cliquez « Confirmer l'annulation ». L'annulation est enregistrée dans le journal d'audit.",
      "Pour annuler une vente DÉJÀ validée : allez dans « Tickets » (6ème bouton), retrouvez le ticket, et cliquez « Annuler » dans le détail.",
      "⚠️ L'annulation de ventes est tracée de manière inaltérable (NF525). Un motif est toujours obligatoire."
    ]
  },
  {
    "id": "scanner-un-code-barres",
    "mode": "caisse",
    "icon": "📷",
    "title": "Scanner un code-barres",
    "desc": "Ajouter des articles en scannant leur code-barres.",
    "steps": [
      "Branchez votre scanner USB ou connectez-le en Bluetooth via les paramètres de votre appareil.",
      "Depuis l'écran « Vente », la barre de recherche est déjà active. Il suffit de scanner — pas besoin de cliquer.",
      "Le scanner « tape » automatiquement le code EAN. Si un produit correspond, il est ajouté au panier.",
      "Si le produit a des variantes, la popup de sélection de variante apparaît : choisissez la taille/couleur.",
      "Si aucun produit ne correspond, un message orange « Aucun produit pour EAN: [code] » s'affiche.",
      "Pour résoudre : vérifiez dans Dashboard → Produits → fiche du produit → champ EAN de chaque variante que le code est bien renseigné.",
      "Compatible EAN-13, EAN-8 et codes internes. Le scanner doit envoyer un « Entrée » (Enter) après le code."
    ]
  },
  {
    "id": "associer-un-client-fidelite",
    "mode": "caisse",
    "icon": "❤️",
    "title": "Associer un client (fidélité)",
    "desc": "Lier un client à la vente pour cumuler ses points.",
    "steps": [
      "Sur l'écran « Vente », en haut du panier, cliquez sur le bouton « Associer un client » (bordure pointillée avec icône personnes).",
      "La popup client s'ouvre avec la liste de tous les clients.",
      "Cliquez sur un client pour l'associer. Son nom, ses points et son tier (Bronze/Silver/Gold) apparaissent en haut du panier.",
      "Pour chercher un client : la liste est filtrable, scrollez pour trouver le bon.",
      "Pour créer un nouveau client : cliquez « + Nouveau client » dans la popup. Remplissez Prénom, Nom, Email, Téléphone puis « Créer et associer ».",
      "Pour retirer le client : rouvrez la popup et cliquez « Aucun client ».",
      "Les points de fidélité (+1 point par euro dépensé) sont ajoutés automatiquement après validation de la vente.",
      "Si le client a un historique, le « Prix précédent » est affiché en gris sous chaque article dans le panier."
    ]
  },
  {
    "id": "mettre-un-panier-en-attente",
    "mode": "caisse",
    "icon": "⏸️",
    "title": "Mettre un panier en attente",
    "desc": "Sauvegarder le panier pour le reprendre plus tard.",
    "steps": [
      "Depuis l'écran « Vente », avec des articles dans le panier, cliquez sur l'icône pause (⏸) en haut du panier à côté du titre, ou appuyez sur F5.",
      "Le panier est sauvegardé avec la date, l'heure et le client associé. L'écran se vide pour un nouveau client.",
      "Un badge rouge apparaît sur l'icône pause en haut pour indiquer le nombre de paniers en attente.",
      "Pour reprendre : cliquez sur l'icône pause (le badge indique combien de paniers sont en attente).",
      "La popup liste tous les paniers : date, nombre d'articles, nom du client. Cliquez « Reprendre » pour restaurer un panier.",
      "Plusieurs paniers peuvent être en attente en même temps."
    ]
  },
  {
    "id": "vente-en-detaxe",
    "mode": "caisse",
    "icon": "✈️",
    "title": "Vente en détaxe",
    "desc": "Appliquer la détaxe pour un client hors UE.",
    "steps": [
      "Depuis l'écran « Vente », avec des articles dans le panier (minimum 100,01€ TTC requis).",
      "Cliquez sur le bouton « Détaxe » juste au-dessus des boutons de paiement, à côté de « Remise globale ».",
      "Le bouton devient vert « ✓ Détaxe ». Un encadré vert apparaît : « Vente en détaxe — TVA à 0% — Réservé aux résidents hors UE ».",
      "La TVA passe à 0% sur tous les articles. Le total TTC = total HT.",
      "Finalisez le paiement normalement. Le ticket mentionne « VENTE EN DÉTAXE — TVA 0% — ART. 262 CGI ».",
      "Pour annuler la détaxe avant paiement : recliquez sur le bouton Détaxe pour le désactiver.",
      "⚠️ Vérifiez l'identité (passeport) et le bordereau PABLO. Réservé aux résidents hors Union Européenne."
    ]
  },
  {
    "id": "raccourcis-clavier",
    "mode": "caisse",
    "icon": "⌨️",
    "title": "Raccourcis clavier",
    "desc": "Aller plus vite avec le clavier.",
    "steps": [
      "F2 → Paiement rapide par carte bancaire (valide et encaisse le panier en CB immédiatement).",
      "F3 → Paiement rapide en espèces (montant exact, pas de rendu de monnaie).",
      "F4 → Ouvre la popup de paiement fractionné.",
      "F5 → Met le panier actuel en attente.",
      "F8 → Annule / vide le panier en cours (demande un motif).",
      "Shift + ? → Affiche la popup récapitulative des raccourcis.",
      "Vous pouvez aussi voir les raccourcis en cliquant sur « ? Raccourcis » en haut à droite de l'écran de vente (dans le bandeau vert).",
      "⚠️ Les raccourcis fonctionnent uniquement quand le curseur n'est PAS dans un champ de saisie."
    ]
  },
  {
    "id": "ecran-client-ecran-2",
    "mode": "caisse",
    "icon": "📺",
    "title": "Écran client (Écran 2)",
    "desc": "Afficher le panier sur un 2ème écran orienté vers le client.",
    "steps": [
      "Dans la barre latérale gauche, tout en bas (avant le bouton rouge « Sortir »), cliquez sur le bouton « Écran 2 ».",
      "Une nouvelle fenêtre s'ouvre. Faites-la glisser sur le 2ème écran (orienté vers le client).",
      "L'écran affiche en temps réel : les articles ajoutés au panier, les prix, les remises et le total TTC.",
      "Quand le panier est vide, un message d'accueil personnalisable s'affiche.",
      "Pour personnaliser : « Réglages » → onglet « 📺 Écran 2 » → modifiez les couleurs, le logo et le message d'accueil."
    ]
  }
];
