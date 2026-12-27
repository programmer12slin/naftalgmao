<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
requireMethod(['POST']);

$body = readJsonBody();
$name = trim((string) ($body['name'] ?? ''));
$email = strtolower(trim((string) ($body['email'] ?? '')));
$matricule = trim((string) ($body['matricule'] ?? '100001'));
$password = (string) ($body['password'] ?? '');

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendError('Veuillez fournir un nom complet et un email valide.', 422);
}
if (strlen($password) < 8) {
    sendError('Le mot de passe administrateur doit contenir au moins 8 caractères.', 422);
}
if (!preg_match('/^[A-Za-z0-9_-]{3,20}$/', $matricule)) {
    sendError('Matricule invalide (3 à 20 caractères alphanumériques).', 422);
}

$pdo->beginTransaction();
try {
    // Verrouillage pour empêcher toute course critique lors du premier lancement
    $countStmt = $pdo->query('SELECT COUNT(*) FROM users FOR UPDATE');
    $existingCount = (int) $countStmt->fetchColumn();
    if ($existingCount > 0) {
        $pdo->rollBack();
        sendError('La configuration initiale a déjà été effectuée.', 409);
    }

    $roleStmt = $pdo->prepare('SELECT id FROM roles WHERE code = :code LIMIT 1');
    $roleStmt->execute([':code' => 'admin']);
    $roleId = $roleStmt->fetchColumn();
    if (!$roleId) {
        $pdo->rollBack();
        sendError('Table roles non initialisée. Importez backend/sql/naftal_gmao.sql.', 500);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $ins = $pdo->prepare(
        'INSERT INTO users (matricule, nom_complet, email, password_hash, role_id, unite_label, is_active)
         VALUES (:matricule, :nom_complet, :email, :password_hash, :role_id, :unite_label, 1)'
    );
    $ins->execute([
        ':matricule' => $matricule,
        ':nom_complet' => $name,
        ':email' => $email,
        ':password_hash' => $hash,
        ':role_id' => (int) $roleId,
        ':unite_label' => 'DSI · Administration GMAO',
    ]);
    $userId = (int) $pdo->lastInsertId();

    $token = bin2hex(random_bytes(32));
    $tokStmt = $pdo->prepare(
        'INSERT INTO auth_tokens (user_id, token_hash, expires_at)
         VALUES (:user_id, :token_hash, DATE_ADD(NOW(), INTERVAL 24 HOUR))'
    );
    $tokStmt->execute([
        ':user_id' => $userId,
        ':token_hash' => hash('sha256', $token),
    ]);

    logHistory(
        $pdo,
        $userId,
        toShortName($name),
        'Administrateur',
        'Configuration initiale',
        $email,
        'Premier compte Administrateur créé et sécurisé.'
    );

    $pdo->commit();

    $userStmt = $pdo->prepare(
        'SELECT u.*, r.code AS role_code, r.libelle AS role_libelle, r.libelle AS role_label,
                NULL AS station_code, NULL AS station_nom, NULL AS service_nom
         FROM users u INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id = :id LIMIT 1'
    );
    $userStmt->execute([':id' => $userId]);
    $userRow = $userStmt->fetch();

    sendJson([
        'success' => true,
        'token' => $token,
        'user' => formatUserRow($userRow),
    ], 201);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $e;
}
