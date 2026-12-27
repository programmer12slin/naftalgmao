<?php
declare(strict_types=1);

require_once __DIR__ . '/config/cors.php';
require_once __DIR__ . '/config/database.php';

applyCorsHeaders();

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$dbOk = false;
$needsSetup = false;

try {
    $pdo = getDatabaseConnection();
    $pdo->query('SELECT 1');
    $dbOk = true;
    $count = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    $needsSetup = ($count === 0);
} catch (Throwable $e) {
    error_log('[Naftal GMAO Health] ' . $e->getMessage());
}

echo json_encode([
    'success' => true,
    'service' => 'Naftal GMAO — API REST PHP',
    'version' => '1.0.0',
    'method' => $method,
    'databaseConnected' => $dbOk,
    'needsSetup' => $needsSetup,
    'endpoints' => [
        'auth' => '/backend/api/auth/',
        'users' => '/backend/api/users/',
        'stations' => '/backend/api/stations/',
        'biens' => '/backend/api/biens/',
        'pannes' => '/backend/api/pannes/',
        'demandes' => '/backend/api/demandes/',
        'interventions' => '/backend/api/interventions/',
        'intervenants' => '/backend/api/intervenants/',
        'historiques' => '/backend/api/historiques/',
        'permis' => '/backend/api/permis/',
        'rapports' => '/backend/api/rapports/',
        'pieces' => '/backend/api/pieces/',
        'dashboard' => '/backend/api/dashboard/',
    ],
], JSON_UNESCAPED_UNICODE);
