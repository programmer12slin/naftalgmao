<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'POST', 'PUT', 'DELETE']);

if ($method === 'GET') {
    $stationCode = trim((string) ($_GET['station_code'] ?? ''));
    $status = trim((string) ($_GET['status'] ?? ''));

    [$visibilitySql, $params] = getDemandeVisibility($pdo, $user);
    $clauses = [$visibilitySql];
    if ($stationCode !== '') {
        $clauses[] = 's.code = :station_code';
        $params[':station_code'] = $stationCode;
    }
    if ($status !== '') {
        $clauses[] = 'd.statut = :statut';
        $params[':statut'] = $status;
    }

    $whereSql = 'WHERE ' . implode(' AND ', $clauses);
    $rows = fetchDemandeRows($pdo, $whereSql, $params);
    $requests = array_map(static fn(array $r): array => buildDemandePayload($pdo, $r), $rows);

    sendJson([
        'success' => true,
        'requests' => $requests,
    ]);
}

if ($method === 'POST') {
    requireRoles($user, ['demandeur', 'admin']);
    $body = readJsonBody();

    $stationCode = trim((string) ($body['stationCode'] ?? ''));
    $stationIdInput = array_key_exists('stationId', $body)
        ? (int) $body['stationId']
        : null;
    $failureTypeName = trim((string) ($body['failureType'] ?? ''));
    $failureTypeIdInput = (int) ($body['failureTypeId'] ?? 0);
    $panneAutre = trim((string) ($body['panneAutre'] ?? ''));
    $urgency = (string) ($body['urgency'] ?? 'Normale');
    $description = trim((string) ($body['description'] ?? ''));
    $safetyShutdown = (bool) ($body['safetyShutdown'] ?? false);

    if ($description === '') {
        sendError('La description de la panne est obligatoire.', 422);
    }
    if (!in_array($urgency, ['Critique', 'Haute', 'Normale'], true)) {
        sendError("Niveau d'urgence invalide.", 422);
    }

    if ((string) ($user['role_code'] ?? '') === 'demandeur') {
        $assignedStationId = (int) ($user['station_id'] ?? 0);
        $assignedStationCode = (string) ($user['station_code'] ?? '');

        if ($assignedStationId <= 0 || $assignedStationCode === '') {
            sendError(
                'Aucune station n’est affectée à votre compte. Contactez l’Administrateur.',
                403
            );
        }

        if (
            ($stationCode !== '' && $stationCode !== $assignedStationCode) ||
            ($stationIdInput !== null && $stationIdInput !== $assignedStationId)
        ) {
            sendError(
                'Vous ne pouvez déclarer une panne que pour la station affectée à votre compte.',
                403
            );
        }

        $stStmt = $pdo->prepare(
            'SELECT id, code, nom, district FROM stations WHERE id = :id LIMIT 1'
        );
        $stStmt->execute([':id' => $assignedStationId]);
    } else {
        if ($stationCode === '') {
            sendError('Veuillez sélectionner une station.', 422);
        }

        $stStmt = $pdo->prepare(
            'SELECT id, code, nom, district FROM stations WHERE code = :code LIMIT 1'
        );
        $stStmt->execute([':code' => $stationCode]);
    }

    $station = $stStmt->fetch();
    if (!$station) {
        sendError('Station introuvable.', 404);
    }

    // Résoudre le type de panne (par ID ou par nom)
    $typeRow = null;
    if ($failureTypeIdInput > 0) {
        $tStmt = $pdo->prepare('SELECT id, nom, is_autre FROM types_pannes WHERE id = :id LIMIT 1');
        $tStmt->execute([':id' => $failureTypeIdInput]);
        $typeRow = $tStmt->fetch();
    } elseif ($failureTypeName !== '') {
        $tStmt = $pdo->prepare('SELECT id, nom, is_autre FROM types_pannes WHERE nom = :nom LIMIT 1');
        $tStmt->execute([':nom' => $failureTypeName]);
        $typeRow = $tStmt->fetch();
    }
    if (!$typeRow) {
        // Fallback propre sur « Autre » si le libellé n'existe pas dans types_pannes
        $tStmt = $pdo->query('SELECT id, nom, is_autre FROM types_pannes WHERE is_autre = 1 LIMIT 1');
        $typeRow = $tStmt->fetch();
        if ($panneAutre === '' && $failureTypeName !== '') {
            $panneAutre = $failureTypeName;
        }
    }
    if (!$typeRow) {
        sendError('Type de panne introuvable.', 422);
    }
    if ((int) $typeRow['is_autre'] === 1 && $panneAutre === '') {
        sendError('Veuillez préciser la nature de la panne dans le champ « Autre ».', 422);
    }

    $pdo->beginTransaction();
    try {
        $panneIns = $pdo->prepare(
            'INSERT INTO pannes (station_id, bien_id, type_panne_id, panne_autre, description, arret_securite, declaree_par)
             VALUES (:station_id, NULL, :type_panne_id, :panne_autre, :description, :arret_securite, :declaree_par)'
        );
        $panneIns->execute([
            ':station_id' => (int) $station['id'],
            ':type_panne_id' => (int) $typeRow['id'],
            ':panne_autre' => (int) $typeRow['is_autre'] === 1 ? $panneAutre : null,
            ':description' => $description,
            ':arret_securite' => $safetyShutdown ? 1 : 0,
            ':declaree_par' => (int) $user['id'],
        ]);
        $panneId = (int) $pdo->lastInsertId();

        $ref = generateNextReference($pdo, 'demandes_intervention', 'DI');
        $demIns = $pdo->prepare(
            'INSERT INTO demandes_intervention (reference, panne_id, demandeur_id, urgence, statut)
             VALUES (:reference, :panne_id, :demandeur_id, :urgence, :statut)'
        );
        $demIns->execute([
            ':reference' => $ref,
            ':panne_id' => $panneId,
            ':demandeur_id' => (int) $user['id'],
            ':urgence' => $urgency,
            ':statut' => 'en_attente_district',
        ]);
        $demandeId = (int) $pdo->lastInsertId();

        $typeLabel = (int) $typeRow['is_autre'] === 1 ? "Autre : {$panneAutre}" : (string) $typeRow['nom'];
        logHistory(
            $pdo,
            (int) $user['id'],
            toShortName((string) $user['nom_complet']),
            (string) $user['role_libelle'],
            'Déclaration panne',
            $ref,
            "{$station['code']} · {$typeLabel} ({$urgency}).",
            $demandeId,
            null,
            null,
            'en_attente_district',
            true
        );

        $pdo->commit();

        $rows = fetchDemandeRows($pdo, 'WHERE d.id = :id', [':id' => $demandeId]);
        sendJson([
            'success' => true,
            'request' => buildDemandePayload($pdo, $rows[0]),
        ], 201);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

if ($method === 'PUT') {
    $body = readJsonBody();
    $ref = trim((string) ($body['id'] ?? $_GET['id'] ?? ''));
    $action = trim((string) ($body['action'] ?? ''));

    if ($ref === '' || $action === '') {
        sendError('Référence de la demande et action requises.', 422);
    }

    $find = $pdo->prepare(
        'SELECT d.id, d.reference, d.statut, p.bien_id, p.station_id
         FROM demandes_intervention d
         INNER JOIN pannes p ON p.id = d.panne_id
         WHERE d.reference = :ref LIMIT 1'
    );
    $find->execute([':ref' => $ref]);
    $demande = $find->fetch();
    if (!$demande) {
        sendError('Demande introuvable.', 404);
    }

    $demandeId = (int) $demande['id'];
    $prevStatus = (string) $demande['statut'];
    $actorName = toShortName((string) $user['nom_complet']);
    [$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
    $accessCheck = $pdo->prepare(
        'SELECT d.id
         FROM demandes_intervention d
         INNER JOIN pannes p ON p.id = d.panne_id
         INNER JOIN stations s ON s.id = p.station_id
         WHERE d.id = :demande_id AND ' . $visibilitySql . '
         LIMIT 1'
    );
    $accessCheck->execute(array_merge(
        [':demande_id' => $demandeId],
        $visibilityParams
    ));
    if (!$accessCheck->fetchColumn()) {
        sendError('Vous n’êtes pas autorisé à consulter cette demande.', 403);
    }

    if ($action === 'validate_district') {
        requireRoles($user, ['district', 'admin']);
        if ($prevStatus !== 'en_attente_district') {
            sendError('Cette demande n’est plus en attente de validation District.', 409);
        }
        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare(
                "UPDATE demandes_intervention
                 SET statut = 'validee_district', motif_refus = NULL, validee_district_par = :uid
                 WHERE id = :id AND statut = 'en_attente_district'"
            );
            $update->execute([':uid' => (int) $user['id'], ':id' => $demandeId]);
            if ($update->rowCount() !== 1) {
                $pdo->rollBack();
                sendError('Cette demande n’est plus en attente de validation District.', 409);
            }

            logHistory(
                $pdo, (int) $user['id'], $actorName, 'Responsable District',
                'Validation demande', $ref,
                'Demande validée et transmise au Département Technique.',
                $demandeId, null, $prevStatus, 'validee_district', true
            );
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    } elseif ($action === 'refuse_district') {
        requireRoles($user, ['district', 'admin']);
        if ($prevStatus !== 'en_attente_district') {
            sendError('Cette demande n’est plus en attente de décision District.', 409);
        }
        $reason = trim((string) ($body['reason'] ?? ''));
        if ($reason === '') {
            sendError('Le motif du refus est obligatoire.', 422);
        }
        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare(
                "UPDATE demandes_intervention
                 SET statut = 'refusee_district', motif_refus = :reason, validee_district_par = :uid
                 WHERE id = :id AND statut = 'en_attente_district'"
            );
            $update->execute([
                ':reason' => $reason,
                ':uid' => (int) $user['id'],
                ':id' => $demandeId,
            ]);
            if ($update->rowCount() !== 1) {
                $pdo->rollBack();
                sendError('Cette demande n’est plus en attente de décision District.', 409);
            }

            logHistory(
                $pdo, (int) $user['id'], $actorName, 'Responsable District',
                'Refus motivé', $ref, $reason,
                $demandeId, null, $prevStatus, 'refusee_district', true
            );
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    } elseif ($action === 'transmit_tech') {
        requireRoles($user, ['departement_tech', 'admin']);
        if ($prevStatus !== 'validee_district') {
            sendError('Seule une demande validée par le District peut être transmise.', 409);
        }
        $serviceName = trim((string) ($body['service'] ?? ''));
        $svcStmt = $pdo->prepare('SELECT id, nom FROM services_maintenance WHERE nom = :nom LIMIT 1');
        $svcStmt->execute([':nom' => $serviceName]);
        $svc = $svcStmt->fetch();
        if (!$svc) {
            sendError('Service de maintenance introuvable.', 422);
        }
        $svcId = (int) $svc['id'];

        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare(
                "UPDATE demandes_intervention
                 SET statut = 'transmise_maintenance', service_maintenance_id = :svc_id, orientee_tech_par = :uid
                 WHERE id = :id AND statut = 'validee_district'"
            );
            $update->execute([
                ':svc_id' => $svcId,
                ':uid' => (int) $user['id'],
                ':id' => $demandeId,
            ]);
            if ($update->rowCount() !== 1) {
                $pdo->rollBack();
                sendError('Cette demande n’est plus en attente d’orientation technique.', 409);
            }

            logHistory(
                $pdo, (int) $user['id'], $actorName, 'Département Technique',
                'Transmission maintenance', $ref,
                'Orientée vers ' . (string) $svc['nom'] . '.',
                $demandeId, null, $prevStatus, 'transmise_maintenance', true
            );
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    } elseif ($action === 'reject_tech') {
        requireRoles($user, ['departement_tech', 'admin']);
        if ($prevStatus !== 'validee_district') {
            sendError('Seule une demande validée par le District peut être rejetée.', 409);
        }
        $reason = trim((string) ($body['reason'] ?? ''));
        if ($reason === '') {
            sendError('Le motif du rejet est obligatoire.', 422);
        }
        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare(
                "UPDATE demandes_intervention
                 SET statut = 'rejetee_tech', motif_refus = :reason, orientee_tech_par = :uid
                 WHERE id = :id AND statut = 'validee_district'"
            );
            $update->execute([
                ':reason' => $reason,
                ':uid' => (int) $user['id'],
                ':id' => $demandeId,
            ]);
            if ($update->rowCount() !== 1) {
                $pdo->rollBack();
                sendError('Cette demande n’est plus en attente de décision technique.', 409);
            }

            logHistory(
                $pdo, (int) $user['id'], $actorName, 'Département Technique',
                'Rejet motivé', $ref, $reason,
                $demandeId, null, $prevStatus, 'rejetee_tech', true
            );
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    } elseif ($action === 'close_centre') {
        requireRoles($user, ['centre', 'admin']);
        if ($prevStatus !== 'fin_a_valider') {
            sendError('Seule une intervention terminée peut être clôturée par le Centre.', 409);
        }
        $reportCheck = $pdo->prepare(
            'SELECT 1
             FROM rapports_intervention rp
             INNER JOIN interventions i ON i.id = rp.intervention_id
             WHERE i.demande_id = :demande_id
             LIMIT 1'
        );
        $reportCheck->execute([':demande_id' => $demandeId]);
        if (!$reportCheck->fetchColumn()) {
            sendError('La clôture est impossible sans rapport d’intervention enregistré.', 409);
        }

        $pdo->beginTransaction();
        try {
            $update = $pdo->prepare(
                "UPDATE demandes_intervention
                 SET statut = 'cloturee', cloturee_centre_par = :uid
                 WHERE id = :id AND statut = 'fin_a_valider'"
            );
            $update->execute([':uid' => (int) $user['id'], ':id' => $demandeId]);
            if ($update->rowCount() !== 1) {
                $pdo->rollBack();
                sendError('Cette intervention n’est plus en attente de clôture.', 409);
            }

            $pdo->prepare("UPDATE interventions SET statut = 'cloturee' WHERE demande_id = :id")
                ->execute([':id' => $demandeId]);

            if (!empty($demande['bien_id'])) {
                $pdo->prepare("UPDATE biens SET statut = 'Opérationnel', derniere_intervention = :dt WHERE id = :id")
                    ->execute([':dt' => date('d/m/Y'), ':id' => (int) $demande['bien_id']]);
            }

            logHistory(
                $pdo, (int) $user['id'], $actorName, 'Responsable Centre',
                'Clôture intervention', $ref,
                "Fin d'intervention validée et demande {$ref} clôturée.",
                $demandeId, null, $prevStatus, 'cloturee', true
            );
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    } else {
        sendError('Action inconnue.', 422);
    }

    $rows = fetchDemandeRows($pdo, 'WHERE d.id = :id', [':id' => $demandeId]);
    sendJson([
        'success' => true,
        'request' => buildDemandePayload($pdo, $rows[0]),
    ]);
}

if ($method === 'DELETE') {
    requireRoles($user, ['admin']);
    $ref = trim((string) ($_GET['id'] ?? ''));
    if ($ref === '') {
        sendError('Référence requise.', 422);
    }
    $find = $pdo->prepare('SELECT panne_id FROM demandes_intervention WHERE reference = :ref LIMIT 1');
    $find->execute([':ref' => $ref]);
    $panneId = $find->fetchColumn();
    if (!$panneId) {
        sendError('Demande introuvable.', 404);
    }
    // Supprimer la panne cascade proprement la demande 1:1
    $pdo->prepare('DELETE FROM pannes WHERE id = :pid')->execute([':pid' => (int) $panneId]);
    sendJson(['success' => true]);
}
