
<?php



require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'POST', 'PUT', 'DELETE']);

/*
|--------------------------------------------------------------------------
| Vérification du rôle de l'utilisateur connecté
|--------------------------------------------------------------------------
*/

$actorStmt = $pdo->prepare(
    'SELECT r.code
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     WHERE u.id = :id
     LIMIT 1'
);

$actorStmt->execute([
    ':id' => (int) $user['id'],
]);

$actorRole = $actorStmt->fetchColumn();

if (!$actorRole) {
    sendError('Utilisateur connecté introuvable.', 403);
}

/*
|--------------------------------------------------------------------------
| GET : Liste des utilisateurs selon les permissions
|--------------------------------------------------------------------------
*/

if ($method === 'GET') {

    if ($actorRole === 'admin') {
        $where = "WHERE r.code != 'intervenant'";
    } elseif ($actorRole === 'maintenance') {
        $where = "WHERE r.code = 'intervenant'";
    } else {
        sendError('Accès interdit.', 403);
    }

    $stmt = $pdo->query(
        'SELECT
            u.id,
            u.matricule,
            u.nom_complet,
            u.email,
            u.telephone,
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
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         LEFT JOIN stations s ON s.id = u.station_id
         LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
         ' . $where . '
         ORDER BY u.id DESC'
    );

    $users = array_map('formatUserRow', $stmt->fetchAll());

    $roles = $pdo->query(
        'SELECT id, code, libelle, description
         FROM roles
         ORDER BY id ASC'
    )->fetchAll();

    sendJson([
        'success' => true,
        'users' => $users,
        'roles' => $roles,
    ]);
}

/*
|--------------------------------------------------------------------------
| Vérification des permissions de gestion
|--------------------------------------------------------------------------
*/

if (!in_array($actorRole, ['admin', 'maintenance'], true)) {
    sendError('Accès interdit.', 403);
}

/*
|--------------------------------------------------------------------------
| POST : Ajouter un utilisateur
|--------------------------------------------------------------------------
*/

if ($method === 'POST') {

    $body = readJsonBody();

    $name = trim((string) ($body['name'] ?? ''));
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $roleCode = trim((string) ($body['role'] ?? ''));
    $roleLabelInput = trim((string) ($body['roleLabel'] ?? ''));
    $password = (string) ($body['password'] ?? '');
    $matricule = trim((string) ($body['matricule'] ?? ''));
    $stationCode = trim((string) ($body['stationCode'] ?? ''));
    $specialty = trim((string) ($body['specialty'] ?? ''));
    $phone = trim((string) ($body['phone'] ?? ''));
    $serviceMaintenanceIdInput = (int) ($body['serviceMaintenanceId'] ?? 0);
    $isActive = array_key_exists('active', $body)
        ? (filter_var($body['active'], FILTER_VALIDATE_BOOLEAN) ? 1 : 0)
        : 1;

    if (
        $name === '' ||
        mb_strlen($name, 'UTF-8') > 120 ||
        !filter_var($email, FILTER_VALIDATE_EMAIL) ||
        mb_strlen($email, 'UTF-8') > 150
    ) {
        sendError('Nom complet et email professionnel valide requis.', 422);
    }

    if (strlen($password) < 8) {
        sendError(
            'Le mot de passe initial doit contenir au moins 8 caractères.',
            422
        );
    }

    /*
    | Détermination du rôle
    */

    if ($roleCode === '' && $roleLabelInput !== '') {

        $lower = mb_strtolower($roleLabelInput, 'UTF-8');

        if (str_contains($lower, 'admin')) {
            $roleCode = 'admin';
        } elseif (str_contains($lower, 'district')) {
            $roleCode = 'district';
        } elseif (str_contains($lower, 'centre')) {
            $roleCode = 'centre';
        } elseif (str_contains($lower, 'hse')) {
            $roleCode = 'hse';
        } elseif (
            str_contains($lower, 'département') ||
            str_contains($lower, 'departement')
        ) {
            $roleCode = 'departement_tech';
        } elseif (str_contains($lower, 'maintenance')) {
            $roleCode = 'maintenance';
        } elseif (str_contains($lower, 'intervenant')) {
            $roleCode = 'intervenant';
        } elseif (str_contains($lower, 'demandeur')) {
            $roleCode = 'demandeur';
        }
    }

    $roleStmt = $pdo->prepare(
        'SELECT id, libelle
         FROM roles
         WHERE code = :code
         LIMIT 1'
    );

    $roleStmt->execute([
        ':code' => $roleCode,
    ]);

    $role = $roleStmt->fetch();

    if (!$role) {
        sendError('Rôle métier invalide.', 422);
    }

    /*
    | Permissions de création
    */

    if ($actorRole === 'admin' && $roleCode === 'intervenant') {
        sendError(
            'Seul le Service Maintenance peut créer un Intervenant Technique.',
            403
        );
    }

    if ($actorRole === 'maintenance' && $roleCode !== 'intervenant') {
        sendError(
            'Le Service Maintenance peut créer uniquement des Intervenants Techniques.',
            403
        );
    }

    /*
    | Station du Demandeur
    */

    $stationId = null;

    if ($roleCode === 'demandeur' && $stationCode === '') {
        sendError(
            'Veuillez sélectionner une station pour le Demandeur.',
            422
        );
    }

    if ($stationCode !== '') {

        $stStmt = $pdo->prepare(
            'SELECT id
             FROM stations
             WHERE code = :code
             LIMIT 1'
        );

        $stStmt->execute([
            ':code' => $stationCode,
        ]);

        $stationValue = $stStmt->fetchColumn();

        if (!$stationValue) {
            sendError('Station introuvable.', 422);
        }

        $stationId = (int) $stationValue;
    }

    if ($roleCode !== 'demandeur') {
        $stationId = null;
    }

    /*
    | Spécialité de l'Intervenant
    */

    if ($roleCode === 'intervenant' && $specialty === '') {
        sendError(
            'Veuillez sélectionner la spécialité de l’Intervenant.',
            422
        );
    }
    if ($roleCode === 'intervenant' && mb_strlen($specialty, 'UTF-8') > 100) {
        sendError('La spécialité ne peut pas dépasser 100 caractères.', 422);
    }

    if ($roleCode !== 'intervenant') {
        $specialty = '';
    }

    $serviceMaintenanceId = null;
    if ($roleCode === 'intervenant') {
        if ($serviceMaintenanceIdInput <= 0) {
            sendError(
                'Veuillez sélectionner le service de maintenance de l’Intervenant.',
                422
            );
        }

        $serviceStmt = $pdo->prepare(
            'SELECT id FROM services_maintenance WHERE id = :id LIMIT 1'
        );
        $serviceStmt->execute([':id' => $serviceMaintenanceIdInput]);
        $serviceValue = $serviceStmt->fetchColumn();
        if (!$serviceValue) {
            sendError('Service de maintenance introuvable.', 422);
        }
        $serviceMaintenanceId = (int) $serviceValue;
    }

    if (mb_strlen($phone, 'UTF-8') > 30) {
        sendError('Le numéro de téléphone ne peut pas dépasser 30 caractères.', 422);
    }

    /*
    | Génération du matricule
    */

    if ($matricule === '') {

        $nextNum = 108000 +
            (int) $pdo->query(
                'SELECT COUNT(*) FROM users'
            )->fetchColumn() + 1;

        $matricule = (string) $nextNum;
    }
    if (mb_strlen($matricule, 'UTF-8') > 20) {
        sendError('Le matricule ne peut pas dépasser 20 caractères.', 422);
    }

    /*
    | Vérification des doublons
    */

    $dupStmt = $pdo->prepare(
        'SELECT id
         FROM users
         WHERE LOWER(email) = :email
            OR matricule = :mat
         LIMIT 1'
    );

    $dupStmt->execute([
        ':email' => $email,
        ':mat' => $matricule,
    ]);

    if ($dupStmt->fetch()) {
        sendError(
            'Un compte avec cet email ou ce matricule existe déjà.',
            409
        );
    }

    /*
    | Insertion
    */

    $ins = $pdo->prepare(
        'INSERT INTO users
        (
            matricule,
            nom_complet,
            email,
            password_hash,
            role_id,
            station_id,
            service_maintenance_id,
            unite_label,
            specialite,
            telephone,
            is_active
        )
        VALUES
        (
            :matricule,
            :nom_complet,
            :email,
            :password_hash,
            :role_id,
            :station_id,
            :service_maintenance_id,
            :unite_label,
            :specialite,
            :telephone,
            :is_active
        )'
    );

    $ins->execute([
        ':matricule' => $matricule,
        ':nom_complet' => $name,
        ':email' => $email,
        ':password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ':role_id' => (int) $role['id'],
        ':station_id' => $stationId,
        ':service_maintenance_id' => $serviceMaintenanceId,
        ':unite_label' => $roleLabelInput !== ''
            ? $roleLabelInput
            : (string) $role['libelle'],
        ':specialite' => $roleCode === 'intervenant'
            ? $specialty
            : null,
        ':telephone' => $phone !== '' ? $phone : null,
        ':is_active' => $isActive,
    ]);

    $newId = (int) $pdo->lastInsertId();

    /*
    | Historique
    */

    logHistory(
        $pdo,
        (int) $user['id'],
        toShortName((string) $user['nom_complet']),
        $actorRole === 'admin'
            ? 'Administrateur'
            : 'Service Maintenance',
        'Création utilisateur',
        $email,
        "{$name} ajouté avec le rôle {$role['libelle']}."
    );

    /*
    | Récupération du nouvel utilisateur
    */

    $fetchStmt = $pdo->prepare(
        'SELECT
            u.*,
            r.code AS role_code,
            r.libelle AS role_libelle,
            r.libelle AS role_label,
            s.code AS station_code,
            s.nom AS station_nom,
            sm.nom AS service_nom
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         LEFT JOIN stations s ON s.id = u.station_id
         LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
         WHERE u.id = :id
         LIMIT 1'
    );

    $fetchStmt->execute([
        ':id' => $newId,
    ]);

    sendJson([
        'success' => true,
        'user' => formatUserRow($fetchStmt->fetch()),
    ], 201);
}

/*
|--------------------------------------------------------------------------
| PUT : Modifier un utilisateur
|--------------------------------------------------------------------------
*/

if ($method === 'PUT') {

    $body = readJsonBody();

    $targetId = (int) ($body['id'] ?? $_GET['id'] ?? 0);

    if ($targetId <= 0) {
        sendError('Identifiant utilisateur requis.', 422);
    }

    $currStmt = $pdo->prepare(
        'SELECT
            u.id,
            u.matricule,
            u.nom_complet,
            u.email,
            u.is_active,
            u.station_id,
            u.service_maintenance_id,
            u.specialite,
            r.code AS role_code
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id = :id
         LIMIT 1'
    );

    $currStmt->execute([
        ':id' => $targetId,
    ]);

    $target = $currStmt->fetch();

    if (!$target) {
        sendError('Utilisateur introuvable.', 404);
    }

    /*
    | Permissions de modification
    */

    if (
        $actorRole === 'maintenance' &&
        $target['role_code'] !== 'intervenant'
    ) {
        sendError(
            'Vous pouvez modifier uniquement les Intervenants Techniques.',
            403
        );
    }

    if (
        $actorRole === 'admin' &&
        $target['role_code'] === 'intervenant'
    ) {
        sendError(
            'Seul le Service Maintenance peut modifier cet Intervenant.',
            403
        );
    }

    /*
    | Empêcher le changement de rôle
    */

    if (
        array_key_exists('role', $body) ||
        array_key_exists('role_id', $body)
    ) {
        sendError(
            'La modification du rôle n’est pas autorisée.',
            403
        );
    }

    $updates = [];
    $params = [
        ':id' => $targetId,
    ];

    /*
    | Nom complet
    */

    if (array_key_exists('name', $body)) {

        $name = trim((string) $body['name']);

        if ($name === '') {
            sendError('Nom complet obligatoire.', 422);
        }
        if (mb_strlen($name, 'UTF-8') > 120) {
            sendError('Le nom complet ne peut pas dépasser 120 caractères.', 422);
        }

        $updates[] = 'nom_complet = :name';
        $params[':name'] = $name;
    }

    if (array_key_exists('matricule', $body)) {
        $matricule = trim((string) $body['matricule']);
        if ($matricule === '') {
            sendError('Le matricule est obligatoire.', 422);
        }
        if (mb_strlen($matricule, 'UTF-8') > 20) {
            sendError('Le matricule ne peut pas dépasser 20 caractères.', 422);
        }

        $dup = $pdo->prepare(
            'SELECT id FROM users WHERE matricule = :matricule AND id <> :id LIMIT 1'
        );
        $dup->execute([
            ':matricule' => $matricule,
            ':id' => $targetId,
        ]);
        if ($dup->fetch()) {
            sendError('Ce matricule est déjà utilisé.', 409);
        }

        $updates[] = 'matricule = :matricule';
        $params[':matricule'] = $matricule;
    }

    /*
    | Email
    */

    if (array_key_exists('email', $body)) {

        $email = strtolower(trim((string) $body['email']));

        if (
            !filter_var($email, FILTER_VALIDATE_EMAIL) ||
            mb_strlen($email, 'UTF-8') > 150
        ) {
            sendError('Adresse email invalide.', 422);
        }

        $dup = $pdo->prepare(
            'SELECT id
             FROM users
             WHERE LOWER(email) = :email
               AND id != :id
             LIMIT 1'
        );

        $dup->execute([
            ':email' => $email,
            ':id' => $targetId,
        ]);

        if ($dup->fetch()) {
            sendError('Cet email est déjà utilisé.', 409);
        }

        $updates[] = 'email = :email';
        $params[':email'] = $email;
    }

    /*
    | Station du Demandeur
    */

    if (array_key_exists('stationCode', $body)) {

        if ($target['role_code'] !== 'demandeur') {
            sendError(
                'La station concerne uniquement le Demandeur.',
                422
            );
        }

        $stationCode = trim((string) $body['stationCode']);

        $stStmt = $pdo->prepare(
            'SELECT id
             FROM stations
             WHERE code = :code
             LIMIT 1'
        );

        $stStmt->execute([
            ':code' => $stationCode,
        ]);

        $stationId = $stStmt->fetchColumn();

        if (!$stationId) {
            sendError('Station introuvable.', 422);
        }

        $updates[] = 'station_id = :station_id';
        $params[':station_id'] = (int) $stationId;
    }

    /*
    | Spécialité de l'Intervenant
    */

    if (array_key_exists('specialty', $body)) {

        if ($target['role_code'] !== 'intervenant') {
            sendError(
                'La spécialité concerne uniquement l’Intervenant.',
                422
            );
        }

        $specialty = trim((string) $body['specialty']);

        if ($specialty === '') {
            sendError(
                'La spécialité est obligatoire.',
                422
            );
        }
        if (mb_strlen($specialty, 'UTF-8') > 100) {
            sendError('La spécialité ne peut pas dépasser 100 caractères.', 422);
        }

        $updates[] = 'specialite = :specialite';
        $params[':specialite'] = $specialty;
    }

    if (array_key_exists('serviceMaintenanceId', $body)) {
        if ($target['role_code'] !== 'intervenant') {
            sendError(
                'Le service de maintenance concerne uniquement l’Intervenant.',
                422
            );
        }

        $serviceMaintenanceId = (int) $body['serviceMaintenanceId'];
        $serviceStmt = $pdo->prepare(
            'SELECT id FROM services_maintenance WHERE id = :id LIMIT 1'
        );
        $serviceStmt->execute([':id' => $serviceMaintenanceId]);
        $serviceValue = $serviceStmt->fetchColumn();
        if (!$serviceValue) {
            sendError('Service de maintenance introuvable.', 422);
        }

        $updates[] = 'service_maintenance_id = :service_maintenance_id';
        $params[':service_maintenance_id'] = (int) $serviceValue;
    }

    if (array_key_exists('phone', $body)) {
        $phone = trim((string) $body['phone']);
        if (mb_strlen($phone, 'UTF-8') > 30) {
            sendError('Le numéro de téléphone ne peut pas dépasser 30 caractères.', 422);
        }

        $updates[] = 'telephone = :telephone';
        $params[':telephone'] = $phone !== '' ? $phone : null;
    }

    /*
    | Activation / désactivation
    */

    if (array_key_exists('active', $body)) {

        $nextActive = filter_var(
            $body['active'],
            FILTER_VALIDATE_BOOLEAN
        ) ? 1 : 0;

        if (
            $targetId === (int) $user['id'] &&
            $nextActive === 0
        ) {
            sendError(
                'Vous ne pouvez pas désactiver votre propre compte.',
                422
            );
        }

        $updates[] = 'is_active = :active';
        $params[':active'] = $nextActive;

        if ($nextActive === 0) {
            $pdo->prepare(
                'DELETE FROM auth_tokens WHERE user_id = :id'
            )->execute([
                ':id' => $targetId,
            ]);
        }
    }

    /*
    | Modification du mot de passe
    */

    if (!empty($body['password'])) {

        $newPwd = (string) $body['password'];

        if (strlen($newPwd) < 8) {
            sendError(
                'Le nouveau mot de passe doit contenir au moins 8 caractères.',
                422
            );
        }

        $updates[] = 'password_hash = :hash';
        $params[':hash'] = password_hash(
            $newPwd,
            PASSWORD_DEFAULT
        );
    }

    /*
    | Exécution de la modification
    */

    if (!empty($updates)) {

        $sql = 'UPDATE users SET ' .
            implode(', ', $updates) .
            ' WHERE id = :id';

        $pdo->prepare($sql)->execute($params);
    }

    logHistory(
        $pdo,
        (int) $user['id'],
        toShortName((string) $user['nom_complet']),
        $actorRole === 'admin'
            ? 'Administrateur'
            : 'Service Maintenance',
        'Modification utilisateur',
        (string) $target['email'],
        'Modification du compte utilisateur.'
    );

    /*
    | Récupération de l'utilisateur modifié
    */

    $fetchStmt = $pdo->prepare(
        'SELECT
            u.*,
            r.code AS role_code,
            r.libelle AS role_libelle,
            r.libelle AS role_label,
            s.code AS station_code,
            s.nom AS station_nom,
            sm.nom AS service_nom
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         LEFT JOIN stations s ON s.id = u.station_id
         LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
         WHERE u.id = :id
         LIMIT 1'
    );

    $fetchStmt->execute([
        ':id' => $targetId,
    ]);

    sendJson([
        'success' => true,
        'user' => formatUserRow($fetchStmt->fetch()),
    ]);
}

/*
|--------------------------------------------------------------------------
| DELETE : Supprimer un utilisateur
|--------------------------------------------------------------------------
*/

if ($method === 'DELETE') {

    $targetId = (int) ($_GET['id'] ?? 0);

    if ($targetId <= 0) {
        sendError('Identifiant utilisateur requis.', 422);
    }

    if ($targetId === (int) $user['id']) {
        sendError(
            'Impossible de supprimer votre propre compte.',
            422
        );
    }

    $targetStmt = $pdo->prepare(
        'SELECT
            u.id,
            u.matricule,
            u.nom_complet,
            u.email,
            r.code AS role_code
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id = :id
         LIMIT 1'
    );

    $targetStmt->execute([
        ':id' => $targetId,
    ]);

    $target = $targetStmt->fetch();

    if (!$target) {
        sendError('Utilisateur introuvable.', 404);
    }

    $targetRole = $target['role_code'];

    /*
    | Permissions de suppression
    */

    if (
        $actorRole === 'maintenance' &&
        $targetRole !== 'intervenant'
    ) {
        sendError(
            'Vous pouvez supprimer uniquement les Intervenants Techniques.',
            403
        );
    }

    if (
        $actorRole === 'admin' &&
        $targetRole === 'intervenant'
    ) {
        sendError(
            'Seul le Service Maintenance peut supprimer cet Intervenant.',
            403
        );
    }

    if ($targetRole === 'intervenant') {
        try {
            $pdo->beginTransaction();
            $pdo->prepare(
                'UPDATE users SET is_active = 0 WHERE id = :id'
            )->execute([':id' => $targetId]);
            $pdo->prepare(
                'DELETE FROM auth_tokens WHERE user_id = :id'
            )->execute([':id' => $targetId]);
            logHistory(
                $pdo,
                (int) $user['id'],
                toShortName((string) $user['nom_complet']),
                'Service Maintenance',
                'Désactivation intervenant',
                (string) $target['matricule'],
                'Intervenant désactivé sans suppression de son historique.'
            );
            $pdo->commit();

            sendJson([
                'success' => true,
                'message' => 'Intervenant désactivé sans supprimer son historique.',
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    try {

        $pdo->beginTransaction();

        $del = $pdo->prepare(
            'DELETE FROM users WHERE id = :id'
        );

        $del->execute([
            ':id' => $targetId,
        ]);

        if ($del->rowCount() === 0) {
            $pdo->rollBack();
            sendError('Utilisateur introuvable.', 404);
        }

        $pdo->commit();

        sendJson([
            'success' => true,
            'message' => 'Utilisateur supprimé avec succès.',
        ]);

    } catch (PDOException $e) {

        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }

        error_log('[Users DELETE] ' . $e->getMessage());

        sendError(
            'Cet utilisateur est lié à des enregistrements métiers. Désactivez-le plutôt.',
            409
        );
    }
}
