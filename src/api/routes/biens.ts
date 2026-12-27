import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import { logHistory, requireAuth, requireRoles, toShortName } from '../helpers';

interface AssetRow {
  id: number;
  code: string;
  nom: string;
  station_id: number | null;
  zone: string;
  categorie: string;
  statut: string;
  derniere_intervention: string;
  station_code: string | null;
  station_nom: string | null;
}

const ASSET_SELECT = `
    SELECT b.*, s.code AS station_code, s.nom AS station_nom
    FROM biens b
    LEFT JOIN stations s ON s.id = b.station_id
`;

function formatAssetRow(r: AssetRow): Record<string, unknown> {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.nom),
    stationId: r.station_id !== null && r.station_id !== undefined ? Number(r.station_id) : null,
    stationCode: String(r.station_code ?? ''),
    stationName: String(r.station_nom ?? ''),
    zone: String(r.zone),
    category: String(r.categorie),
    status: String(r.statut),
    lastIntervention: String(r.derniere_intervention),
  };
}

export async function handleBiens(
  req: ApiRequest,
  user: Awaited<ReturnType<typeof requireAuth>>,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  if (method === 'GET') {
    const stationCode = String(req.query.station_code ?? '').trim();
    const rows =
      stationCode !== ''
        ? await q<AssetRow>(
            pool,
            `${ASSET_SELECT} WHERE s.code = :station_code ORDER BY b.id DESC`,
            { station_code: stationCode }
          )
        : await q<AssetRow>(pool, `${ASSET_SELECT} ORDER BY b.id DESC`);

    return { success: true, assets: rows.map(formatAssetRow) };
  }

  requireRoles(user, ['admin']);

  if (method === 'POST') {
    const name = String(body.name ?? '').trim();
    let code = String(body.code ?? '').trim();
    const zone = String(body.zone ?? 'Piste').trim();
    const category = String(body.category ?? 'Équipement').trim();
    const stationCode = String(body.stationCode ?? '').trim();

    if (name === '') {
      throw new ApiError("Le nom de l'équipement est requis.", 422);
    }

    let stationId: number | null = null;
    let resolvedStationLabel = 'Parc général';
    if (stationCode !== '') {
      const stRows = await q<{ id: number; code: string; nom: string }>(
        pool,
        'SELECT id, code, nom FROM stations WHERE code = :code LIMIT 1',
        { code: stationCode }
      );
      const st = stRows[0];
      if (st) {
        stationId = Number(st.id);
        resolvedStationLabel = `${st.code} (${st.nom})`;
      }
    }

    if (code === '') {
      const prefix = stationCode !== '' ? stationCode : 'GEN';
      const countRows = await q<{ total: number }>(pool, 'SELECT COUNT(*) AS total FROM biens');
      code = `EQ-${prefix}-${String((countRows[0]?.total ?? 0) + 1).padStart(2, '0')}`;
    }

    const dupRows = await q<{ id: number }>(pool, 'SELECT id FROM biens WHERE code = :code LIMIT 1', {
      code,
    });
    if (dupRows[0]) {
      throw new ApiError('Un bien avec ce code existe déjà.', 409);
    }

    const inserted = await exec(
      pool,
      `INSERT INTO biens (code, nom, station_id, zone, categorie, statut, derniere_intervention)
       VALUES (:code, :nom, :station_id, :zone, :categorie, :statut, :last)`,
      {
        code,
        nom: name,
        station_id: stationId,
        zone: zone !== '' ? zone : 'Piste',
        categorie: category !== '' ? category : 'Équipement',
        statut: 'Opérationnel',
        last: '—',
      }
    );

    await logHistory(
      pool,
      user.id,
      toShortName(user.nom_complet),
      'Administrateur',
      'Ajout bien',
      code,
      `${name} enregistré dans le parc ${resolvedStationLabel}.`
    );

    const fetchRows = await q<AssetRow>(pool, `${ASSET_SELECT} WHERE b.id = :id LIMIT 1`, {
      id: inserted.insertId,
    });

    return { success: true, asset: formatAssetRow(fetchRows[0]) };
  }

  if (method === 'PUT') {
    const assetId = Number(body.id ?? req.query.id ?? 0);
    if (assetId <= 0) {
      throw new ApiError('Identifiant du bien requis.', 422);
    }

    const currRows = await q<AssetRow>(pool, 'SELECT * FROM biens WHERE id = :id LIMIT 1', {
      id: assetId,
    });
    const curr = currRows[0];
    if (!curr) {
      throw new ApiError('Bien introuvable.', 404);
    }

    const allowedStatuses = ['Opérationnel', 'En maintenance', 'À l’arrêt'];
    const nextName = body.name !== undefined ? String(body.name).trim() : String(curr.nom);
    const nextZone = body.zone !== undefined ? String(body.zone).trim() : String(curr.zone);
    const nextStatus = body.status !== undefined ? String(body.status) : String(curr.statut);
    if (!allowedStatuses.includes(nextStatus)) {
      throw new ApiError('Statut équipement invalide.', 422);
    }

    await exec(
      pool,
      'UPDATE biens SET nom = :nom, zone = :zone, statut = :statut WHERE id = :id',
      {
        nom: nextName !== '' ? nextName : String(curr.nom),
        zone: nextZone !== '' ? nextZone : String(curr.zone),
        statut: nextStatus,
        id: assetId,
      }
    );

    await logHistory(
      pool,
      user.id,
      toShortName(user.nom_complet),
      'Administrateur',
      'Modification bien',
      String(curr.code),
      `${nextName} mis à jour (${nextStatus}).`
    );

    const fetchRows = await q<AssetRow>(pool, `${ASSET_SELECT} WHERE b.id = :id LIMIT 1`, {
      id: assetId,
    });

    return { success: true, asset: formatAssetRow(fetchRows[0]) };
  }

  if (method === 'DELETE') {
    const assetId = Number(req.query.id ?? 0);
    if (assetId <= 0) {
      throw new ApiError('Identifiant du bien requis.', 422);
    }
    const del = await exec(pool, 'DELETE FROM biens WHERE id = :id', { id: assetId });
    if (del.affectedRows === 0) {
      throw new ApiError('Bien introuvable.', 404);
    }
    return { success: true };
  }

  throw new ApiError('Méthode HTTP non autorisée.', 405);
}
