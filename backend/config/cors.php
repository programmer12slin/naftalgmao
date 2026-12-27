<?php
declare(strict_types=1);

/**
 * En-têtes CORS sécurisés et en-têtes JSON pour l'API Naftal GMAO.
 * Aucune origine wildcard (*) n'est utilisée sur les endpoints authentifiés.
 */
function applyCorsHeaders(): void
{
    $allowedOriginsEnv = getenv('CORS_ALLOWED_ORIGINS');
    $allowedOrigins = $allowedOriginsEnv
        ? array_filter(array_map('trim', explode(',', $allowedOriginsEnv)))
        : [
            'http://localhost:3000',
            'http://127.0.0.1:3000',
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            'http://localhost',
        ];

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
        header("Access-Control-Allow-Origin: {$origin}");
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    }

    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}
