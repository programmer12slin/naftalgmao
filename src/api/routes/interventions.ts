import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import {
  buildDemandePayload,
  fetchDemandeRows,
  generateNextReference,
  getDemandeVisibility,
  logHistory,
  requireAuth,
  requireRoles,
  toShortName,
  type GmaoUserRow,
} from '../helpers';

function nowFr(): string {
  const now = new Date();
  return `${String(now.getUTCDate()).padStart(2, '0')}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${now.getUTCFullYear()} ${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
}

export async function handleInterventions(
  req: ApiRequest,
  user: GmaoUserRow,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  // ======================================================
  // GET : Liste des interventions
  // ======================================================

  if (method === 'GET') {
    requireRoles(user, ['maintenance', 'intervenant', 'admin']);

    const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);
    const rows = await q<Record<string, unknown>>(
      pool,
      `SELECT i.*, d.reference AS demande_ref, s.code AS station_code, s.nom AS station_nom,
              b.nom AS bien_nom, rp.code_rapport
       FROM interventions i
       INNER JOIN demandes_intervention d ON d.id = i.demande_id
       INNER JOIN pannes p ON p.id = d.panne_id
       INNER JOIN stations s ON s.id = p.station_id
       LEFT JOIN biens b ON b.id = p.bien_id
       LEFT JOIN rapports_intervention rp ON rp.intervention_id = i.id
       WHERE ${visibilitySql}
       ORDER BY i.id DESC`,
      visibilityParams
    );

    return { success: true, interventions: rows };
  }

  // ======================================================
  // POST : Planification et affectation
  // ======================================================

  if (method === 'POST') {
    requireRoles(user, ['maintenance', 'admin']);

    const demandeRef = String(body.requestId ?? '').trim();
    const diagnosis = String(body.diagnosis ?? '').trim();
    const parts = String(body.parts ?? '').trim();

    let rawTechnicianIds: unknown[];
    if ('technicianIds' in body) {
      if (!Array.isArray(body.technicianIds)) {
        throw new ApiError('La liste des intervenants est invalide.', 422);
      }
      rawTechnicianIds = body.technicianIds as unknown[];
    } else {
      rawTechnicianIds = [body.technicianId ?? 0];
    }

    const technicianIds: number[] = [];
    for (const raw of rawTechnicianIds) {
      const value = typeof raw === 'string' ? Number(raw) : Number(raw);
      if (!Number.isInteger(value) || value <= 0) {
        throw new ApiError('Un ou plusieurs identifiants d’intervenants sont invalides.', 422);
      }
      technicianIds.push(value);
    }
    const uniqueTechnicianIds = [...new Set(technicianIds)];

    if (demandeRef === '' || uniqueTechnicianIds.length === 0) {
      throw new ApiError('Demande et au moins un intervenant technique requis.', 422);
    }

    interface DemandeRow {
      id: number;
      reference: string;
      urgence: string;
      statut: string;
      service_maintenance_id: number | null;
      station_id: number;
      bien_id: number | null;
      arret_securite: number;
      bien_nom: string | null;
      type_panne_nom: string;
    }

    const dRows = await q<DemandeRow>(
      pool,
      `SELECT d.id, d.reference, d.urgence, d.statut, d.service_maintenance_id,
              p.station_id, p.bien_id, p.arret_securite,
              b.nom AS bien_nom, tp.nom AS type_panne_nom
       FROM demandes_intervention d
       INNER JOIN pannes p ON p.id = d.panne_id
       INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
       LEFT JOIN biens b ON b.id = p.bien_id
       WHERE d.reference = :ref LIMIT 1`,
      { ref: demandeRef }
    );

    const demande = dRows[0];
    if (!demande) {
      throw new ApiError('Demande introuvable.', 404);
    }
    if (!['transmise_maintenance', 'en_cours_maintenance'].includes(demande.statut)) {
      throw new ApiError('Cette demande n’est pas accessible à la planification Maintenance.', 403);
    }

    const maintenanceServiceId = Number(user.service_maintenance_id ?? 0);
    if (
      user.role_code === 'maintenance' &&
      maintenanceServiceId > 0 &&
      maintenanceServiceId !== Number(demande.service_maintenance_id)
    ) {
      throw new ApiError('Cette demande est transmise à un autre service de maintenance.', 403);
    }

    const placeholders = uniqueTechnicianIds
      .map((_, index) => `:tech_${index}`)
      .join(', ');
    const techParams: Record<string, unknown> = {};
    uniqueTechnicianIds.forEach((id, index) => {
      techParams[`tech_${index}`] = id;
    });

    const technicians = await q<{
      id: number;
      nom_complet: string;
      specialite: string | null;
      service_maintenance_id: number | null;
    }>(
      pool,
      `SELECT u.id, u.nom_complet, u.specialite, u.service_maintenance_id
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id IN (${placeholders})
         AND r.code = 'intervenant'
         AND u.is_active = 1`,
      techParams
    );

    if (technicians.length !== uniqueTechnicianIds.length) {
      throw new ApiError('Un ou plusieurs intervenants actifs sont introuvables.', 404);
    }

    for (const technician of technicians) {
      if (
        demande.service_maintenance_id !== null &&
        technician.service_maintenance_id !== null &&
        Number(technician.service_maintenance_id) !== Number(demande.service_maintenance_id)
      ) {
        throw new ApiError(
          'Un intervenant ne peut être affecté qu’à son service de maintenance.',
          403
        );
      }
    }

    const technicianNames = technicians.map((t) => toShortName(t.nom_complet));

    const conn = await pool.getConnection();
    let demandeRowsAfter: Awaited<ReturnType<typeof fetchDemandeRows>>;
    try {
      await conn.beginTransaction();

      const expectedStatus = demande.statut;
      const existingRows = await q<{ id: number; reference: string }>(
        conn,
        'SELECT id, reference FROM interventions WHERE demande_id = :did LIMIT 1',
        { did: demande.id }
      );
      const existing = existingRows[0];

      let intId: number;
      let intRef: string;

      if (existing) {
        intId = Number(existing.id);
        intRef = String(existing.reference);
        await exec(conn, "UPDATE interventions SET statut = 'en_cours' WHERE id = :id", {
          id: intId,
        });
      } else {
        intRef = generateNextReference('interventions', 'INT');
        const ins = await exec(
          conn,
          `INSERT INTO interventions (reference, demande_id, service_maintenance_id, statut, avancement_label, date_debut, planifiee_par)
           VALUES (:ref, :did, :svc_id, :statut, :progress, :start_date, :uid)`,
          {
            ref: intRef,
            did: demande.id,
            svc_id: demande.service_maintenance_id,
            statut: 'en_cours',
            progress: 'Démarrée (25%)',
            start_date: nowFr(),
            uid: user.id,
          }
        );
        intId = ins.insertId;
      }

      // Mettre à jour la relation N:N intervention_intervenant
      await exec(conn, 'DELETE FROM intervention_intervenant WHERE intervention_id = :iid', {
        iid: intId,
      });
      for (const technicianId of uniqueTechnicianIds) {
        await exec(
          conn,
          'INSERT INTO intervention_intervenant (intervention_id, intervenant_id) VALUES (:iid, :uid)',
          { iid: intId, uid: technicianId }
        );
      }

      const statusUpdate = await exec(
        conn,
        `UPDATE demandes_intervention
         SET statut = 'en_cours_maintenance',
             diagnostic_preliminaire = :diag,
             pieces_prevues = :parts
         WHERE id = :id AND statut = :expected_status
           AND statut IN ('transmise_maintenance', 'en_cours_maintenance')`,
        {
          diag: diagnosis,
          parts,
          id: demande.id,
          expected_status: expectedStatus,
        }
      );

      if (statusUpdate.affectedRows === 0) {
        const currentRows = await q<{ statut: string }>(
          conn,
          'SELECT statut FROM demandes_intervention WHERE id = :id',
          { id: demande.id }
        );
        if (currentRows[0]?.statut !== expectedStatus) {
          await conn.rollback();
          throw new ApiError(
            'Le statut de cette demande a changé. Rechargez la liste avant de planifier.',
            409
          );
        }
      }

      if (demande.bien_id) {
        await exec(conn, "UPDATE biens SET statut = 'En maintenance' WHERE id = :id", {
          id: demande.bien_id,
        });
      }

      // Création automatique d'un permis de travail HSE si risque critique / GPL / cuve / arrêt sécurité
      const equipLower = (demande.bien_nom ?? '').toLowerCase();
      const needsPermit =
        demande.urgence === 'Critique' ||
        Number(demande.arret_securite) === 1 ||
        equipLower.includes('gpl') ||
        equipLower.includes('cuve');

      if (needsPermit) {
        const pCheck = await q<{ id: number }>(
          conn,
          'SELECT id FROM permis_travail WHERE demande_id = :did LIMIT 1',
          { did: demande.id }
        );
        if (!pCheck[0]) {
          const ptRef = generateNextReference('permis_travail', 'PT');
          const checklist = JSON.stringify([
            { id: 'c1', label: 'Habilitation technique & consignation vérifiée', checked: true },
            { id: 'c2', label: 'Périmètre balisé et sécurisé', checked: true },
            { id: 'c3', label: 'Mesure de sécurité préalable validée', checked: false },
          ]);
          await exec(
            conn,
            `INSERT INTO permis_travail (
                reference, demande_id, intervention_id, station_id, equipement,
                risque_label, risque_resume, equipe_label, statut, docs_joints, docs_total,
                checklist_json, observations
            ) VALUES (
                :ref, :did, :iid, :sid, :equip,
                :risk_label, :risk_resume, :team, :statut, 2, 3,
                :checklist, :obs
            )`,
            {
              ref: ptRef,
              did: demande.id,
              iid: intId,
              sid: demande.station_id,
              equip: demande.bien_nom ?? 'Équipement',
              risk_label: equipLower.includes('gpl') ? 'Risque ATEX' : 'Risque critique',
              risk_resume: `${demande.type_panne_nom} · Consignation & EPI`,
              team: `Équipe Maintenance (${technicianNames.join(', ')})`,
              statut: 'a_verifier',
              checklist,
              obs: `Permis généré suite à la planification de ${intRef}.`,
            }
          );
        }
      }

      await logHistory(
        conn,
        user.id,
        toShortName(user.nom_complet),
        'Service Maintenance',
        'Planification & affectation',
        intRef,
        `${demandeRef} affectée à ${technicianNames.join(', ')}. Pièces : ${parts}.`,
        demande.id,
        intId,
        demande.statut,
        'en_cours_maintenance',
        true
      );

      await conn.commit();
    } catch (error) {
      try {
        await conn.rollback();
      } catch {
        // transaction already closed
      }
      throw error;
    } finally {
      conn.release();
    }

    demandeRowsAfter = await fetchDemandeRows(pool, 'WHERE d.id = :id', { id: demande.id });
    return { success: true, request: buildDemandePayload(demandeRowsAfter[0]) };
  }

  // ======================================================
  // PUT : Mise à jour d'avancement
  // ======================================================

  if (method === 'PUT') {
    requireRoles(user, ['intervenant', 'maintenance', 'admin']);

    const demandeRef = String(body.requestId ?? '').trim();
    const progress = String(body.progressLabel ?? 'En cours (75%)').trim();
    const startDate = String(body.startDate ?? '').trim();
    const endDate = String(body.endDate ?? '').trim();
    const workDone = String(body.workDone ?? '').trim();

    const dRows = await q<{ id: number; statut: string }>(
      pool,
      'SELECT id, statut FROM demandes_intervention WHERE reference = :ref LIMIT 1',
      { ref: demandeRef }
    );
    const demande = dRows[0];
    const demandeId = demande ? Number(demande.id) : 0;
    if (demandeId <= 0) {
      throw new ApiError('Demande introuvable.', 404);
    }

    const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);
    const accessRows = await q<{ id: number }>(
      pool,
      `SELECT d.id
       FROM demandes_intervention d
       INNER JOIN pannes p ON p.id = d.panne_id
       INNER JOIN stations s ON s.id = p.station_id
       WHERE d.id = :demande_id AND ${visibilitySql}
       LIMIT 1`,
      { demande_id: demandeId, ...visibilityParams }
    );
    if (!accessRows[0]) {
      throw new ApiError(
        'Cette intervention ne vous est pas affectée ou n’est pas accessible.',
        403
      );
    }
    if (demande.statut !== 'en_cours_maintenance') {
      throw new ApiError(
        'L’avancement ne peut être modifié que pendant le traitement Maintenance.',
        409
      );
    }

    const iRows = await q<{ id: number; reference: string }>(
      pool,
      'SELECT id, reference FROM interventions WHERE demande_id = :did LIMIT 1',
      { did: demandeId }
    );
    const intRow = iRows[0];
    if (!intRow) {
      throw new ApiError('Aucune intervention planifiée pour cette demande.', 404);
    }

    const conn = await pool.getConnection();
    let demandeRowsAfter: Awaited<ReturnType<typeof fetchDemandeRows>>;
    try {
      await conn.beginTransaction();

      const lockedRows = await q<{ statut: string }>(
        conn,
        'SELECT statut FROM demandes_intervention WHERE id = :id FOR UPDATE',
        { id: demandeId }
      );
      if (lockedRows[0]?.statut !== 'en_cours_maintenance') {
        await conn.rollback();
        throw new ApiError(
          'L’avancement ne peut être modifié que pendant le traitement Maintenance.',
          409
        );
      }

      await exec(
        conn,
        `UPDATE interventions
         SET avancement_label = :prog, date_debut = :start_date, date_fin = :end_date, travaux_effectues = :work
         WHERE id = :id`,
        {
          prog: progress,
          start_date: startDate,
          end_date: endDate,
          work: workDone,
          id: intRow.id,
        }
      );

      await logHistory(
        conn,
        user.id,
        toShortName(user.nom_complet),
        user.role_libelle,
        'Mise à jour avancement',
        demandeRef,
        `Avancement : ${progress}.`,
        demandeId,
        intRow.id,
        null,
        null,
        true
      );

      await conn.commit();
    } catch (error) {
      try {
        await conn.rollback();
      } catch {
        // transaction already closed
      }
      throw error;
    } finally {
      conn.release();
    }

    demandeRowsAfter = await fetchDemandeRows(pool, 'WHERE d.id = :id', { id: demandeId });
    return { success: true, request: buildDemandePayload(demandeRowsAfter[0]) };
  }

  throw new ApiError('Méthode HTTP non autorisée.', 405);
}
