
<?php


require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();

requireAuth($pdo);
requireMethod(['GET']);

try {
    $stmt = $pdo->query(
        "SELECT id, code, nom, district
         FROM stations
         ORDER BY code ASC"
    );

    $stations = array_map(static function (array $station): array {
        return [
            'id' => (int) $station['id'],
            'code' => (string) $station['code'],
            'name' => (string) $station['nom'],
            'district' => (string) ($station['district'] ?? ''),
            'active' => 1,
            'total' => 0,
        ];
    }, $stmt->fetchAll(PDO::FETCH_ASSOC));

    $servicesStmt = $pdo->query(
        'SELECT id, nom, description
         FROM services_maintenance
         ORDER BY id ASC'
    );

    $services = array_map(static function (array $service): array {
        return [
            'id' => (int) $service['id'],
            'nom' => (string) $service['nom'],
            'description' => $service['description'] !== null
                ? (string) $service['description']
                : null,
        ];
    }, $servicesStmt->fetchAll(PDO::FETCH_ASSOC));
} catch (PDOException $e) {
    error_log('[Stations API] ' . $e->getMessage());
    sendError(
        'Impossible de charger les stations et services depuis MySQL. Consultez le journal PHP pour le détail.',
        500
    );
}

sendJson([
    'success' => true,
    'stations' => $stations,
    'services' => $services,
]);
