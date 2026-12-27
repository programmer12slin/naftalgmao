<?php
declare(strict_types=1);

require_once __DIR__ . '/../../config/helpers.php';

$pdo = bootstrapApi();
$user = requireAuth($pdo);
$method = requireMethod(['GET', 'POST', 'PUT']);

if ($method === 'GET') {
    requireRoles($user, ['maintenance', 'intervenant', 'admin']);
    [$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
    $stmt = $pdo->prepare(
        'SELECT i.*, d.reference AS demande_ref, s.code AS station_code, s.nom AS station_nom,
                b.nom AS bien_nom, rp.code_rapport
         FROM interventions i
         INNER JOIN demandes_intervention d ON d.id = i.demande_id
         INNER JOIN pannes p ON p.id = d.panne_id
         INNER JOIN stations s ON s.id = p.station_id
         LEFT JOIN biens b ON b.id = p.bien_id
         LEFT JOIN rapports_intervention rp ON rp.intervention_id = i.id
         WHERE ' . $visibilitySql . '
         ORDER BY i.id DESC'
    );
    $stmt->execute($visibilityParams);
    $rows = $stmt->fetchAll();

    sendJson([
        'success' => true,
        'interventions' => $rows,
    ]);
}

if ($method === 'POST') {
    // Planification et affectation par le Service Maintenance
    requireRoles($user, ['maintenance', 'admin']);
    $body = readJsonBody();
    $demandeRef = trim((string) ($body['requestId'] ?? ''));
    $diagnosis = trim((string) ($body['diagnosis'] ?? ''));
    $parts = trim((string) ($body['parts'] ?? ''));
    if (array_key_exists('technicianIds', $body)) {
        if (!is_array($body['technicianIds'])) {
            sendError('La liste des intervenants est invalide.', 422);
        }
        $rawTechnicianIds = $body['technicianIds'];
    } else {
        $rawTechnicianIds = [$body['technicianId'] ?? 0];
    }

    $technicianIds = [];
    foreach ($rawTechnicianIds as $rawTechnicianId) {
        if (
            !is_int($rawTechnicianId) &&
            (!is_string($rawTechnicianId) || !ctype_digit($rawTechnicianId))
        ) {
            sendError('Un ou plusieurs identifiants d’intervenants sont invalides.', 422);
        }
        $technicianId = filter_var($rawTechnicianId, FILTER_VALIDATE_INT);
        if ($technicianId === false || $technicianId <= 0) {
            sendError('Un ou plusieurs identifiants d’intervenants sont invalides.', 422);
        }
        $technicianIds[] = (int) $technicianId;
    }
    $technicianIds = array_values(array_unique($technicianIds));

    if ($demandeRef === '' || count($technicianIds) === 0) {
        sendError('Demande et au moins un intervenant technique requis.', 422);
    }

    $dStmt = $pdo->prepare(
        'SELECT d.id, d.reference, d.urgence, d.statut, d.service_maintenance_id,
                p.station_id, p.bien_id, p.arret_securite,
                b.nom AS bien_nom, tp.nom AS type_panne_nom
         FROM demandes_intervention d
         INNER JOIN pannes p ON p.id = d.panne_id
         INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
         LEFT JOIN biens b ON b.id = p.bien_id
         WHERE d.reference = :ref LIMIT 1'
    );
    $dStmt->execute([':ref' => $demandeRef]);
    $demande = $dStmt->fetch();
    if (!$demande) {
        sendError('Demande introuvable.', 404);
    }
    if (!in_array((string) $demande['statut'], [
        'transmise_maintenance',
        'en_cours_maintenance',
    ], true)) {
        sendError('Cette demande n’est pas accessible à la planification Maintenance.', 403);
    }

    $maintenanceServiceId = (int) ($user['service_maintenance_id'] ?? 0);
    if (
        (string) ($user['role_code'] ?? '') === 'maintenance' &&
        $maintenanceServiceId > 0 &&
        $maintenanceServiceId !== (int) $demande['service_maintenance_id']
    ) {
        sendError('Cette demande est transmise à un autre service de maintenance.', 403);
    }

    $placeholders = implode(',', array_fill(0, count($technicianIds), '?'));
    $techStmt = $pdo->prepare(
        "SELECT u.id, u.nom_complet, u.specialite, u.service_maintenance_id
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id IN ({$placeholders})
           AND r.code = 'intervenant'
           AND u.is_active = 1"
    );
    $techStmt->execute($technicianIds);
    $technicians = $techStmt->fetchAll();
    if (count($technicians) !== count($technicianIds)) {
        sendError('Un ou plusieurs intervenants actifs sont introuvables.', 404);
    }

    foreach ($technicians as $technician) {
        if (
            $demande['service_maintenance_id'] !== null &&
            $technician['service_maintenance_id'] !== null &&
            (int) $technician['service_maintenance_id'] !==
                (int) $demande['service_maintenance_id']
        ) {
            sendError(
                'Un intervenant ne peut être affecté qu’à son service de maintenance.',
                403
            );
        }
    }
    $technicianNames = array_map(
        static fn(array $technician): string =>
            toShortName((string) $technician['nom_complet']),
        $technicians
    );

    $pdo->beginTransaction();
    try {
        $expectedStatus = (string) $demande['statut'];
        $existingInt = $pdo->prepare('SELECT id, reference FROM interventions WHERE demande_id = :did LIMIT 1');
        $existingInt->execute([':did' => (int) $demande['id']]);
        $intRow = $existingInt->fetch();

        if ($intRow) {
            $intId = (int) $intRow['id'];
            $intRef = (string) $intRow['reference'];
            $pdo->prepare("UPDATE interventions SET statut = 'en_cours' WHERE id = :id")
                ->execute([':id' => $intId]);
        } else {
            $intRef = generateNextReference($pdo, 'interventions', 'INT');
            $ins = $pdo->prepare(
                'INSERT INTO interventions (reference, demande_id, service_maintenance_id, statut, avancement_label, date_debut, planifiee_par)
                 VALUES (:ref, :did, :svc_id, :statut, :progress, :start_date, :uid)'
            );
            $ins->execute([
                ':ref' => $intRef,
                ':did' => (int) $demande['id'],
                ':svc_id' => $demande['service_maintenance_id'],
                ':statut' => 'en_cours',
                ':progress' => 'Démarrée (25%)',
                ':start_date' => date('d/m/Y H:i'),
                ':uid' => (int) $user['id'],
            ]);
            $intId = (int) $pdo->lastInsertId();
        }

        // Mettre à jour la relation N:N intervention_intervenant
        $pdo->prepare('DELETE FROM intervention_intervenant WHERE intervention_id = :iid')
            ->execute([':iid' => $intId]);
        $assignment = $pdo->prepare(
            'INSERT INTO intervention_intervenant (intervention_id, intervenant_id)
             VALUES (:iid, :uid)'
        );
        foreach ($technicianIds as $technicianId) {
            $assignment->execute([':iid' => $intId, ':uid' => $technicianId]);
        }

        $statusUpdate = $pdo->prepare(
            "UPDATE demandes_intervention
             SET statut = 'en_cours_maintenance',
                 diagnostic_preliminaire = :diag,
                 pieces_prevues = :parts
             WHERE id = :id AND statut = :expected_status
               AND statut IN ('transmise_maintenance', 'en_cours_maintenance')"
        );
        $statusUpdate->execute([
            ':diag' => $diagnosis,
            ':parts' => $parts,
            ':id' => (int) $demande['id'],
            ':expected_status' => $expectedStatus,
        ]);
        if ($statusUpdate->rowCount() === 0) {
            $currentStatusStmt = $pdo->prepare(
                'SELECT statut FROM demandes_intervention WHERE id = :id'
            );
            $currentStatusStmt->execute([':id' => (int) $demande['id']]);
            if ($currentStatusStmt->fetchColumn() !== $expectedStatus) {
                $pdo->rollBack();
                sendError('Le statut de cette demande a changé. Rechargez la liste avant de planifier.', 409);
            }
        }

        if (!empty($demande['bien_id'])) {
            $pdo->prepare("UPDATE biens SET statut = 'En maintenance' WHERE id = :id")
                ->execute([':id' => (int) $demande['bien_id']]);
        }

        // Création automatique d'un permis de travail HSE si risque critique / GPL / cuve / arrêt sécurité
        $equipLower = mb_strtolower((string) ($demande['bien_nom'] ?? ''), 'UTF-8');
        $needsPermit = (
            (string) $demande['urgence'] === 'Critique' ||
            (int) $demande['arret_securite'] === 1 ||
            str_contains($equipLower, 'gpl') ||
            str_contains($equipLower, 'cuve')
        );
        if ($needsPermit) {
            $pCheck = $pdo->prepare('SELECT id FROM permis_travail WHERE demande_id = :did LIMIT 1');
            $pCheck->execute([':did' => (int) $demande['id']]);
            if (!$pCheck->fetch()) {
                $ptRef = generateNextReference($pdo, 'permis_travail', 'PT');
                $checklist = json_encode([
                    ['id' => 'c1', 'label' => 'Habilitation technique & consignation vérifiée', 'checked' => true],
                    ['id' => 'c2', 'label' => 'Périmètre balisé et sécurisé', 'checked' => true],
                    ['id' => 'c3', 'label' => 'Mesure de sécurité préalable validée', 'checked' => false],
                ], JSON_UNESCAPED_UNICODE);
                $pdo->prepare(
                    'INSERT INTO permis_travail (
                        reference, demande_id, intervention_id, station_id, equipement,
                        risque_label, risque_resume, equipe_label, statut, docs_joints, docs_total,
                        checklist_json, observations
                    ) VALUES (
                        :ref, :did, :iid, :sid, :equip,
                        :risk_label, :risk_resume, :team, :statut, 2, 3,
                        :checklist, :obs
                    )'
                )->execute([
                    ':ref' => $ptRef,
                    ':did' => (int) $demande['id'],
                    ':iid' => $intId,
                    ':sid' => (int) $demande['station_id'],
                    ':equip' => (string) ($demande['bien_nom'] ?? 'Équipement'),
                    ':risk_label' => str_contains($equipLower, 'gpl') ? 'Risque ATEX' : 'Risque critique',
                    ':risk_resume' => (string) $demande['type_panne_nom'] . ' · Consignation & EPI',
                    ':team' => 'Équipe Maintenance (' . implode(', ', $technicianNames) . ')',
                    ':statut' => 'a_verifier',
                    ':checklist' => $checklist,
                    ':obs' => "Permis généré suite à la planification de {$intRef}.",
                ]);
            }
        }

        logHistory(
            $pdo, (int) $user['id'], toShortName((string) $user['nom_complet']),
            'Service Maintenance', 'Planification & affectation', $intRef,
            "{$demandeRef} affectée à " . implode(', ', $technicianNames) . ". Pièces : {$parts}.",
            (int) $demande['id'], $intId, (string) $demande['statut'],
            'en_cours_maintenance', true
        );

        $pdo->commit();

        $rows = fetchDemandeRows($pdo, 'WHERE d.id = :id', [':id' => (int) $demande['id']]);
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
    // Mise à jour d'avancement par l'intervenant technique
    requireRoles($user, ['intervenant', 'maintenance', 'admin']);
    $body = readJsonBody();
    $demandeRef = trim((string) ($body['requestId'] ?? ''));
    $progress = trim((string) ($body['progressLabel'] ?? 'En cours (75%)'));
    $startDate = trim((string) ($body['startDate'] ?? ''));
    $endDate = trim((string) ($body['endDate'] ?? ''));
    $workDone = trim((string) ($body['workDone'] ?? ''));

    $dStmt = $pdo->prepare('SELECT id, statut FROM demandes_intervention WHERE reference = :ref LIMIT 1');
    $dStmt->execute([':ref' => $demandeRef]);
    $demandeId = (int) $dStmt->fetchColumn();
    if ($demandeId <= 0) {
        sendError('Demande introuvable.', 404);
    }
    [$visibilitySql, $visibilityParams] = getDemandeVisibility($pdo, $user);
    $access = $pdo->prepare(
        'SELECT d.id
         FROM demandes_intervention d
         INNER JOIN pannes p ON p.id = d.panne_id
         INNER JOIN stations s ON s.id = p.station_id
         WHERE d.id = :demande_id AND ' . $visibilitySql . '
         LIMIT 1'
    );
    $access->execute(array_merge(
        [':demande_id' => $demandeId],
        $visibilityParams
    ));
    if (!$access->fetchColumn()) {
        sendError('Cette intervention ne vous est pas affectée ou n’est pas accessible.', 403);
    }
    if ((string) $demande['statut'] !== 'en_cours_maintenance') {
        sendError('L’avancement ne peut être modifié que pendant le traitement Maintenance.', 409);
    }

    $iStmt = $pdo->prepare('SELECT id, reference FROM interventions WHERE demande_id = :did LIMIT 1');
    $iStmt->execute([':did' => $demandeId]);
    $intRow = $iStmt->fetch();
    if (!$intRow) {
        sendError('Aucune intervention planifiée pour cette demande.', 404);
    }

    $pdo->beginTransaction();
    try {
        $lockedStatusStmt = $pdo->prepare(
            'SELECT statut FROM demandes_intervention WHERE id = :id FOR UPDATE'
        );
        $lockedStatusStmt->execute([':id' => $demandeId]);
        if ($lockedStatusStmt->fetchColumn() !== 'en_cours_maintenance') {
            $pdo->rollBack();
            sendError('L’avancement ne peut être modifié que pendant le traitement Maintenance.', 409);
        }

        $pdo->prepare(
            'UPDATE interventions
             SET avancement_label = :prog, date_debut = :start_date, date_fin = :end_date, travaux_effectues = :work
             WHERE id = :id'
        )->execute([
            ':prog' => $progress,
            ':start_date' => $startDate,
            ':end_date' => $endDate,
            ':work' => $workDone,
            ':id' => (int) $intRow['id'],
        ]);

        logHistory(
            $pdo, (int) $user['id'], toShortName((string) $user['nom_complet']),
            (string) $user['role_libelle'], 'Mise à jour avancement', $demandeRef,
            "Avancement : {$progress}.",
            $demandeId, (int) $intRow['id'], null, null, true
        );
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    $rows = fetchDemandeRows($pdo, 'WHERE d.id = :id', [':id' => $demandeId]);
    sendJson([
        'success' => true,
        'request' => buildDemandePayload($pdo, $rows[0]),
    ]);
}
