<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'POST']);

if ($method === 'GET') {
    requireRoles($user, [
        'admin',
        'district',
        'centre',
        'hse',
        'departement_tech',
        'maintenance',
        'intervenant',
    ]);
    $requestRef = trim((string) ($_GET['request_id'] ?? ''));
    if ($requestRef === '') {
        sendError('Référence de la demande requise.', 422);
    }

    [$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
    $reportStmt = $pdo->prepare(
        'SELECT rp.id, rp.code_rapport, rp.date_debut, rp.date_fin,
                rp.travaux_effectues, rp.created_at AS report_created_at,
                i.id AS intervention_id, i.reference AS intervention_ref,
                i.statut AS intervention_status,
                d.id AS demande_id, d.reference AS demande_ref,
                d.statut AS demande_status, d.diagnostic_preliminaire,
                d.created_at AS request_created_at,
                p.created_at AS failure_created_at, p.description,
                p.panne_autre, tp.nom AS failure_type, tp.is_autre,
                s.code AS station_code, s.nom AS station_name,
                s.district AS station_district,
                auteur.nom_complet AS auteur_nom
         FROM rapports_intervention rp
         INNER JOIN interventions i ON i.id = rp.intervention_id
         INNER JOIN demandes_intervention d ON d.id = i.demande_id
         INNER JOIN pannes p ON p.id = d.panne_id
         INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
         INNER JOIN stations s ON s.id = p.station_id
         INNER JOIN users auteur ON auteur.id = rp.auteur_id
         WHERE d.reference = :request_ref AND ' . $visibilitySql . '
         LIMIT 1'
    );
    $reportStmt->execute(array_merge(
        [':request_ref' => $requestRef],
        $visibilityParams
    ));
    $report = $reportStmt->fetch(PDO::FETCH_ASSOC);
    if (!$report) {
        sendError('Rapport introuvable ou non accessible.', 404);
    }

    $technicianStmt = $pdo->prepare(
        'SELECT u.nom_complet AS name, u.specialite AS specialty
         FROM intervention_intervenant ii
         INNER JOIN users u ON u.id = ii.intervenant_id
         WHERE ii.intervention_id = :intervention_id
         ORDER BY ii.assigned_at ASC'
    );
    $technicianStmt->execute([
        ':intervention_id' => (int) $report['intervention_id'],
    ]);

    $partsStmt = $pdo->prepare(
        'SELECT pr.reference, pr.nom, pr.unite, up.quantite, up.note
         FROM utilisations_pieces up
         INNER JOIN pieces_rechange pr ON pr.id = up.piece_id
         WHERE up.intervention_id = :intervention_id
         ORDER BY up.id ASC'
    );
    $partsStmt->execute([
        ':intervention_id' => (int) $report['intervention_id'],
    ]);

    $permitStmt = $pdo->prepare(
        'SELECT observations
         FROM permis_travail
         WHERE demande_id = :demande_id AND observations IS NOT NULL
           AND observations <> \'\'
         ORDER BY id DESC'
    );
    $permitStmt->execute([':demande_id' => (int) $report['demande_id']]);

    $failureType = (string) $report['failure_type'];
    if ((int) $report['is_autre'] === 1 && trim((string) $report['panne_autre']) !== '') {
        $failureType .= ' : ' . (string) $report['panne_autre'];
    }

    $startTimestamp = strtotime((string) ($report['date_debut'] ?? ''));
    $endTimestamp = strtotime((string) ($report['date_fin'] ?? ''));
    $durationMinutes = (
        $startTimestamp !== false &&
        $endTimestamp !== false &&
        $endTimestamp >= $startTimestamp
    ) ? (int) floor(($endTimestamp - $startTimestamp) / 60) : null;

    $resultLabels = [
        'fin_a_valider' => 'Travaux terminés, en attente de validation Centre',
        'cloturee' => 'Intervention clôturée par le Centre',
    ];
    sendJson([
        'success' => true,
        'report' => [
            'reportCode' => (string) $report['code_rapport'],
            'requestReference' => (string) $report['demande_ref'],
            'interventionReference' => (string) $report['intervention_ref'],
            'stationCode' => (string) $report['station_code'],
            'stationName' => (string) $report['station_name'],
            'stationDistrict' => (string) $report['station_district'],
            'declaredAt' => (string) $report['failure_created_at'],
            'failureType' => $failureType,
            'description' => (string) $report['description'],
            'diagnosis' => $report['diagnostic_preliminaire'] !== null
                ? (string) $report['diagnostic_preliminaire']
                : null,
            'workDone' => (string) $report['travaux_effectues'],
            'parts' => $partsStmt->fetchAll(PDO::FETCH_ASSOC),
            'technicians' => $technicianStmt->fetchAll(PDO::FETCH_ASSOC),
            'startDate' => $report['date_debut'] !== null
                ? (string) $report['date_debut']
                : null,
            'endDate' => $report['date_fin'] !== null
                ? (string) $report['date_fin']
                : null,
            'durationMinutes' => $durationMinutes,
            'result' => $resultLabels[(string) $report['demande_status']]
                ?? (string) $report['intervention_status'],
            'recommendations' => null,
            'observations' => $permitStmt->fetchAll(PDO::FETCH_COLUMN),
            'authorName' => (string) $report['auteur_nom'],
            'createdAt' => (string) $report['report_created_at'],
        ],
    ]);
}

requireRoles($user, ['intervenant', 'maintenance', 'admin']);
[$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
$body = readJsonBody();
$demandeRef = trim((string) ($body['requestId'] ?? ''));
$startDate = trim((string) ($body['startDate'] ?? ''));
$endDate = trim((string) ($body['endDate'] ?? ''));
$workDone = trim((string) ($body['workDone'] ?? ''));

if ($demandeRef === '' || $workDone === '') {
    sendError('Demande et description des travaux requis.', 422);
}

$dStmt = $pdo->prepare(
    'SELECT d.id, d.statut
     FROM demandes_intervention d
     INNER JOIN pannes p ON p.id = d.panne_id
     INNER JOIN stations s ON s.id = p.station_id
     WHERE d.reference = :ref AND ' . $visibilitySql . '
     LIMIT 1'
);
$dStmt->execute(array_merge(
    [':ref' => $demandeRef],
    $visibilityParams
));
$demande = $dStmt->fetch();
if (!$demande) {
    sendError('Demande introuvable ou non accessible.', 404);
}
if (!in_array((string) $demande['statut'], [
    'en_cours_maintenance',
    'fin_a_valider',
], true)) {
    sendError('Le rapport ne peut être transmis que pendant le traitement Maintenance.', 409);
}

$iStmt = $pdo->prepare('SELECT id, reference FROM interventions WHERE demande_id = :did LIMIT 1');
$iStmt->execute([':did' => (int) $demande['id']]);
$intRow = $iStmt->fetch();
if (!$intRow) {
    sendError('Intervention introuvable pour cette demande.', 404);
}

$intId = (int) $intRow['id'];
$intRef = (string) $intRow['reference'];
$suffix = explode('-', $intRef);
$codeRapport = 'RAP-' . end($suffix) . '.pdf';

$pdo->beginTransaction();
try {
    $existing = $pdo->prepare('SELECT id, code_rapport FROM rapports_intervention WHERE intervention_id = :iid LIMIT 1');
    $existing->execute([':iid' => $intId]);
    $exRow = $existing->fetch();

    if ($exRow) {
        $codeRapport = (string) $exRow['code_rapport'];
        $pdo->prepare(
            'UPDATE rapports_intervention SET date_debut = :sd, date_fin = :ed, travaux_effectues = :work, auteur_id = :uid
             WHERE id = :id'
        )->execute([
            ':sd' => $startDate,
            ':ed' => $endDate,
            ':work' => $workDone,
            ':uid' => (int) $user['id'],
            ':id' => (int) $exRow['id'],
        ]);
    } else {
        $pdo->prepare(
            'INSERT INTO rapports_intervention (intervention_id, code_rapport, date_debut, date_fin, travaux_effectues, auteur_id)
             VALUES (:iid, :code, :sd, :ed, :work, :uid)'
        )->execute([
            ':iid' => $intId,
            ':code' => $codeRapport,
            ':sd' => $startDate,
            ':ed' => $endDate,
            ':work' => $workDone,
            ':uid' => (int) $user['id'],
        ]);
    }

    $pdo->prepare(
        "UPDATE interventions
         SET statut = 'terminee', avancement_label = 'Terminée (100%)',
             date_debut = :sd, date_fin = :ed, travaux_effectues = :work
         WHERE id = :id"
    )->execute([
        ':sd' => $startDate,
        ':ed' => $endDate,
        ':work' => $workDone,
        ':id' => $intId,
    ]);

    $statusUpdate = $pdo->prepare(
        "UPDATE demandes_intervention
         SET statut = 'fin_a_valider'
         WHERE id = :id AND statut = :expected_status
           AND statut IN ('en_cours_maintenance', 'fin_a_valider')"
    );
    $statusUpdate->execute([
        ':id' => (int) $demande['id'],
        ':expected_status' => (string) $demande['statut'],
    ]);
    if ($statusUpdate->rowCount() === 0) {
        $currentStatusStmt = $pdo->prepare(
            'SELECT statut FROM demandes_intervention WHERE id = :id'
        );
        $currentStatusStmt->execute([':id' => (int) $demande['id']]);
        if ($currentStatusStmt->fetchColumn() !== (string) $demande['statut']) {
            $pdo->rollBack();
            sendError('Le statut de cette demande a changé. Rechargez la liste avant de transmettre le rapport.', 409);
        }
    }

    logHistory(
        $pdo, (int) $user['id'], toShortName((string) $user['nom_complet']),
        'Intervenant Technique', 'Rapport transmis', $demandeRef,
        "Travaux terminés et rapport {$codeRapport} transmis au Responsable Centre.",
        (int) $demande['id'], $intId, (string) $demande['statut'],
        'fin_a_valider', true
    );

    $pdo->commit();

    $rows = $pdo->prepare('SELECT id FROM demandes_intervention WHERE id = :id');
    $rows->execute([':id' => (int) $demande['id']]);
    $demandeRows = fetchDemandeRows($pdo, 'WHERE d.id = :id', [':id' => (int) $demande['id']]);
    sendJson([
        'success' => true,
        'reportCode' => $codeRapport,
        'request' => buildDemandePayload($pdo, $demandeRows[0]),
    ], 201);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $e;
}
