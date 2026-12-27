<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'POST', 'PUT', 'DELETE']);

function formatAssetRow(array $r): array
{
    return [
        'id' => (string) $r['id'],
        'code' => (string) $r['code'],
        'name' => (string) $r['nom'],
        'stationId' => isset($r['station_id']) ? (int) $r['station_id'] : null,
        'stationCode' => (string) ($r['station_code'] ?? ''),
        'stationName' => (string) ($r['station_nom'] ?? ''),
        'zone' => (string) $r['zone'],
        'category' => (string) $r['categorie'],
        'status' => (string) $r['statut'],
        'lastIntervention' => (string) $r['derniere_intervention'],
    ];
}

if ($method === 'GET') {
    $stationCode = trim((string) ($_GET['station_code'] ?? ''));
    if ($stationCode !== '') {
        $stmt = $pdo->prepare(
            'SELECT b.*, s.code AS station_code, s.nom AS station_nom
             FROM biens b
             LEFT JOIN stations s ON s.id = b.station_id
             WHERE s.code = :station_code
             ORDER BY b.id DESC'
        );
        $stmt->execute([':station_code' => $stationCode]);
    } else {
        $stmt = $pdo->query(
            'SELECT b.*, s.code AS station_code, s.nom AS station_nom
             FROM biens b
             LEFT JOIN stations s ON s.id = b.station_id
             ORDER BY b.id DESC'
        );
    }
    sendJson([
        'success' => true,
        'assets' => array_map('formatAssetRow', $stmt->fetchAll()),
    ]);
}

requireRoles($user, ['admin']);

if ($method === 'POST') {
    $body = readJsonBody();
    $name = trim((string) ($body['name'] ?? ''));
    $code = trim((string) ($body['code'] ?? ''));
    $zone = trim((string) ($body['zone'] ?? 'Piste'));
    $category = trim((string) ($body['category'] ?? 'Équipement'));
    $stationCode = trim((string) ($body['stationCode'] ?? ''));

    if ($name === '') {
        sendError("Le nom de l'équipement est requis.", 422);
    }

    $stationId = null;
    $resolvedStationLabel = 'Parc général';
    if ($stationCode !== '') {
        $stStmt = $pdo->prepare('SELECT id, code, nom FROM stations WHERE code = :code LIMIT 1');
        $stStmt->execute([':code' => $stationCode]);
        $st = $stStmt->fetch();
        if ($st) {
            $stationId = (int) $st['id'];
            $resolvedStationLabel = "{$st['code']} ({$st['nom']})";
        }
    }

    if ($code === '') {
        $prefix = $stationCode !== '' ? $stationCode : 'GEN';
        $count = (int) $pdo->query('SELECT COUNT(*) FROM biens')->fetchColumn();
        $code = sprintf('EQ-%s-%02d', $prefix, $count + 1);
    }

    $dup = $pdo->prepare('SELECT id FROM biens WHERE code = :code LIMIT 1');
    $dup->execute([':code' => $code]);
    if ($dup->fetch()) {
        sendError('Un bien avec ce code existe déjà.', 409);
    }

    $ins = $pdo->prepare(
        'INSERT INTO biens (code, nom, station_id, zone, categorie, statut, derniere_intervention)
         VALUES (:code, :nom, :station_id, :zone, :categorie, :statut, :last)'
    );
    $ins->execute([
        ':code' => $code,
        ':nom' => $name,
        ':station_id' => $stationId,
        ':zone' => $zone !== '' ? $zone : 'Piste',
        ':categorie' => $category !== '' ? $category : 'Équipement',
        ':statut' => 'Opérationnel',
        ':last' => '—',
    ]);
    $newId = (int) $pdo->lastInsertId();

    logHistory(
        $pdo,
        (int) $user['id'],
        toShortName((string) $user['nom_complet']),
        'Administrateur',
        'Ajout bien',
        $code,
        "{$name} enregistré dans le parc {$resolvedStationLabel}."
    );

    $fetch = $pdo->prepare(
        'SELECT b.*, s.code AS station_code, s.nom AS station_nom
         FROM biens b LEFT JOIN stations s ON s.id = b.station_id
         WHERE b.id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $newId]);
    sendJson([
        'success' => true,
        'asset' => formatAssetRow($fetch->fetch()),
    ], 201);
}

if ($method === 'PUT') {
    $body = readJsonBody();
    $assetId = (int) ($body['id'] ?? $_GET['id'] ?? 0);
    if ($assetId <= 0) {
        sendError('Identifiant du bien requis.', 422);
    }

    $currStmt = $pdo->prepare('SELECT * FROM biens WHERE id = :id LIMIT 1');
    $currStmt->execute([':id' => $assetId]);
    $curr = $currStmt->fetch();
    if (!$curr) {
        sendError('Bien introuvable.', 404);
    }

    $allowedStatuses = ['Opérationnel', 'En maintenance', 'À l’arrêt'];
    $nextName = isset($body['name']) ? trim((string) $body['name']) : (string) $curr['nom'];
    $nextZone = isset($body['zone']) ? trim((string) $body['zone']) : (string) $curr['zone'];
    $nextStatus = isset($body['status']) ? (string) $body['status'] : (string) $curr['statut'];
    if (!in_array($nextStatus, $allowedStatuses, true)) {
        sendError('Statut équipement invalide.', 422);
    }

    $pdo->prepare(
        'UPDATE biens SET nom = :nom, zone = :zone, statut = :statut WHERE id = :id'
    )->execute([
        ':nom' => $nextName !== '' ? $nextName : (string) $curr['nom'],
        ':zone' => $nextZone !== '' ? $nextZone : (string) $curr['zone'],
        ':statut' => $nextStatus,
        ':id' => $assetId,
    ]);

    logHistory(
        $pdo,
        (int) $user['id'],
        toShortName((string) $user['nom_complet']),
        'Administrateur',
        'Modification bien',
        (string) $curr['code'],
        "{$nextName} mis à jour ({$nextStatus})."
    );

    $fetch = $pdo->prepare(
        'SELECT b.*, s.code AS station_code, s.nom AS station_nom
         FROM biens b LEFT JOIN stations s ON s.id = b.station_id
         WHERE b.id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $assetId]);
    sendJson([
        'success' => true,
        'asset' => formatAssetRow($fetch->fetch()),
    ]);
}

if ($method === 'DELETE') {
    $assetId = (int) ($_GET['id'] ?? 0);
    if ($assetId <= 0) {
        sendError('Identifiant du bien requis.', 422);
    }
    $del = $pdo->prepare('DELETE FROM biens WHERE id = :id');
    $del->execute([':id' => $assetId]);
    if ($del->rowCount() === 0) {
        sendError('Bien introuvable.', 404);
    }
    sendJson(['success' => true]);
}
