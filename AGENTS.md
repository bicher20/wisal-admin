# AGENTS.md — wisal-admin

Instructions pour toute IA ou tout développeur qui travaille sur ce dépôt (back-office et CRM Wisal). À lire en entier avant d'écrire du code.

## Contexte
Wisal est une plateforme web pour les professionnels du dentaire au Maroc, dont l'objectif est de **générer des leads** et de les transmettre aux partenaires qui paient. Ce dépôt est l'outil de l'équipe Wisal et du client (propriétaire de l'application). L'API est dans `bicher20/wisal-backend`, le site public dans `bicher20/wisal-front`.

**La documentation de référence est dans `bicher20/wisal-backend/docs/`** — lire d'abord `00-decisions.md`, puis `02-cahier-technique.md` (sections moteur de leads, modèle de données, critères d'acceptation).

**Déploiement** : dépôt séparé `bicher20/wisal-deploy` (guide de mise en ligne, compose Dokploy, versions déployées dans `versions.env`). Dokploy construit ce dépôt avec son `Dockerfile` depuis la branche d'environnement `production` (ou `recette`), placée sur le commit choisi par `wisal-deploy/scripts/versions.sh publier` : ne jamais committer sur ces deux branches.

## Périmètre de l'admin
- **CRM et leads :** pipeline (Nouveau, Contacté, Qualifié, Devis, Négociation, Gagné/Perdu), fiche lead (source, cabinet, consentements, transmission aux partenaires), relances, tâches.
- **Routage :** aujourd'hui, règles d'attribution des demandes aux commerciaux de Wisal, par rubrique, ville et priorité (au lancement, tout passe par l'équipe Wisal).
  *Phase suivante, non développée :* routage vers les partenaires (catégorie, montant, quotas, priorité aux abonnés) et simulation « qui recevrait cette demande ? ».
- **Notifications de l'équipe :** destinataires par catégorie (nouveaux leads, rappels en retard, messages du chat, résumé quotidien), email de test, centre de notifications, journal des envois — aucune adresse en dur (décision de Marouane, 17/12/2026).
- **À la une :** mises en avant « Sponsorisée » / « Sélection Wisal », période, priorité, pause, statistiques ; encart séparé du tri des résultats.
- **Partenaires :** *phase suivante, non développée* (fiches, zones, catégories, abonnements, quotas : aucun quota n'est contrôlé).
- **Rubriques :** statut (masquée, bientôt, ouverte), listes d'attente.
- **Modération :** annonces Immo et Transfer, fiches prestataires.
- **Finance :** offres de financement (taux indicatifs, bornes, validité).
- **Crédits :** attribution manuelle de packs (paiement par virement au lancement), historique.
- **CMS :** le client doit pouvoir **tout modifier** — blog, guides, FAQ, pages ville, textes et visuels de chaque section du site.
- **Utilisateurs et droits :** rôles et permissions **par page** ; super-admin.
- **Analytics :** inscrits, leads par rubrique, conversion.

## Stack (décision de Marouane, 17/12/2026)
- **Ant Design 6 + ProComponents 3** (`ProLayout`, `ProTable`, `ProForm`, `ModalForm`, `PageContainer`), locale `fr_FR`, dayjs en français, fuseau `Africa/Casablanca`.
- Next.js 16 (App Router, rendu côté navigateur derrière la connexion), React 19, TypeScript strict, TanStack Query.
- Éditeur de texte riche : **Tiptap** (balises limitées à la liste blanche de l'API, HTML nettoyé côté API).
- Glisser-déposer du pipeline CRM : `@dnd-kit/core`.
- Thème = **charte Wisal** (refonte visuelle du 20/12/2026, mêmes jetons que le site) : fond blanc (choix de Marouane), titres marine `#02315F`, sarcelle foncé `#067C77` pour les actions et liens, champs gris très clair `#F5F7FA` à bordure fine `#E3E8EF` aux coins arrondis, boutons en pilule, ombres douces ; titres en Lexend, texte en Inter, polices auto-hébergées (`src/fonts`). Valeurs définies une seule fois dans `src/lib/brand.ts` (thème antd de `src/components/providers.tsx`) et `globals.css` : aucune couleur en dur ailleurs. Plus d'astérisques : `requiredMark` du thème ajoute « (facultatif) » aux champs non obligatoires. Logos SVG officiels dans `public/brand/`.
- Même version de Next que `wisal-front`.

## Organisation du code
- `src/lib/api.ts` : seul point d'appel à l'API (cookies httpOnly, messages d'erreur en français).
- `src/lib/session-refresh.ts` : jeton CSRF et renouvellement de session, un seul à la fois pour toute la page et tous les onglets (même fichier que le site).
- `src/lib/hooks.ts` : `useAction` pour toute écriture (message de succès / d'erreur, rafraîchissement).
- Donnée que l'API remplace en entier (réglage, rôle, étape…) : jamais renvoyée telle que lue à l'ouverture. Réglages : `src/components/settings/setting-form.tsx` ; formulaire d'écran : `edit()` de `src/components/kept-form.tsx` ; fenêtre : `useWholeEdit` de `src/lib/changes.ts`. La fiche est relue juste avant l'envoi, seuls les champs changés y sont posés, un conflit est nommé.
- `src/components/keep-draft.tsx` : `ModalForm` à utiliser à la place de celui de ProComponents, et `<KeepDraft>` à placer dans tout autre formulaire de création ou de modification. Si la session expire, la saisie est gardée dans l'onglet et proposée à la même personne (`src/lib/form-drafts.ts`) ; jamais un mot de passe, un code à usage unique ou un secret. Après un enregistrement réussi, un formulaire avec `<KeepDraft>` appelle `removeDraft(id)` (`ModalForm` le fait seul).
- Publier : la fiche est relue juste avant, et rien ne part si elle a changé depuis son affichage (`useSeenBeforePublish`, `refuseUnseen`, `differences`).
- `src/components/date-time.tsx` : champs de date et heure (`ProFormDateTimePicker`, `ProFormDateTimeRangePicker`, `DateTimePicker`) à utiliser à la place des originaux : ils lisent et écrivent l'heure du Maroc, pas celle du poste. Calculs dans `src/lib/format.ts` (`auMaroc`, `horlogeMaroc`, `instantMaroc`, `joursMaroc` pour un filtre par dates). Une date sans heure garde `ProFormDatePicker`.
- `src/components/page-container.tsx` (titre de l'écran en `h1`) et `src/components/select.tsx` (liste nommée pour un lecteur d'écran) : à utiliser à la place de `PageContainer` de ProComponents et de `Select` d'Ant Design. `src/components/accessible-dom.tsx` : tableaux défilants au clavier, une fois pour tout l'admin.
- `src/components/admin-shell.tsx` : menu et garde d'accès (équipe + double authentification obligatoires).
- `src/components/query-state.tsx` : chargement, refus 403 et erreurs, à utiliser sur chaque écran.
- Une route par écran dans `src/app/(admin)/…` ; l'API reste la seule source des droits : un écran refusé affiche « Accès refusé ».

## Design
Outil de travail dense mais lisible, sobre (pas de « look IA » : pas de néon, pas d'icônes décoratives, pas d'emojis ; le seul dégradé est celui du logo officiel). Les boutons des fenêtres de formulaire disent « Enregistrer » / « Annuler ». Responsive : utilisable sur tablette et mobile pour les actions courantes (voir et traiter un lead, modérer une annonce).

## Sécurité
- Connexion admin : mot de passe + code (application d'authentification TOTP obligatoire pour l'équipe, mise en place guidée sur `/securite`), sessions courtes et révocables gérées par l'API.
- Chaque écran et chaque action vérifient la permission côté API ; l'admin masque seulement ce que l'utilisateur ne peut pas faire.
- Éditeur de contenu riche : le HTML est nettoyé par l'API ; aucun script ou iframe accepté.
- Uploads via l'API uniquement (pas de SVG).
- Aucune clé ni secret dans le code ou les variables `NEXT_PUBLIC_*`.

## Qualité
Lint, typecheck, tests et build en CI. Commits en français. Une phase n'est pas commencée tant que la précédente n'est pas terminée, testée et sans bug. Toute décision nouvelle : à consigner dans `wisal-backend/docs/00-decisions.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
