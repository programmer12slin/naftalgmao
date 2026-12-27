import { getPool, q } from '../db';
import type { ApiRequest } from '../http';
import { getDemandeVisibility, type GmaoUserRow } from '../helpers';

export async function handleDashboard(
  req: ApiRequest,
  user: GmaoUserRow
): Promise<Record<string, unknown>> {
  const pool = getPool();

  const role = user.role_code ?? '';
  const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);

  const statusRows = await q<{ statut: string; total: number }>(
    pool,
    `SELECT d.statut, COUNT(*) AS total
     FROM demandes_intervention d
     INNER JOIN pannes p ON p.id = d.panne_id
     INNER JOIN stations s ON s.id = p.station_id
     WHERE ${visibilitySql}
     GROUP BY d.statut`,
    visibilityParams
  );

  const statusCounts: Record<string, number> = {};
  for (const row of statusRows) {
    statusCounts[row.statut] = Number(row.total);
  }
  const countStatus = (status: string): number => statusCounts[status] ?? 0;

  const totalDemandes = Object.values(statusCounts).reduce((a, b) => a + b, 0);
  const enAttenteDistrict = countStatus('en_attente_district');
  const valideesDistrict = countStatus('validee_district');
  const transmisesMaint = countStatus('transmise_maintenance');
  const enCoursMaint = countStatus('en_cours_maintenance');
  const finAValider = countStatus('fin_a_valider');
  const cloturees = countStatus('cloturee');
  const refusees = countStatus('refusee_district') + countStatus('rejetee_tech');

  let permisAVerifier = 0;
  let permisValides = 0;
  let permisRefuses = 0;
  let usersActifs = 0;
  let usersInactifs = 0;
  let totalBiens = 0;
  let totalStations = 0;

  if (['hse', 'admin'].includes(role)) {
    const count = async (sql: string): Promise<number> => {
      const rows = await q<{ total: number }>(pool, sql);
      return Number(rows[0]?.total ?? 0);
    };
    permisAVerifier = await count("SELECT COUNT(*) AS total FROM permis_travail WHERE statut = 'a_verifier'");
    permisValides = await count("SELECT COUNT(*) AS total FROM permis_travail WHERE statut = 'valide'");
    permisRefuses = await count("SELECT COUNT(*) AS total FROM permis_travail WHERE statut = 'refuse'");
  }

  if (role === 'admin') {
    const count = async (sql: string): Promise<number> => {
      const rows = await q<{ total: number }>(pool, sql);
      return Number(rows[0]?.total ?? 0);
    };
    usersActifs = await count('SELECT COUNT(*) AS total FROM users WHERE is_active = 1');
    usersInactifs = await count('SELECT COUNT(*) AS total FROM users WHERE is_active = 0');
    totalBiens = await count('SELECT COUNT(*) AS total FROM biens');
    totalStations = await count('SELECT COUNT(*) AS total FROM stations');
  }

  const distRows = await q<{ label: string; total: number }>(
    pool,
    `SELECT tp.nom AS label, COUNT(p.id) AS total
     FROM demandes_intervention d
     INNER JOIN pannes p ON p.id = d.panne_id
     INNER JOIN stations s ON s.id = p.station_id
     INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
     WHERE ${visibilitySql}
     GROUP BY tp.id, tp.nom
     ORDER BY total DESC`,
    visibilityParams
  );

  const totalPannes = totalDemandes;
  const breakdownByType = distRows.map((row) => {
    const count = Number(row.total);
    return {
      label: String(row.label),
      count,
      pct: totalPannes > 0 ? Math.round((count / totalPannes) * 100) : 0,
    };
  });

  return {
    success: true,
    stats: {
      totalRequests: totalDemandes,
      pendingDistrict: enAttenteDistrict,
      validatedDistrict: valideesDistrict,
      transmittedMaintenance: transmisesMaint,
      inProgressMaintenance: enCoursMaint,
      pendingClosure: finAValider,
      closed: cloturees,
      refused: refusees,
      permitsToVerify: permisAVerifier,
      permitsActive: permisValides,
      permitsRefused: permisRefuses,
      usersActive: usersActifs,
      usersInactive: usersInactifs,
      totalAssets: totalBiens,
      totalStations: totalStations,
      breakdownByType,
    },
  };
}
