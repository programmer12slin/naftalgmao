-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1
-- Généré le : dim. 27 déc. 2026 à 14:44
-- Version du serveur : 10.4.32-MariaDB
-- Version de PHP : 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Base de données : `naftal_gmao`
--

-- --------------------------------------------------------

--
-- Structure de la table `auth_tokens`
--

CREATE TABLE `auth_tokens` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `token_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `auth_tokens`
--

INSERT INTO `auth_tokens` (`id`, `user_id`, `token_hash`, `expires_at`, `created_at`) VALUES
(5, 1, 'a9f85e57f9ea5f0a0734c3002702f65b1b5a7ed801751e9629cfde60775dded8', '2027-01-02 15:56:45', '2026-12-26 15:56:45'),
(7, 1, '31f9ac399aac68db353b6327c7c86e6b674e485f326bee81b1a6a2b2bbc8f4de', '2027-01-02 18:52:07', '2026-12-26 18:52:07'),
(8, 1, '38316cc3c4a92056476e16629e59ca11019e1946fdf671bf4a55703aa761c4eb', '2027-01-02 18:55:29', '2026-12-26 18:55:29'),
(33, 14, '549b36ee9aa6752f2264e671431d12b9d4c88bdc7a189c1fad777f330184334b', '2026-12-26 22:32:47', '2026-12-26 22:17:47'),
(87, 8, '05e3571ac0c82b9a8b27340b7fb6c2ea7e67fe2e3d65a579ca9a6381f3532130', '2026-12-27 23:34:12', '2026-12-27 11:34:12'),
(88, 8, '54139b675eb407819c4e5b42c081e4a3f24c537628314dbd97cd2c9d8beb8fef', '2027-01-03 12:16:30', '2026-12-27 12:16:30'),
(93, 1, '58b3f8a994622cfc565ab64153e7c78dde24003121789d495dad75e1edab94ac', '2027-01-03 13:25:14', '2026-12-27 13:25:14');

-- --------------------------------------------------------

--
-- Structure de la table `biens`
--

CREATE TABLE `biens` (
  `id` int(10) UNSIGNED NOT NULL,
  `code` varchar(50) NOT NULL,
  `nom` varchar(150) NOT NULL,
  `station_id` int(10) UNSIGNED DEFAULT NULL,
  `zone` varchar(120) NOT NULL DEFAULT 'Piste',
  `categorie` varchar(80) NOT NULL DEFAULT 'Équipement',
  `statut` enum('Opérationnel','En maintenance','À l’arrêt') NOT NULL DEFAULT 'Opérationnel',
  `derniere_intervention` varchar(32) NOT NULL DEFAULT '—',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `biens`
--

INSERT INTO `biens` (`id`, `code`, `nom`, `station_id`, `zone`, `categorie`, `statut`, `derniere_intervention`, `created_at`, `updated_at`) VALUES
(1, 'EQ-R1320-GPL02', 'Distributeur GPL #2', 1, 'Piste GPL', 'Distribution', 'Opérationnel', '—', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(2, 'EQ-R1320-GO04', 'Pompe Gasoil #4', 1, 'Piste PL', 'Distribution', 'Opérationnel', '—', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(3, 'EQ-R1320-CUV01', 'Cuve Enterrée C1 (30 m3)', 1, 'Stockage', 'Cuverie', 'Opérationnel', '—', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(4, 'EQ-R1320-SP01', 'Pompe Sans Plomb #1', 1, 'Piste VL', 'Distribution', 'Opérationnel', '—', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(5, 'EQ-R1320-CMP01', 'Compresseur d\'air', 1, 'Piste gonflage PL', 'Utilités', 'Opérationnel', '—', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(6, 'EQ-R1320-GE01', 'Groupe Électrogène', 1, 'Local technique', 'Énergie', 'Opérationnel', '—', '2026-12-26 15:06:15', '2026-12-26 15:06:15');

-- --------------------------------------------------------

--
-- Structure de la table `demandes_intervention`
--

CREATE TABLE `demandes_intervention` (
  `id` int(10) UNSIGNED NOT NULL,
  `reference` varchar(32) NOT NULL,
  `panne_id` int(10) UNSIGNED NOT NULL,
  `demandeur_id` int(10) UNSIGNED NOT NULL,
  `urgence` enum('Critique','Haute','Normale') NOT NULL DEFAULT 'Normale',
  `statut` enum('en_attente_district','refusee_district','validee_district','rejetee_tech','transmise_maintenance','en_cours_maintenance','fin_a_valider','cloturee') NOT NULL DEFAULT 'en_attente_district',
  `service_maintenance_id` int(10) UNSIGNED DEFAULT NULL,
  `motif_refus` text DEFAULT NULL,
  `diagnostic_preliminaire` text DEFAULT NULL,
  `pieces_prevues` text DEFAULT NULL,
  `validee_district_par` int(10) UNSIGNED DEFAULT NULL,
  `orientee_tech_par` int(10) UNSIGNED DEFAULT NULL,
  `cloturee_centre_par` int(10) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `demandes_intervention`
--

INSERT INTO `demandes_intervention` (`id`, `reference`, `panne_id`, `demandeur_id`, `urgence`, `statut`, `service_maintenance_id`, `motif_refus`, `diagnostic_preliminaire`, `pieces_prevues`, `validee_district_par`, `orientee_tech_par`, `cloturee_centre_par`, `created_at`, `updated_at`) VALUES
(2, 'DI-20261226-8034C44861', 2, 8, 'Critique', 'cloturee', 2, NULL, 'La pompe à carburant ne fonctionne plus, empêchant la distribution normale de carburant. Un arrêt immédiat a été effectué par mesure de sécurité.', 'Kit joints + consommables standards', 14, 18, 15, '2026-12-26 20:36:43', '2026-12-26 23:03:39'),
(4, 'DI-20261226-1BA048DED1', 4, 8, 'Critique', 'en_attente_district', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 21:41:05', '2026-12-26 21:41:05'),
(7, 'DI-20261226-2203B6DCD4', 7, 8, 'Normale', 'en_attente_district', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-26 22:28:05', '2026-12-26 22:28:05');

-- --------------------------------------------------------

--
-- Structure de la table `historiques`
--

CREATE TABLE `historiques` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `demande_id` int(10) UNSIGNED DEFAULT NULL,
  `intervention_id` int(10) UNSIGNED DEFAULT NULL,
  `user_id` int(10) UNSIGNED DEFAULT NULL,
  `acteur_nom` varchar(120) NOT NULL,
  `role_label` varchar(100) NOT NULL,
  `action` varchar(120) NOT NULL,
  `cible` varchar(80) NOT NULL,
  `ancien_statut` varchar(40) DEFAULT NULL,
  `nouveau_statut` varchar(40) DEFAULT NULL,
  `details` text NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `historiques`
--

INSERT INTO `historiques` (`id`, `demande_id`, `intervention_id`, `user_id`, `acteur_nom`, `role_label`, `action`, `cible`, `ancien_statut`, `nouveau_statut`, `details`, `created_at`) VALUES
(1, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Configuration initiale', 'romaissabensahnoun2@gmail.com', NULL, NULL, 'Premier compte Administrateur créé et sécurisé.', '2026-12-26 15:43:13'),
(2, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Création utilisateur', 'karim@naftal.dz', NULL, NULL, 'karim bensalah ajouté avec le rôle Demandeur (Tlemcen).', '2026-12-26 15:47:24'),
(4, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Création utilisateur', 'salah@naftal.dz', NULL, NULL, 'salah ajouté avec le rôle Responsable District.', '2026-12-26 15:55:52'),
(7, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Création utilisateur', 'mustafa@naftal.dz', NULL, NULL, 'mustafa ajouté avec le rôle Responsable Centre.', '2026-12-26 15:57:20'),
(8, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Création utilisateur', 'rassim@naftal.dz', NULL, NULL, 'rassim ajouté avec le rôle Responsable HSE.', '2026-12-26 15:57:58'),
(9, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Création utilisateur', 'adel@naftal.dz', NULL, NULL, 'adel ajouté avec le rôle Département Technique.', '2026-12-26 15:58:33'),
(10, NULL, NULL, 1, 'R. bensahnoun', 'Administrateur', 'Création utilisateur', 'omar@naftal.com', NULL, NULL, 'omar ajouté avec le rôle Service Maintenance.', '2026-12-26 15:59:13'),
(11, 2, NULL, 8, 'kamel', 'Demandeur (Tlemcen)', 'Déclaration panne', 'DI-20261226-8034C44861', NULL, 'en_attente_district', 'R1320 · Fuite de carburant (Critique).', '2026-12-26 20:36:43'),
(12, NULL, NULL, 1, 'romaissa bensahnoun', 'Administrateur', 'Création utilisateur', 'omar@naftal.dz', NULL, NULL, 'omar ajouté avec le rôle Service Maintenance.', '2026-12-26 20:37:58'),
(15, NULL, NULL, 9, 'omar', 'Service Maintenance', 'Création utilisateur', 'salah@naftal.dz', NULL, NULL, 'salah salah ajouté avec le rôle Intervenant Technique.', '2026-12-26 21:20:09'),
(17, NULL, NULL, 1, 'romaissa bensahnoun', 'Administrateur', 'Création utilisateur', 'jamal@naftal.dz', NULL, NULL, 'jamal ajouté avec le rôle Responsable District.', '2026-12-26 21:38:36'),
(18, NULL, NULL, 1, 'romaissa bensahnoun', 'Administrateur', 'Création utilisateur', 'mounir@naftal.dz', NULL, NULL, 'mounir ajouté avec le rôle Responsable Centre.', '2026-12-26 21:39:05'),
(19, NULL, NULL, 1, 'romaissa bensahnoun', 'Administrateur', 'Création utilisateur', 'rania@naftal.dz', NULL, NULL, 'rania ajouté avec le rôle Responsable HSE.', '2026-12-26 21:39:49'),
(20, NULL, NULL, 1, 'romaissa bensahnoun', 'Administrateur', 'Création utilisateur', 'adel@naftal.dz', NULL, NULL, 'adel ajouté avec le rôle Département Technique.', '2026-12-26 21:40:25'),
(21, 4, NULL, 8, 'kamel', 'Demandeur (Tlemcen)', 'Déclaration panne', 'DI-20261226-1BA048DED1', NULL, 'en_attente_district', 'R1320 · Court-circuit électrique (Critique).', '2026-12-26 21:41:05'),
(26, 7, NULL, 8, 'kamel', 'Demandeur (Tlemcen)', 'Déclaration panne', 'DI-20261226-2203B6DCD4', NULL, 'en_attente_district', 'R1320 · Panne de pompe à carburant (Normale).', '2026-12-26 22:28:05'),
(27, 2, NULL, 14, 'jamal', 'Responsable District', 'Validation demande', 'DI-20261226-8034C44861', 'en_attente_district', 'validee_district', 'Demande validée et transmise au Département Technique.', '2026-12-26 22:29:36'),
(28, 2, NULL, 18, 'adel', 'Département Technique', 'Transmission maintenance', 'DI-20261226-8034C44861', 'validee_district', 'transmise_maintenance', 'Orientée vers Service Maintenance GPL & Pression.', '2026-12-26 22:31:35'),
(29, NULL, NULL, 9, 'omar', 'Service Maintenance', 'Modification utilisateur', 'salah@naftal.dz', NULL, NULL, 'Modification du compte utilisateur.', '2026-12-26 22:33:04'),
(30, NULL, NULL, 9, 'omar', 'Service Maintenance', 'Création utilisateur', 'nori@naftal.dz', NULL, NULL, 'nori nori ajouté avec le rôle Intervenant Technique.', '2026-12-26 22:33:52'),
(31, 2, 2, 9, 'omar', 'Service Maintenance', 'Planification & affectation', 'INT-20261226-2A6D8B0B33', 'transmise_maintenance', 'en_cours_maintenance', 'DI-20261226-8034C44861 affectée à nori nori. Pièces : Kit joints + consommables standards.', '2026-12-26 22:34:29'),
(32, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Mise à jour avancement', 'DI-20261226-8034C44861', NULL, NULL, 'Avancement : Terminée (100%).', '2026-12-26 22:35:30'),
(33, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'en_cours_maintenance', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:32'),
(34, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:37'),
(35, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:37'),
(36, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:38'),
(37, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:38'),
(38, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:38'),
(39, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:38'),
(40, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:38'),
(41, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:42'),
(42, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:42'),
(43, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:43'),
(44, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:43'),
(45, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:43'),
(46, 2, 2, 20, 'nori nori', 'Intervenant Technique', 'Rapport transmis', 'DI-20261226-8034C44861', 'fin_a_valider', 'fin_a_valider', 'Travaux terminés et rapport RAP-2A6D8B0B33.pdf transmis au Responsable Centre.', '2026-12-26 22:35:43'),
(47, 2, NULL, 15, 'mounir', 'Responsable Centre', 'Clôture intervention', 'DI-20261226-8034C44861', 'fin_a_valider', 'cloturee', 'Fin d\'intervention validée et demande DI-20261226-8034C44861 clôturée.', '2026-12-26 23:03:39');

-- --------------------------------------------------------

--
-- Structure de la table `interventions`
--

CREATE TABLE `interventions` (
  `id` int(10) UNSIGNED NOT NULL,
  `reference` varchar(32) NOT NULL,
  `demande_id` int(10) UNSIGNED NOT NULL,
  `service_maintenance_id` int(10) UNSIGNED DEFAULT NULL,
  `statut` enum('planifiee','en_cours','terminee','cloturee') NOT NULL DEFAULT 'planifiee',
  `avancement_label` varchar(80) NOT NULL DEFAULT 'Démarrée (25%)',
  `date_debut` varchar(40) DEFAULT NULL,
  `date_fin` varchar(40) DEFAULT NULL,
  `travaux_effectues` text DEFAULT NULL,
  `planifiee_par` int(10) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `interventions`
--

INSERT INTO `interventions` (`id`, `reference`, `demande_id`, `service_maintenance_id`, `statut`, `avancement_label`, `date_debut`, `date_fin`, `travaux_effectues`, `planifiee_par`, `created_at`, `updated_at`) VALUES
(2, 'INT-20261226-2A6D8B0B33', 2, 2, 'cloturee', 'Terminée (100%)', '26/12/2026 22:34', '28/12/2026', 'La pompe à carburant ne fonctionne plus, empêchant la distribution normale de carburant. Un arrêt immédiat a été effectué par mesure de sécurité.', 9, '2026-12-26 22:34:29', '2026-12-26 23:03:39');

-- --------------------------------------------------------

--
-- Structure de la table `intervention_intervenant`
--

CREATE TABLE `intervention_intervenant` (
  `intervention_id` int(10) UNSIGNED NOT NULL,
  `intervenant_id` int(10) UNSIGNED NOT NULL,
  `assigned_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `intervention_intervenant`
--

INSERT INTO `intervention_intervenant` (`intervention_id`, `intervenant_id`, `assigned_at`) VALUES
(2, 20, '2026-12-26 22:34:29');

-- --------------------------------------------------------

--
-- Structure de la table `pannes`
--

CREATE TABLE `pannes` (
  `id` int(10) UNSIGNED NOT NULL,
  `station_id` int(10) UNSIGNED NOT NULL,
  `bien_id` int(10) UNSIGNED DEFAULT NULL,
  `type_panne_id` int(10) UNSIGNED NOT NULL,
  `panne_autre` varchar(255) DEFAULT NULL,
  `description` text NOT NULL,
  `arret_securite` tinyint(1) NOT NULL DEFAULT 0,
  `declaree_par` int(10) UNSIGNED NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `pannes`
--

INSERT INTO `pannes` (`id`, `station_id`, `bien_id`, `type_panne_id`, `panne_autre`, `description`, `arret_securite`, `declaree_par`, `created_at`) VALUES
(2, 1, NULL, 12, NULL, 'La pompe à carburant ne fonctionne plus, empêchant la distribution normale de carburant. Un arrêt immédiat a été effectué par mesure de sécurité.', 1, 8, '2026-12-26 20:36:43'),
(4, 1, NULL, 17, NULL, 'La pompe à carburant ne fonctionne plus, empêchant la distribution normale du carburant. Un bruit inhabituel a été entendu avant l\'arrêt complet de l\'équipement.', 1, 8, '2026-12-26 21:41:05'),
(7, 1, NULL, 11, NULL, 'La pompe à carburant ne fonctionne plus, empêchant la distribution normale du carburant. Un bruit anormal a été entendu avant l\'arrêt complet de l\'équipement.', 0, 8, '2026-12-26 22:28:05');

-- --------------------------------------------------------

--
-- Structure de la table `permis_travail`
--

CREATE TABLE `permis_travail` (
  `id` int(10) UNSIGNED NOT NULL,
  `reference` varchar(32) NOT NULL,
  `demande_id` int(10) UNSIGNED NOT NULL,
  `intervention_id` int(10) UNSIGNED DEFAULT NULL,
  `station_id` int(10) UNSIGNED NOT NULL,
  `equipement` varchar(150) NOT NULL,
  `risque_label` varchar(80) NOT NULL,
  `risque_resume` varchar(255) NOT NULL,
  `equipe_label` varchar(150) NOT NULL,
  `statut` enum('a_verifier','valide','refuse') NOT NULL DEFAULT 'a_verifier',
  `docs_joints` tinyint(3) UNSIGNED NOT NULL DEFAULT 0,
  `docs_total` tinyint(3) UNSIGNED NOT NULL DEFAULT 3,
  `checklist_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`checklist_json`)),
  `observations` text DEFAULT NULL,
  `valide_par` int(10) UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `permis_travail`
--

INSERT INTO `permis_travail` (`id`, `reference`, `demande_id`, `intervention_id`, `station_id`, `equipement`, `risque_label`, `risque_resume`, `equipe_label`, `statut`, `docs_joints`, `docs_total`, `checklist_json`, `observations`, `valide_par`, `created_at`, `updated_at`) VALUES
(1, 'PT-20261226-30AC170C65', 2, 2, 1, 'Équipement', 'Risque critique', 'Fuite de carburant · Consignation & EPI', 'Équipe Maintenance (nori nori)', 'a_verifier', 2, 3, '[{\"id\":\"c1\",\"label\":\"Habilitation technique & consignation vérifiée\",\"checked\":true},{\"id\":\"c2\",\"label\":\"Périmètre balisé et sécurisé\",\"checked\":true},{\"id\":\"c3\",\"label\":\"Mesure de sécurité préalable validée\",\"checked\":false}]', 'Permis généré suite à la planification de INT-20261226-2A6D8B0B33.', NULL, '2026-12-26 22:34:29', '2026-12-26 22:34:29');

-- --------------------------------------------------------

--
-- Structure de la table `pieces_rechange`
--

CREATE TABLE `pieces_rechange` (
  `id` int(10) UNSIGNED NOT NULL,
  `reference` varchar(40) NOT NULL,
  `nom` varchar(160) NOT NULL,
  `categorie` varchar(100) NOT NULL,
  `stock` int(11) NOT NULL DEFAULT 0,
  `stock_min` int(11) NOT NULL DEFAULT 1,
  `unite` varchar(32) NOT NULL DEFAULT 'pièce',
  `emplacement` varchar(120) NOT NULL DEFAULT 'Magasin Tlemcen',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `pieces_rechange`
--

INSERT INTO `pieces_rechange` (`id`, `reference`, `nom`, `categorie`, `stock`, `stock_min`, `unite`, `emplacement`, `created_at`, `updated_at`) VALUES
(1, 'PR-GPL-012', 'Régulateur de pression GPL 12 bar', 'GPL & Pression', 4, 2, 'pièce', 'Magasin Tlemcen · A-12', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(2, 'PR-JNT-044', 'Jeu de joints toriques Viton', 'Étanchéité', 18, 6, 'jeu', 'Magasin Tlemcen · B-03', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(3, 'PR-CMP-108', 'Kit joints culasse compresseur', 'Utilités', 2, 3, 'kit', 'Magasin Tlemcen · C-07', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(4, 'PR-LUB-100', 'Huile compresseur ISO VG 100', 'Lubrifiants', 24, 10, 'litre', 'Magasin Tlemcen · D-01', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(5, 'PR-CUV-021', 'Joint d\'étanchéité bride C1', 'Cuverie', 5, 2, 'pièce', 'Magasin Tlemcen · B-11', '2026-12-26 15:06:15', '2026-12-26 15:06:15'),
(6, 'PR-ELC-089', 'Carte afficheur volucompteur', 'Électronique', 1, 2, 'pièce', 'Magasin Tlemcen · E-04', '2026-12-26 15:06:15', '2026-12-26 15:06:15');

-- --------------------------------------------------------

--
-- Structure de la table `rapports_intervention`
--

CREATE TABLE `rapports_intervention` (
  `id` int(10) UNSIGNED NOT NULL,
  `intervention_id` int(10) UNSIGNED NOT NULL,
  `code_rapport` varchar(50) NOT NULL,
  `date_debut` varchar(40) DEFAULT NULL,
  `date_fin` varchar(40) DEFAULT NULL,
  `travaux_effectues` text NOT NULL,
  `auteur_id` int(10) UNSIGNED NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `rapports_intervention`
--

INSERT INTO `rapports_intervention` (`id`, `intervention_id`, `code_rapport`, `date_debut`, `date_fin`, `travaux_effectues`, `auteur_id`, `created_at`, `updated_at`) VALUES
(1, 2, 'RAP-2A6D8B0B33.pdf', '26/12/2026 22:34', '28/12/2026', 'La pompe à carburant ne fonctionne plus, empêchant la distribution normale de carburant. Un arrêt immédiat a été effectué par mesure de sécurité.', 20, '2026-12-26 22:35:32', '2026-12-26 22:35:32');

-- --------------------------------------------------------

--
-- Structure de la table `roles`
--

CREATE TABLE `roles` (
  `id` tinyint(3) UNSIGNED NOT NULL,
  `code` varchar(32) NOT NULL,
  `libelle` varchar(100) NOT NULL,
  `description` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `roles`
--

INSERT INTO `roles` (`id`, `code`, `libelle`, `description`) VALUES
(1, 'admin', 'Administrateur', 'Gestion des utilisateurs, rôles, biens et journaux'),
(2, 'demandeur', 'Demandeur (Tlemcen)', 'Déclaration et suivi des pannes station-service'),
(3, 'district', 'Responsable District', 'Validation ou refus motivé des demandes du district'),
(4, 'centre', 'Responsable Centre', 'Supervision, contrôle des rapports et clôture'),
(5, 'hse', 'Responsable HSE', 'Vérification et décision sur les permis de travail'),
(6, 'departement_tech', 'Département Technique', 'Instruction technique et orientation vers maintenance'),
(7, 'maintenance', 'Service Maintenance', 'Diagnostic, planification, pièces et affectation'),
(8, 'intervenant', 'Intervenant Technique', 'Réalisation terrain, avancement et rapport');

-- --------------------------------------------------------

--
-- Structure de la table `services_maintenance`
--

CREATE TABLE `services_maintenance` (
  `id` int(10) UNSIGNED NOT NULL,
  `nom` varchar(150) NOT NULL,
  `description` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `services_maintenance`
--

INSERT INTO `services_maintenance` (`id`, `nom`, `description`) VALUES
(1, 'Service Maintenance Électromécanique Tlemcen', 'Interventions électromécaniques générales'),
(2, 'Service Maintenance GPL & Pression', 'Équipements GPL, pompes et organes sous pression'),
(3, 'Service Maintenance Électrique & Automatisme', 'TGBT, automates et affichages électroniques');

-- --------------------------------------------------------

--
-- Structure de la table `stations`
--

CREATE TABLE `stations` (
  `id` int(10) UNSIGNED NOT NULL,
  `code` varchar(16) NOT NULL,
  `nom` varchar(120) NOT NULL,
  `district` varchar(80) NOT NULL DEFAULT 'Tlemcen',
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `stations`
--

INSERT INTO `stations` (`id`, `code`, `nom`, `district`, `created_at`) VALUES
(1, 'R1320', 'GD MAGHNIA', 'Tlemcen', '2026-12-26 15:06:15'),
(2, 'R1322', 'GD OULED MIMOUNE', 'Tlemcen', '2026-12-26 15:06:15'),
(3, 'R1323', 'GD MARSAT BEN M\'HIDI', 'Tlemcen', '2026-12-26 15:06:15'),
(4, 'R1324', 'GD NEDROMA', 'Tlemcen', '2026-12-26 15:06:15'),
(5, 'R1325', 'GD SOUAHLIA', 'Tlemcen', '2026-12-26 15:06:15'),
(6, 'R1327', 'GD BAB EL ASSA', 'Tlemcen', '2026-12-26 15:06:15'),
(7, 'R1329', 'GD SABRA', 'Tlemcen', '2026-12-26 15:06:15'),
(8, 'R1330', 'GD BENSEKRANE', 'Tlemcen', '2026-12-26 15:06:15'),
(9, 'R1331', 'GD EL ARICHA', 'Tlemcen', '2026-12-26 15:06:15'),
(10, 'R1332', 'GD SIDI EL DJILLALI', 'Tlemcen', '2026-12-26 15:06:15'),
(11, 'R1333', 'GD HONAINE', 'Tlemcen', '2026-12-26 15:06:15'),
(12, 'R1334', 'GD KOUDIA', 'Tlemcen', '2026-12-26 15:06:15'),
(13, 'R1335', 'GD REMCHI', 'Tlemcen', '2026-12-26 15:06:15'),
(14, 'R1336', 'GD ZIANIDE', 'Tlemcen', '2026-12-26 15:06:15');

-- --------------------------------------------------------

--
-- Structure de la table `types_pannes`
--

CREATE TABLE `types_pannes` (
  `id` int(10) UNSIGNED NOT NULL,
  `nom` varchar(120) NOT NULL,
  `is_autre` tinyint(1) NOT NULL DEFAULT 0,
  `actif` tinyint(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `types_pannes`
--

INSERT INTO `types_pannes` (`id`, `nom`, `is_autre`, `actif`) VALUES
(1, 'Mécanique', 0, 0),
(2, 'Électrique', 0, 0),
(3, 'Hydraulique / Fuite', 0, 0),
(4, 'Métrologie / Jauge', 0, 0),
(5, 'Autre', 1, 1),
(11, 'Panne de pompe à carburant', 0, 1),
(12, 'Fuite de carburant', 0, 1),
(13, 'Panne de moteur électrique', 0, 1),
(14, 'Panne de compresseur', 0, 1),
(15, 'Panne de groupe électrogène', 0, 1),
(16, 'Panne de tableau électrique', 0, 1),
(17, 'Court-circuit électrique', 0, 1),
(18, 'Coupure d’alimentation électrique', 0, 1),
(19, 'Problème de disjoncteur', 0, 1),
(20, 'Panne d’éclairage', 0, 1),
(21, 'Fuite d’eau', 0, 1),
(22, 'Panne de canalisation', 0, 1),
(23, 'Panne de vanne', 0, 1),
(24, 'Panne de robinet', 0, 1),
(25, 'Panne de système hydraulique', 0, 1),
(26, 'Panne de jauge électronique', 0, 1),
(27, 'Défaut de mesure de niveau', 0, 1),
(28, 'Problème de compteur', 0, 1),
(29, 'Panne de système de distribution', 0, 1),
(30, 'Panne de système de sécurité', 0, 1),
(31, 'Défaillance d’extincteur', 0, 1),
(32, 'Panne de détection incendie', 0, 1),
(33, 'Panne de climatisation', 0, 1),
(34, 'Panne de ventilation', 0, 1),
(35, 'Panne de réfrigération', 0, 1),
(36, 'Défaillance de porte automatique', 0, 1),
(37, 'Panne de système informatique', 0, 1),
(38, 'Problème de réseau et communication', 0, 1),
(39, 'Défaillance mécanique', 0, 1),
(40, 'Corrosion ou détérioration d’équipement', 0, 1);

-- --------------------------------------------------------

--
-- Structure de la table `users`
--

CREATE TABLE `users` (
  `id` int(10) UNSIGNED NOT NULL,
  `matricule` varchar(20) NOT NULL,
  `nom_complet` varchar(120) NOT NULL,
  `email` varchar(150) NOT NULL,
  `telephone` varchar(30) DEFAULT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role_id` tinyint(3) UNSIGNED NOT NULL,
  `station_id` int(10) UNSIGNED DEFAULT NULL,
  `service_maintenance_id` int(10) UNSIGNED DEFAULT NULL,
  `unite_label` varchar(150) DEFAULT NULL,
  `specialite` varchar(100) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `users`
--

INSERT INTO `users` (`id`, `matricule`, `nom_complet`, `email`, `telephone`, `password_hash`, `role_id`, `station_id`, `service_maintenance_id`, `unite_label`, `specialite`, `is_active`, `created_at`, `updated_at`) VALUES
(1, '100001', 'romaissa bensahnoun', 'romaissabensahnoun2@gmail.com', NULL, '$2y$10$iXqLu2BbhA9L30yWDdAbx.bHlOK2lVqby44HTcWiWA3to7UVcHIt6', 1, NULL, NULL, 'DSI · Administration GMAO', NULL, 1, '2026-12-26 15:43:13', '2026-12-26 15:43:13'),
(8, '108002', 'kamel', 'kamel@naftal.dz', NULL, '$2y$10$fQmO/1WXyk8SYIzRVYHK/uCTQRWlaF0ovKdvDT68.hvJmbHMMys92', 2, 1, NULL, 'Demandeur (Tlemcen)', NULL, 1, '2026-12-26 20:11:59', '2026-12-26 20:11:59'),
(9, '108003', 'omar', 'omar@naftal.dz', NULL, '$2y$10$CQDhcWdb6VMabPjls2/9V.kanWJVD0dfEQpfaOKX/eVqveE94R1jy', 7, NULL, NULL, 'Service Maintenance', NULL, 1, '2026-12-26 20:37:58', '2026-12-26 20:37:58'),
(11, '001', 'salah salah', 'salah@naftal.dz', '0540275502', '$2y$10$grb57mRq8pd3PmqI3UjBpOaE0R/9Q7hBFuE3xRBa2Vg4onGF5uI3q', 8, NULL, 1, 'Intervenant Technique', 'Électromécanique', 0, '2026-12-26 21:20:09', '2026-12-26 22:33:04'),
(14, '108005', 'jamal', 'jamal@naftal.dz', NULL, '$2y$10$L4fALPg3vity1Zec8lPNcuWbQAxycUxkW65TXsKqywnMIzhHKhLzq', 3, NULL, NULL, 'Responsable District', NULL, 1, '2026-12-26 21:38:36', '2026-12-26 21:38:36'),
(15, '108006', 'mounir', 'mounir@naftal.dz', NULL, '$2y$10$s45IbvRWQCtynWYFRjee7Ogo8EOZjfnKYp4fvFBNb49jGnM11WT0C', 4, NULL, NULL, 'Responsable Centre', NULL, 1, '2026-12-26 21:39:05', '2026-12-26 21:39:05'),
(16, '108007', 'rania', 'rania@naftal.dz', NULL, '$2y$10$i8cRCpPzHBVDWZvDrSkY4Oey5h4RX2bBQuWjA4uck1BEILrWSIuKG', 5, NULL, NULL, 'Responsable HSE', NULL, 1, '2026-12-26 21:39:49', '2026-12-26 21:39:49'),
(18, '108008', 'adel', 'adel@naftal.dz', NULL, '$2y$10$bGHDttEjLVlpceEgxD0mpupYcai0/hjiDQVGAXFMbl380iDniEfLy', 6, NULL, NULL, 'Département Technique', NULL, 1, '2026-12-26 21:40:25', '2026-12-26 21:40:25'),
(20, '002', 'nori nori', 'nori@naftal.dz', '0765432456', '$2y$10$/eMJ/Bg2g7zd79NmgfhVFuMvl.EZOnBN5Z.HclEJH09JxTmkammVm', 8, NULL, 2, 'Intervenant Technique', 'Plomberie', 1, '2026-12-26 22:33:52', '2026-12-26 22:33:52');

-- --------------------------------------------------------

--
-- Structure de la table `utilisations_pieces`
--

CREATE TABLE `utilisations_pieces` (
  `id` int(10) UNSIGNED NOT NULL,
  `intervention_id` int(10) UNSIGNED NOT NULL,
  `piece_id` int(10) UNSIGNED NOT NULL,
  `quantite` int(10) UNSIGNED NOT NULL DEFAULT 1,
  `note` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `auth_tokens`
--
ALTER TABLE `auth_tokens`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_auth_tokens_hash` (`token_hash`),
  ADD KEY `idx_auth_tokens_user` (`user_id`),
  ADD KEY `idx_auth_tokens_expires` (`expires_at`);

--
-- Index pour la table `biens`
--
ALTER TABLE `biens`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_biens_code` (`code`),
  ADD KEY `idx_biens_station` (`station_id`);

--
-- Index pour la table `demandes_intervention`
--
ALTER TABLE `demandes_intervention`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_demande_reference` (`reference`),
  ADD UNIQUE KEY `uq_demande_panne` (`panne_id`),
  ADD KEY `idx_demandes_statut` (`statut`),
  ADD KEY `idx_demandes_urgence` (`urgence`),
  ADD KEY `idx_demandes_demandeur` (`demandeur_id`),
  ADD KEY `idx_demandes_service` (`service_maintenance_id`),
  ADD KEY `fk_demandes_district_user` (`validee_district_par`),
  ADD KEY `fk_demandes_tech_user` (`orientee_tech_par`),
  ADD KEY `fk_demandes_centre_user` (`cloturee_centre_par`);

--
-- Index pour la table `historiques`
--
ALTER TABLE `historiques`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_hist_demande` (`demande_id`),
  ADD KEY `idx_hist_intervention` (`intervention_id`),
  ADD KEY `idx_hist_user` (`user_id`),
  ADD KEY `idx_hist_created` (`created_at`);

--
-- Index pour la table `interventions`
--
ALTER TABLE `interventions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_interventions_reference` (`reference`),
  ADD UNIQUE KEY `uq_interventions_demande` (`demande_id`),
  ADD KEY `idx_interventions_statut` (`statut`),
  ADD KEY `fk_interventions_service` (`service_maintenance_id`),
  ADD KEY `fk_interventions_planifiee_par` (`planifiee_par`);

--
-- Index pour la table `intervention_intervenant`
--
ALTER TABLE `intervention_intervenant`
  ADD PRIMARY KEY (`intervention_id`,`intervenant_id`),
  ADD KEY `idx_ii_intervenant` (`intervenant_id`);

--
-- Index pour la table `pannes`
--
ALTER TABLE `pannes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_pannes_station` (`station_id`),
  ADD KEY `idx_pannes_bien` (`bien_id`),
  ADD KEY `idx_pannes_type` (`type_panne_id`),
  ADD KEY `idx_pannes_declaree_par` (`declaree_par`);

--
-- Index pour la table `permis_travail`
--
ALTER TABLE `permis_travail`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_permis_reference` (`reference`),
  ADD KEY `idx_permis_demande` (`demande_id`),
  ADD KEY `idx_permis_intervention` (`intervention_id`),
  ADD KEY `idx_permis_statut` (`statut`),
  ADD KEY `fk_permis_station` (`station_id`),
  ADD KEY `fk_permis_user` (`valide_par`);

--
-- Index pour la table `pieces_rechange`
--
ALTER TABLE `pieces_rechange`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_pieces_reference` (`reference`);

--
-- Index pour la table `rapports_intervention`
--
ALTER TABLE `rapports_intervention`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_rapport_intervention` (`intervention_id`),
  ADD UNIQUE KEY `uq_rapport_code` (`code_rapport`),
  ADD KEY `fk_rapport_auteur` (`auteur_id`);

--
-- Index pour la table `roles`
--
ALTER TABLE `roles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_roles_code` (`code`);

--
-- Index pour la table `services_maintenance`
--
ALTER TABLE `services_maintenance`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_services_maintenance_nom` (`nom`);

--
-- Index pour la table `stations`
--
ALTER TABLE `stations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_stations_code` (`code`);

--
-- Index pour la table `types_pannes`
--
ALTER TABLE `types_pannes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_types_pannes_nom` (`nom`);

--
-- Index pour la table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_users_email` (`email`),
  ADD UNIQUE KEY `uq_users_matricule` (`matricule`),
  ADD KEY `idx_users_role` (`role_id`),
  ADD KEY `idx_users_station` (`station_id`),
  ADD KEY `idx_users_service` (`service_maintenance_id`);

--
-- Index pour la table `utilisations_pieces`
--
ALTER TABLE `utilisations_pieces`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_up_intervention` (`intervention_id`),
  ADD KEY `idx_up_piece` (`piece_id`);

--
-- AUTO_INCREMENT pour les tables déchargées
--

--
-- AUTO_INCREMENT pour la table `auth_tokens`
--
ALTER TABLE `auth_tokens`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=94;

--
-- AUTO_INCREMENT pour la table `biens`
--
ALTER TABLE `biens`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=9;

--
-- AUTO_INCREMENT pour la table `demandes_intervention`
--
ALTER TABLE `demandes_intervention`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT pour la table `historiques`
--
ALTER TABLE `historiques`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=48;

--
-- AUTO_INCREMENT pour la table `interventions`
--
ALTER TABLE `interventions`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT pour la table `pannes`
--
ALTER TABLE `pannes`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT pour la table `permis_travail`
--
ALTER TABLE `permis_travail`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT pour la table `pieces_rechange`
--
ALTER TABLE `pieces_rechange`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT pour la table `rapports_intervention`
--
ALTER TABLE `rapports_intervention`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT pour la table `roles`
--
ALTER TABLE `roles`
  MODIFY `id` tinyint(3) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=10;

--
-- AUTO_INCREMENT pour la table `services_maintenance`
--
ALTER TABLE `services_maintenance`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT pour la table `stations`
--
ALTER TABLE `stations`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=16;

--
-- AUTO_INCREMENT pour la table `types_pannes`
--
ALTER TABLE `types_pannes`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=42;

--
-- AUTO_INCREMENT pour la table `users`
--
ALTER TABLE `users`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=23;

--
-- AUTO_INCREMENT pour la table `utilisations_pieces`
--
ALTER TABLE `utilisations_pieces`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `auth_tokens`
--
ALTER TABLE `auth_tokens`
  ADD CONSTRAINT `fk_auth_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Contraintes pour la table `biens`
--
ALTER TABLE `biens`
  ADD CONSTRAINT `fk_biens_station` FOREIGN KEY (`station_id`) REFERENCES `stations` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Contraintes pour la table `demandes_intervention`
--
ALTER TABLE `demandes_intervention`
  ADD CONSTRAINT `fk_demandes_centre_user` FOREIGN KEY (`cloturee_centre_par`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_demandes_demandeur` FOREIGN KEY (`demandeur_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_demandes_district_user` FOREIGN KEY (`validee_district_par`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_demandes_panne` FOREIGN KEY (`panne_id`) REFERENCES `pannes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_demandes_service` FOREIGN KEY (`service_maintenance_id`) REFERENCES `services_maintenance` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_demandes_tech_user` FOREIGN KEY (`orientee_tech_par`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Contraintes pour la table `historiques`
--
ALTER TABLE `historiques`
  ADD CONSTRAINT `fk_hist_demande` FOREIGN KEY (`demande_id`) REFERENCES `demandes_intervention` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_hist_intervention` FOREIGN KEY (`intervention_id`) REFERENCES `interventions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_hist_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Contraintes pour la table `interventions`
--
ALTER TABLE `interventions`
  ADD CONSTRAINT `fk_interventions_demande` FOREIGN KEY (`demande_id`) REFERENCES `demandes_intervention` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_interventions_planifiee_par` FOREIGN KEY (`planifiee_par`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_interventions_service` FOREIGN KEY (`service_maintenance_id`) REFERENCES `services_maintenance` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Contraintes pour la table `intervention_intervenant`
--
ALTER TABLE `intervention_intervenant`
  ADD CONSTRAINT `fk_ii_intervenant` FOREIGN KEY (`intervenant_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_ii_intervention` FOREIGN KEY (`intervention_id`) REFERENCES `interventions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Contraintes pour la table `pannes`
--
ALTER TABLE `pannes`
  ADD CONSTRAINT `fk_pannes_bien` FOREIGN KEY (`bien_id`) REFERENCES `biens` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_pannes_station` FOREIGN KEY (`station_id`) REFERENCES `stations` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_pannes_type` FOREIGN KEY (`type_panne_id`) REFERENCES `types_pannes` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_pannes_user` FOREIGN KEY (`declaree_par`) REFERENCES `users` (`id`) ON UPDATE CASCADE;

--
-- Contraintes pour la table `permis_travail`
--
ALTER TABLE `permis_travail`
  ADD CONSTRAINT `fk_permis_demande` FOREIGN KEY (`demande_id`) REFERENCES `demandes_intervention` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_permis_intervention` FOREIGN KEY (`intervention_id`) REFERENCES `interventions` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_permis_station` FOREIGN KEY (`station_id`) REFERENCES `stations` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_permis_user` FOREIGN KEY (`valide_par`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Contraintes pour la table `rapports_intervention`
--
ALTER TABLE `rapports_intervention`
  ADD CONSTRAINT `fk_rapport_auteur` FOREIGN KEY (`auteur_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_rapport_intervention` FOREIGN KEY (`intervention_id`) REFERENCES `interventions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Contraintes pour la table `users`
--
ALTER TABLE `users`
  ADD CONSTRAINT `fk_users_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_users_service` FOREIGN KEY (`service_maintenance_id`) REFERENCES `services_maintenance` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_users_station` FOREIGN KEY (`station_id`) REFERENCES `stations` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Contraintes pour la table `utilisations_pieces`
--
ALTER TABLE `utilisations_pieces`
  ADD CONSTRAINT `fk_up_intervention` FOREIGN KEY (`intervention_id`) REFERENCES `interventions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_up_piece` FOREIGN KEY (`piece_id`) REFERENCES `pieces_rechange` (`id`) ON UPDATE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
