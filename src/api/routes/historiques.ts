import { getPool, q } from '../db';
import { ApiError, type ApiRequest } from '../http';
import { formatDateFr, getDemandeVisibility, type GmaoUserRow } from '../helpers';

interface LogRow {
  id: number;
  demande_id: number | null;
  intervention_id: number | null;
  acteur_nom: string;
  role_label: string;
  action: string;
  cible: string;
  ancien_statut: string | null;
  nouveau_statut: string | null;
  details: string;
  created_at: string;
  demande_reference: string | null;
  intervention_reference: string | null;
}

export async function handleHistoriques(
  req: ApiRequest,
  user: GmaoUserRow
): Promise<Record<string, unknown>> {
  const pool = getPool();

  let limit = Number(req.query.limit ?? 40);
  limit = Math.max(1, Math.min(200, limit));
  const requestReference = String(req.query.demande_id ?? '').trim();
  const isAdmin = user.role_code === 'admin';

  const baseSql = `
        SELECT h.id, h.demande_id, h.intervention_id, h.acteur_nom, h.role_label,
               h.action, h.cible, h.ancien_statut, h.nouveau_statut,
               h.details, h.created_at, d.reference AS demande_reference,
               i.reference AS intervention_reference
        FROM historiques h
        LEFT JOIN demandes_intervention d ON d.id = h.demande_id
        LEFT JOIN interventions i ON i.id = h.intervention_id`;

  let joins = '';
  let where = '';
  let params: Record<string, unknown> = {};
  let order = 'h.id DESC';

  if (requestReference !== '' || !isAdmin) {
    const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);
    joins = `
        INNER JOIN pannes p ON p.id = d.panne_id
        INNER JOIN stations s ON s.id = p.station_id`;
    where = 'WHERE ' + visibilitySql;
    params = { ...visibilityParams };
  }

  if (requestReference !== '') {
    where += where !== '' ? ' AND ' : 'WHERE ';
    where += 'd.reference = :request_reference';
    params.request_reference = requestReference;
    order = 'h.id ASC';
    limit = 500;
  }

  const rows = await q<LogRow>(
    pool,
    `${baseSql}${joins} ${where} ORDER BY ${order} LIMIT :lim`,
    { ...params, lim: limit }
  );

  const logs = rows.map((r) => ({
    id: String(r.id),
    timestamp: formatDateFr(r.created_at),
    createdAt: String(r.created_at),
    requestId: r.demande_reference !== null ? String(r.demande_reference) : null,
    interventionId:
      r.intervention_id !== null
        ? String(r.intervention_reference ?? r.intervention_id)
        : null,
    actor: String(r.acteur_nom),
    roleLabel: String(r.role_label),
    action: String(r.action),
    target: String(r.cible),
    details: String(r.details),
    previousStatus: r.ancien_statut !== null ? String(r.ancien_statut) : null,
    nextStatus: r.nouveau_statut !== null ? String(r.nouveau_statut) : null,
  }));

  if (requestReference !== '' && logs.length === 0) {
    throw new ApiError('Historique introuvable ou non accessible.', 404);
  }

  return { success: true, logs };
}
