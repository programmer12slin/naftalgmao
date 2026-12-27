<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'PUT']);

function formatPermitRow(array $r): array
{
    $checklist = json_decode((string) $r['checklist_json'], true);
    if (!is_array($checklist)) {
        $checklist = [];
    }
    return [
        'id' => (string) $r['reference'],
        'dbId' => (int) $r['id'],
        'requestId' => (string) $r['demande_ref'],
        'interventionId' => $r['intervention_ref'] ?? null,
        'stationCode' => (string) $r['station_code'],
        'equipment' => (string) $r['equipement'],
        'riskLabel' => (string) $r['risque_label'],
        'riskSummary' => (string) $r['risque_resume'],
        'teamLabel' => (string) $r['equipe_label'],
        'status' => (string) $r['statut'],
        'docsAttached' => (int) $r['docs_joints'],
        'docsTotal' => (int) $r['docs_total'],
        'checklist' => $checklist,
        'observations' => (string) ($r['observations'] ?? ''),
        'updatedAt' => formatDateFr($r['updated_at']),
    ];
}

if ($method === 'GET') {
    requireRoles($user, ['hse', 'admin']);
    $stmt = $pdo->query(
        'SELECT pt.*, d.reference AS demande_ref, i.reference AS intervention_ref, s.code AS station_code
         FROM permis_travail pt
         INNER JOIN demandes_intervention d ON d.id = pt.demande_id
         LEFT JOIN interventions i ON i.id = pt.intervention_id
         INNER JOIN stations s ON s.id = pt.station_id
         ORDER BY pt.id DESC'
    );
    sendJson([
        'success' => true,
        'permits' => array_map('formatPermitRow', $stmt->fetchAll()),
    ]);
}

requireRoles($user, ['hse', 'admin']);
$body = readJsonBody();
$ref = trim((string) ($body['id'] ?? $_GET['id'] ?? ''));
if ($ref === '') {
    sendError('Référence du permis requise.', 422);
}

$find = $pdo->prepare('SELECT * FROM permis_travail WHERE reference = :ref LIMIT 1');
$find->execute([':ref' => $ref]);
$permit = $find->fetch();
if (!$permit) {
    sendError('Permis introuvable.', 404);
}

$checklist = json_decode((string) $permit['checklist_json'], true);
if (!is_array($checklist)) {
    $checklist = [];
}

if (isset($body['decision']) && (string) $permit['statut'] !== 'a_verifier') {
    sendError('Ce permis a déjà fait l’objet d’une décision HSE.', 409);
}

if (isset($body['toggleItemId'])) {
    $toggleId = (string) $body['toggleItemId'];
    foreach ($checklist as &$item) {
        if ((string) ($item['id'] ?? '') === $toggleId) {
            $item['checked'] = !((bool) ($item['checked'] ?? false));
        }
    }
    unset($item);
    $attached = count(array_filter($checklist, static fn(array $i): bool => (bool) ($i['checked'] ?? false)));
    $total = count($checklist);

    $pdo->prepare(
        'UPDATE permis_travail SET checklist_json = :chk, docs_joints = :att, docs_total = :tot WHERE id = :id'
    )->execute([
        ':chk' => json_encode($checklist, JSON_UNESCAPED_UNICODE),
        ':att' => $attached,
        ':tot' => $total,
        ':id' => (int) $permit['id'],
    ]);
}

if (isset($body['decision'])) {
    $decision = (string) $body['decision'];
    if (!in_array($decision, ['valide', 'refuse'], true)) {
        sendError('Décision HSE invalide.', 422);
    }
    $obs = trim((string) ($body['observations'] ?? ''));
    $previousPermitStatus = (string) $permit['statut'];
    $pdo->prepare(
        'UPDATE permis_travail SET statut = :statut, observations = :obs, valide_par = :uid WHERE id = :id'
    )->execute([
        ':statut' => $decision,
        ':obs' => $obs,
        ':uid' => (int) $user['id'],
        ':id' => (int) $permit['id'],
    ]);

    logHistory(
        $pdo, (int) $user['id'], toShortName((string) $user['nom_complet']),
        'Responsable HSE',
        $decision === 'valide' ? 'Permis validé' : 'Permis refusé',
        $ref,
        $obs !== '' ? $obs : 'Décision HSE enregistrée.',
        (int) $permit['demande_id'],
        isset($permit['intervention_id']) ? (int) $permit['intervention_id'] : null,
        $previousPermitStatus,
        $decision
    );
}

$fetch = $pdo->prepare(
    'SELECT pt.*, d.reference AS demande_ref, i.reference AS intervention_ref, s.code AS station_code
     FROM permis_travail pt
     INNER JOIN demandes_intervention d ON d.id = pt.demande_id
     LEFT JOIN interventions i ON i.id = pt.intervention_id
     INNER JOIN stations s ON s.id = pt.station_id
     WHERE pt.id = :id LIMIT 1'
);
$fetch->execute([':id' => (int) $permit['id']]);
sendJson([
    'success' => true,
    'permit' => formatPermitRow($fetch->fetch()),
]);
