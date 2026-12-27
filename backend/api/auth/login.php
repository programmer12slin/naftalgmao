<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
requireMethod(['POST']);

$body = readJsonBody();
$identifier = strtolower(trim((string) ($body['identifier'] ?? $body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');
$remember = (bool) ($body['remember'] ?? false);

if ($identifier === '' || $password === '') {
    sendError('Veuillez saisir votre identifiant et votre mot de passe.', 422);
}

$stmt = $pdo->prepare(
    'SELECT u.id, u.matricule, u.nom_complet, u.email, u.password_hash, u.role_id,
            u.station_id, u.service_maintenance_id, u.unite_label, u.specialite, u.is_active,
            r.code AS role_code, r.libelle AS role_libelle, r.libelle AS role_label,
            s.code AS station_code, s.nom AS station_nom,
            sm.nom AS service_nom
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     LEFT JOIN stations s ON s.id = u.station_id
     LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
     WHERE LOWER(u.email) = :id_email OR LOWER(u.matricule) = :id_mat
     LIMIT 1'
);
$stmt->execute([
    ':id_email' => $identifier,
    ':id_mat' => $identifier,
]);
$user = $stmt->fetch();

if (!$user || !password_verify($password, (string) $user['password_hash'])) {
    sendError('Identifiants invalides.', 401);
}

if ((int) $user['is_active'] !== 1) {
    sendError('Ce compte est désactivé. Contactez l’Administrateur GMAO.', 403);
}

// Nettoyer les jetons expirés de l'utilisateur
$pdo->prepare('DELETE FROM auth_tokens WHERE user_id = :uid AND expires_at <= NOW()')
    ->execute([':uid' => (int) $user['id']]);

$hours = $remember ? 168 : 12;
$token = bin2hex(random_bytes(32));
$tokStmt = $pdo->prepare(
    "INSERT INTO auth_tokens (user_id, token_hash, expires_at)
     VALUES (:user_id, :token_hash, DATE_ADD(NOW(), INTERVAL {$hours} HOUR))"
);
$tokStmt->execute([
    ':user_id' => (int) $user['id'],
    ':token_hash' => hash('sha256', $token),
]);

sendJson([
    'success' => true,
    'token' => $token,
    'expiresInHours' => $hours,
    'user' => formatUserRow($user),
]);
