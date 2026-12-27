import { getPool, q } from '../db';
import type { ApiRequest } from '../http';
import { getDemandeVisibility, type GmaoUserRow } from '../helpers';

export async function handlePannes(
  _req: ApiRequest,
  user: GmaoUserRow
): Promise<Record<string, unknown>> {
  const pool = getPool();

  const types = await q<{ id: number; nom: string; is_autre: number }>(
    pool,
    'SELECT id, nom, is_autre FROM types_pannes WHERE actif = 1 ORDER BY is_autre ASC, id ASC'
  );

  const [visibilitySql, visibilityParams] = await getDemandeVisibility(pool, user);

  const pannes = await q<Record<string, unknown>>(
    pool,
    `SELECT p.id, p.station_id, s.code AS station_code, s.nom AS station_nom,
            p.bien_id, b.nom AS bien_nom, b.code AS bien_code,
            p.type_panne_id, tp.nom AS type_panne_nom, tp.is_autre,
            p.panne_autre, p.description, p.arret_securite, p.created_at,
            d.reference AS demande_ref
     FROM pannes p
     INNER JOIN stations s ON s.id = p.station_id
     INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
     LEFT JOIN biens b ON b.id = p.bien_id
     INNER JOIN demandes_intervention d ON d.panne_id = p.id
     WHERE ${visibilitySql}
     ORDER BY p.id DESC`,
    visibilityParams
  );

  return {
    success: true,
    failureTypes: types.map((t) => ({
      id: Number(t.id),
      name: String(t.nom),
      isOther: Number(t.is_autre) !== 0,
    })),
    pannes,
  };
}
