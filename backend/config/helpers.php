
<?php


/*
|--------------------------------------------------------------------------
| Configuration
|--------------------------------------------------------------------------
*/

require_once __DIR__ . '/database.php';
require_once __DIR__ . '/cors.php';

/*
|--------------------------------------------------------------------------
| Initialisation API
|--------------------------------------------------------------------------
*/

function bootstrapApi(): PDO
{
    applyCorsHeaders();

    return getDatabaseConnection();
}

/*
|--------------------------------------------------------------------------
| Réponse JSON
|--------------------------------------------------------------------------
*/

function sendJson(array $payload, int $status = 200): void
{
    http_response_code($status);

    header('Content-Type: application/json; charset=utf-8');

    echo json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    exit;
}

/*
|--------------------------------------------------------------------------
| Réponse erreur
|--------------------------------------------------------------------------
*/

function sendError(
    string $message,
    int $status = 400,
    array $extra = []
): void {
    sendJson(
        array_merge([
            'success' => false,
            'message' => $message,
        ], $extra),
        $status
    );
}

/*
|--------------------------------------------------------------------------
| Lecture JSON
|--------------------------------------------------------------------------
*/

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');

    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $data = json_decode($raw, true);

    if (!is_array($data)) {
        sendError('Format JSON invalide.', 400);
    }

    return $data;
}

/*
|--------------------------------------------------------------------------
| Vérification méthode HTTP
|--------------------------------------------------------------------------
*/

function requireMethod(array $allowedMethods): string
{
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

    if (!in_array($method, $allowedMethods, true)) {
        header('Allow: ' . implode(', ', $allowedMethods));

        sendError('Méthode HTTP non autorisée.', 405);
    }

    return $method;
}

/*
|--------------------------------------------------------------------------
| Récupération Bearer Token
|--------------------------------------------------------------------------
*/

function getBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';

    if ($header === '' && function_exists('getallheaders')) {
        $headers = getallheaders();

        $header = $headers['Authorization']
            ?? $headers['authorization']
            ?? '';
    }

    if (!preg_match('/Bearer\s+(.+)/i', $header, $matches)) {
        return null;
    }

    $token = trim($matches[1]);

    return $token !== '' ? $token : null;
}

/*
|--------------------------------------------------------------------------
| Récupération utilisateur authentifié
|--------------------------------------------------------------------------
*/

function getAuthenticatedUser(PDO $pdo): ?array
{
    $token = getBearerToken();

    if ($token === null) {
        return null;
    }

    $stmt = $pdo->prepare(
        'SELECT
            u.id,
            u.matricule,
            u.nom_complet,
            u.email,
            u.role_id,
            u.station_id,
            u.service_maintenance_id,
            u.unite_label,
            u.specialite,
            u.is_active,
            r.code AS role_code,
            r.libelle AS role_libelle,
            r.libelle AS role_label,
            s.code AS station_code,
            s.nom AS station_nom,
            sm.nom AS service_nom
        FROM auth_tokens t
        INNER JOIN users u ON u.id = t.user_id
        INNER JOIN roles r ON r.id = u.role_id
        LEFT JOIN stations s ON s.id = u.station_id
        LEFT JOIN services_maintenance sm
            ON sm.id = u.service_maintenance_id
        WHERE t.token_hash = :token_hash
          AND t.expires_at > NOW()
          AND u.is_active = 1
        LIMIT 1'
    );

    $stmt->execute([
        ':token_hash' => hash('sha256', $token),
    ]);

    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    return $user ?: null;
}

/*
|--------------------------------------------------------------------------
| Vérification authentification obligatoire
|--------------------------------------------------------------------------
*/

function requireAuth(PDO $pdo): array
{
    $user = getAuthenticatedUser($pdo);

    if ($user === null) {
        sendError(
            'Authentification requise ou session expirée.',
            401
        );
    }

    return $user;
}

/*
|--------------------------------------------------------------------------
| Vérification des rôles autorisés
|--------------------------------------------------------------------------
*/

function requireRoles(array $user, array $allowedRoles): void
{
    $role = (string) ($user['role_code'] ?? '');

    if (!in_array($role, $allowedRoles, true)) {
        sendError('Accès interdit.', 403);
    }
}

function getDemandeVisibility(
    PDO $pdo,
    array $user,
    string $demandAlias = 'd',
    string $stationAlias = 's'
): array {
    $userId = (int) ($user['id'] ?? 0);

    switch ((string) ($user['role_code'] ?? '')) {
        case 'admin':
            return ['1 = 1', []];
        case 'demandeur':
            return ["{$demandAlias}.demandeur_id = :visibility_user_id", [
                ':visibility_user_id' => $userId,
            ]];
        case 'district':
            $districts = $pdo->query(
                'SELECT DISTINCT district FROM stations ORDER BY district'
            )->fetchAll(PDO::FETCH_COLUMN);
            $unitLabel = trim((string) ($user['unite_label'] ?? ''));
            $matchedDistrict = null;

            foreach ($districts as $district) {
                if (
                    $unitLabel !== '' &&
                    stripos($unitLabel, (string) $district) !== false
                ) {
                    $matchedDistrict = (string) $district;
                    break;
                }
            }

            if ($matchedDistrict === null && count($districts) === 1) {
                $matchedDistrict = (string) $districts[0];
            }

            return $matchedDistrict !== null
                ? ["{$stationAlias}.district = :visibility_district", [
                    ':visibility_district' => $matchedDistrict,
                ]]
                : ['1 = 0', []];
        case 'centre':
            return ["{$demandAlias}.statut IN ('en_cours_maintenance', 'fin_a_valider', 'cloturee')", []];
        case 'hse':
            return ["{$demandAlias}.id IN (
                SELECT pt.demande_id FROM permis_travail pt
            )", []];
        case 'departement_tech':
            return ["{$demandAlias}.statut IN (
                'validee_district', 'rejetee_tech', 'transmise_maintenance',
                'en_cours_maintenance', 'fin_a_valider', 'cloturee'
            )", []];
        case 'maintenance':
            $serviceId = (int) ($user['service_maintenance_id'] ?? 0);
            $serviceClause = $serviceId > 0
                ? " AND {$demandAlias}.service_maintenance_id = :visibility_service_id"
                : '';
            $params = $serviceId > 0
                ? [':visibility_service_id' => $serviceId]
                : [];

            return [ "{$demandAlias}.statut IN (
                'transmise_maintenance', 'en_cours_maintenance', 'fin_a_valider',
                'cloturee'
            ){$serviceClause}", $params ];
        case 'intervenant':
            return ["EXISTS (
                SELECT 1
                FROM interventions visibility_i
                INNER JOIN intervention_intervenant visibility_ii
                    ON visibility_ii.intervention_id = visibility_i.id
                WHERE visibility_i.demande_id = {$demandAlias}.id
                  AND visibility_ii.intervenant_id = :visibility_user_id
            )", [
                ':visibility_user_id' => $userId,
            ]];
        default:
            return ['1 = 0', []];
    }
}

/*
|--------------------------------------------------------------------------
| Références métier
|--------------------------------------------------------------------------
*/

function generateNextReference(
    PDO $pdo,
    string $table,
    string $prefix
): string {
    $allowedTables = [
        'demandes_intervention' => 'DI',
        'interventions' => 'INT',
        'permis_travail' => 'PT',
    ];

    if (
        !isset($allowedTables[$table]) ||
        $allowedTables[$table] !== $prefix
    ) {
        throw new InvalidArgumentException(
            'Table ou préfixe de référence non autorisé.'
        );
    }

    return $prefix . '-' . date('Ymd') . '-' .
        strtoupper(bin2hex(random_bytes(5)));
}

/*
|--------------------------------------------------------------------------
| Récupération et formatage des demandes
|--------------------------------------------------------------------------
*/

function fetchDemandeRows(
    PDO $pdo,
    string $whereSql = '',
    array $params = []
): array {
    $sql = '
        SELECT
            d.id AS demande_id,
            d.reference,
            d.urgence,
            d.statut,
            d.service_maintenance_id,
            d.motif_refus,
            d.diagnostic_preliminaire,
            d.pieces_prevues,
            d.created_at,
            p.id AS panne_id,
            p.station_id,
            p.bien_id,
            p.type_panne_id,
            p.panne_autre,
            p.description,
            p.arret_securite,
            s.code AS station_code,
            s.nom AS station_nom,
            s.district AS station_district,
            b.nom AS bien_nom,
            b.code AS bien_code,
            tp.nom AS type_panne_nom,
            tp.is_autre,
            demandeur.nom_complet AS demandeur_nom,
            sm.nom AS service_nom,
            i.reference AS intervention_reference,
            i.avancement_label,
            i.date_debut,
            i.date_fin,
            i.travaux_effectues,
            (
                SELECT technicien.id
                FROM intervention_intervenant ii
                INNER JOIN users technicien ON technicien.id = ii.intervenant_id
                WHERE ii.intervention_id = i.id
                ORDER BY ii.assigned_at ASC
                LIMIT 1
            ) AS assigned_technician_id,
            (
                SELECT GROUP_CONCAT(
                    technicien.nom_complet
                    ORDER BY ii.assigned_at ASC
                    SEPARATOR \', \'
                )
                FROM intervention_intervenant ii
                INNER JOIN users technicien ON technicien.id = ii.intervenant_id
                WHERE ii.intervention_id = i.id
            ) AS assigned_technician_name,
            (
                SELECT GROUP_CONCAT(
                    technicien.id
                    ORDER BY ii.assigned_at ASC
                    SEPARATOR \',\'
                )
                FROM intervention_intervenant ii
                INNER JOIN users technicien ON technicien.id = ii.intervenant_id
                WHERE ii.intervention_id = i.id
            ) AS assigned_technician_ids,
            (
                SELECT pt.reference
                FROM permis_travail pt
                WHERE pt.demande_id = d.id
                ORDER BY pt.id DESC
                LIMIT 1
            ) AS permit_reference,
            ri.code_rapport AS report_code,
            ri.updated_at AS report_updated_at,
            rapport_auteur.nom_complet AS report_author_name
        FROM demandes_intervention d
        INNER JOIN pannes p ON p.id = d.panne_id
        INNER JOIN stations s ON s.id = p.station_id
        INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
        INNER JOIN users demandeur ON demandeur.id = d.demandeur_id
        LEFT JOIN biens b ON b.id = p.bien_id
        LEFT JOIN services_maintenance sm
            ON sm.id = d.service_maintenance_id
        LEFT JOIN interventions i ON i.demande_id = d.id
        LEFT JOIN rapports_intervention ri ON ri.intervention_id = i.id
        LEFT JOIN users rapport_auteur ON rapport_auteur.id = ri.auteur_id
    ';

    $stmt = $pdo->prepare($sql . ' ' . $whereSql . ' ORDER BY d.id DESC');
    $stmt->execute($params);

    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    if ($rows === []) {
        return $rows;
    }

    $timelineParams = [];
    foreach ($rows as $index => $row) {
        $placeholder = ':timeline_demand_' . $index;
        $timelineParams[$placeholder] = (int) $row['demande_id'];
    }

    $timelineStmt = $pdo->prepare(
        'SELECT demande_id, action, nouveau_statut, acteur_nom, created_at
         FROM historiques
         WHERE demande_id IN (' . implode(', ', array_keys($timelineParams)) . ')
           AND (
               action = :declaration_action
               OR nouveau_statut IN (
                   \'en_attente_district\',
                   \'validee_district\',
                   \'refusee_district\',
                   \'rejetee_tech\',
                   \'transmise_maintenance\',
                   \'fin_a_valider\',
                   \'cloturee\'
               )
           )
         ORDER BY demande_id ASC, created_at ASC, id ASC'
    );
    $timelineStmt->execute($timelineParams + [
        ':declaration_action' => 'Déclaration panne',
    ]);

    $timelineEventsByDemand = [];
    foreach ($timelineStmt->fetchAll(PDO::FETCH_ASSOC) as $event) {
        $timelineEventsByDemand[(int) $event['demande_id']][] = $event;
    }

    foreach ($rows as &$row) {
        $row['timeline_events'] =
            $timelineEventsByDemand[(int) $row['demande_id']] ?? [];
    }
    unset($row);

    return $rows;
}

function buildDemandePayload(PDO $pdo, array $row): array
{
    $status = (string) $row['statut'];
    $failureType = (string) $row['type_panne_nom'];
    $panneAutre = $row['panne_autre'] !== null
        ? (string) $row['panne_autre']
        : null;

    if ((int) $row['is_autre'] === 1 && $panneAutre !== null) {
        $failureType .= ' : ' . $panneAutre;
    }

    $stepTitles = [
        1 => 'Déclaration enregistrée',
        2 => 'Validation District',
        3 => 'Orientation technique',
        4 => 'Traitement Maintenance',
        5 => 'Clôture Centre',
    ];

    $hasReport = $row['report_code'] !== null && $row['report_code'] !== '';
    $activeStep = in_array($status, ['fin_a_valider', 'cloturee'], true) && !$hasReport
        ? 4
        : match ($status) {
            'en_attente_district', 'refusee_district' => 2,
            'validee_district', 'rejetee_tech' => 3,
            'transmise_maintenance', 'en_cours_maintenance' => 4,
            'fin_a_valider', 'cloturee' => 5,
            default => 2,
        };
    $rejectedStep = match ($status) {
        'refusee_district' => 2,
        'rejetee_tech' => 3,
        default => 0,
    };
    $completedStep = $status === 'cloturee' && $hasReport
        ? 5
        : $activeStep - 1;

    $transitionEvents = [];
    $declarationEvent = null;
    foreach ($row['timeline_events'] ?? [] as $event) {
        $eventStatus = (string) ($event['nouveau_statut'] ?? '');
        if (
            $declarationEvent === null &&
            ($eventStatus === 'en_attente_district' ||
                (string) $event['action'] === 'Déclaration panne')
        ) {
            $declarationEvent = $event;
        }
        if ($eventStatus !== '') {
            $transitionEvents[$eventStatus] = $event;
        }
    }
    $reportEvent = $transitionEvents['fin_a_valider'] ?? null;
    if (
        $reportEvent === null &&
        $hasReport &&
        !empty($row['report_updated_at'])
    ) {
        $reportEvent = [
            'created_at' => $row['report_updated_at'],
            'acteur_nom' => $row['report_author_name'] ?? '',
        ];
    }

    $timeline = [];

    foreach ($stepTitles as $step => $title) {
        if ($step <= $completedStep) {
            $stepState = 'done';
        } elseif ($step === $rejectedStep) {
            $stepState = 'rejected';
        } elseif ($step === $activeStep) {
            $stepState = 'active';
        } else {
            $stepState = 'pending';
        }

        $stepEvent = match ($step) {
            1 => $declarationEvent,
            2 => $stepState === 'done'
                ? ($transitionEvents['validee_district'] ?? null)
                : ($stepState === 'rejected'
                    ? ($transitionEvents['refusee_district'] ?? null)
                    : $declarationEvent),
            3 => $stepState === 'done'
                ? ($transitionEvents['transmise_maintenance'] ?? null)
                : ($stepState === 'rejected'
                    ? ($transitionEvents['rejetee_tech'] ?? null)
                    : ($transitionEvents['validee_district'] ?? null)),
            4 => $stepState === 'done'
                ? $reportEvent
                : ($transitionEvents['transmise_maintenance'] ?? null),
            5 => $stepState === 'done'
                ? ($transitionEvents['cloturee'] ?? null)
                : $reportEvent,
        };

        $meta = '';
        if ($stepState !== 'pending') {
            if ($step === 1) {
                $createdAt = $declarationEvent['created_at'] ?? $row['created_at'];
                $actorName = $declarationEvent['acteur_nom']
                    ?? $row['demandeur_nom'];
                $meta = formatDateFr((string) $createdAt);
                if (trim((string) $actorName) !== '') {
                    $meta .= ' · ' . toShortName((string) $actorName);
                }
            } elseif ($stepEvent !== null) {
                $meta = formatDateFr((string) $stepEvent['created_at']);
                if ($stepState !== 'active') {
                    $actorName = trim((string) $stepEvent['acteur_nom']);
                    if ($actorName !== '') {
                        $meta .= ' · ' . toShortName($actorName);
                    }
                }
            } elseif ($step === 2 && $stepState === 'active') {
                $meta = formatDateFr((string) $row['created_at']);
            }
        }

        $timeline[] = [
            'step' => $step,
            'title' => $title,
            'meta' => $meta,
            'state' => $stepState,
        ];
    }

    $description = (string) $row['description'];
    $districtName = (string) ($row['station_district'] ?? '');
    $recipient = match ($status) {
        'en_attente_district' => 'Responsable District' .
            ($districtName !== '' ? ' ' . $districtName : ''),
        'validee_district', 'rejetee_tech' => 'Département Technique',
        'transmise_maintenance', 'en_cours_maintenance' =>
            (string) ($row['service_nom'] ?? 'Service Maintenance'),
        'fin_a_valider' => 'Responsable Centre',
        'cloturee', 'refusee_district' => 'Demandeur',
        default => 'Responsable District' .
            ($districtName !== '' ? ' ' . $districtName : ''),
    };
    $assignedTechnicianIds = array_values(array_filter(
        explode(',', (string) ($row['assigned_technician_ids'] ?? '')),
        static fn(string $id): bool => $id !== ''
    ));

    return [
        'id' => (string) $row['reference'],
        'stationCode' => (string) $row['station_code'],
        'stationName' => (string) $row['station_nom'],
        'recipient' => $recipient,
        'demandeurName' => (string) $row['demandeur_nom'],
        'equipment' => (string) ($row['bien_nom'] ?? 'Équipement'),
        'equipmentCode' => (string) ($row['bien_code'] ?? ''),
        'failureType' => $failureType,
        'failureTypeId' => (int) $row['type_panne_id'],
        'panneAutre' => $panneAutre,
        'urgency' => (string) $row['urgence'],
        'summary' => $failureType . ' — ' . $description,
        'description' => $description,
        'safetyShutdown' => (bool) ((int) $row['arret_securite']),
        'status' => $status,
        'createdAt' => (string) $row['created_at'],
        'shortDate' => formatDateFr((string) $row['created_at']),
        'assignedService' => $row['service_nom'] !== null
            ? (string) $row['service_nom']
            : null,
        'refusalReason' => $row['motif_refus'] !== null
            ? (string) $row['motif_refus']
            : null,
        'preliminaryDiagnosis' => $row['diagnostic_preliminaire'] !== null
            ? (string) $row['diagnostic_preliminaire']
            : null,
        'plannedParts' => $row['pieces_prevues'] !== null
            ? (string) $row['pieces_prevues']
            : null,
        'assignedTechnicianId' => $row['assigned_technician_id'] !== null
            ? (string) $row['assigned_technician_id']
            : null,
        'assignedTechnicianIds' => $assignedTechnicianIds,
        'assignedTechnicianName' => $row['assigned_technician_name'] !== null
            ? (string) $row['assigned_technician_name']
            : null,
        'interventionId' => $row['intervention_reference'] !== null
            ? (string) $row['intervention_reference']
            : null,
        'permitId' => $row['permit_reference'] !== null
            ? (string) $row['permit_reference']
            : null,
        'reportCode' => $row['report_code'] !== null
            ? (string) $row['report_code']
            : null,
        'progressLabel' => $row['avancement_label'] !== null
            ? (string) $row['avancement_label']
            : null,
        'startDate' => $row['date_debut'] !== null
            ? (string) $row['date_debut']
            : null,
        'endDate' => $row['date_fin'] !== null
            ? (string) $row['date_fin']
            : null,
        'workDone' => $row['travaux_effectues'] !== null
            ? (string) $row['travaux_effectues']
            : null,
        'timeline' => $timeline,
    ];
}

function formatDateFr(string $date): string
{
    $timestamp = strtotime($date);

    return $timestamp === false
        ? $date
        : date('d/m/Y H:i', $timestamp);
}

/*
|--------------------------------------------------------------------------
| Format utilisateur pour React
|--------------------------------------------------------------------------
*/

function formatUserRow(array $row): array
{
    $roleCode = (string) ($row['role_code'] ?? '');

    $stationCode = $row['station_code'] ?? null;
    $stationName = $row['station_nom'] ?? null;
    $serviceName = $row['service_nom'] ?? null;

    $unitLabel = $row['unite_label']
        ?? $serviceName
        ?? $stationName
        ?? '';

    return [
        'id' => (string) ($row['id'] ?? ''),
        'matricule' => (string) ($row['matricule'] ?? ''),
        'name' => (string) ($row['nom_complet'] ?? ''),
        'shortName' => toShortName(
            (string) ($row['nom_complet'] ?? '')
        ),
        'email' => (string) ($row['email'] ?? ''),
        'role' => $roleCode,
        'roleLabel' => (string) (
            $row['role_label']
            ?? $row['role_libelle']
            ?? ''
        ),
        'unitLabel' => (string) $unitLabel,
        'stationId' => isset($row['station_id'])
            ? (int) $row['station_id']
            : null,
        'stationCode' => $stationCode,
        'stationName' => $stationName,
        'phone' => isset($row['telephone'])
            ? (string) $row['telephone']
            : null,
        'serviceMaintenanceId' => isset($row['service_maintenance_id'])
            ? (int) $row['service_maintenance_id']
            : null,
        'serviceName' => $serviceName !== null
            ? (string) $serviceName
            : null,
        'specialty' => $row['specialite'] ?? null,
        'active' => (bool) ($row['is_active'] ?? false),
    ];
}

/*
|--------------------------------------------------------------------------
| Nom court utilisateur
|--------------------------------------------------------------------------
*/

function toShortName(string $fullName): string
{
    $fullName = trim($fullName);

    if ($fullName === '') {
        return '';
    }

    $parts = preg_split('/\s+/u', $fullName);

    if (!$parts) {
        return $fullName;
    }

    return implode(' ', array_slice($parts, 0, 2));
}

/*
|--------------------------------------------------------------------------
| Historique des opérations
|--------------------------------------------------------------------------
*/

function logHistory(
    PDO $pdo,
    int $userId,
    string $userName,
    string $roleLabel,
    string $action,
    string $reference,
    string $description,
    ?int $demandeId = null,
    ?int $interventionId = null,
    ?string $previousStatus = null,
    ?string $nextStatus = null,
    bool $mustPersist = false
): void {
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO historiques
            (
                demande_id,
                intervention_id,
                user_id,
                acteur_nom,
                role_label,
                action,
                cible,
                ancien_statut,
                nouveau_statut,
                details,
                created_at
            )
            VALUES
            (
                :demande_id,
                :intervention_id,
                :user_id,
                :acteur_nom,
                :role_label,
                :action,
                :cible,
                :ancien_statut,
                :nouveau_statut,
                :details,
                NOW()
            )'
        );

        $stmt->execute([
            ':demande_id' => $demandeId,
            ':intervention_id' => $interventionId,
            ':user_id' => $userId,
            ':acteur_nom' => $userName,
            ':role_label' => $roleLabel,
            ':action' => $action,
            ':cible' => substr($reference, 0, 80),
            ':ancien_statut' => $previousStatus,
            ':nouveau_statut' => $nextStatus,
            ':details' => $description,
        ]);

    } catch (PDOException $e) {
        error_log(
            '[Naftal GMAO History] ' . $e->getMessage()
        );
        if ($mustPersist) {
            throw $e;
        }
    }
}
