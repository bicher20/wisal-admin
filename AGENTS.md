# AGENTS.md — wisal-admin

Instructions pour toute IA ou tout développeur qui travaille sur ce dépôt (back-office et CRM Wisal). À lire en entier avant d'écrire du code.

## Contexte
Wisal est une plateforme web pour les professionnels du dentaire au Maroc, dont l'objectif est de **générer des leads** et de les transmettre aux partenaires qui paient. Ce dépôt est l'outil de l'équipe Wisal et du client (propriétaire de l'application). L'API est dans `bicher20/wisal-backend`, le site public dans `bicher20/wisal-front`.

**La documentation de référence est dans `bicher20/wisal-backend/docs/`** — lire d'abord `00-decisions.md`, puis `02-cahier-technique.md` (sections moteur de leads, modèle de données, critères d'acceptation).

## Périmètre de l'admin
- **CRM et leads :** pipeline (Nouveau, Contacté, Qualifié, Devis, Négociation, Gagné/Perdu), fiche lead (source, cabinet, consentements, transmission aux partenaires), relances, tâches.
- **Routage :** règles par rubrique (ville, catégorie, montant, quotas, priorité aux abonnés), simulation « qui recevrait cette demande ? ».
- **Partenaires :** fiches, zones, catégories, abonnements, quotas.
- **Rubriques :** statut (masquée, bientôt, ouverte), listes d'attente.
- **Modération :** annonces Immo et Transfer, fiches prestataires.
- **Finance :** offres de financement (taux indicatifs, bornes, validité).
- **Crédits :** attribution manuelle de packs (paiement par virement au lancement), historique.
- **CMS :** le client doit pouvoir **tout modifier** — blog, guides, FAQ, pages ville, textes et visuels de chaque section du site.
- **Utilisateurs et droits :** rôles et permissions **par page** ; super-admin.
- **Analytics :** inscrits, leads par rubrique, conversion.

## Stack
Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, shadcn/ui (tables, formulaires, filtres). Même version de Next que `wisal-front`.

## Design
Outil de travail dense mais lisible, sobre (pas de « look IA » : pas de dégradés, pas de néon, pas d'icônes décoratives, pas d'emojis). Responsive : utilisable sur tablette et mobile pour les actions courantes (voir et traiter un lead, modérer une annonce).

## Sécurité
- Connexion admin avec OTP par email, sessions courtes et révocables, gérées par l'API.
- Chaque écran et chaque action vérifient la permission côté API ; l'admin masque seulement ce que l'utilisateur ne peut pas faire.
- Éditeur de contenu riche : le HTML est nettoyé par l'API ; aucun script ou iframe accepté.
- Uploads via l'API uniquement (pas de SVG).
- Aucune clé ni secret dans le code ou les variables `NEXT_PUBLIC_*`.

## Qualité
Lint, typecheck, tests et build en CI. Commits en français. Une phase n'est pas commencée tant que la précédente n'est pas terminée, testée et sans bug. Toute décision nouvelle : à consigner dans `wisal-backend/docs/00-decisions.md`.
