import type { DbTarget } from './db';
import { q, exec } from './db';
import { ApiError, getBearerToken, type ApiRequest } from './http';

/**
 * Port of backend/config/helpers.php — business helpers shared by all routes.
 */

export interface GmaoUserRow {
  id: number;
  matricule: string;
  nom_complet: string;
  email: string;
  telephone: string | null;
  role_id: number;
  station_id: number | null;
  service_maintenance_id: number | null;
  unite_label: string | null;
  specialite: string | null;
  is_active: number;
  role_code: string;
  role_libelle: string;
  role_label: string;
  station_code: string | null;
  station_nom: string | null;
  service_nom: string | null;
}

// ======================================================
// AUTHENTIFICATION
// ======================================================

export async function getAuthenticatedUser(
  pool: DbTarget,
  req: ApiRequest
): Promise<GmaoUserRow | null> {
  const token = getBearerToken(req.headers);
  if (token === null) {
    return null;
  }

  const tokenHash = await sha256(token);

  const rows = await q<GmaoUserRow>(
    pool,
    `SELECT
        u.id,
        u.matricule,
        u.nom_complet,
        u.email,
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
    FROM auth_tokens t
    INNER JOIN users u ON u.id = t.user_id
    INNER JOIN roles r ON r.id = u.role_id
    LEFT JOIN stations s ON s.id = u.station_id
    LEFT JOIN services_maintenance sm ON sm.id = u.service_maintenance_id
    WHERE t.token_hash = :token_hash
      AND t.expires_at > NOW()
      AND u.is_active = 1
    LIMIT 1`,
    { token_hash: tokenHash }
  );

  return rows[0] ?? null;
}

export async function requireAuth(pool: DbTarget, req: ApiRequest): Promise<GmaoUserRow> {
  const user = await getAuthenticatedUser(pool, req);
  if (user === null) {
    throw new ApiError('Authentification requise ou session expirée.', 401);
  }
  return user;
}

export function requireRoles(user: GmaoUserRow, allowedRoles: string[]): void {
  const role = user.role_code ?? '';
  if (!allowedRoles.includes(role)) {
    throw new ApiError('Accès interdit.', 403);
  }
}

// ======================================================
// VISIBILITÉ DES DEMANDES
// ======================================================

type Visibility = [sql: string, params: Record<string, unknown>];

export async function getDemandeVisibility(
  pool: DbTarget,
  user: GmaoUserRow,
  demandAlias = 'd',
  stationAlias = 's'
): Promise<Visibility> {
  const userId = user.id ?? 0;
  const role = user.role_code ?? '';

  switch (role) {
    case 'admin':
      return ['1 = 1', {}];

    case 'demandeur':
      return [`${demandAlias}.demandeur_id = :visibility_user_id`, { visibility_user_id: userId }];

    case 'district': {
      const districts = await q<{ district: string }>(
        pool,
        'SELECT DISTINCT district FROM stations ORDER BY district'
      );
      const unitLabel = (user.unite_label ?? '').trim();
      let matchedDistrict: string | null = null;

      for (const row of districts) {
        if (unitLabel !== '' && unitLabel.toLowerCase().includes(row.district.toLowerCase())) {
          matchedDistrict = row.district;
          break;
        }
      }

      if (matchedDistrict === null && districts.length === 1) {
        matchedDistrict = districts[0].district;
      }

      return matchedDistrict !== null
        ? [`${stationAlias}.district = :visibility_district`, { visibility_district: matchedDistrict }]
        : ['1 = 0', {}];
    }

    case 'centre':
      return [
        `${demandAlias}.statut IN ('en_cours_maintenance', 'fin_a_valider', 'cloturee')`,
        {},
      ];

    case 'hse':
      return [`${demandAlias}.id IN (SELECT pt.demande_id FROM permis_travail pt)`, {}];

    case 'departement_tech':
      return [
        `${demandAlias}.statut IN (
            'validee_district', 'rejetee_tech', 'transmise_maintenance',
            'en_cours_maintenance', 'fin_a_valider', 'cloturee'
        )`,
        {},
      ];

    case 'maintenance': {
      const serviceId = user.service_maintenance_id ?? 0;
      const serviceClause = serviceId > 0
        ? ` AND ${demandAlias}.service_maintenance_id = :visibility_service_id`
        : '';
      const params = serviceId > 0 ? { visibility_service_id: serviceId } : {};

      return [
        `${demandAlias}.statut IN ('transmise_maintenance', 'en_cours_maintenance', 'fin_a_valider', 'cloturee')${serviceClause}`,
        params,
      ];
    }

    case 'intervenant':
      return [
        `EXISTS (
            SELECT 1
            FROM interventions visibility_i
            INNER JOIN intervention_intervenant visibility_ii
                ON visibility_ii.intervention_id = visibility_i.id
            WHERE visibility_i.demande_id = ${demandAlias}.id
              AND visibility_ii.intervenant_id = :visibility_user_id
        )`,
        { visibility_user_id: userId },
      ];

    default:
      return ['1 = 0', {}];
  }
}

// ======================================================
// RÉFÉRENCES MÉTIER
// ======================================================

export function generateNextReference(table: string, prefix: string): string {
  const allowedTables: Record<string, string> = {
    demandes_intervention: 'DI',
    interventions: 'INT',
    permis_travail: 'PT',
  };

  if (allowedTables[table] !== prefix) {
    throw new Error('Table ou préfixe de référence non autorisé.');
  }

  return `${prefix}-${ymd()}-${randomHex(5).toUpperCase()}`;
}

// ======================================================
// RÉCUPÉRATION ET FORMATAGE DES DEMANDES
// ======================================================

const DEMANDE_SELECT = `
    SELECT
        d.id AS demande_id,
        d.reference,
        d.urgence,
        d.statut,
        d.service_maintenance_id,
        d.motif_refus,
        d.diagnostic_preliminaire,
        d.pieces_prevues,
        d.created_at,
        p.id AS panne_id,
        p.station_id,
        p.bien_id,
        p.type_panne_id,
        p.panne_autre,
        p.description,
        p.arret_securite,
        s.code AS station_code,
        s.nom AS station_nom,
        s.district AS station_district,
        b.nom AS bien_nom,
        b.code AS bien_code,
        tp.nom AS type_panne_nom,
        tp.is_autre,
        demandeur.nom_complet AS demandeur_nom,
        sm.nom AS service_nom,
        i.reference AS intervention_reference,
        i.avancement_label,
        i.date_debut,
        i.date_fin,
        i.travaux_effectues,
        (
            SELECT technicien.id
            FROM intervention_intervenant ii
            INNER JOIN users technicien ON technicien.id = ii.intervenant_id
            WHERE ii.intervention_id = i.id
            ORDER BY ii.assigned_at ASC
            LIMIT 1
        ) AS assigned_technician_id,
        (
            SELECT GROUP_CONCAT(
                technicien.nom_complet
                ORDER BY ii.assigned_at ASC
                SEPARATOR ', '
            )
            FROM intervention_intervenant ii
            INNER JOIN users technicien ON technicien.id = ii.intervenant_id
            WHERE ii.intervention_id = i.id
        ) AS assigned_technician_name,
        (
            SELECT GROUP_CONCAT(
                technicien.id
                ORDER BY ii.assigned_at ASC
                SEPARATOR ','
            )
            FROM intervention_intervenant ii
            INNER JOIN users technicien ON technicien.id = ii.intervenant_id
            WHERE ii.intervention_id = i.id
        ) AS assigned_technician_ids,
        (
            SELECT pt.reference
            FROM permis_travail pt
            WHERE pt.demande_id = d.id
            ORDER BY pt.id DESC
            LIMIT 1
        ) AS permit_reference,
        ri.code_rapport AS report_code,
        ri.updated_at AS report_updated_at,
        rapport_auteur.nom_complet AS report_author_name
    FROM demandes_intervention d
    INNER JOIN pannes p ON p.id = d.panne_id
    INNER JOIN stations s ON s.id = p.station_id
    INNER JOIN types_pannes tp ON tp.id = p.type_panne_id
    INNER JOIN users demandeur ON demandeur.id = d.demandeur_id
    LEFT JOIN biens b ON b.id = p.bien_id
    LEFT JOIN services_maintenance sm ON sm.id = d.service_maintenance_id
    LEFT JOIN interventions i ON i.demande_id = d.id
    LEFT JOIN rapports_intervention ri ON ri.intervention_id = i.id
    LEFT JOIN users rapport_auteur ON rapport_auteur.id = ri.auteur_id
`;

export interface DemandeRow {
  demande_id: number;
  reference: string;
  urgence: string;
  statut: string;
  service_maintenance_id: number | null;
  motif_refus: string | null;
  diagnostic_preliminaire: string | null;
  pieces_prevues: string | null;
  created_at: string;
  panne_id: number;
  station_id: number;
  bien_id: number | null;
  type_panne_id: number;
  panne_autre: string | null;
  description: string;
  arret_securite: number;
  station_code: string;
  station_nom: string;
  station_district: string;
  bien_nom: string | null;
  bien_code: string | null;
  type_panne_nom: string;
  is_autre: number;
  demandeur_nom: string;
  service_nom: string | null;
  intervention_reference: string | null;
  avancement_label: string | null;
  date_debut: string | null;
  date_fin: string | null;
  travaux_effectues: string | null;
  assigned_technician_id: number | null;
  assigned_technician_name: string | null;
  assigned_technician_ids: string | null;
  permit_reference: string | null;
  report_code: string | null;
  report_updated_at: string | null;
  report_author_name: string | null;
  timeline_events?: TimelineEvent[];
}

interface TimelineEvent {
  demande_id: number;
  action: string;
  nouveau_statut: string | null;
  acteur_nom: string;
  created_at: string;
}

export async function fetchDemandeRows(
  pool: DbTarget,
  whereSql = '',
  params: Record<string, unknown> = {}
): Promise<DemandeRow[]> {
  const rows = await q<DemandeRow>(
    pool,
    `${DEMANDE_SELECT} ${whereSql} ORDER BY d.id DESC`,
    params
  );

  if (rows.length === 0) {
    return rows;
  }

  const timelineParams: Record<string, unknown> = {};
  rows.forEach((row, index) => {
    timelineParams[`timeline_demand_${index}`] = row.demande_id;
  });

  const placeholders = rows.map((_, index) => `:timeline_demand_${index}`).join(', ');

  const events = await q<TimelineEvent>(
    pool,
    `SELECT demande_id, action, nouveau_statut, acteur_nom, created_at
     FROM historiques
     WHERE demande_id IN (${placeholders})
       AND (
           action = :declaration_action
           OR nouveau_statut IN (
               'en_attente_district',
               'validee_district',
               'refusee_district',
               'rejetee_tech',
               'transmise_maintenance',
               'fin_a_valider',
               'cloturee'
           )
       )
     ORDER BY demande_id ASC, created_at ASC, id ASC`,
    { ...timelineParams, declaration_action: 'Déclaration panne' }
  );

  const eventsByDemand = new Map<number, TimelineEvent[]>();
  for (const event of events) {
    const list = eventsByDemand.get(event.demande_id) ?? [];
    list.push(event);
    eventsByDemand.set(event.demande_id, list);
  }

  for (const row of rows) {
    row.timeline_events = eventsByDemand.get(row.demande_id) ?? [];
  }

  return rows;
}

export function buildDemandePayload(row: DemandeRow): Record<string, unknown> {
  const status = String(row.statut);
  let failureType = String(row.type_panne_nom);
  const panneAutre = row.panne_autre !== null ? String(row.panne_autre) : null;

  if (Number(row.is_autre) === 1 && panneAutre !== null) {
    failureType += ' : ' + panneAutre;
  }

  const stepTitles: Record<number, string> = {
    1: 'Déclaration enregistrée',
    2: 'Validation District',
    3: 'Orientation technique',
    4: 'Traitement Maintenance',
    5: 'Clôture Centre',
  };

  const hasReport = row.report_code !== null && row.report_code !== '';
  let activeStep: number;
  if (['fin_a_valider', 'cloturee'].includes(status) && !hasReport) {
    activeStep = 4;
  } else if (['en_attente_district', 'refusee_district'].includes(status)) {
    activeStep = 2;
  } else if (['validee_district', 'rejetee_tech'].includes(status)) {
    activeStep = 3;
  } else if (['transmise_maintenance', 'en_cours_maintenance'].includes(status)) {
    activeStep = 4;
  } else if (['fin_a_valider', 'cloturee'].includes(status)) {
    activeStep = 5;
  } else {
    activeStep = 2;
  }

  const rejectedStep =
    status === 'refusee_district' ? 2 : status === 'rejetee_tech' ? 3 : 0;
  const completedStep = status === 'cloturee' && hasReport ? 5 : activeStep - 1;

  const transitionEvents: Record<string, TimelineEvent> = {};
  let declarationEvent: TimelineEvent | null = null;
  for (const event of row.timeline_events ?? []) {
    const eventStatus = event.nouveau_statut ?? '';
    if (
      declarationEvent === null &&
      (eventStatus === 'en_attente_district' || event.action === 'Déclaration panne')
    ) {
      declarationEvent = event;
    }
    if (eventStatus !== '') {
      transitionEvents[eventStatus] = event;
    }
  }

  let reportEvent: { created_at: string; acteur_nom: string } | null =
    transitionEvents['fin_a_valider'] ?? null;
  if (reportEvent === null && hasReport && row.report_updated_at) {
    reportEvent = {
      created_at: row.report_updated_at,
      acteur_nom: row.report_author_name ?? '',
    };
  }

  const timeline: Record<string, unknown>[] = [];

  for (const [stepStr, title] of Object.entries(stepTitles)) {
    const step = Number(stepStr);

    let stepState: string;
    if (step <= completedStep) {
      stepState = 'done';
    } else if (step === rejectedStep) {
      stepState = 'rejected';
    } else if (step === activeStep) {
      stepState = 'active';
    } else {
      stepState = 'pending';
    }

    let stepEvent: { created_at?: string; acteur_nom?: string } | null;
    if (step === 1) {
      stepEvent = declarationEvent;
    } else if (step === 2) {
      stepEvent =
        stepState === 'done'
          ? transitionEvents['validee_district'] ?? null
          : stepState === 'rejected'
            ? transitionEvents['refusee_district'] ?? null
            : declarationEvent;
    } else if (step === 3) {
      stepEvent =
        stepState === 'done'
          ? transitionEvents['transmise_maintenance'] ?? null
          : stepState === 'rejected'
            ? transitionEvents['rejetee_tech'] ?? null
            : transitionEvents['validee_district'] ?? null;
    } else if (step === 4) {
      stepEvent = stepState === 'done' ? reportEvent : transitionEvents['transmise_maintenance'] ?? null;
    } else {
      stepEvent = stepState === 'done' ? transitionEvents['cloturee'] ?? null : reportEvent;
    }

    let meta = '';
    if (stepState !== 'pending') {
      if (step === 1) {
        const createdAt = declarationEvent?.created_at ?? row.created_at;
        const actorName = declarationEvent?.acteur_nom ?? row.demandeur_nom;
        meta = formatDateFr(String(createdAt));
        if (String(actorName).trim() !== '') {
          meta += ' · ' + toShortName(String(actorName));
        }
      } else if (stepEvent !== null) {
        meta = formatDateFr(String(stepEvent.created_at));
        if (stepState !== 'active') {
          const actorName = String(stepEvent.acteur_nom ?? '').trim();
          if (actorName !== '') {
            meta += ' · ' + toShortName(actorName);
          }
        }
      } else if (step === 2 && stepState === 'active') {
        meta = formatDateFr(String(row.created_at));
      }
    }

    timeline.push({ step, title, meta, state: stepState });
  }

  const description = String(row.description);
  const districtName = row.station_district ?? '';

  let recipient: string;
  switch (status) {
    case 'en_attente_district':
      recipient = 'Responsable District' + (districtName !== '' ? ' ' + districtName : '');
      break;
    case 'validee_district':
    case 'rejetee_tech':
      recipient = 'Département Technique';
      break;
    case 'transmise_maintenance':
    case 'en_cours_maintenance':
      recipient = row.service_nom ?? 'Service Maintenance';
      break;
    case 'fin_a_valider':
      recipient = 'Responsable Centre';
      break;
    case 'cloturee':
    case 'refusee_district':
      recipient = 'Demandeur';
      break;
    default:
      recipient = 'Responsable District' + (districtName !== '' ? ' ' + districtName : '');
  }

  const assignedTechnicianIds = String(row.assigned_technician_ids ?? '')
    .split(',')
    .filter((id) => id !== '');

  return {
    id: String(row.reference),
    stationCode: String(row.station_code),
    stationName: String(row.station_nom),
    recipient,
    demandeurName: String(row.demandeur_nom),
    equipment: row.bien_nom ?? 'Équipement',
    equipmentCode: row.bien_code ?? '',
    failureType,
    failureTypeId: Number(row.type_panne_id),
    panneAutre,
    urgency: String(row.urgence),
    summary: failureType + ' — ' + description,
    description,
    safetyShutdown: Number(row.arret_securite) !== 0,
    status,
    createdAt: String(row.created_at),
    shortDate: formatDateFr(String(row.created_at)),
    assignedService: row.service_nom !== null ? String(row.service_nom) : null,
    refusalReason: row.motif_refus !== null ? String(row.motif_refus) : null,
    preliminaryDiagnosis: row.diagnostic_preliminaire !== null ? String(row.diagnostic_preliminaire) : null,
    plannedParts: row.pieces_prevues !== null ? String(row.pieces_prevues) : null,
    assignedTechnicianId: row.assigned_technician_id !== null ? String(row.assigned_technician_id) : null,
    assignedTechnicianIds,
    assignedTechnicianName: row.assigned_technician_name !== null ? String(row.assigned_technician_name) : null,
    interventionId: row.intervention_reference !== null ? String(row.intervention_reference) : null,
    permitId: row.permit_reference !== null ? String(row.permit_reference) : null,
    reportCode: row.report_code !== null ? String(row.report_code) : null,
    progressLabel: row.avancement_label !== null ? String(row.avancement_label) : null,
    startDate: row.date_debut !== null ? String(row.date_debut) : null,
    endDate: row.date_fin !== null ? String(row.date_fin) : null,
    workDone: row.travaux_effectues !== null ? String(row.travaux_effectues) : null,
    timeline,
  };
}

// ======================================================
// FORMATAGE
// ======================================================

/** Reformats a MySQL DATETIME ('YYYY-MM-DD HH:mm:ss') as 'DD/MM/YYYY HH:mm'. */
export function formatDateFr(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(date.trim());
  if (!match) {
    return date;
  }
  return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`;
}

/** Parses the French formats used by the app into a timestamp (ms) or null. */
export function parseFlexibleDate(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const iso = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (iso) {
    return Date.parse(
      `${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}:${iso[6] ?? '00'}Z`
    );
  }

  const fr = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2}))?$/.exec(value);
  if (fr) {
    return Date.parse(
      `${fr[3]}-${fr[2]}-${fr[1]}T${fr[4] ?? '00'}:${fr[5] ?? '00'}:00Z`
    );
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatUserRow(row: Partial<GmaoUserRow>): Record<string, unknown> {
  const roleCode = row.role_code ?? '';
  const stationCode = (row.station_code as string | null) ?? null;
  const stationName = (row.station_nom as string | null) ?? null;
  const serviceName = (row.service_nom as string | null) ?? null;

  const unitLabel = (row.unite_label as string | null) ?? serviceName ?? stationName ?? '';

  return {
    id: String(row.id ?? ''),
    matricule: String(row.matricule ?? ''),
    name: String(row.nom_complet ?? ''),
    shortName: toShortName(String(row.nom_complet ?? '')),
    email: String(row.email ?? ''),
    role: roleCode,
    roleLabel: String(row.role_label ?? row.role_libelle ?? ''),
    unitLabel: String(unitLabel),
    stationId: row.station_id !== undefined && row.station_id !== null ? Number(row.station_id) : null,
    stationCode,
    stationName,
    phone: row.telephone !== undefined && row.telephone !== null ? String(row.telephone) : null,
    serviceMaintenanceId:
      row.service_maintenance_id !== undefined && row.service_maintenance_id !== null
        ? Number(row.service_maintenance_id)
        : null,
    serviceName: serviceName !== null ? String(serviceName) : null,
    specialty: (row.specialite as string | null) ?? null,
    active: Number(row.is_active ?? 0) !== 0,
  };
}

export function toShortName(fullName: string): string {
  const trimmed = fullName.trim();
  if (trimmed === '') {
    return '';
  }
  return trimmed.split(/\s+/u).slice(0, 2).join(' ');
}

/** Port of PHP filter_var($value, FILTER_VALIDATE_BOOLEAN). */
export function toPhpBool(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return value === 1;
  }
  if (typeof value !== 'string') {
    return false;
  }
  return ['1', 'true', 'on', 'yes'].includes(value.toLowerCase());
}

// ======================================================
// HISTORIQUE DES OPÉRATIONS
// ======================================================

export async function logHistory(
  pool: DbTarget,
  userId: number,
  userName: string,
  roleLabel: string,
  action: string,
  reference: string,
  description: string,
  demandeId: number | null = null,
  interventionId: number | null = null,
  previousStatus: string | null = null,
  nextStatus: string | null = null,
  mustPersist = false
): Promise<void> {
  try {
    await exec(
      pool,
      `INSERT INTO historiques
      (
          demande_id,
          intervention_id,
          user_id,
          acteur_nom,
          role_label,
          action,
          cible,
          ancien_statut,
          nouveau_statut,
          details,
          created_at
      )
      VALUES
      (
          :demande_id,
          :intervention_id,
          :user_id,
          :acteur_nom,
          :role_label,
          :action,
          :cible,
          :ancien_statut,
          :nouveau_statut,
          :details,
          NOW()
      )`,
      {
        demande_id: demandeId,
        intervention_id: interventionId,
        user_id: userId,
        acteur_nom: userName,
        role_label: roleLabel,
        action,
        cible: reference.slice(0, 80),
        ancien_statut: previousStatus,
        nouveau_statut: nextStatus,
        details: description,
      }
    );
  } catch (error) {
    console.error('[Naftal GMAO History]', error);
    if (mustPersist) {
      throw error;
    }
  }
}

// ======================================================
// UTILITAIRES
// ======================================================

/** Random bytes as hex (Web Crypto — browser and Node). */
function randomHex(byteCount: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteCount));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function sha256(value: string): Promise<string> {
  // Web Crypto subtle digest — available in browsers (secure context) and Node.
  return crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(value))
    .then((digest) =>
      Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    );
}

export function randomToken(): string {
  return randomHex(32);
}

function ymd(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}
