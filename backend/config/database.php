<?php
declare(strict_types=1);

/**
 * Connexion PDO sécurisée à MySQL (XAMPP local).
 * Les variables d'environnement DB_HOST, DB_NAME, DB_USER, DB_PASS
 * surchargent la configuration locale par défaut si elles sont définies.
 */
function getDatabaseConnection(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = getenv('DB_HOST') ?: 'localhost';
    $port = getenv('DB_PORT') ?: '3306';
    $dbName = getenv('DB_NAME') ?: 'naftal_gmao';
    $username = getenv('DB_USER') ?: 'root';
    $passwordEnv = getenv('DB_PASS');
    $password = $passwordEnv !== false ? $passwordEnv : '';

    $dsn = "mysql:host={$host};port={$port};dbname={$dbName};charset=utf8mb4";

    try {
        $pdo = new PDO($dsn, $username, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci",
        ]);
    } catch (PDOException $e) {
        error_log('[Naftal GMAO DB] ' . $e->getMessage());
        http_response_code(503);
        echo json_encode([
            'success' => false,
            'error' => 'Connexion à la base de données MySQL indisponible.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    return $pdo;
}
