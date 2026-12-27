<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
requireMethod(['GET']);

$role = (string) ($user['role_code'] ?? '');
[$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
$statusStmt = $pdo->prepare(
    'SELECT d.statut, COUNT(*) AS total
     FROM demandes_intervention d
     INNER JOIN pannes p ON p.id = d.panne_id
     INNER JOIN stations s ON s.id = p.station_id
     WHERE ' . $visibilitySql . '
     GROUP BY d.statut'
);
$statusStmt->execute($visibilityParams);
$statusCounts = [];
foreach ($statusStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
    $statusCounts[(string) $row['statut']] = (int) $row['total'];
}
$countStatus = static fn(string $status): int => $statusCounts[$status] ?? 0;
$totalDemandes = array_sum($statusCounts);
$enAttenteDistrict = $countStatus('en_attente_district');
$valideesDistrict = $countStatus('validee_district');
$transmisesMaint = $countStatus('transmise_maintenance');
$enCoursMaint = $countStatus('en_cours_maintenance');
$finAValider = $countStatus('fin_a_valider');
$cloturees = $countStatus('cloturee');
$refusees = $countStatus('refusee_district') + $countStatus('rejetee_tech');

$permisAVerifier = 0;
$permisValides = 0;
$permisRefuses = 0;
$usersActifs = 0;
$usersInactifs = 0;
$totalBiens = 0;
$totalStations = 0;
if (in_array($role, ['hse', 'admin'], true)) {
    $permisAVerifier = (int) $pdo->query("SELECT COUNT(*) FROM permis_travail WHERE statut = 'a_verifier'")->fetchColumn();
    $permisValides = (int) $pdo->query("SELECT COUNT(*) FROM permis_travail WHERE statut = 'valide'")->fetchColumn();
    $permisRefuses = (int) $pdo->query("SELECT COUNT(*) FROM permis_travail WHERE statut = 'refuse'")->fetchColumn();
}
if ($role === 'admin') {
    $usersActifs = (int) $pdo->query('SELECT COUNT(*) FROM users WHERE is_active = 1')->fetchColumn();
    $usersInactifs = (int) $pdo->query('SELECT COUNT(*) FROM users WHERE is_active = 0')->fetchColumn();
    $totalBiens = (int) $pdo->query('SELECT COUNT(*) FROM biens')->fetchColumn();
    $totalStations = (int) $pdo->query('SELECT COUNT(*) FROM stations')->fetchColumn();
}

$distStmt = $pdo->prepare(
    'SELECT tp.nom AS label, COUNT(p.id) AS total
     FROM demandes_intervention d
     INNER JOIN pannes p ON p.id = d.panne_id
     INNER JOIN stations s ON s.id = p.station_id
     INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
     WHERE ' . $visibilitySql . '
     GROUP BY tp.id, tp.nom
     ORDER BY total DESC'
);
$distStmt->execute($visibilityParams);
$totalPannes = $totalDemandes;
$breakdownByType = array_map(static function (array $row) use ($totalPannes): array {
    $count = (int) $row['total'];
    return [
        'label' => (string) $row['label'],
        'count' => $count,
        'pct' => $totalPannes > 0 ? (int) round(($count / $totalPannes) * 100) : 0,
    ];
}, $distStmt->fetchAll());

sendJson([
    'success' => true,
    'stats' => [
        'totalRequests' => $totalDemandes,
        'pendingDistrict' => $enAttenteDistrict,
        'validatedDistrict' => $valideesDistrict,
        'transmittedMaintenance' => $transmisesMaint,
        'inProgressMaintenance' => $enCoursMaint,
        'pendingClosure' => $finAValider,
        'closed' => $cloturees,
        'refused' => $refusees,
        'permitsToVerify' => $permisAVerifier,
        'permitsActive' => $permisValides,
        'permitsRefused' => $permisRefuses,
        'usersActive' => $usersActifs,
        'usersInactive' => $usersInactifs,
        'totalAssets' => $totalBiens,
        'totalStations' => $totalStations,
        'breakdownByType' => $breakdownByType,
    ],
]);
