import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import { formatDateFr, logHistory, requireAuth, requireRoles, toShortName } from '../helpers';

interface PermitRow {
  id: number;
  reference: string;
  demande_id: number;
  intervention_id: number | null;
  station_id: number;
  equipement: string;
  risque_label: string;
  risque_resume: string;
  equipe_label: string;
  statut: string;
  docs_joints: number;
  docs_total: number;
  checklist_json: string;
  observations: string | null;
  created_at: string;
  updated_at: string;
  demande_ref?: string;
  intervention_ref?: string | null;
  station_code?: string;
}

const PERMIT_SELECT = `
    SELECT pt.*, d.reference AS demande_ref, i.reference AS intervention_ref, s.code AS station_code
    FROM permis_travail pt
    INNER JOIN demandes_intervention d ON d.id = pt.demande_id
    LEFT JOIN interventions i ON i.id = pt.intervention_id
    INNER JOIN stations s ON s.id = pt.station_id
`;

function formatPermitRow(r: PermitRow): Record<string, unknown> {
  let checklist: unknown;
  try {
    checklist = JSON.parse(String(r.checklist_json));
  } catch {
    checklist = [];
  }
  if (!Array.isArray(checklist)) {
    checklist = [];
  }

  return {
    id: String(r.reference),
    dbId: Number(r.id),
    requestId: String(r.demande_ref),
    interventionId: r.intervention_ref ?? null,
    stationCode: String(r.station_code),
    equipment: String(r.equipement),
    riskLabel: String(r.risque_label),
    riskSummary: String(r.risque_resume),
    teamLabel: String(r.equipe_label),
    status: String(r.statut),
    docsAttached: Number(r.docs_joints),
    docsTotal: Number(r.docs_total),
    checklist,
    observations: String(r.observations ?? ''),
    updatedAt: formatDateFr(String(r.updated_at)),
  };
}

export async function handlePermis(
  req: ApiRequest,
  user: Awaited<ReturnType<typeof requireAuth>>,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  if (method === 'GET') {
    requireRoles(user, ['hse', 'admin']);

    const rows = await q<PermitRow>(pool, `${PERMIT_SELECT} ORDER BY pt.id DESC`);

    return { success: true, permits: rows.map(formatPermitRow) };
  }

  requireRoles(user, ['hse', 'admin']);

  const ref = String(body.id ?? req.query.id ?? '').trim();
  if (ref === '') {
    throw new ApiError('Référence du permis requise.', 422);
  }

  const findRows = await q<PermitRow>(
    pool,
    'SELECT * FROM permis_travail WHERE reference = :ref LIMIT 1',
    { ref }
  );
  const permit = findRows[0];
  if (!permit) {
    throw new ApiError('Permis introuvable.', 404);
  }

  let checklist: { id?: string; checked?: boolean }[];
  try {
    const parsed = JSON.parse(String(permit.checklist_json));
    checklist = Array.isArray(parsed) ? parsed : [];
  } catch {
    checklist = [];
  }

  if ('decision' in body && permit.statut !== 'a_verifier') {
    throw new ApiError('Ce permis a déjà fait l’objet d’une décision HSE.', 409);
  }

  if ('toggleItemId' in body) {
    const toggleId = String(body.toggleItemId);
    for (const item of checklist) {
      if (String(item.id ?? '') === toggleId) {
        item.checked = !(item.checked ?? false);
      }
    }
    const attached = checklist.filter((i) => i.checked === true).length;
    const total = checklist.length;

    await exec(
      pool,
      'UPDATE permis_travail SET checklist_json = :chk, docs_joints = :att, docs_total = :tot WHERE id = :id',
      { chk: JSON.stringify(checklist), att: attached, tot: total, id: permit.id }
    );
  }

  if ('decision' in body) {
    const decision = String(body.decision);
    if (!['valide', 'refuse'].includes(decision)) {
      throw new ApiError('Décision HSE invalide.', 422);
    }
    const obs = String(body.observations ?? '').trim();
    const previousPermitStatus = String(permit.statut);

    await exec(
      pool,
      'UPDATE permis_travail SET statut = :statut, observations = :obs, valide_par = :uid WHERE id = :id',
      { statut: decision, obs, uid: user.id, id: permit.id }
    );

    await logHistory(
      pool,
      user.id,
      toShortName(user.nom_complet),
      'Responsable HSE',
      decision === 'valide' ? 'Permis validé' : 'Permis refusé',
      ref,
      obs !== '' ? obs : 'Décision HSE enregistrée.',
      Number(permit.demande_id),
      permit.intervention_id !== null ? Number(permit.intervention_id) : null,
      previousPermitStatus,
      decision
    );
  }

  const fetchRows = await q<PermitRow>(pool, `${PERMIT_SELECT} WHERE pt.id = :id LIMIT 1`, {
    id: permit.id,
  });

  return { success: true, permit: formatPermitRow(fetchRows[0]) };
}
