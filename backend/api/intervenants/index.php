<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
requireRoles($user, ['maintenance', 'admin']);
requireMethod(['GET']);

$stmt = $pdo->query(
    "SELECT u.id, u.matricule, u.nom_complet, u.email, u.telephone, u.role_id, u.station_id,
            u.service_maintenance_id, u.unite_label, u.specialite, u.is_active,
            r.code AS role_code, r.libelle AS role_libelle, r.libelle AS role_label,
            s.code AS station_code, s.nom AS station_nom, sm.nom AS service_nom,
            COUNT(CASE WHEN d.statut IS NOT NULL AND d.statut <> 'cloturee' THEN 1 END) AS charge_active
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     LEFT JOIN stations s ON s.id = u.station_id
     LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
     LEFT JOIN intervention_intervenant ii ON ii.intervenant_id = u.id
     LEFT JOIN interventions i ON i.id = ii.intervention_id
     LEFT JOIN demandes_intervention d ON d.id = i.demande_id
     WHERE r.code = 'intervenant'
     GROUP BY u.id
     ORDER BY u.nom_complet ASC"
);

$technicians = array_map(static function (array $r): array {
    $base = formatUserRow($r);
    $base['activeCount'] = (int) ($r['charge_active'] ?? 0);
    return $base;
}, $stmt->fetchAll());

sendJson([
    'success' => true,
    'technicians' => $technicians,
]);
