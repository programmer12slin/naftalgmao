import bcrypt from 'bcryptjs';
import { getPool, q, exec } from '../db';
import { ApiError, type ApiRequest } from '../http';
import { formatUserRow, logHistory, toPhpBool, toShortName, type GmaoUserRow } from '../helpers';

interface RoleRow {
  id: number;
  code: string;
  libelle: string;
  description: string | null;
}

const USER_SELECT = `
    SELECT
        u.id,
        u.matricule,
        u.nom_complet,
        u.email,
        u.telephone,
        u.role_id,
        u.station_id,
        u.service_maintenance_id,
        u.unite_label,
        u.specialite,
        u.is_active,
        r.code AS role_code,
        r.libelle AS role_libelle,
        r.libelle AS role_label,
        s.code AS station_code,
        s.nom AS station_nom,
        sm.nom AS service_nom
    FROM users u
    INNER JOIN roles r ON r.id = u.role_id
    LEFT JOIN stations s ON s.id = u.station_id
    LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
`;

function mapRole(row: RoleRow): Record<string, unknown> {
  return {
    id: Number(row.id),
    code: String(row.code),
    libelle: String(row.libelle),
    description: row.description !== null ? String(row.description) : null,
  };
}

export async function handleUsers(
  req: ApiRequest,
  user: GmaoUserRow,
  method: string
): Promise<Record<string, unknown>> {
  const pool = getPool();
  const body = req.body;

  const actorRows = await q<{ code: string }>(
    pool,
    `SELECT r.code
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     WHERE u.id = :id
     LIMIT 1`,
    { id: user.id }
  );

  const actorRole = actorRows[0]?.code;
  if (!actorRole) {
    throw new ApiError('Utilisateur connecté introuvable.', 403);
  }

  // ======================================================
  // GET : Liste des utilisateurs selon les permissions
  // ======================================================

  if (method === 'GET') {
    let where: string;
    if (actorRole === 'admin') {
      where = "WHERE r.code != 'intervenant'";
    } else if (actorRole === 'maintenance') {
      where = "WHERE r.code = 'intervenant'";
    } else {
      throw new ApiError('Accès interdit.', 403);
    }

    const users = await q<GmaoUserRow>(
      pool,
      `${USER_SELECT} ${where} ORDER BY u.id DESC`
    );
    const roles = await q<RoleRow>(pool, 'SELECT id, code, libelle, description FROM roles ORDER BY id ASC');

    return {
      success: true,
      users: users.map(formatUserRow),
      roles: roles.map(mapRole),
    };
  }

  if (!['admin', 'maintenance'].includes(actorRole)) {
    throw new ApiError('Accès interdit.', 403);
  }

  // ======================================================
  // POST : Ajouter un utilisateur
  // ======================================================

  if (method === 'POST') {
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    let roleCode = String(body.role ?? '').trim();
    const roleLabelInput = String(body.roleLabel ?? '').trim();
    const password = String(body.password ?? '');
    let matricule = String(body.matricule ?? '').trim();
    const stationCode = String(body.stationCode ?? '').trim();
    let specialty = String(body.specialty ?? '').trim();
    const phone = String(body.phone ?? '').trim();
    const serviceMaintenanceIdInput = Number(body.serviceMaintenanceId ?? 0);
    const isActive = 'active' in body ? (toPhpBool(body.active) ? 1 : 0) : 1;

    if (
      name === '' ||
      name.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 150
    ) {
      throw new ApiError('Nom complet et email professionnel valide requis.', 422);
    }

    if (password.length < 8) {
      throw new ApiError('Le mot de passe initial doit contenir au moins 8 caractères.', 422);
    }

    // Détermination du rôle
    if (roleCode === '' && roleLabelInput !== '') {
      const lower = roleLabelInput.toLowerCase();
      if (lower.includes('admin')) roleCode = 'admin';
      else if (lower.includes('district')) roleCode = 'district';
      else if (lower.includes('centre')) roleCode = 'centre';
      else if (lower.includes('hse')) roleCode = 'hse';
      else if (lower.includes('département') || lower.includes('departement')) roleCode = 'departement_tech';
      else if (lower.includes('maintenance')) roleCode = 'maintenance';
      else if (lower.includes('intervenant')) roleCode = 'intervenant';
      else if (lower.includes('demandeur')) roleCode = 'demandeur';
    }

    const roleRows = await q<{ id: number; libelle: string }>(
      pool,
      'SELECT id, libelle FROM roles WHERE code = :code LIMIT 1',
      { code: roleCode }
    );
    const role = roleRows[0];
    if (!role) {
      throw new ApiError('Rôle métier invalide.', 422);
    }

    // Permissions de création
    if (actorRole === 'admin' && roleCode === 'intervenant') {
      throw new ApiError('Seul le Service Maintenance peut créer un Intervenant Technique.', 403);
    }
    if (actorRole === 'maintenance' && roleCode !== 'intervenant') {
      throw new ApiError('Le Service Maintenance peut créer uniquement des Intervenants Techniques.', 403);
    }

    // Station du Demandeur
    let stationId: number | null = null;

    if (roleCode === 'demandeur' && stationCode === '') {
      throw new ApiError('Veuillez sélectionner une station pour le Demandeur.', 422);
    }

    if (stationCode !== '') {
      const stRows = await q<{ id: number }>(
        pool,
        'SELECT id FROM stations WHERE code = :code LIMIT 1',
        { code: stationCode }
      );
      if (!stRows[0]) {
        throw new ApiError('Station introuvable.', 422);
      }
      stationId = Number(stRows[0].id);
    }

    if (roleCode !== 'demandeur') {
      stationId = null;
    }

    // Spécialité de l'Intervenant
    if (roleCode === 'intervenant' && specialty === '') {
      throw new ApiError('Veuillez sélectionner la spécialité de l’Intervenant.', 422);
    }
    if (roleCode === 'intervenant' && specialty.length > 100) {
      throw new ApiError('La spécialité ne peut pas dépasser 100 caractères.', 422);
    }
    if (roleCode !== 'intervenant') {
      specialty = '';
    }

    let serviceMaintenanceId: number | null = null;
    if (roleCode === 'intervenant') {
      if (serviceMaintenanceIdInput <= 0) {
        throw new ApiError('Veuillez sélectionner le service de maintenance de l’Intervenant.', 422);
      }
      const svcRows = await q<{ id: number }>(
        pool,
        'SELECT id FROM services_maintenance WHERE id = :id LIMIT 1',
        { id: serviceMaintenanceIdInput }
      );
      if (!svcRows[0]) {
        throw new ApiError('Service de maintenance introuvable.', 422);
      }
      serviceMaintenanceId = Number(svcRows[0].id);
    }

    if (phone.length > 30) {
      throw new ApiError('Le numéro de téléphone ne peut pas dépasser 30 caractères.', 422);
    }

    // Génération du matricule
    if (matricule === '') {
      const countRows = await q<{ total: number }>(pool, 'SELECT COUNT(*) AS total FROM users');
      matricule = String(108000 + (countRows[0]?.total ?? 0) + 1);
    }
    if (matricule.length > 20) {
      throw new ApiError('Le matricule ne peut pas dépasser 20 caractères.', 422);
    }

    // Vérification des doublons
    const dupRows = await q<{ id: number }>(
      pool,
      'SELECT id FROM users WHERE LOWER(email) = :email OR matricule = :mat LIMIT 1',
      { email, mat: matricule }
    );
    if (dupRows[0]) {
      throw new ApiError('Un compte avec cet email ou ce matricule existe déjà.', 409);
    }

    // Insertion
    const inserted = await exec(
      pool,
      `INSERT INTO users
      (
          matricule,
          nom_complet,
          email,
          password_hash,
          role_id,
          station_id,
          service_maintenance_id,
          unite_label,
          specialite,
          telephone,
          is_active
      )
      VALUES
      (
          :matricule,
          :nom_complet,
          :email,
          :password_hash,
          :role_id,
          :station_id,
          :service_maintenance_id,
          :unite_label,
          :specialite,
          :telephone,
          :is_active
      )`,
      {
        matricule,
        nom_complet: name,
        email,
        password_hash: bcrypt.hashSync(password, 10),
        role_id: role.id,
        station_id: stationId,
        service_maintenance_id: serviceMaintenanceId,
        unite_label: roleLabelInput !== '' ? roleLabelInput : String(role.libelle),
        specialite: roleCode === 'intervenant' ? specialty : null,
        telephone: phone !== '' ? phone : null,
        is_active: isActive,
      }
    );

    await logHistory(
      pool,
      user.id,
      toShortName(user.nom_complet),
      actorRole === 'admin' ? 'Administrateur' : 'Service Maintenance',
      'Création utilisateur',
      email,
      `${name} ajouté avec le rôle ${role.libelle}.`
    );

    const fetchRows = await q<GmaoUserRow>(
      pool,
      `${USER_SELECT} WHERE u.id = :id LIMIT 1`,
      { id: inserted.insertId }
    );

    return { success: true, user: formatUserRow(fetchRows[0]) };
  }

  // ======================================================
  // PUT : Modifier un utilisateur
  // ======================================================

  if (method === 'PUT') {
    const targetId = Number(body.id ?? req.query.id ?? 0);
    if (targetId <= 0) {
      throw new ApiError('Identifiant utilisateur requis.', 422);
    }

    const targetRows = await q<{
      id: number;
      matricule: string;
      nom_complet: string;
      email: string;
      is_active: number;
      station_id: number | null;
      service_maintenance_id: number | null;
      specialite: string | null;
      role_code: string;
    }>(
      pool,
      `SELECT
          u.id, u.matricule, u.nom_complet, u.email, u.is_active,
          u.station_id, u.service_maintenance_id, u.specialite,
          r.code AS role_code
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id = :id
       LIMIT 1`,
      { id: targetId }
    );

    const target = targetRows[0];
    if (!target) {
      throw new ApiError('Utilisateur introuvable.', 404);
    }

    // Permissions de modification
    if (actorRole === 'maintenance' && target.role_code !== 'intervenant') {
      throw new ApiError('Vous pouvez modifier uniquement les Intervenants Techniques.', 403);
    }
    if (actorRole === 'admin' && target.role_code === 'intervenant') {
      throw new ApiError('Seul le Service Maintenance peut modifier cet Intervenant.', 403);
    }

    // Empêcher le changement de rôle
    if ('role' in body || 'role_id' in body) {
      throw new ApiError('La modification du rôle n’est pas autorisée.', 403);
    }

    const updates: string[] = [];
    const params: Record<string, unknown> = { id: targetId };

    if ('name' in body) {
      const name = String(body.name).trim();
      if (name === '') {
        throw new ApiError('Nom complet obligatoire.', 422);
      }
      if (name.length > 120) {
        throw new ApiError('Le nom complet ne peut pas dépasser 120 caractères.', 422);
      }
      updates.push('nom_complet = :name');
      params.name = name;
    }

    if ('matricule' in body) {
      const matricule = String(body.matricule).trim();
      if (matricule === '') {
        throw new ApiError('Le matricule est obligatoire.', 422);
      }
      if (matricule.length > 20) {
        throw new ApiError('Le matricule ne peut pas dépasser 20 caractères.', 422);
      }

      const dupRows = await q<{ id: number }>(
        pool,
        'SELECT id FROM users WHERE matricule = :matricule AND id <> :id LIMIT 1',
        { matricule, id: targetId }
      );
      if (dupRows[0]) {
        throw new ApiError('Ce matricule est déjà utilisé.', 409);
      }

      updates.push('matricule = :matricule');
      params.matricule = matricule;
    }

    if ('email' in body) {
      const email = String(body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150) {
        throw new ApiError('Adresse email invalide.', 422);
      }

      const dupRows = await q<{ id: number }>(
        pool,
        'SELECT id FROM users WHERE LOWER(email) = :email AND id != :id LIMIT 1',
        { email, id: targetId }
      );
      if (dupRows[0]) {
        throw new ApiError('Cet email est déjà utilisé.', 409);
      }

      updates.push('email = :email');
      params.email = email;
    }

    if ('stationCode' in body) {
      if (target.role_code !== 'demandeur') {
        throw new ApiError('La station concerne uniquement le Demandeur.', 422);
      }

      const stationCode = String(body.stationCode).trim();
      const stRows = await q<{ id: number }>(
        pool,
        'SELECT id FROM stations WHERE code = :code LIMIT 1',
        { code: stationCode }
      );
      if (!stRows[0]) {
        throw new ApiError('Station introuvable.', 422);
      }

      updates.push('station_id = :station_id');
      params.station_id = Number(stRows[0].id);
    }

    if ('specialty' in body) {
      if (target.role_code !== 'intervenant') {
        throw new ApiError('La spécialité concerne uniquement l’Intervenant.', 422);
      }
      const specialty = String(body.specialty).trim();
      if (specialty === '') {
        throw new ApiError('La spécialité est obligatoire.', 422);
      }
      if (specialty.length > 100) {
        throw new ApiError('La spécialité ne peut pas dépasser 100 caractères.', 422);
      }
      updates.push('specialite = :specialite');
      params.specialite = specialty;
    }

    if ('serviceMaintenanceId' in body) {
      if (target.role_code !== 'intervenant') {
        throw new ApiError('Le service de maintenance concerne uniquement l’Intervenant.', 422);
      }
      const serviceMaintenanceId = Number(body.serviceMaintenanceId);
      const svcRows = await q<{ id: number }>(
        pool,
        'SELECT id FROM services_maintenance WHERE id = :id LIMIT 1',
        { id: serviceMaintenanceId }
      );
      if (!svcRows[0]) {
        throw new ApiError('Service de maintenance introuvable.', 422);
      }
      updates.push('service_maintenance_id = :service_maintenance_id');
      params.service_maintenance_id = Number(svcRows[0].id);
    }

    if ('phone' in body) {
      const phone = String(body.phone).trim();
      if (phone.length > 30) {
        throw new ApiError('Le numéro de téléphone ne peut pas dépasser 30 caractères.', 422);
      }
      updates.push('telephone = :telephone');
      params.telephone = phone !== '' ? phone : null;
    }

    // Activation / désactivation
    if ('active' in body) {
      const nextActive = toPhpBool(body.active) ? 1 : 0;

      if (targetId === user.id && nextActive === 0) {
        throw new ApiError('Vous ne pouvez pas désactiver votre propre compte.', 422);
      }

      updates.push('is_active = :active');
      params.active = nextActive;

      if (nextActive === 0) {
        await exec(pool, 'DELETE FROM auth_tokens WHERE user_id = :id', { id: targetId });
      }
    }

    // Modification du mot de passe
    if (body.password) {
      const newPwd = String(body.password);
      if (newPwd.length < 8) {
        throw new ApiError('Le nouveau mot de passe doit contenir au moins 8 caractères.', 422);
      }
      updates.push('password_hash = :hash');
      params.hash = bcrypt.hashSync(newPwd, 10);
    }

    if (updates.length > 0) {
      await exec(
        pool,
        `UPDATE users SET ${updates.join(', ')} WHERE id = :id`,
        params
      );
    }

    await logHistory(
      pool,
      user.id,
      toShortName(user.nom_complet),
      actorRole === 'admin' ? 'Administrateur' : 'Service Maintenance',
      'Modification utilisateur',
      target.email,
      'Modification du compte utilisateur.'
    );

    const fetchRows = await q<GmaoUserRow>(
      pool,
      `${USER_SELECT} WHERE u.id = :id LIMIT 1`,
      { id: targetId }
    );

    return { success: true, user: formatUserRow(fetchRows[0]) };
  }

  // ======================================================
  // DELETE : Supprimer un utilisateur
  // ======================================================

  if (method === 'DELETE') {
    const targetId = Number(req.query.id ?? 0);
    if (targetId <= 0) {
      throw new ApiError('Identifiant utilisateur requis.', 422);
    }
    if (targetId === user.id) {
      throw new ApiError('Impossible de supprimer votre propre compte.', 422);
    }

    const targetRows = await q<{
      id: number;
      matricule: string;
      nom_complet: string;
      email: string;
      role_code: string;
    }>(
      pool,
      `SELECT
          u.id, u.matricule, u.nom_complet, u.email, r.code AS role_code
       FROM users u
       INNER JOIN roles r ON r.id = u.role_id
       WHERE u.id = :id
       LIMIT 1`,
      { id: targetId }
    );

    const target = targetRows[0];
    if (!target) {
      throw new ApiError('Utilisateur introuvable.', 404);
    }

    const targetRole = target.role_code;

    if (actorRole === 'maintenance' && targetRole !== 'intervenant') {
      throw new ApiError('Vous pouvez supprimer uniquement les Intervenants Techniques.', 403);
    }
    if (actorRole === 'admin' && targetRole === 'intervenant') {
      throw new ApiError('Seul le Service Maintenance peut supprimer cet Intervenant.', 403);
    }

    if (targetRole === 'intervenant') {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await exec(conn, 'UPDATE users SET is_active = 0 WHERE id = :id', { id: targetId });
        await exec(conn, 'DELETE FROM auth_tokens WHERE user_id = :id', { id: targetId });
        await logHistory(
          conn,
          user.id,
          toShortName(user.nom_complet),
          'Service Maintenance',
          'Désactivation intervenant',
          target.matricule,
          'Intervenant désactivé sans suppression de son historique.',
          null,
          null,
          null,
          null,
          true
        );
        await conn.commit();
        return {
          success: true,
          message: 'Intervenant désactivé sans supprimer son historique.',
        };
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

    try {
      const del = await exec(pool, 'DELETE FROM users WHERE id = :id', { id: targetId });
      if (del.affectedRows === 0) {
        throw new ApiError('Utilisateur introuvable.', 404);
      }
      return { success: true, message: 'Utilisateur supprimé avec succès.' };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      console.error('[Users DELETE]', error);
      throw new ApiError(
        'Cet utilisateur est lié à des enregistrements métiers. Désactivez-le plutôt.',
        409
      );
    }
  }

  throw new ApiError('Méthode HTTP non autorisée.', 405);
}
