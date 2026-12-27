import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import {
  buildDemandePayload,
  fetchDemandeRows,
  getDemandeVisibility,
  logHistory,
  parseFlexibleDate,
  requireAuth,
  requireRoles,
  toShortName,
} from '../helpers';

export async function handleRapports(
  req: ApiRequest,
  user: Awaited<ReturnType<typeof requireAuth>>,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  // ======================================================
  // GET : Rapport d'une demande
  // ======================================================

  if (method === 'GET') {
    requireRoles(user, [
      'admin',
      'district',
      'centre',
      'hse',
      'departement_tech',
      'maintenance',
      'intervenant',
    ]);

    const requestRef = String(req.query.request_id ?? '').trim();
    if (requestRef === '') {
      throw new ApiError('Référence de la demande requise.', 422);
    }

    const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);

    interface ReportRow {
      id: number;
      code_rapport: string;
      date_debut: string | null;
      date_fin: string | null;
      travaux_effectues: string;
      report_created_at: string;
      intervention_id: number;
      intervention_ref: string;
      intervention_status: string;
      demande_id: number;
      demande_ref: string;
      demande_status: string;
      diagnostic_preliminaire: string | null;
      request_created_at: string;
      failure_created_at: string;
      description: string;
      panne_autre: string | null;
      failure_type: string;
      is_autre: number;
      station_code: string;
      station_name: string;
      station_district: string;
      auteur_nom: string;
    }

    const reportRows = await q<ReportRow>(
      pool,
      `SELECT rp.id, rp.code_rapport, rp.date_debut, rp.date_fin,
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
       WHERE d.reference = :request_ref AND ${visibilitySql}
       LIMIT 1`,
      { request_ref: requestRef, ...visibilityParams }
    );

    const report = reportRows[0];
    if (!report) {
      throw new ApiError('Rapport introuvable ou non accessible.', 404);
    }

    const technicians = await q<{ name: string; specialty: string | null }>(
      pool,
      `SELECT u.nom_complet AS name, u.specialite AS specialty
       FROM intervention_intervenant ii
       INNER JOIN users u ON u.id = ii.intervenant_id
       WHERE ii.intervention_id = :intervention_id
       ORDER BY ii.assigned_at ASC`,
      { intervention_id: report.intervention_id }
    );

    const parts = await q<Record<string, unknown>>(
      pool,
      `SELECT pr.reference, pr.nom, pr.unite, up.quantite, up.note
       FROM utilisations_pieces up
       INNER JOIN pieces_rechange pr ON pr.id = up.piece_id
       WHERE up.intervention_id = :intervention_id
       ORDER BY up.id ASC`,
      { intervention_id: report.intervention_id }
    );

    const permitObservations = await q<{ observations: string }>(
      pool,
      `SELECT observations
       FROM permis_travail
       WHERE demande_id = :demande_id AND observations IS NOT NULL
         AND observations <> ''
       ORDER BY id DESC`,
      { demande_id: report.demande_id }
    );

    let failureType = String(report.failure_type);
    if (Number(report.is_autre) === 1 && String(report.panne_autre ?? '').trim() !== '') {
      failureType += ' : ' + String(report.panne_autre);
    }

    const startTimestamp = parseFlexibleDate(report.date_debut);
    const endTimestamp = parseFlexibleDate(report.date_fin);
    const durationMinutes =
      startTimestamp !== null && endTimestamp !== null && endTimestamp >= startTimestamp
        ? Math.floor((endTimestamp - startTimestamp) / 60000)
        : null;

    const resultLabels: Record<string, string> = {
      fin_a_valider: 'Travaux terminés, en attente de validation Centre',
      cloturee: 'Intervention clôturée par le Centre',
    };

    return {
      success: true,
      report: {
        reportCode: String(report.code_rapport),
        requestReference: String(report.demande_ref),
        interventionReference: String(report.intervention_ref),
        stationCode: String(report.station_code),
        stationName: String(report.station_name),
        stationDistrict: String(report.station_district),
        declaredAt: String(report.failure_created_at),
        failureType,
        description: String(report.description),
        diagnosis: report.diagnostic_preliminaire !== null ? String(report.diagnostic_preliminaire) : null,
        workDone: String(report.travaux_effectues),
        parts,
        technicians,
        startDate: report.date_debut !== null ? String(report.date_debut) : null,
        endDate: report.date_fin !== null ? String(report.date_fin) : null,
        durationMinutes,
        result: resultLabels[report.demande_status] ?? String(report.intervention_status),
        recommendations: null,
        observations: permitObservations.map((row) => String(row.observations)),
        authorName: String(report.auteur_nom),
        createdAt: String(report.report_created_at),
      },
    };
  }

  // ======================================================
  // POST : Transmettre un rapport
  // ======================================================

  if (method === 'POST') {
    requireRoles(user, ['intervenant', 'maintenance', 'admin']);

    const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);

    const demandeRef = String(body.requestId ?? '').trim();
    const startDate = String(body.startDate ?? '').trim();
    const endDate = String(body.endDate ?? '').trim();
    const workDone = String(body.workDone ?? '').trim();

    if (demandeRef === '' || workDone === '') {
      throw new ApiError('Demande et description des travaux requis.', 422);
    }

    const dRows = await q<{ id: number; statut: string }>(
      pool,
      `SELECT d.id, d.statut
       FROM demandes_intervention d
       INNER JOIN pannes p ON p.id = d.panne_id
       INNER JOIN stations s ON s.id = p.station_id
       WHERE d.reference = :ref AND ${visibilitySql}
       LIMIT 1`,
      { ref: demandeRef, ...visibilityParams }
    );

    const demande = dRows[0];
    if (!demande) {
      throw new ApiError('Demande introuvable ou non accessible.', 404);
    }
    if (!['en_cours_maintenance', 'fin_a_valider'].includes(demande.statut)) {
      throw new ApiError('Le rapport ne peut être transmis que pendant le traitement Maintenance.', 409);
    }

    const iRows = await q<{ id: number; reference: string }>(
      pool,
      'SELECT id, reference FROM interventions WHERE demande_id = :did LIMIT 1',
      { did: demande.id }
    );
    const intRow = iRows[0];
    if (!intRow) {
      throw new ApiError('Intervention introuvable pour cette demande.', 404);
    }

    const intId = Number(intRow.id);
    const intRef = String(intRow.reference);
    const suffix = intRef.split('-');
    let codeRapport = `RAP-${suffix[suffix.length - 1]}.pdf`;

    const conn = await pool.getConnection();
    let demandeRowsAfter: Awaited<ReturnType<typeof fetchDemandeRows>>;
    try {
      await conn.beginTransaction();

      const exRows = await q<{ id: number; code_rapport: string }>(
        conn,
        'SELECT id, code_rapport FROM rapports_intervention WHERE intervention_id = :iid LIMIT 1',
        { iid: intId }
      );
      const exRow = exRows[0];

      if (exRow) {
        codeRapport = String(exRow.code_rapport);
        await exec(
          conn,
          `UPDATE rapports_intervention SET date_debut = :sd, date_fin = :ed, travaux_effectues = :work, auteur_id = :uid
           WHERE id = :id`,
          { sd: startDate, ed: endDate, work: workDone, uid: user.id, id: exRow.id }
        );
      } else {
        await exec(
          conn,
          `INSERT INTO rapports_intervention (intervention_id, code_rapport, date_debut, date_fin, travaux_effectues, auteur_id)
           VALUES (:iid, :code, :sd, :ed, :work, :uid)`,
          { iid: intId, code: codeRapport, sd: startDate, ed: endDate, work: workDone, uid: user.id }
        );
      }

      await exec(
        conn,
        `UPDATE interventions
         SET statut = 'terminee', avancement_label = 'Terminée (100%)',
             date_debut = :sd, date_fin = :ed, travaux_effectues = :work
         WHERE id = :id`,
        { sd: startDate, ed: endDate, work: workDone, id: intId }
      );

      const statusUpdate = await exec(
        conn,
        `UPDATE demandes_intervention
         SET statut = 'fin_a_valider'
         WHERE id = :id AND statut = :expected_status
           AND statut IN ('en_cours_maintenance', 'fin_a_valider')`,
        { id: demande.id, expected_status: demande.statut }
      );

      if (statusUpdate.affectedRows === 0) {
        const currentRows = await q<{ statut: string }>(
          conn,
          'SELECT statut FROM demandes_intervention WHERE id = :id',
          { id: demande.id }
        );
        if (currentRows[0]?.statut !== demande.statut) {
          await conn.rollback();
          throw new ApiError(
            'Le statut de cette demande a changé. Rechargez la liste avant de transmettre le rapport.',
            409
          );
        }
      }

      await logHistory(
        conn,
        user.id,
        toShortName(user.nom_complet),
        'Intervenant Technique',
        'Rapport transmis',
        demandeRef,
        `Travaux terminés et rapport ${codeRapport} transmis au Responsable Centre.`,
        demande.id,
        intId,
        demande.statut,
        'fin_a_valider',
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
    return {
      success: true,
      reportCode: codeRapport,
      request: buildDemandePayload(demandeRowsAfter[0]),
    };
  }

  throw new ApiError('Méthode HTTP non autorisée.', 405);
}
