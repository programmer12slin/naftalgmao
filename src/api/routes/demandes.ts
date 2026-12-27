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

export async function handleDemandes(
  req: ApiRequest,
  user: GmaoUserRow,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  // ======================================================
  // GET : Liste des demandes
  // ======================================================

  if (method === 'GET') {
    const stationCode = String(req.query.station_code ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    const [visibilitySql, params] = await getDemandeVisibility(pool, user);
    const clauses = [visibilitySql];
    if (stationCode !== '') {
      clauses.push('s.code = :station_code');
      params.station_code = stationCode;
    }
    if (status !== '') {
      clauses.push('d.statut = :statut');
      params.statut = status;
    }

    const whereSql = 'WHERE ' + clauses.join(' AND ');
    const rows = await fetchDemandeRows(pool, whereSql, params);

    return { success: true, requests: rows.map(buildDemandePayload) };
  }

  // ======================================================
  // POST : Déclarer une panne
  // ======================================================

  if (method === 'POST') {
    requireRoles(user, ['demandeur', 'admin']);

    const stationCode = String(body.stationCode ?? '').trim();
    const stationIdInput = 'stationId' in body ? Number(body.stationId) : null;
    const failureTypeName = String(body.failureType ?? '').trim();
    const failureTypeIdInput = Number(body.failureTypeId ?? 0);
    let panneAutre = String(body.panneAutre ?? '').trim();
    const urgency = String(body.urgency ?? 'Normale');
    const description = String(body.description ?? '').trim();
    const safetyShutdown = body.safetyShutdown === true;

    if (description === '') {
      throw new ApiError('La description de la panne est obligatoire.', 422);
    }
    if (!['Critique', 'Haute', 'Normale'].includes(urgency)) {
      throw new ApiError("Niveau d'urgence invalide.", 422);
    }

    let station: { id: number; code: string; nom: string; district: string };

    if (user.role_code === 'demandeur') {
      const assignedStationId = Number(user.station_id ?? 0);
      const assignedStationCode = String(user.station_code ?? '');

      if (assignedStationId <= 0 || assignedStationCode === '') {
        throw new ApiError(
          'Aucune station n’est affectée à votre compte. Contactez l’Administrateur.',
          403
        );
      }

      if (
        (stationCode !== '' && stationCode !== assignedStationCode) ||
        (stationIdInput !== null && stationIdInput !== assignedStationId)
      ) {
        throw new ApiError(
          'Vous ne pouvez déclarer une panne que pour la station affectée à votre compte.',
          403
        );
      }

      const rows = await q<{ id: number; code: string; nom: string; district: string }>(
        pool,
        'SELECT id, code, nom, district FROM stations WHERE id = :id LIMIT 1',
        { id: assignedStationId }
      );
      if (!rows[0]) {
        throw new ApiError('Station introuvable.', 404);
      }
      station = rows[0];
    } else {
      if (stationCode === '') {
        throw new ApiError('Veuillez sélectionner une station.', 422);
      }

      const rows = await q<{ id: number; code: string; nom: string; district: string }>(
        pool,
        'SELECT id, code, nom, district FROM stations WHERE code = :code LIMIT 1',
        { code: stationCode }
      );
      if (!rows[0]) {
        throw new ApiError('Station introuvable.', 404);
      }
      station = rows[0];
    }

    // Résoudre le type de panne (par ID ou par nom)
    let typeRow: { id: number; nom: string; is_autre: number } | undefined;

    if (failureTypeIdInput > 0) {
      const rows = await q<{ id: number; nom: string; is_autre: number }>(
        pool,
        'SELECT id, nom, is_autre FROM types_pannes WHERE id = :id LIMIT 1',
        { id: failureTypeIdInput }
      );
      typeRow = rows[0];
    } else if (failureTypeName !== '') {
      const rows = await q<{ id: number; nom: string; is_autre: number }>(
        pool,
        'SELECT id, nom, is_autre FROM types_pannes WHERE nom = :nom LIMIT 1',
        { nom: failureTypeName }
      );
      typeRow = rows[0];
    }

    if (!typeRow) {
      // Fallback propre sur « Autre » si le libellé n'existe pas dans types_pannes
      const rows = await q<{ id: number; nom: string; is_autre: number }>(
        pool,
        'SELECT id, nom, is_autre FROM types_pannes WHERE is_autre = 1 LIMIT 1'
      );
      typeRow = rows[0];
      if (panneAutre === '' && failureTypeName !== '') {
        panneAutre = failureTypeName;
      }
    }

    if (!typeRow) {
      throw new ApiError('Type de panne introuvable.', 422);
    }
    if (Number(typeRow.is_autre) === 1 && panneAutre === '') {
      throw new ApiError(
        'Veuillez préciser la nature de la panne dans le champ « Autre ».',
        422
      );
    }

    const conn = await pool.getConnection();
    let demandeId: number;
    try {
      await conn.beginTransaction();

      const panneIns = await exec(
        conn,
        `INSERT INTO pannes (station_id, bien_id, type_panne_id, panne_autre, description, arret_securite, declaree_par)
         VALUES (:station_id, NULL, :type_panne_id, :panne_autre, :description, :arret_securite, :declaree_par)`,
        {
          station_id: station.id,
          type_panne_id: typeRow.id,
          panne_autre: Number(typeRow.is_autre) === 1 ? panneAutre : null,
          description,
          arret_securite: safetyShutdown ? 1 : 0,
          declaree_par: user.id,
        }
      );

      const ref = generateNextReference('demandes_intervention', 'DI');
      const demIns = await exec(
        conn,
        `INSERT INTO demandes_intervention (reference, panne_id, demandeur_id, urgence, statut)
         VALUES (:reference, :panne_id, :demandeur_id, :urgence, :statut)`,
        {
          reference: ref,
          panne_id: panneIns.insertId,
          demandeur_id: user.id,
          urgence: urgency,
          statut: 'en_attente_district',
        }
      );
      demandeId = demIns.insertId;

      const typeLabel =
        Number(typeRow.is_autre) === 1 ? `Autre : ${panneAutre}` : String(typeRow.nom);

      await logHistory(
        conn,
        user.id,
        toShortName(user.nom_complet),
        user.role_libelle,
        'Déclaration panne',
        ref,
        `${station.code} · ${typeLabel} (${urgency}).`,
        demandeId,
        null,
        null,
        'en_attente_district',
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

    const rows = await fetchDemandeRows(pool, 'WHERE d.id = :id', { id: demandeId });
    return { success: true, request: buildDemandePayload(rows[0]) };
  }

  // ======================================================
  // PUT : Actions sur une demande
  // ======================================================

  if (method === 'PUT') {
    const ref = String(body.id ?? req.query.id ?? '').trim();
    const action = String(body.action ?? '').trim();

    if (ref === '' || action === '') {
      throw new ApiError('Référence de la demande et action requises.', 422);
    }

    const findRows = await q<{
      id: number;
      reference: string;
      statut: string;
      bien_id: number | null;
      station_id: number;
    }>(
      pool,
      `SELECT d.id, d.reference, d.statut, p.bien_id, p.station_id
       FROM demandes_intervention d
       INNER JOIN pannes p ON p.id = d.panne_id
       WHERE d.reference = :ref LIMIT 1`,
      { ref }
    );

    const demande = findRows[0];
    if (!demande) {
      throw new ApiError('Demande introuvable.', 404);
    }

    const demandeId = Number(demande.id);
    const prevStatus = String(demande.statut);
    const actorName = toShortName(user.nom_complet);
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
      throw new ApiError('Vous n’êtes pas autorisé à consulter cette demande.', 403);
    }

    const runUpdate = async (
      sql: string,
      params: Record<string, unknown>,
      errorMessage: string
    ) => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const result = await exec(conn, sql, params);
        if (result.affectedRows !== 1) {
          await conn.rollback();
          throw new ApiError(errorMessage, 409);
        }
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
    };

    if (action === 'validate_district') {
      requireRoles(user, ['district', 'admin']);
      if (prevStatus !== 'en_attente_district') {
        throw new ApiError('Cette demande n’est plus en attente de validation District.', 409);
      }

      await runUpdate(
        `UPDATE demandes_intervention
         SET statut = 'validee_district', motif_refus = NULL, validee_district_par = :uid
         WHERE id = :id AND statut = 'en_attente_district'`,
        { uid: user.id, id: demandeId },
        'Cette demande n’est plus en attente de validation District.'
      );

      await logHistory(
        pool,
        user.id,
        actorName,
        'Responsable District',
        'Validation demande',
        ref,
        'Demande validée et transmise au Département Technique.',
        demandeId,
        null,
        prevStatus,
        'validee_district',
        true
      );
    } else if (action === 'refuse_district') {
      requireRoles(user, ['district', 'admin']);
      if (prevStatus !== 'en_attente_district') {
        throw new ApiError('Cette demande n’est plus en attente de décision District.', 409);
      }

      const reason = String(body.reason ?? '').trim();
      if (reason === '') {
        throw new ApiError('Le motif du refus est obligatoire.', 422);
      }

      await runUpdate(
        `UPDATE demandes_intervention
         SET statut = 'refusee_district', motif_refus = :reason, validee_district_par = :uid
         WHERE id = :id AND statut = 'en_attente_district'`,
        { reason, uid: user.id, id: demandeId },
        'Cette demande n’est plus en attente de décision District.'
      );

      await logHistory(
        pool,
        user.id,
        actorName,
        'Responsable District',
        'Refus motivé',
        ref,
        reason,
        demandeId,
        null,
        prevStatus,
        'refusee_district',
        true
      );
    } else if (action === 'transmit_tech') {
      requireRoles(user, ['departement_tech', 'admin']);
      if (prevStatus !== 'validee_district') {
        throw new ApiError('Seule une demande validée par le District peut être transmise.', 409);
      }

      const serviceName = String(body.service ?? '').trim();
      const svcRows = await q<{ id: number; nom: string }>(
        pool,
        'SELECT id, nom FROM services_maintenance WHERE nom = :nom LIMIT 1',
        { nom: serviceName }
      );
      const svc = svcRows[0];
      if (!svc) {
        throw new ApiError('Service de maintenance introuvable.', 422);
      }

      await runUpdate(
        `UPDATE demandes_intervention
         SET statut = 'transmise_maintenance', service_maintenance_id = :svc_id, orientee_tech_par = :uid
         WHERE id = :id AND statut = 'validee_district'`,
        { svc_id: svc.id, uid: user.id, id: demandeId },
        'Cette demande n’est plus en attente d’orientation technique.'
      );

      await logHistory(
        pool,
        user.id,
        actorName,
        'Département Technique',
        'Transmission maintenance',
        ref,
        `Orientée vers ${svc.nom}.`,
        demandeId,
        null,
        prevStatus,
        'transmise_maintenance',
        true
      );
    } else if (action === 'reject_tech') {
      requireRoles(user, ['departement_tech', 'admin']);
      if (prevStatus !== 'validee_district') {
        throw new ApiError('Seule une demande validée par le District peut être rejetée.', 409);
      }

      const reason = String(body.reason ?? '').trim();
      if (reason === '') {
        throw new ApiError('Le motif du rejet est obligatoire.', 422);
      }

      await runUpdate(
        `UPDATE demandes_intervention
         SET statut = 'rejetee_tech', motif_refus = :reason, orientee_tech_par = :uid
         WHERE id = :id AND statut = 'validee_district'`,
        { reason, uid: user.id, id: demandeId },
        'Cette demande n’est plus en attente de décision technique.'
      );

      await logHistory(
        pool,
        user.id,
        actorName,
        'Département Technique',
        'Rejet motivé',
        ref,
        reason,
        demandeId,
        null,
        prevStatus,
        'rejetee_tech',
        true
      );
    } else if (action === 'close_centre') {
      requireRoles(user, ['centre', 'admin']);
      if (prevStatus !== 'fin_a_valider') {
        throw new ApiError('Seule une intervention terminée peut être clôturée par le Centre.', 409);
      }

      const reportRows = await q<{ found: number }>(
        pool,
        `SELECT 1 AS found
         FROM rapports_intervention rp
         INNER JOIN interventions i ON i.id = rp.intervention_id
         WHERE i.demande_id = :demande_id
         LIMIT 1`,
        { demande_id: demandeId }
      );
      if (!reportRows[0]) {
        throw new ApiError('La clôture est impossible sans rapport d’intervention enregistré.', 409);
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        const result = await exec(
          conn,
          `UPDATE demandes_intervention
           SET statut = 'cloturee', cloturee_centre_par = :uid
           WHERE id = :id AND statut = 'fin_a_valider'`,
          { uid: user.id, id: demandeId }
        );
        if (result.affectedRows !== 1) {
          await conn.rollback();
          throw new ApiError('Cette intervention n’est plus en attente de clôture.', 409);
        }

        await exec(conn, "UPDATE interventions SET statut = 'cloturee' WHERE demande_id = :id", {
          id: demandeId,
        });

        if (demande.bien_id) {
          await exec(
            conn,
            "UPDATE biens SET statut = 'Opérationnel', derniere_intervention = :dt WHERE id = :id",
            { dt: todayFr(), id: demande.bien_id }
          );
        }

        await logHistory(
          conn,
          user.id,
          actorName,
          'Responsable Centre',
          'Clôture intervention',
          ref,
          `Fin d'intervention validée et demande ${ref} clôturée.`,
          demandeId,
          null,
          prevStatus,
          'cloturee',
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
    } else {
      throw new ApiError('Action inconnue.', 422);
    }

    const rows = await fetchDemandeRows(pool, 'WHERE d.id = :id', { id: demandeId });
    return { success: true, request: buildDemandePayload(rows[0]) };
  }

  // ======================================================
  // DELETE : Supprimer une demande (admin)
  // ======================================================

  if (method === 'DELETE') {
    requireRoles(user, ['admin']);
    const ref = String(req.query.id ?? '').trim();
    if (ref === '') {
      throw new ApiError('Référence requise.', 422);
    }

    const findRows = await q<{ panne_id: number }>(
      pool,
      'SELECT panne_id FROM demandes_intervention WHERE reference = :ref LIMIT 1',
      { ref }
    );
    const panneId = findRows[0]?.panne_id;
    if (!panneId) {
      throw new ApiError('Demande introuvable.', 404);
    }

    // Supprimer la panne cascade proprement la demande 1:1
    await exec(pool, 'DELETE FROM pannes WHERE id = :pid', { pid: panneId });
    return { success: true };
  }

  throw new ApiError('Méthode HTTP non autorisée.', 405);
}

function todayFr(): string {
  const now = new Date();
  return `${String(now.getUTCDate()).padStart(2, '0')}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${now.getUTCFullYear()}`;
}
