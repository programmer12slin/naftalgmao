<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET']);

if ($method === 'GET') {
    $types = $pdo->query(
        'SELECT id, nom, is_autre FROM types_pannes WHERE actif = 1 ORDER BY is_autre ASC, id ASC'
    )->fetchAll();

    [$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
    $pannesStmt = $pdo->prepare(
        'SELECT p.id, p.station_id, s.code AS station_code, s.nom AS station_nom,
                p.bien_id, b.nom AS bien_nom, b.code AS bien_code,
                p.type_panne_id, tp.nom AS type_panne_nom, tp.is_autre,
                p.panne_autre, p.description, p.arret_securite, p.created_at,
                d.reference AS demande_ref
         FROM pannes p
         INNER JOIN stations s ON s.id = p.station_id
         INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
         LEFT JOIN biens b ON b.id = p.bien_id
         INNER JOIN demandes_intervention d ON d.panne_id = p.id
         WHERE ' . $visibilitySql . '
         ORDER BY p.id DESC'
    );
    $pannesStmt->execute($visibilityParams);

    sendJson([
        'success' => true,
        'failureTypes' => array_map(static function (array $t): array {
            return [
                'id' => (int) $t['id'],
                'name' => (string) $t['nom'],
                'isOther' => (bool) ((int) $t['is_autre']),
            ];
        }, $types),
        'pannes' => $pannesStmt->fetchAll(),
    ]);
}
