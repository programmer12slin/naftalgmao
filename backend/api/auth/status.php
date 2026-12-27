<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
requireMethod(['GET']);

$totalUsers = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
$currentUser = getAuthenticatedUser($pdo);

sendJson([
    'success' => true,
    'databaseConnected' => true,
    'needsSetup' => ($totalUsers === 0),
    'authenticated' => $currentUser !== null,
    'user' => $currentUser ? formatUserRow($currentUser) : null,
]);
