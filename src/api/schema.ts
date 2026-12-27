import { q, exec, getDriverMode } from './db';
import { SEED_STATEMENTS } from './seed-data';

/**
 * Schema + reference data bootstrap.
 *
 * Runs once per serverless instance on first API call. All DDL uses
 * IF NOT EXISTS and all seed inserts use INSERT IGNORE, so concurrent
 * instances bootstrapping a fresh database at the same time are harmless.
 */

const DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS roles (
    id TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(32) NOT NULL,
    libelle VARCHAR(100) NOT NULL,
    description VARCHAR(255) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_roles_code (code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS stations (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(16) NOT NULL,
    nom VARCHAR(120) NOT NULL,
    district VARCHAR(80) NOT NULL DEFAULT 'Tlemcen',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_stations_code (code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS services_maintenance (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nom VARCHAR(150) NOT NULL,
    description VARCHAR(255) DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_services_maintenance_nom (nom)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS types_pannes (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nom VARCHAR(120) NOT NULL,
    is_autre TINYINT(1) NOT NULL DEFAULT 0,
    actif TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY uq_types_pannes_nom (nom)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    matricule VARCHAR(20) NOT NULL,
    nom_complet VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL,
    telephone VARCHAR(30) DEFAULT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role_id TINYINT UNSIGNED NOT NULL,
    station_id INT UNSIGNED DEFAULT NULL,
    service_maintenance_id INT UNSIGNED DEFAULT NULL,
    unite_label VARCHAR(150) DEFAULT NULL,
    specialite VARCHAR(100) DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_matricule (matricule),
    KEY idx_users_role (role_id),
    KEY idx_users_station (station_id),
    KEY idx_users_service (service_maintenance_id),
    CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (id) ON UPDATE CASCADE,
    CONSTRAINT fk_users_service FOREIGN KEY (service_maintenance_id) REFERENCES services_maintenance (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_users_station FOREIGN KEY (station_id) REFERENCES stations (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS auth_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_auth_tokens_hash (token_hash),
    KEY idx_auth_tokens_user (user_id),
    KEY idx_auth_tokens_expires (expires_at),
    CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS biens (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(50) NOT NULL,
    nom VARCHAR(150) NOT NULL,
    station_id INT UNSIGNED DEFAULT NULL,
    zone VARCHAR(120) NOT NULL DEFAULT 'Piste',
    categorie VARCHAR(80) NOT NULL DEFAULT 'Équipement',
    statut ENUM('Opérationnel','En maintenance','À l’arrêt') NOT NULL DEFAULT 'Opérationnel',
    derniere_intervention VARCHAR(32) NOT NULL DEFAULT '—',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_biens_code (code),
    KEY idx_biens_station (station_id),
    CONSTRAINT fk_biens_station FOREIGN KEY (station_id) REFERENCES stations (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS pannes (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    station_id INT UNSIGNED NOT NULL,
    bien_id INT UNSIGNED DEFAULT NULL,
    type_panne_id INT UNSIGNED NOT NULL,
    panne_autre VARCHAR(255) DEFAULT NULL,
    description TEXT NOT NULL,
    arret_securite TINYINT(1) NOT NULL DEFAULT 0,
    declaree_par INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_pannes_station (station_id),
    KEY idx_pannes_bien (bien_id),
    KEY idx_pannes_type (type_panne_id),
    KEY idx_pannes_declaree_par (declaree_par),
    CONSTRAINT fk_pannes_bien FOREIGN KEY (bien_id) REFERENCES biens (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_pannes_station FOREIGN KEY (station_id) REFERENCES stations (id) ON UPDATE CASCADE,
    CONSTRAINT fk_pannes_type FOREIGN KEY (type_panne_id) REFERENCES types_pannes (id) ON UPDATE CASCADE,
    CONSTRAINT fk_pannes_user FOREIGN KEY (declaree_par) REFERENCES users (id) ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS demandes_intervention (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    reference VARCHAR(32) NOT NULL,
    panne_id INT UNSIGNED NOT NULL,
    demandeur_id INT UNSIGNED NOT NULL,
    urgence ENUM('Critique','Haute','Normale') NOT NULL DEFAULT 'Normale',
    statut ENUM('en_attente_district','refusee_district','validee_district','rejetee_tech','transmise_maintenance','en_cours_maintenance','fin_a_valider','cloturee') NOT NULL DEFAULT 'en_attente_district',
    service_maintenance_id INT UNSIGNED DEFAULT NULL,
    motif_refus TEXT DEFAULT NULL,
    diagnostic_preliminaire TEXT DEFAULT NULL,
    pieces_prevues TEXT DEFAULT NULL,
    validee_district_par INT UNSIGNED DEFAULT NULL,
    orientee_tech_par INT UNSIGNED DEFAULT NULL,
    cloturee_centre_par INT UNSIGNED DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_demande_reference (reference),
    UNIQUE KEY uq_demande_panne (panne_id),
    KEY idx_demandes_statut (statut),
    KEY idx_demandes_urgence (urgence),
    KEY idx_demandes_demandeur (demandeur_id),
    KEY idx_demandes_service (service_maintenance_id),
    KEY fk_demandes_district_user (validee_district_par),
    KEY fk_demandes_tech_user (orientee_tech_par),
    KEY fk_demandes_centre_user (cloturee_centre_par),
    CONSTRAINT fk_demandes_centre_user FOREIGN KEY (cloturee_centre_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_demandes_demandeur FOREIGN KEY (demandeur_id) REFERENCES users (id) ON UPDATE CASCADE,
    CONSTRAINT fk_demandes_district_user FOREIGN KEY (validee_district_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_demandes_panne FOREIGN KEY (panne_id) REFERENCES pannes (id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_demandes_service FOREIGN KEY (service_maintenance_id) REFERENCES services_maintenance (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_demandes_tech_user FOREIGN KEY (orientee_tech_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS interventions (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    reference VARCHAR(32) NOT NULL,
    demande_id INT UNSIGNED NOT NULL,
    service_maintenance_id INT UNSIGNED DEFAULT NULL,
    statut ENUM('planifiee','en_cours','terminee','cloturee') NOT NULL DEFAULT 'planifiee',
    avancement_label VARCHAR(80) NOT NULL DEFAULT 'Démarrée (25%)',
    date_debut VARCHAR(40) DEFAULT NULL,
    date_fin VARCHAR(40) DEFAULT NULL,
    travaux_effectues TEXT DEFAULT NULL,
    planifiee_par INT UNSIGNED DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_interventions_reference (reference),
    UNIQUE KEY uq_interventions_demande (demande_id),
    KEY idx_interventions_statut (statut),
    KEY fk_interventions_service (service_maintenance_id),
    KEY fk_interventions_planifiee_par (planifiee_par),
    CONSTRAINT fk_interventions_demande FOREIGN KEY (demande_id) REFERENCES demandes_intervention (id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_interventions_planifiee_par FOREIGN KEY (planifiee_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_interventions_service FOREIGN KEY (service_maintenance_id) REFERENCES services_maintenance (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS intervention_intervenant (
    intervention_id INT UNSIGNED NOT NULL,
    intervenant_id INT UNSIGNED NOT NULL,
    assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (intervention_id, intervenant_id),
    KEY idx_ii_intervenant (intervenant_id),
    CONSTRAINT fk_ii_intervenant FOREIGN KEY (intervenant_id) REFERENCES users (id) ON UPDATE CASCADE,
    CONSTRAINT fk_ii_intervention FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS rapports_intervention (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    intervention_id INT UNSIGNED NOT NULL,
    code_rapport VARCHAR(50) NOT NULL,
    date_debut VARCHAR(40) DEFAULT NULL,
    date_fin VARCHAR(40) DEFAULT NULL,
    travaux_effectues TEXT NOT NULL,
    auteur_id INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_rapport_intervention (intervention_id),
    UNIQUE KEY uq_rapport_code (code_rapport),
    KEY fk_rapport_auteur (auteur_id),
    CONSTRAINT fk_rapport_auteur FOREIGN KEY (auteur_id) REFERENCES users (id) ON UPDATE CASCADE,
    CONSTRAINT fk_rapport_intervention FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS permis_travail (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    reference VARCHAR(32) NOT NULL,
    demande_id INT UNSIGNED NOT NULL,
    intervention_id INT UNSIGNED DEFAULT NULL,
    station_id INT UNSIGNED NOT NULL,
    equipement VARCHAR(150) NOT NULL,
    risque_label VARCHAR(80) NOT NULL,
    risque_resume VARCHAR(255) NOT NULL,
    equipe_label VARCHAR(150) NOT NULL,
    statut ENUM('a_verifier','valide','refuse') NOT NULL DEFAULT 'a_verifier',
    docs_joints TINYINT UNSIGNED NOT NULL DEFAULT 0,
    docs_total TINYINT UNSIGNED NOT NULL DEFAULT 3,
    checklist_json LONGTEXT NOT NULL,
    observations TEXT DEFAULT NULL,
    valide_par INT UNSIGNED DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_permis_reference (reference),
    KEY idx_permis_demande (demande_id),
    KEY idx_permis_intervention (intervention_id),
    KEY idx_permis_statut (statut),
    KEY fk_permis_station (station_id),
    KEY fk_permis_user (valide_par),
    CONSTRAINT fk_permis_demande FOREIGN KEY (demande_id) REFERENCES demandes_intervention (id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_permis_intervention FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_permis_station FOREIGN KEY (station_id) REFERENCES stations (id) ON UPDATE CASCADE,
    CONSTRAINT fk_permis_user FOREIGN KEY (valide_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS pieces_rechange (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    reference VARCHAR(40) NOT NULL,
    nom VARCHAR(160) NOT NULL,
    categorie VARCHAR(100) NOT NULL,
    stock INT NOT NULL DEFAULT 0,
    stock_min INT NOT NULL DEFAULT 1,
    unite VARCHAR(32) NOT NULL DEFAULT 'pièce',
    emplacement VARCHAR(120) NOT NULL DEFAULT 'Magasin Tlemcen',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_pieces_reference (reference)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS historiques (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    demande_id INT UNSIGNED DEFAULT NULL,
    intervention_id INT UNSIGNED DEFAULT NULL,
    user_id INT UNSIGNED DEFAULT NULL,
    acteur_nom VARCHAR(120) NOT NULL,
    role_label VARCHAR(100) NOT NULL,
    action VARCHAR(120) NOT NULL,
    cible VARCHAR(80) NOT NULL,
    ancien_statut VARCHAR(40) DEFAULT NULL,
    nouveau_statut VARCHAR(40) DEFAULT NULL,
    details TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_hist_demande (demande_id),
    KEY idx_hist_intervention (intervention_id),
    KEY idx_hist_user (user_id),
    KEY idx_hist_created (created_at),
    CONSTRAINT fk_hist_demande FOREIGN KEY (demande_id) REFERENCES demandes_intervention (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_hist_intervention FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_hist_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS utilisations_pieces (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    intervention_id INT UNSIGNED NOT NULL,
    piece_id INT UNSIGNED NOT NULL,
    quantite INT UNSIGNED NOT NULL DEFAULT 1,
    note VARCHAR(255) DEFAULT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_up_intervention (intervention_id),
    KEY idx_up_piece (piece_id),
    CONSTRAINT fk_up_intervention FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_up_piece FOREIGN KEY (piece_id) REFERENCES pieces_rechange (id) ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

// SQLite schema for demo mode (DEMO_MODE=1 / DATABASE_URL=sqlite:...).
// ENUMs become TEXT; secondary indexes and updated_at triggers are separate
// statements because SQLite does not support them inline.
const SQLITE_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    libelle TEXT NOT NULL,
    description TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_roles_code ON roles (code)`,

  `CREATE TABLE IF NOT EXISTS stations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    nom TEXT NOT NULL,
    district TEXT NOT NULL DEFAULT 'Tlemcen',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_stations_code ON stations (code)`,

  `CREATE TABLE IF NOT EXISTS services_maintenance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    description TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_services_maintenance_nom ON services_maintenance (nom)`,

  `CREATE TABLE IF NOT EXISTS types_pannes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    is_autre INTEGER NOT NULL DEFAULT 0,
    actif INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_types_pannes_nom ON types_pannes (nom)`,

  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    matricule TEXT NOT NULL,
    nom_complet TEXT NOT NULL,
    email TEXT NOT NULL,
    telephone TEXT,
    password_hash TEXT NOT NULL,
    role_id INTEGER NOT NULL,
    station_id INTEGER,
    service_maintenance_id INTEGER,
    unite_label TEXT,
    specialite TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (role_id) REFERENCES roles (id) ON UPDATE CASCADE,
    FOREIGN KEY (service_maintenance_id) REFERENCES services_maintenance (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (station_id) REFERENCES stations (id) ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users (email)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_users_matricule ON users (matricule)`,

  `CREATE TABLE IF NOT EXISTS auth_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_tokens_hash ON auth_tokens (token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens (user_id)`,

  `CREATE TABLE IF NOT EXISTS biens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    nom TEXT NOT NULL,
    station_id INTEGER,
    zone TEXT NOT NULL DEFAULT 'Piste',
    categorie TEXT NOT NULL DEFAULT 'Équipement',
    statut TEXT NOT NULL DEFAULT 'Opérationnel',
    derniere_intervention TEXT NOT NULL DEFAULT '—',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (station_id) REFERENCES stations (id) ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_biens_code ON biens (code)`,

  `CREATE TABLE IF NOT EXISTS pannes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id INTEGER NOT NULL,
    bien_id INTEGER,
    type_panne_id INTEGER NOT NULL,
    panne_autre TEXT,
    description TEXT NOT NULL,
    arret_securite INTEGER NOT NULL DEFAULT 0,
    declaree_par INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bien_id) REFERENCES biens (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (station_id) REFERENCES stations (id) ON UPDATE CASCADE,
    FOREIGN KEY (type_panne_id) REFERENCES types_pannes (id) ON UPDATE CASCADE,
    FOREIGN KEY (declaree_par) REFERENCES users (id) ON UPDATE CASCADE
  )`,

  `CREATE TABLE IF NOT EXISTS demandes_intervention (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL,
    panne_id INTEGER NOT NULL,
    demandeur_id INTEGER NOT NULL,
    urgence TEXT NOT NULL DEFAULT 'Normale',
    statut TEXT NOT NULL DEFAULT 'en_attente_district',
    service_maintenance_id INTEGER,
    motif_refus TEXT,
    diagnostic_preliminaire TEXT,
    pieces_prevues TEXT,
    validee_district_par INTEGER,
    orientee_tech_par INTEGER,
    cloturee_centre_par INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cloturee_centre_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (demandeur_id) REFERENCES users (id) ON UPDATE CASCADE,
    FOREIGN KEY (validee_district_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (panne_id) REFERENCES pannes (id) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (service_maintenance_id) REFERENCES services_maintenance (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (orientee_tech_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_demande_reference ON demandes_intervention (reference)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_demande_panne ON demandes_intervention (panne_id)`,
  `CREATE INDEX IF NOT EXISTS idx_demandes_statut ON demandes_intervention (statut)`,

  `CREATE TABLE IF NOT EXISTS interventions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL,
    demande_id INTEGER NOT NULL,
    service_maintenance_id INTEGER,
    statut TEXT NOT NULL DEFAULT 'planifiee',
    avancement_label TEXT NOT NULL DEFAULT 'Démarrée (25%)',
    date_debut TEXT,
    date_fin TEXT,
    travaux_effectues TEXT,
    planifiee_par INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (demande_id) REFERENCES demandes_intervention (id) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (planifiee_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (service_maintenance_id) REFERENCES services_maintenance (id) ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_interventions_reference ON interventions (reference)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_interventions_demande ON interventions (demande_id)`,

  `CREATE TABLE IF NOT EXISTS intervention_intervenant (
    intervention_id INTEGER NOT NULL,
    intervenant_id INTEGER NOT NULL,
    assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (intervention_id, intervenant_id),
    FOREIGN KEY (intervenant_id) REFERENCES users (id) ON UPDATE CASCADE,
    FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE ON UPDATE CASCADE
  )`,

  `CREATE TABLE IF NOT EXISTS rapports_intervention (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    intervention_id INTEGER NOT NULL,
    code_rapport TEXT NOT NULL,
    date_debut TEXT,
    date_fin TEXT,
    travaux_effectues TEXT NOT NULL,
    auteur_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (auteur_id) REFERENCES users (id) ON UPDATE CASCADE,
    FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_rapport_intervention ON rapports_intervention (intervention_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_rapport_code ON rapports_intervention (code_rapport)`,

  `CREATE TABLE IF NOT EXISTS permis_travail (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL,
    demande_id INTEGER NOT NULL,
    intervention_id INTEGER,
    station_id INTEGER NOT NULL,
    equipement TEXT NOT NULL,
    risque_label TEXT NOT NULL,
    risque_resume TEXT NOT NULL,
    equipe_label TEXT NOT NULL,
    statut TEXT NOT NULL DEFAULT 'a_verifier',
    docs_joints INTEGER NOT NULL DEFAULT 0,
    docs_total INTEGER NOT NULL DEFAULT 3,
    checklist_json TEXT NOT NULL,
    observations TEXT,
    valide_par INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (demande_id) REFERENCES demandes_intervention (id) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (station_id) REFERENCES stations (id) ON UPDATE CASCADE,
    FOREIGN KEY (valide_par) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_permis_reference ON permis_travail (reference)`,
  `CREATE INDEX IF NOT EXISTS idx_permis_demande ON permis_travail (demande_id)`,

  `CREATE TABLE IF NOT EXISTS pieces_rechange (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL,
    nom TEXT NOT NULL,
    categorie TEXT NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    stock_min INTEGER NOT NULL DEFAULT 1,
    unite TEXT NOT NULL DEFAULT 'pièce',
    emplacement TEXT NOT NULL DEFAULT 'Magasin Tlemcen',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_pieces_reference ON pieces_rechange (reference)`,

  `CREATE TABLE IF NOT EXISTS historiques (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    demande_id INTEGER,
    intervention_id INTEGER,
    user_id INTEGER,
    acteur_nom TEXT NOT NULL,
    role_label TEXT NOT NULL,
    action TEXT NOT NULL,
    cible TEXT NOT NULL,
    ancien_statut TEXT,
    nouveau_statut TEXT,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (demande_id) REFERENCES demandes_intervention (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_hist_demande ON historiques (demande_id)`,

  `CREATE TABLE IF NOT EXISTS utilisations_pieces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    intervention_id INTEGER NOT NULL,
    piece_id INTEGER NOT NULL,
    quantite INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (intervention_id) REFERENCES interventions (id) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (piece_id) REFERENCES pieces_rechange (id) ON UPDATE CASCADE
  )`,
];

// Mimic MySQL's ON UPDATE CURRENT_TIMESTAMP for updated_at columns.
const SQLITE_UPDATED_AT_TRIGGERS = [
  'users',
  'biens',
  'demandes_intervention',
  'interventions',
  'rapports_intervention',
  'permis_travail',
  'pieces_rechange',
].map(
  (table) => `CREATE TRIGGER IF NOT EXISTS trg_${table}_updated_at
AFTER UPDATE ON ${table}
BEGIN
  UPDATE ${table} SET updated_at = datetime('now') WHERE id = NEW.id;
END`
);

// Tables in dependency (insert) order — parents before children.
const SEED_TABLE_ORDER = [
  'roles',
  'services_maintenance',
  'stations',
  'users',
  'biens',
  'types_pannes',
  'pannes',
  'demandes_intervention',
  'interventions',
  'intervention_intervenant',
  'rapports_intervention',
  'permis_travail',
  'pieces_rechange',
  'historiques',
];

let bootstrapPromise: Promise<void> | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function runBootstrap(pool: any): Promise<void> {
  const isSqlite = getDriverMode() === 'sqlite';

  const ddl = isSqlite ? [...SQLITE_DDL, ...SQLITE_UPDATED_AT_TRIGGERS] : DDL_STATEMENTS;
  for (const statement of ddl) {
    await exec(pool, statement);
  }

  const roles = await q<{ total: number }>(pool, 'SELECT COUNT(*) AS total FROM roles');
  if ((roles[0]?.total ?? 0) > 0) {
    return;
  }

  const ordered = SEED_TABLE_ORDER.flatMap((table) =>
    SEED_STATEMENTS.filter((statement) => statement.startsWith(`INSERT IGNORE INTO \`${table}\``))
  );

  for (const statement of ordered) {
    // MySQL uses INSERT IGNORE, SQLite INSERT OR IGNORE. Seed data from the
    // phpMyAdmin dump also uses MySQL backslash escapes (\'), which SQLite
    // does not support — convert them to doubled quotes.
    await exec(
      pool,
      isSqlite
        ? mysqlEscapeToSqlite(statement).replace('INSERT IGNORE INTO', 'INSERT OR IGNORE INTO')
        : statement
    );
  }
}

/**
 * Converts MySQL string escapes (backslash-based) in an SQL statement to
 * SQLite form (doubled quotes), leaving everything outside string literals
 * untouched.
 */
function mysqlEscapeToSqlite(sql: string): string {
  let out = '';
  let inString = false;

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];

    if (!inString) {
      if (char === "'") {
        inString = true;
      }
      out += char;
      continue;
    }

    if (char === '\\' && i + 1 < sql.length) {
      const next = sql[++i];
      out += next === "'" ? "''" : next;
    } else if (char === "'") {
      if (sql[i + 1] === "'") {
        out += "''";
        i++;
      } else {
        inString = false;
        out += "'";
      }
    } else {
      out += char;
    }
  }

  return out;
}

/** Ensures schema + seed data exist. Safe to call on every request. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function ensureBootstrap(pool: any): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap(pool).catch((error) => {
      bootstrapPromise = null;
      throw error;
    });
  }

  await bootstrapPromise;
}
