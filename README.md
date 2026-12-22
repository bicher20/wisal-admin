# wisal-admin

Back-office de l'équipe Wisal.ma (Next.js 16 + **Ant Design 6 + ProComponents 3**) : CRM, modération, « À la une », vérifications, Transfer, Finance, Equip, contenus (CMS), messagerie, crédits, publicités, utilisateurs, équipe et rôles, notifications de l'équipe, journal d'audit, paramètres.

Pour toute IA ou tout développeur qui reprend le projet : commencer par [AGENTS.md](AGENTS.md). Documentation de référence : [bicher20/wisal-backend/docs](https://github.com/bicher20/wisal-backend/tree/main/docs).

## Démarrer en local
```bash
npm ci
cp .env.example .env.local   # puis NEXT_PUBLIC_API_URL=http://localhost:4000
npm run dev                  # http://localhost:3200
```
L'API doit autoriser l'origine `http://localhost:3200` (variable `ADMIN_URL` de l'API). Accès réservé aux comptes de l'équipe avec double authentification (mise en place guidée au premier accès).

## Vérifications
`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Parcours de bout en bout (navigateur) : `node /home/claude/tools/e2e-admin.mjs` (variables `API_URL`, `PGDB`, `BACKEND_DIR`, `NOTIF=1` pour inclure notifications et « À la une »).

## Variables
| Variable | Quand | Rôle |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | build | URL publique de l'API (ex. `https://api.wisal.ma`) |
| `NEXT_PUBLIC_SITE_URL` | build | site public, pour les liens « voir sur le site » |
| `NEXT_PUBLIC_MEDIA_URL` | build | médias publics (aperçus) |

Les `NEXT_PUBLIC_*` sont figées au build : l'image Docker se construit avec `--build-arg`.

## Docker
```bash
docker build -t wisal-admin \
  --build-arg NEXT_PUBLIC_API_URL=https://api.wisal.ma \
  --build-arg NEXT_PUBLIC_SITE_URL=https://wisal.ma \
  --build-arg NEXT_PUBLIC_MEDIA_URL=https://media.wisal.ma .
docker run -p 3200:3200 wisal-admin
```
La CI (GitHub Actions) lance lint, types, tests et build, puis publie `ghcr.io/bicher20/wisal-admin` (image générique : reconstruire avec les URL du domaine final au déploiement).

## Déploiement

**Déploiement** : dépôt séparé `bicher20/wisal-deploy` (guide de mise en ligne, compose Dokploy, versions déployées dans `versions.env`). Dokploy construit ce dépôt avec son `Dockerfile` depuis la branche d'environnement `production` (ou `recette`), placée sur le commit choisi par `wisal-deploy/scripts/versions.sh publier` : ne jamais committer sur ces deux branches. Arguments de construction (`NEXT_PUBLIC_*`) : `docs/09-deploiement.md` § 8 de wisal-deploy.
