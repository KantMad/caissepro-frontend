// Aide « Retours, tickets et caisse » : tutoriels guidés (bulles) + fiches de l'aide classique.
// Format et règles : voir ../tutoriels.js (en-tête). Fiche : { id, mode, icon, title, desc, steps, si?, tutoriel? }.
export const THEME = { id: "apres-vente", titre: "Retours, tickets et caisse", icone: "🧾" };

export const TUTORIELS = [
  {
    "id": "retour",
    "titre": "Faire un retour ou un échange",
    "mode": "caisse",
    "icone": "↩️",
    "resume": "Reprendre un article, rembourser ou faire un avoir.",
    "motsCles": [
      "retour",
      "echange",
      "rembourser",
      "remboursement",
      "avoir",
      "reprendre un article",
      "rendre"
    ],
    "etapes": [
      {
        "nav": "returns",
        "texte": "Ouvrez l'écran « Retours »."
      },
      {
        "cible": "retour-modes",
        "texte": "Choisissez comment retrouver la vente : avec le ticket (le plus courant), par recherche produit, ou retour libre sans ticket."
      },
      {
        "cible": "retour-recherche",
        "attendre": "retour-remboursement",
        "texte": "Tapez ou scannez le numéro du ticket (ou le nom du client), touchez le ticket trouvé puis cochez les articles rendus."
      },
      {
        "cible": "retour-remboursement",
        "texte": "Choisissez le remboursement : avoir, espèces, carte, ou échange immédiat."
      },
      {
        "cible": "retour-valider",
        "texte": "Vérifiez le motif et « Remettre en stock », puis « Valider le retour ». Le ticket de retour est imprimable."
      }
    ]
  },
  {
    "id": "reimprimer",
    "titre": "Réimprimer un ticket",
    "mode": "caisse",
    "icone": "🖨️",
    "resume": "Retrouver une ancienne vente et réimprimer son ticket (duplicata).",
    "motsCles": [
      "reimprimer",
      "imprimer",
      "duplicata",
      "ancien ticket",
      "retrouver un ticket",
      "historique",
      "ticket perdu",
      "facture"
    ],
    "etapes": [
      {
        "nav": "history",
        "texte": "Ouvrez l'écran « Tickets »."
      },
      {
        "cible": "hist-recherche",
        "texte": "Recherchez le ticket : numéro, nom du client ou caissier. Vous pouvez aussi filtrer par date."
      },
      {
        "cible": "hist-ticket",
        "attendre": "hist-imprimer",
        "texte": "Touchez le ticket pour l'ouvrir."
      },
      {
        "cible": "hist-imprimer",
        "texte": "Cliquez sur « Réimprimer » : un DUPLICATA est imprimé (obligatoire NF525). Les autres boutons permettent l'envoi par e-mail ou le ticket cadeau."
      }
    ]
  },
  {
    "id": "tiroir",
    "titre": "Ajouter ou retirer des espèces du tiroir",
    "mode": "caisse",
    "icone": "💶",
    "resume": "Apport de monnaie, remise en banque, petite dépense…",
    "motsCles": [
      "tiroir",
      "especes",
      "apport",
      "prelevement",
      "monnaie",
      "banque",
      "retirer de l'argent",
      "fond de caisse",
      "depense",
      "sortie de caisse"
    ],
    "etapes": [
      {
        "nav": "cashdrawer",
        "texte": "Ouvrez l'écran « Tiroir-caisse »."
      },
      {
        "cible": "tiroir-apport",
        "texte": "« Apport » : vous AJOUTEZ des espèces (monnaie, fond de caisse…)."
      },
      {
        "cible": "tiroir-prelevement",
        "texte": "« Prélèvement » : vous RETIREZ des espèces (banque, dépense…). Saisissez le montant et le motif (obligatoire), puis validez. Une erreur se corrige par un mouvement inverse."
      }
    ]
  },
  {
    "id": "cloture",
    "titre": "Faire la clôture de fin de journée (Z)",
    "mode": "caisse",
    "icone": "🔐",
    "droit": "canCloseZ",
    "resume": "Compter la caisse et clôturer la journée (obligatoire NF525).",
    "motsCles": [
      "cloture",
      "z",
      "fin de journee",
      "fermer la caisse",
      "compter la caisse",
      "comptage",
      "fermeture",
      "ticket z"
    ],
    "etapes": [
      {
        "nav": "closure",
        "texte": "Ouvrez l'écran « Clôture »."
      },
      {
        "cible": "z-comptage",
        "texte": "Comptez les espèces du tiroir (montant total ou billet par billet) et saisissez le total carte du TPE. L'écart s'affiche."
      },
      {
        "cible": "z-cloturer",
        "texte": "Cliquez sur « Clôture journalière (Z) ». Attention : c'est définitif (NF525), le Z ne peut être ni annulé ni modifié."
      }
    ]
  },
  {
    "id": "carte-cadeau",
    "titre": "Vendre une carte cadeau",
    "mode": "tous",
    "icone": "🎁",
    "resume": "Créer une carte d'un montant donné et l'imprimer.",
    "motsCles": [
      "carte cadeau",
      "cheque cadeau",
      "bon cadeau",
      "offrir",
      "cadeau"
    ],
    "etapes": [
      {
        "nav": "giftcards",
        "texte": "Ouvrez l'écran « Cartes cadeaux »."
      },
      {
        "cible": "cadeau-montant",
        "texte": "Saisissez le montant (ou touchez 25, 50, 75, 100 €) et, si vous voulez, le nom du bénéficiaire."
      },
      {
        "cible": "cadeau-paiement",
        "texte": "Indiquez comment le client paie la carte (espèces, carte bancaire…)."
      },
      {
        "cible": "cadeau-creer",
        "texte": "« Créer + Étiquette » crée la carte et imprime son code-barres. Le client l'utilisera comme moyen de paiement."
      }
    ]
  }
];

export const FICHES = [
  {
    "id": "faire-un-retour-echange",
    "mode": "caisse",
    "icon": "↩️",
    "title": "Faire un retour / échange",
    "desc": "Retourner un article et rembourser ou faire un avoir.",
    "steps": [
      "Cliquez sur « Retours » dans la barre latérale gauche (2ème bouton, icône flèche).",
      "Recherchez le ticket d'origine : tapez le numéro de ticket, le nom du client ou la date dans la barre de recherche en haut.",
      "Cliquez sur le ticket trouvé pour l'ouvrir. La liste des articles du ticket s'affiche.",
      "Cochez les articles à retourner en cliquant sur la case à gauche de chaque article. Ajustez la quantité retournée si nécessaire.",
      "Sélectionnez le motif du retour dans le menu déroulant (taille incorrecte, défaut, changement d'avis, etc.).",
      "Choisissez le mode de remboursement en bas de l'écran :",
      "  • « Avoir » → Génère un bon d'avoir avec un code unique que le client pourra utiliser lors d'un prochain achat.",
      "  • « Espèces » → Remboursement en liquide directement.",
      "  • « Carte » → Remboursement sur la carte bancaire du client.",
      "  • « Échange » → Le montant retourné est crédité pour un nouvel achat immédiat.",
      "Cliquez sur « Valider le retour » pour confirmer. Un ticket de retour est généré et signé (NF525).",
      "⚠️ Le délai maximum de retour et les modes autorisés sont configurables dans Réglages → onglet « Retours »."
    ]
  },
  {
    "id": "imprimer-un-ticket-etiquette",
    "mode": "caisse",
    "icon": "🖨️",
    "title": "Imprimer un ticket / étiquette",
    "desc": "Impression thermique et étiquettes code-barres.",
    "steps": [
      "TICKET après une vente : le ticket s'affiche automatiquement. 3 boutons en bas :",
      "  • « Email » → Ouvre votre messagerie avec un email pré-rempli contenant les infos du ticket. L'adresse du client est pré-remplie s'il est associé.",
      "  • « Ticket » (ou « Imprimer ») → Envoie le ticket à l'imprimante thermique connectée (ESC/POS). Si non connectée, ouvre le dialogue d'impression du navigateur.",
      "  • « Terminé » → Ferme le ticket et revient à l'écran de vente.",
      "CONFIGURER l'imprimante : « Réglages » (barre latérale) → onglet « 🖨️ Imprimante » → « Connecter l'imprimante ». Choisissez largeur 32 col. (58mm) ou 48 col. (80mm). Testez avec « Test impression ».",
      "ÉTIQUETTES code-barres : « Produits » (barre latérale) → cliquez sur un produit → bouton « Étiquettes ». Choisissez le format (50×30mm, 40×25mm, etc.) et les variantes à imprimer, puis cliquez « Imprimer les étiquettes ».",
      "PERSONNALISER le ticket : « Réglages » → onglet « 🧾 Ticket » → ajouter un logo (URL), modifier l'en-tête/pied de page, activer/désactiver l'affichage TVA détaillée, vendeur, etc.",
      "L'indicateur d'imprimante est visible en haut à droite de l'écran de vente : « ESC/POS » en vert si connectée, « — » sinon."
    ]
  },
  {
    "id": "ouvrir-et-fermer-la-caisse",
    "mode": "caisse",
    "icon": "🔐",
    "title": "Ouvrir et fermer la caisse",
    "desc": "Fond de caisse à l'ouverture, clôture Z en fin de journée.",
    "steps": [
      "OUVERTURE : au démarrage, l'écran d'ouverture de caisse apparaît automatiquement.",
      "Mode rapide : saisissez le montant total du fond de caisse dans le champ unique, puis cliquez « Ouvrir la caisse ».",
      "Mode détaillé : cliquez sur « Comptage par coupures » pour saisir le nombre de chaque billet (500€, 200€, 100€, 50€, 20€, 10€, 5€) et pièce (2€, 1€, 50c, 20c, 10c, 5c, 2c, 1c). Le total se calcule automatiquement.",
      "Pour ne pas ouvrir de caisse : cliquez « Passer » en haut de l'écran.",
      "CLÔTURE Z : cliquez sur « Clôture » dans la barre latérale gauche (10ème bouton, icône cadenas).",
      "L'écran affiche le récapitulatif de la journée : nombre de ventes, CA par moyen de paiement, total espèces théorique.",
      "Saisissez le montant réel compté en caisse. L'écart (positif ou négatif) s'affiche automatiquement.",
      "Cliquez « Valider la clôture Z » pour archiver. Le rapport est signé numériquement (NF525).",
      "⚠️ La clôture Z est obligatoire. Elle est inaltérable et constitue une pièce comptable officielle."
    ]
  },
  {
    "id": "historique-des-tickets",
    "mode": "caisse",
    "icon": "📜",
    "title": "Historique des tickets",
    "desc": "Retrouver, consulter et réimprimer un ancien ticket.",
    "steps": [
      "Cliquez sur « Tickets » dans la barre latérale gauche (6ème bouton, icône ticket).",
      "La liste de tous les tickets s'affiche, du plus récent au plus ancien, avec la date, le numéro, le montant, le mode de paiement et le vendeur.",
      "Utilisez la barre de recherche en haut pour filtrer par numéro de ticket, nom de client ou date.",
      "Cliquez sur un ticket pour voir le détail complet : articles (avec taille/couleur/EAN), montants, TVA, mode de paiement, empreinte NF525.",
      "Depuis le détail du ticket :",
      "  • « Imprimer » → Réimprime le ticket sur l'imprimante thermique.",
      "  • « Email » → Envoie le ticket par email au client.",
      "  • « Annuler » → Annule la vente (nécessite un motif NF525). L'annulation est irréversible et tracée.",
      "Les tickets annulés sont barrés et marqués en rouge dans la liste."
    ]
  },
  {
    "id": "cartes-cadeaux",
    "mode": "caisse",
    "icon": "🎁",
    "title": "Cartes cadeaux",
    "desc": "Créer, vendre et utiliser des cartes cadeaux.",
    "steps": [
      "Cliquez sur « Cadeaux » dans la barre latérale gauche (8ème bouton, icône cadeau).",
      "La liste de toutes les cartes s'affiche : code, montant initial, solde restant, date de création, statut (active/épuisée).",
      "CRÉER : cliquez « + Nouvelle carte cadeau », saisissez le montant (ex : 50€), cliquez « Créer ». Un code unique est généré automatiquement.",
      "UTILISER lors d'un paiement : choisissez « Fractionné » dans les boutons de paiement, puis saisissez le montant dans le champ « Carte cadeau ».",
      "Le solde de la carte diminue du montant utilisé. Si le solde ne suffit pas, complétez avec un autre moyen de paiement."
    ]
  },
  {
    "id": "pointage-arrivee-depart",
    "mode": "caisse",
    "icon": "🔒",
    "title": "Pointage (arrivée / départ)",
    "desc": "Pointer son entrée et sa sortie de poste.",
    "steps": [
      "Dans la barre latérale gauche, en haut sous votre initiale (le rond avec votre première lettre), vous voyez deux petits boutons :",
      "  • « IN » (fond vert clair) → Cliquez pour pointer votre arrivée. L'heure est enregistrée.",
      "  • « OUT » (fond rouge clair) → Cliquez pour pointer votre départ.",
      "Un indicateur « Online » (vert) ou « Offline » (rouge) est affiché juste en dessous pour voir l'état de la connexion.",
      "L'historique des pointages est consultable dans Réglages → onglet « Pointages », ou dans Dashboard → Journal d'audit."
    ]
  },
  {
    "id": "mode-hors-ligne-et-synchronisation",
    "mode": "caisse",
    "icon": "📶",
    "title": "Mode hors-ligne et synchronisation",
    "desc": "Que se passe-t-il quand la connexion est perdue.",
    "steps": [
      "Un indicateur « Online » (point vert) ou « Offline » (point rouge) est visible sous votre initiale dans la barre latérale.",
      "Si la connexion au serveur est perdue, un bandeau orange/rouge apparaît en haut de l'écran : « Mode hors-ligne — Données locales ».",
      "Vous pouvez continuer à encaisser normalement. Les ventes sont enregistrées localement.",
      "Si des synchronisations échouent, un badge « ⏳ X sync » apparaît sous l'indicateur. Cliquez dessus pour voir les détails ou purger la file d'attente.",
      "Quand la connexion revient, les données se synchronisent automatiquement avec le serveur."
    ]
  },
  {
    "id": "se-deconnecter",
    "mode": "caisse",
    "icon": "🚪",
    "title": "Se déconnecter",
    "desc": "Quitter la session et revenir à l'écran de connexion.",
    "steps": [
      "Dans la barre latérale gauche, tout en bas, cliquez sur le bouton rouge « Sortir » (icône de déconnexion).",
      "Vous revenez à l'écran de connexion. Le panier en cours est conservé en mémoire.",
      "Sur l'écran de connexion, vous pouvez choisir un autre utilisateur ou basculer en mode Dashboard (admin uniquement)."
    ]
  },
  {
    "id": "retours-avoirs-gestion",
    "mode": "gestion",
    "icon": "↩️",
    "title": "Retours & Avoirs",
    "desc": "Consulter l'historique des retours et des avoirs émis.",
    "steps": [
      "Cliquez sur « Retours & Avoirs » dans la barre latérale gauche (5ème élément, icône flèche retour).",
      "Deux onglets sont disponibles en haut : « Tickets » (liste des ventes ayant fait l'objet d'un retour) et « Avoirs » (liste des avoirs générés).",
      "ONGLET TICKETS : chaque retour affiche la date, le numéro de ticket d'origine, les articles retournés, le motif et le mode de remboursement.",
      "ONGLET AVOIRS : chaque avoir affiche le code unique, le montant, la date de création et le statut (« Actif » si non utilisé, « Utilisé » si consommé).",
      "⚠️ Les retours sont tracés de manière inaltérable (NF525). Un retour ne peut pas être supprimé ni modifié après validation."
    ]
  },
  {
    "id": "cartes-cadeaux-gestion",
    "mode": "gestion",
    "icon": "🎁",
    "title": "Cartes cadeaux",
    "desc": "Créer et suivre les cartes cadeaux.",
    "steps": [
      "Cliquez sur « Cartes cadeaux » dans la barre latérale gauche (9ème élément, icône cadeau).",
      "La liste de toutes les cartes s'affiche avec le code, le montant initial, le solde restant et le statut.",
      "CRÉER une carte : cliquez « + Nouvelle carte cadeau ». Saisissez le montant et cliquez « Créer ». Un code unique est généré automatiquement.",
      "UTILISER une carte : lors d'un paiement en mode caisse, choisissez « Fractionné », puis saisissez le code de la carte dans le champ dédié.",
      "Le solde de la carte diminue du montant utilisé. Quand le solde atteint 0€, la carte est marquée comme épuisée."
    ]
  }
];
