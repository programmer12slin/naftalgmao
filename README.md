# Naftal GMAO — Gestion des Pannes & Interventions

Plateforme de gestion des pannes et des interventions de maintenance pour les
stations-service Naftal.

## Architecture (site 100 % statique — aucune base de données, aucun serveur)

```
├── src/
│   ├── api/        L'API complète tourne DANS LE NAVIGATEUR (voir ci-dessous)
│   │   ├── localApi.ts    Chargement SQLite/WASM + persistance IndexedDB
│   │   ├── db.ts          Base SQLite via sql.js (WebAssembly)
│   │   ├── router.ts      Répartiteur des requêtes /api/*
│   │   └── routes/        Auth, users, stations, demandes, interventions…
│   ├── components/ Interface React 19 + TypeScript + Tailwind 4
│   ├── services/  Couche d'appels API (fetch → API navigateur)
│   └── data/       Schéma SQL + données de référence (dump phpMyAdmin)
├── vercel.json     Configuration Vercel (build Vite → dist/, réécriture SPA)
├── backend/        Ancien backend PHP (XAMPP) — conservé pour référence
├── design/         Maquettes HTML de référence
└── scripts/       Tests e2e (58 vérifications), générateur de seed
```

**Comment ça marche ?** Le site est entièrement statique : il n'y a **ni
serveur, ni fonction serverless, ni MySQL/TiDB**. Au premier chargement, la
base SQLite est créée dans le navigateur (WebAssembly via sql.js) et remplie
avec toutes les données d'origine (16 tables : stations, rôles, types de
pannes, pièces, comptes utilisateurs, demandes…). Chaque modification est
ensuite **sauvegardée dans le navigateur (IndexedDB)** — les données
surviennent aux rechargements de page, indépendamment du serveur.

Conséquences :
- Déploiement ultra-simple et gratuit (n'importe quel hébergeur de sites
  statiques : Vercel, Netlify, GitHub Pages…).
- Aucune variable d'environnement, aucun compte externe, aucun cold start.
- Chaque navigateur a sa propre base (démo parfaite ; pas de données
  partagées entre visiteurs — pour cela il faudrait un backend).

## 1. Développement local

```bash
npm install
npm run dev          # → http://localhost:3000 (tout fonctionne, même hors ligne)
```

Aucune configuration n'est nécessaire : l'API démarre dans le navigateur.

## 2. Déployer sur Vercel (ou tout hébergeur statique)

1. Créez un dépôt GitHub et placez-y ce projet (`package.json` à la racine).
2. [vercel.com](https://vercel.com) → **Add New → Project** → **Import** du
   dépôt GitHub.
3. Vercel détecte **Vite** automatiquement (via `vercel.json`) :
   - Build command : `npm run build` — Output directory : `dist`
4. **Deploy** — c'est tout. Ouvrez l'URL `https://<projet>.vercel.app`.

Aucune variable d'environnement. Le site ne contient que des fichiers
statiques : aucun runtime, aucune fonction, aucune erreur possible côté
serveur.

### Déploiement manuel (sans GitHub)

```bash
npm run build    # génère dist/
```

Le dossier `dist/` peut être déposé sur n'importe quel hébergeur statique.

### Si vous voyez « 404 NOT_FOUND »

- Vérifiez que `package.json` est bien **à la racine** du dépôt GitHub.
- Dans Vercel → Settings → **Root Directory** doit être vide (racine du dépôt).
- L'URL correcte est celle du **Deployment** (Dashboard → Domains).

## 3. Comptes de démonstration (données importées)

Tous les comptes d'origine sont conservés avec leurs mots de passe (ex. :
administrateur `romaissabensahnoun2@gmail.com`, demandeur `kamel@naftal.dz`).
Sur une base vide, la page de connexion propose la **création du premier
Administrateur**.

## 4. Tests

```bash
npm run lint        # vérification TypeScript
npm run build       # build de production
npm run test:e2e    # test bout-en-bout de l'API navigateur (58 vérifications)
npx tsx scripts/test-restore.mts   # persistance / restauration de la base
```

Les tests e2e appellent exactement le même code que le navigateur (même
routeur, même base sql.js) : authentification, workflow complet (déclaration
→ validation → transmission → planification → rapport → clôture), permis,
dashboard, journaux et CRUD.

L'interface est **responsive** (téléphone 320–375 px, tablette 768 px,
poste de travail) : menu hamburger mobile, tableaux avec défilement
horizontal, grilles adaptatives et formulaires pleine largeur sur mobile.

## 5. Points d'entrée de l'API (dans le navigateur)

| Méthodes | Endpoint | Description |
| --- | --- | --- |
| POST | `/auth/login` `/auth/logout` `/auth/setup` | Authentification (jeton Bearer) |
| GET | `/auth/status` | État de session |
| GET | `/stations` `/pannes` | Stations, services, types de pannes |
| GET/POST/PUT/DELETE | `/users` `/biens` `/pieces` | Utilisateurs, équipements, pièces |
| GET/POST/PUT/DELETE | `/demandes` | Demandes d'intervention + workflow |
| GET/POST/PUT | `/interventions` | Planification, avancement |
| GET/POST | `/rapports` | Rapports d'intervention |
| GET/PUT | `/permis` | Permis de travail (checklist HSE) |
| GET | `/historiques` `/dashboard` | Journaux, statistiques |
