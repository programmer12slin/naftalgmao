import bcrypt from 'bcryptjs';
import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import {
  formatUserRow,
  getAuthenticatedUser,
  logHistory,
  randomToken,
  sha256,
  toShortName,
  type GmaoUserRow,
} from '../helpers';

/** Normalizes PHP bcrypt identifiers ($2y$) for bcryptjs. */
function verifyPassword(password: string, hash: string): boolean {
  const normalized = hash.replace(/^\$2[yx]\$/, '$2a$');
  return bcrypt.compareSync(password, normalized);
}

/** Expiry timestamp ('YYYY-MM-DD HH:mm:ss', UTC) usable by both drivers. */
function expiresLater(hours: number): string {
  return new Date(Date.now() + hours * 3600_000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}

export async function handleLogin(req: ApiRequest): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  const identifier = String(body.identifier ?? body.email ?? '')
    .trim()
    .toLowerCase();
  const password = String(body.password ?? '');
  const remember = body.remember === true;

  if (identifier === '' || password === '') {
    throw new ApiError('Veuillez saisir votre identifiant et votre mot de passe.', 422);
  }

  const rows = await q<GmaoUserRow & { password_hash: string }>(
    pool,
    `SELECT u.id, u.matricule, u.nom_complet, u.email, u.password_hash, u.role_id,
            u.station_id, u.service_maintenance_id, u.unite_label, u.specialite, u.telephone, u.is_active,
            r.code AS role_code, r.libelle AS role_libelle, r.libelle AS role_label,
            s.code AS station_code, s.nom AS station_nom,
            sm.nom AS service_nom
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     LEFT JOIN stations s ON s.id = u.station_id
     LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
     WHERE LOWER(u.email) = :id_email OR LOWER(u.matricule) = :id_mat
     LIMIT 1`,
    { id_email: identifier, id_mat: identifier }
  );

  const user = rows[0];
  if (!user || !verifyPassword(password, String(user.password_hash))) {
    throw new ApiError('Identifiants invalides.', 401);
  }

  if (Number(user.is_active) !== 1) {
    throw new ApiError('Ce compte est désactivé. Contactez l’Administrateur GMAO.', 403);
  }

  // Nettoyer les jetons expirés de l'utilisateur
  await exec(
    pool,
    'DELETE FROM auth_tokens WHERE user_id = :uid AND expires_at <= NOW()',
    { uid: user.id }
  );

  const hours = remember ? 168 : 12;
  const token = randomToken();
  const tokenHash = await sha256(token);

  await exec(
    pool,
    `INSERT INTO auth_tokens (user_id, token_hash, expires_at)
     VALUES (:user_id, :token_hash, :expires_at)`,
    { user_id: user.id, token_hash: tokenHash, expires_at: expiresLater(hours) }
  );

  return {
    success: true,
    token,
    expiresInHours: hours,
    user: formatUserRow(user),
  };
}

export async function handleLogout(req: ApiRequest): Promise<Record<string, unknown>> {
  const pool = getPool();
  const auth = req.headers.authorization ?? '';
  const match = /Bearer\s+(.+)/i.exec(auth);
  const token = match ? match[1].trim() : null;

  if (token) {
    await exec(pool, 'DELETE FROM auth_tokens WHERE token_hash = :hash', {
      hash: await sha256(token),
    });
  }

  return { success: true, message: 'Déconnexion effectuée.' };
}

export async function handleSetup(req: ApiRequest): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  const name = String(body.name ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const matricule = String(body.matricule ?? '100001').trim();
  const password = String(body.password ?? '');

  if (name === '' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError('Veuillez fournir un nom complet et un email valide.', 422);
  }
  if (password.length < 8) {
    throw new ApiError('Le mot de passe administrateur doit contenir au moins 8 caractères.', 422);
  }
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(matricule)) {
    throw new ApiError('Matricule invalide (3 à 20 caractères alphanumériques).', 422);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const countRows = await q<{ total: number }>(
      conn,
      'SELECT COUNT(*) AS total FROM users FOR UPDATE'
    );
    if ((countRows[0]?.total ?? 0) > 0) {
      await conn.rollback();
      throw new ApiError('La configuration initiale a déjà été effectuée.', 409);
    }

    const roleRows = await q<{ id: number }>(
      conn,
      'SELECT id FROM roles WHERE code = :code LIMIT 1',
      { code: 'admin' }
    );
    const roleId = roleRows[0]?.id;
    if (!roleId) {
      await conn.rollback();
      throw new ApiError('Table roles non initialisée. Contactez l’administrateur technique.', 500);
    }

    const hash = bcrypt.hashSync(password, 10);
    const inserted = await exec(
      conn,
      `INSERT INTO users (matricule, nom_complet, email, password_hash, role_id, unite_label, is_active)
       VALUES (:matricule, :nom_complet, :email, :password_hash, :role_id, :unite_label, 1)`,
      {
        matricule,
        nom_complet: name,
        email,
        password_hash: hash,
        role_id: roleId,
        unite_label: 'DSI · Administration GMAO',
      }
    );
    const userId = inserted.insertId;

    const token = randomToken();
    const setupTokenHash = await sha256(token);
    await exec(
      conn,
      `INSERT INTO auth_tokens (user_id, token_hash, expires_at)
       VALUES (:user_id, :token_hash, :expires_at)`,
      { user_id: userId, token_hash: setupTokenHash, expires_at: expiresLater(24) }
    );

    await logHistory(
      conn,
      userId,
      toShortName(name),
      'Administrateur',
      'Configuration initiale',
      email,
      'Premier compte Administrateur créé et sécurisé.',
      null,
      null,
      null,
      null,
      true
    );

    await conn.commit();

    const userRows = await q<GmaoUserRow>(
      pool,
      `SELECT u.*, r.code AS role_code, r.libelle AS role_libelle, r.libelle AS role_label,
              NULL AS station_code, NULL AS station_nom, NULL AS service_nom
       FROM users u INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id = :id LIMIT 1`,
      { id: userId }
    );

    return { success: true, token, user: formatUserRow(userRows[0]) };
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
}

export async function handleStatus(req: ApiRequest): Promise<Record<string, unknown>> {
  const pool = getPool();

  const countRows = await q<{ total: number }>(pool, 'SELECT COUNT(*) AS total FROM users');
  const currentUser = await getAuthenticatedUser(pool, req);

  return {
    success: true,
    databaseConnected: true,
    needsSetup: (countRows[0]?.total ?? 0) === 0,
    authenticated: currentUser !== null,
    user: currentUser ? formatUserRow(currentUser) : null,
  };
}
