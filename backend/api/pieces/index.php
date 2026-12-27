<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'POST', 'PUT', 'DELETE']);

function formatPartRow(array $r): array
{
    return [
        'id' => (string) $r['id'],
        'reference' => (string) $r['reference'],
        'name' => (string) $r['nom'],
        'category' => (string) $r['categorie'],
        'stock' => (int) $r['stock'],
        'minStock' => (int) $r['stock_min'],
        'unit' => (string) $r['unite'],
        'location' => (string) $r['emplacement'],
    ];
}

if ($method === 'GET') {
    $rows = $pdo->query('SELECT * FROM pieces_rechange ORDER BY id ASC')->fetchAll();
    sendJson([
        'success' => true,
        'spareParts' => array_map('formatPartRow', $rows),
    ]);
}

requireRoles($user, ['maintenance', 'admin']);

if ($method === 'POST') {
    $body = readJsonBody();
    $ref = trim((string) ($body['reference'] ?? ''));
    $name = trim((string) ($body['name'] ?? ''));
    $category = trim((string) ($body['category'] ?? 'Consommables'));
    $stock = max(0, (int) ($body['stock'] ?? 0));
    $minStock = max(0, (int) ($body['minStock'] ?? 1));
    $unit = trim((string) ($body['unit'] ?? 'pièce'));
    $location = trim((string) ($body['location'] ?? 'Magasin Tlemcen'));

    if ($ref === '' || $name === '') {
        sendError('Référence et désignation obligatoires.', 422);
    }

    $ins = $pdo->prepare(
        'INSERT INTO pieces_rechange (reference, nom, categorie, stock, stock_min, unite, emplacement)
         VALUES (:ref, :nom, :cat, :stock, :min_stock, :unite, :loc)'
    );
    $ins->execute([
        ':ref' => $ref,
        ':nom' => $name,
        ':cat' => $category,
        ':stock' => $stock,
        ':min_stock' => $minStock,
        ':unite' => $unit,
        ':loc' => $location,
    ]);
    $newId = (int) $pdo->lastInsertId();
    $fetch = $pdo->prepare('SELECT * FROM pieces_rechange WHERE id = :id LIMIT 1');
    $fetch->execute([':id' => $newId]);
    sendJson([
        'success' => true,
        'sparePart' => formatPartRow($fetch->fetch()),
    ], 201);
}

if ($method === 'PUT') {
    $body = readJsonBody();
    $partId = (int) ($body['id'] ?? $_GET['id'] ?? 0);
    if ($partId <= 0) {
        sendError('Identifiant pièce requis.', 422);
    }
    $stock = max(0, (int) ($body['stock'] ?? 0));
    $pdo->prepare('UPDATE pieces_rechange SET stock = :stock WHERE id = :id')
        ->execute([':stock' => $stock, ':id' => $partId]);
    $fetch = $pdo->prepare('SELECT * FROM pieces_rechange WHERE id = :id LIMIT 1');
    $fetch->execute([':id' => $partId]);
    $row = $fetch->fetch();
    if (!$row) {
        sendError('Pièce introuvable.', 404);
    }
    sendJson([
        'success' => true,
        'sparePart' => formatPartRow($row),
    ]);
}

if ($method === 'DELETE') {
    $partId = (int) ($_GET['id'] ?? 0);
    if ($partId <= 0) {
        sendError('Identifiant pièce requis.', 422);
    }
    try {
        $del = $pdo->prepare('DELETE FROM pieces_rechange WHERE id = :id');
        $del->execute([':id' => $partId]);
        sendJson(['success' => true]);
    } catch (PDOException $e) {
        error_log('[Pieces DELETE] ' . $e->getMessage());
        sendError('Pièce liée à une intervention existante, suppression impossible.', 409);
    }
}
