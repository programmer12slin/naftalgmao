<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
requireMethod(['GET']);

$limit = (int) ($_GET['limit'] ?? 40);
$limit = max(1, min(200, $limit));
$requestReference = trim((string) ($_GET['demande_id'] ?? ''));
$isAdmin = (string) ($user['role_code'] ?? '') === 'admin';
$params = [];
$joins = '';
$where = '';
$order = 'h.id DESC';

$sql = 'SELECT h.id, h.demande_id, h.intervention_id, h.acteur_nom, h.role_label,
               h.action, h.cible, h.ancien_statut, h.nouveau_statut,
               h.details, h.created_at, d.reference AS demande_reference,
               i.reference AS intervention_reference
        FROM historiques h
        LEFT JOIN demandes_intervention d ON d.id = h.demande_id
        LEFT JOIN interventions i ON i.id = h.intervention_id';

if ($requestReference !== '' || !$isAdmin) {
    [$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
    $joins = '
        INNER JOIN pannes p ON p.id = d.panne_id
        INNER JOIN stations s ON s.id = p.station_id';
    $where = 'WHERE ' . $visibilitySql;
    $params = $visibilityParams;
}

if ($requestReference !== '') {
    $where .= $where !== '' ? ' AND ' : 'WHERE ';
    $where .= 'd.reference = :request_reference';
    $params[':request_reference'] = $requestReference;
    $order = 'h.id ASC';
    $limit = 500;
}

$stmt = $pdo->prepare($sql . $joins . ' ' . $where . ' ORDER BY ' . $order . ' LIMIT :lim');
$stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
foreach ($params as $name => $value) {
    $stmt->bindValue($name, $value);
}
$stmt->execute();

$logs = array_map(static function (array $r): array {
    return [
        'id' => (string) $r['id'],
        'timestamp' => formatDateFr($r['created_at']),
        'createdAt' => (string) $r['created_at'],
        'requestId' => $r['demande_reference'] !== null
            ? (string) $r['demande_reference']
            : null,
        'interventionId' => $r['intervention_id'] !== null
            ? (string) ($r['intervention_reference'] ?? $r['intervention_id'])
            : null,
        'actor' => (string) $r['acteur_nom'],
        'roleLabel' => (string) $r['role_label'],
        'action' => (string) $r['action'],
        'target' => (string) $r['cible'],
        'details' => (string) $r['details'],
        'previousStatus' => $r['ancien_statut'] !== null
            ? (string) $r['ancien_statut']
            : null,
        'nextStatus' => $r['nouveau_statut'] !== null
            ? (string) $r['nouveau_statut']
            : null,
    ];
}, $stmt->fetchAll());

if ($requestReference !== '' && count($logs) === 0) {
    sendError('Historique introuvable ou non accessible.', 404);
}

sendJson([
    'success' => true,
    'logs' => $logs,
]);
