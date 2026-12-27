# Naftal GMAO — Backend PHP natif + PDO + MySQL (XAMPP)

Ce dossier contient l'API REST complète en **PHP natif + PDO + MySQL** pour l'application React **Naftal-GMAO**.

## 1. Emplacement dans XAMPP (`htdocs`)

Copiez ou placez ce projet dans :

```
C:\xampp\htdocs\naftal-gmao\
```

Ainsi, le backend PHP est accessible à l'adresse :

```
http://localhost/naftal-gmao/backend/
```

Et les endpoints REST sont accessibles sous :

```
http://localhost/naftal-gmao/backend/api/
```

> Si vous préférez ne copier que le dossier `backend`, placez-le dans `C:\xampp\htdocs\naftal-gmao\backend\`.

---

## 2. Configuration de `backend/config/database.php`

Par défaut, `database.php` utilise la configuration standard XAMPP :

| Paramètre | Valeur par défaut |
| --- | --- |
| Host | `localhost` |
| Port | `3306` |
| Database | `naftal_gmao` |
| Username | `root` |
| Password | *(vide)* |
| Charset | `utf8mb4` / `utf8mb4_unicode_ci` |

Vous pouvez modifier ces valeurs directement dans `backend/config/database.php` ou via les variables d'environnement Apache (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`).

---

## 3. Création des tables dans phpMyAdmin

1. Ouvrez **XAMPP Control Panel** et démarrez **Apache** et **MySQL**.
2. Accédez à `http://localhost/phpmyadmin`.
3. Sélectionnez la base de données vide `naftal_gmao` (ou laissez le script la créer).
4. Cliquez sur l'onglet **Importer**.
5. Choisissez le fichier :
   ```
   backend/sql/naftal_gmao.sql
   ```
6. Cliquez sur **Exécuter**.

Le script crée les **16 tables** suivantes avec clés étrangères, index et contraintes (`UNIQUE` sur `demandes_intervention.panne_id`, table pivot `N:N` `intervention_intervenant`, `station_id` nullable sur `biens`, etc.) :

- `roles` (8 rôles métiers)
- `stations` (14 stations du District Tlemcen)
- `services_maintenance` (3 services)
- `users` (`role_id` → `roles.id`, téléphone facultatif)
- `auth_tokens` (jetons de session hachés SHA-256)
- `biens` (`station_id` nullable → `stations.id`)
- `types_pannes` (types existants + « Autre »)
- `pannes` (`type_panne_id` + `panne_autre`)
- `demandes_intervention` (relation `1:1` avec `pannes`, contrainte `UNIQUE` sur `panne_id`)
- `interventions`
- `intervention_intervenant` (relation `N:N`)
- `historiques`
- `permis_travail`
- `rapports_intervention`
- `pieces_rechange`
- `utilisations_pieces`

Pour une base existante, importez une seule fois
[`backend/sql/migrations/2026-12-26-add-user-phone.sql`](./sql/migrations/2026-12-26-add-user-phone.sql)
afin d’ajouter le téléphone facultatif aux comptes utilisateurs sans toucher aux données existantes.

---

## 4. Données des 14 stations & types de pannes

L'import de `backend/sql/naftal_gmao.sql` insère automatiquement :

- Les **14 stations exactes du District Tlemcen** :
  `R1320 GD MAGHNIA`, `R1322 GD OULED MIMOUNE`, `R1323 GD MARSAT BEN M'HIDI`, `R1324 GD NEDROMA`, `R1325 GD SOUAHLIA`, `R1327 GD BAB EL ASSA`, `R1329 GD SABRA`, `R1330 GD BENSEKRANE`, `R1331 GD EL ARICHA`, `R1332 GD SIDI EL DJILLALI`, `R1333 GD HONAINE`, `R1334 GD KOUDIA`, `R1335 GD REMCHI`, `R1336 GD ZIANIDE`.
- La table `types_pannes` contient les 30 types de pannes fréquentes adaptés aux stations-service, plus `Autre` (`is_autre = 1`). Les anciens types génériques restent en base pour préserver l'historique mais sont inactifs dans le formulaire.
- Le formulaire Demandeur charge les types actifs depuis MySQL ; l'option `Autre` est affichée à la fin.
- **Aucune panne fictive** ni mot de passe en clair.

---

## 5. Lancer Apache et MySQL

Dans **XAMPP Control Panel** :
- Cliquez sur **Start** pour **Apache** (port 80).
- Cliquez sur **Start** pour **MySQL** (port 3306).
- Vérifiez que le module `mod_rewrite` d'Apache est actif (activé par défaut sur XAMPP).

---

## 6. Lancer l'application React

Dans un terminal à la racine du projet :

```bash
npm install
npm run dev
```

React démarre sur `http://localhost:3000`.
Par défaut, le client API (`src/services/api.ts`) appelle `http://localhost/naftal-gmao/backend/api`.
Pour utiliser une autre URL, créez un fichier `.env` à la racine :

```env
VITE_API_URL=http://localhost/naftal-gmao/backend/api
```

### Premier lancement (compte Administrateur)

Lors de la toute première ouverture sur une base vide (`0` utilisateur dans `users`), l'écran de connexion affiche automatiquement le formulaire **Configuration initiale Administrateur**.
Saisissez le nom, l'email, le matricule et le mot de passe (min. 8 caractères). Le mot de passe est haché avec `password_hash()` dans MySQL, et ce formulaire se verrouille définitivement dès qu'un premier compte existe.

Depuis l'espace **Administrateur**, vous pourrez ensuite créer les comptes pour les 7 autres rôles (Demandeur, Responsable District, Responsable Centre, Responsable HSE, Département Technique, Service Maintenance, Intervenant Technique).

---

## 7. Tester les API

1. **Santé & connexion MySQL** :
   ```
   GET http://localhost/naftal-gmao/backend/
   ```
   Doit retourner `"databaseConnected": true`.

2. **Statut d'authentification** :
   ```
   GET http://localhost/naftal-gmao/backend/api/auth/status.php
   ```

3. **Liste des endpoints REST** (tous protégés par jeton `Authorization: Bearer <token>`) :
   - `POST /api/auth/setup.php` — Création initiale unique de l'Administrateur
   - `POST /api/auth/login.php` — Connexion (`password_verify`)
   - `POST /api/auth/logout.php` — Déconnexion (révocation du jeton)
   - `GET/POST/PUT/DELETE /api/users/index.php` — Gestion des utilisateurs & rôles (mutations réservées Admin)
   - `GET /api/stations/index.php` — 14 stations Tlemcen + compteurs réels
   - `GET/POST/PUT/DELETE /api/biens/index.php` — Parc des biens
   - `GET /api/pannes/index.php` — Pannes et `types_pannes`
   - `GET/POST/PUT/DELETE /api/demandes/index.php` — Demandes 1:1 avec pannes + workflow District / Technique / Centre
   - `GET/POST/PUT /api/interventions/index.php` — Planification, affectation N:N, permis HSE auto, avancement
   - `GET /api/intervenants/index.php` — Intervenants techniques + charge active
   - `GET /api/historiques/index.php` — Journal d'audit
   - `GET/PUT /api/permis/index.php` — Permis de travail HSE
   - `GET/POST /api/rapports/index.php` — Rapports d'intervention
   - `GET/POST/PUT/DELETE /api/pieces/index.php` — Pièces de rechange
   - `GET /api/dashboard/index.php` — Statistiques réelles MySQL
