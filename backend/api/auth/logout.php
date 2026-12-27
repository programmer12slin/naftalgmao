<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
requireMethod(['POST']);

$token = getBearerToken();
if ($token !== null) {
    $stmt = $pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = :hash');
    $stmt->execute([':hash' => hash('sha256', $token)]);
}

sendJson([
    'success' => true,
    'message' => 'Déconnexion effectuée.',
]);
