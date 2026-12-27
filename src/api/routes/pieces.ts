import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import { requireAuth, requireRoles } from '../helpers';

interface PartRow {
  id: number;
  reference: string;
  nom: string;
  categorie: string;
  stock: number;
  stock_min: number;
  unite: string;
  emplacement: string;
}

function formatPartRow(r: PartRow): Record<string, unknown> {
  return {
    id: String(r.id),
    reference: String(r.reference),
    name: String(r.nom),
    category: String(r.categorie),
    stock: Number(r.stock),
    minStock: Number(r.stock_min),
    unit: String(r.unite),
    location: String(r.emplacement),
  };
}

export async function handlePieces(
  req: ApiRequest,
  user: Awaited<ReturnType<typeof requireAuth>>,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  if (method === 'GET') {
    const rows = await q<PartRow>(pool, 'SELECT * FROM pieces_rechange ORDER BY id ASC');
    return { success: true, spareParts: rows.map(formatPartRow) };
  }

  requireRoles(user, ['maintenance', 'admin']);

  if (method === 'POST') {
    const ref = String(body.reference ?? '').trim();
    const name = String(body.name ?? '').trim();
    const category = String(body.category ?? 'Consommables').trim() || 'Consommables';
    const stock = Math.max(0, Number(body.stock ?? 0) || 0);
    const minStock = Math.max(0, Number(body.minStock ?? 1) || 0);
    const unit = String(body.unit ?? 'pièce').trim() || 'pièce';
    const location = String(body.location ?? 'Magasin Tlemcen').trim() || 'Magasin Tlemcen';

    if (ref === '' || name === '') {
      throw new ApiError('Référence et désignation obligatoires.', 422);
    }

    let inserted;
    try {
      inserted = await exec(
        pool,
        `INSERT INTO pieces_rechange (reference, nom, categorie, stock, stock_min, unite, emplacement)
       VALUES (:ref, :nom, :cat, :stock, :min_stock, :unite, :loc)`,
        { ref, nom: name, cat: category, stock, min_stock: minStock, unite: unit, loc: location }
      );
    } catch (error) {
      if (
        String(error).includes('uq_pieces_reference') ||
        String(error).includes('UNIQUE constraint failed: pieces_rechange.reference')
      ) {
        throw new ApiError(`La référence ${ref} existe déjà dans le stock.`, 422);
      }
      throw error;
    }

    const fetchRows = await q<PartRow>(
      pool,
      'SELECT * FROM pieces_rechange WHERE id = :id LIMIT 1',
      { id: inserted.insertId }
    );

    return { success: true, sparePart: formatPartRow(fetchRows[0]) };
  }

  if (method === 'PUT') {
    const partId = Number(body.id ?? req.query.id ?? 0);
    if (partId <= 0) {
      throw new ApiError('Identifiant pièce requis.', 422);
    }

    const existingRows = await q<PartRow>(
      pool,
      'SELECT * FROM pieces_rechange WHERE id = :id LIMIT 1',
      { id: partId }
    );
    if (!existingRows[0]) {
      throw new ApiError('Pièce introuvable.', 404);
    }

    const fields: string[] = [];
    const params: Record<string, unknown> = { id: partId };

    const setString = (field: string, column: string, value: unknown, fallback: string) => {
      const str = value === undefined || value === null ? undefined : String(value).trim();
      if (str !== undefined) {
        fields.push(`${column} = :${field}`);
        params[field] = str !== '' ? str : fallback;
      }
    };

    setString('ref', 'reference', body.reference, existingRows[0].reference);
    setString('nom', 'nom', body.name, existingRows[0].nom);
    setString('cat', 'categorie', body.category, existingRows[0].categorie);
    setString('unite', 'unite', body.unit, existingRows[0].unite);
    setString('loc', 'emplacement', body.location, existingRows[0].emplacement);

    if (body.stock !== undefined && body.stock !== null) {
      const stock = Math.max(0, Number(body.stock) || 0);
      fields.push('stock = :stock');
      params.stock = stock;
    }
    if (body.minStock !== undefined && body.minStock !== null) {
      const minStock = Math.max(0, Number(body.minStock) || 0);
      fields.push('stock_min = :min_stock');
      params.min_stock = minStock;
    }

    if (fields.length === 0) {
      throw new ApiError('Aucun champ à mettre à jour.', 422);
    }

    try {
      await exec(
        pool,
        `UPDATE pieces_rechange SET ${fields.join(', ')} WHERE id = :id`,
        params
      );
    } catch (error) {
      if (
        String(error).includes('uq_pieces_reference') ||
        String(error).includes('UNIQUE constraint failed: pieces_rechange.reference')
      ) {
        throw new ApiError(`La référence ${String(body.reference).trim()} existe déjà dans le stock.`, 422);
      }
      throw error;
    }

    const fetchRows = await q<PartRow>(
      pool,
      'SELECT * FROM pieces_rechange WHERE id = :id LIMIT 1',
      { id: partId }
    );
    return { success: true, sparePart: formatPartRow(fetchRows[0]) };
  }

  if (method === 'DELETE') {
    const partId = Number(req.query.id ?? 0);
    if (partId <= 0) {
      throw new ApiError('Identifiant pièce requis.', 422);
    }
    try {
      await exec(pool, 'DELETE FROM pieces_rechange WHERE id = :id', { id: partId });
      return { success: true };
    } catch (error) {
      console.error('[Pieces DELETE]', error);
      throw new ApiError('Pièce liée à une intervention existante, suppression impossible.', 409);
    }
  }

  throw new ApiError('Méthode HTTP non autorisée.', 405);
}
