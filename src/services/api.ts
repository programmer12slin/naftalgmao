import { localApiFetch } from '../api/localApi';
import {
  DashboardStats,
  FailureType,
  GmaoAsset,
  GmaoUser,
  InterventionReport,
  MaintenanceRequest,
  PlatformLog,
  SparePart,
  Station,
  UrgencyLevel,
  WorkPermit,
} from '../types/gmao';

// ======================================================
// AUTH TOKEN
// ======================================================

const TOKEN_KEY = 'naftal_gmao_token';

let authToken: string | null =
  typeof window !== 'undefined'
    ? localStorage.getItem(TOKEN_KEY) ||
      sessionStorage.getItem(TOKEN_KEY)
    : null;

export function setAuthToken(
  token: string | null,
  remember = false
): void {
  authToken = token;

  if (typeof window === 'undefined') return;

  if (token === null) {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    return;
  }

  if (remember) {
    localStorage.setItem(TOKEN_KEY, token);
    sessionStorage.removeItem(TOKEN_KEY);
  } else {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

// ======================================================
// API ERROR
// ======================================================

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// ======================================================
// REQUEST
// ======================================================

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let response: Response;

  try {
    // The API runs entirely in the browser (SQLite/WebAssembly) — no server.
    response = await localApiFetch(path, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      "Impossible d'initialiser la base de données locale. " +
        'Rechargez la page et réessayez.',
      0
    );
  }

  let data: Record<string, unknown>;

  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new ApiError(
      'Réponse invalide de l’API locale. Rechargez la page et réessayez.',
      response.status
    );
  }

  if (!response.ok || data.success === false) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : typeof data.message === 'string'
          ? data.message
          : `Erreur serveur (${response.status}).`;

    throw new ApiError(message, response.status);
  }

  return data as T;
}

// ======================================================
// TYPES
// ======================================================

export interface AuthStatusResponse {
  success: true;
  databaseConnected: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  user: GmaoUser | null;
}

export interface LoginResponse {
  success: true;
  token: string;
  expiresInHours?: number;
  user: GmaoUser;
}

export interface CreateUserPayload {
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  password: string;
  matricule?: string;
  stationCode?: string;
  specialty?: string;
  serviceMaintenanceId?: number;
  phone?: string;
  active?: boolean;
}

export interface UpdateUserPayload {
  name?: string;
  matricule?: string;
  email?: string;
  stationCode?: string;
  specialty?: string;
  serviceMaintenanceId?: number;
  phone?: string;
  active?: boolean;
  password?: string;
}

export interface UsersResponse {
  success: true;
  users: GmaoUser[];
  roles?: {
    id: number;
    code: string;
    libelle: string;
    description?: string | null;
  }[];
}

export interface StationsResponse {
  success: true;
  stations: (
    Station & {
      id: number;
      district: string;
      active: number;
      total: number;
    }
  )[];
  services: {
    id: number;
    nom: string;
    description: string | null;
  }[];
}

// ======================================================
// API
// ======================================================

export const gmaoApi = {
  // AUTHENTIFICATION

  checkAuthStatus: () =>
    request<AuthStatusResponse>('/auth/status'),

  setupFirstAdmin: (payload: {
    name: string;
    email: string;
    matricule: string;
    password: string;
  }) =>
    request<LoginResponse>('/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (
    identifier: string,
    password: string,
    remember: boolean
  ) =>
    request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier,
        password,
        remember,
      }),
    }),

  logout: () =>
    request<{ success: true }>('/auth/logout', {
      method: 'POST',
    }),

  // UTILISATEURS

  fetchUsers: () =>
    request<UsersResponse>('/users'),

  createUser: (payload: CreateUserPayload) =>
    request<{ success: true; user: GmaoUser }>(
      '/users',
      {
        method: 'POST',
        body: JSON.stringify({
          name: payload.name,
          email: payload.email,
          role: payload.role,
          roleLabel: payload.roleLabel,
          password: payload.password,
          matricule: payload.matricule,
          stationCode: payload.stationCode,
          specialty: payload.specialty,
          serviceMaintenanceId: payload.serviceMaintenanceId,
          phone: payload.phone,
          active: payload.active,
        }),
      }
    ),

  updateUser: (
    userId: string,
    updates: Partial<UpdateUserPayload>
  ) =>
    request<{ success: true; user: GmaoUser }>(
      '/users',
      {
        method: 'PUT',
        body: JSON.stringify({
          id: Number(userId),
          ...updates,
        }),
      }
    ),

  toggleUserActive: (id: string, active: boolean) =>
    request<{ success: true; user: GmaoUser }>(
      '/users',
      {
        method: 'PUT',
        body: JSON.stringify({
          id: Number(id),
          active,
        }),
      }
    ),

  deleteUser: (id: string) =>
    request<{ success: true }>(
      `/users?id=${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    ),

  // STATIONS ET SERVICES

  fetchStations: () =>
    request<StationsResponse>('/stations'),

  // BIENS

  fetchAssets: (stationCode?: string) => {
    const query = stationCode
      ? `?station_code=${encodeURIComponent(stationCode)}`
      : '';

    return request<{
      success: true;
      assets: GmaoAsset[];
    }>(`/biens${query}`);
  },

  createAsset: (payload: {
    name: string;
    code: string;
    zone: string;
    category?: string;
    stationCode?: string;
  }) =>
    request<{ success: true; asset: GmaoAsset }>(
      '/biens',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateAsset: (
    id: string,
    updates: Partial<
      Pick<GmaoAsset, 'name' | 'zone' | 'status'>
    >
  ) =>
    request<{ success: true; asset: GmaoAsset }>(
      '/biens',
      {
        method: 'PUT',
        body: JSON.stringify({
          id: Number(id),
          ...updates,
        }),
      }
    ),

  // TYPES DE PANNES

  fetchFailureTypes: () =>
    request<{
      success: true;
      failureTypes: FailureType[];
    }>('/pannes'),

  // DEMANDES D'INTERVENTION

  fetchRequests: (stationCode?: string) => {
    const query = stationCode
      ? `?station_code=${encodeURIComponent(stationCode)}`
      : '';

    return request<{
      success: true;
      requests: MaintenanceRequest[];
    }>(`/demandes${query}`);
  },

  createRequest: (payload: {
    stationId?: number | null;
    stationCode?: string;
    failureType: string;
    failureTypeId?: number;
    panneAutre?: string;
    urgency: UrgencyLevel;
    description: string;
    safetyShutdown: boolean;
  }) =>
    request<{
      success: true;
      request: MaintenanceRequest;
    }>('/demandes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRequestAction: (payload: {
    id: string;
    action:
      | 'validate_district'
      | 'refuse_district'
      | 'transmit_tech'
      | 'reject_tech'
      | 'close_centre';
    reason?: string;
    service?: string;
  }) =>
    request<{
      success: true;
      request: MaintenanceRequest;
    }>('/demandes', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // INTERVENTIONS

  planIntervention: (payload: {
    requestId: string;
    diagnosis: string;
    parts: string;
    technicianIds: number[];
  }) =>
    request<{
      success: true;
      request: MaintenanceRequest;
    }>('/interventions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateInterventionProgress: (payload: {
    requestId: string;
    progressLabel: string;
    startDate: string;
    endDate: string;
    workDone: string;
  }) =>
    request<{
      success: true;
      request: MaintenanceRequest;
    }>('/interventions', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // RAPPORTS

  submitInterventionReport: (payload: {
    requestId: string;
    startDate: string;
    endDate: string;
    workDone: string;
  }) =>
    request<{
      success: true;
      reportCode: string;
      request: MaintenanceRequest;
    }>('/rapports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchInterventionReport: (requestRef: string) =>
    request<{
      success: true;
      report: InterventionReport;
    }>(
      `/rapports?request_id=${encodeURIComponent(requestRef)}`
    ),

  // PERMIS DE TRAVAIL

  fetchPermits: () =>
    request<{
      success: true;
      permits: WorkPermit[];
    }>('/permis'),

  togglePermitChecklist: (
    id: string,
    toggleItemId: string
  ) =>
    request<{
      success: true;
      permit: WorkPermit;
    }>('/permis', {
      method: 'PUT',
      body: JSON.stringify({
        id,
        toggleItemId,
      }),
    }),

  decidePermit: (
    id: string,
    decision: 'valide' | 'refuse',
    observations: string
  ) =>
    request<{
      success: true;
      permit: WorkPermit;
    }>('/permis', {
      method: 'PUT',
      body: JSON.stringify({
        id,
        decision,
        observations,
      }),
    }),

  // PIECES DE RECHANGE

  fetchSpareParts: () =>
    request<{
      success: true;
      spareParts: SparePart[];
    }>('/pieces'),

  createSparePart: (
    payload: Partial<SparePart>
  ) =>
    request<{ success: true; sparePart: SparePart }>('/pieces', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSparePart: (
    id: string,
    updates: Partial<SparePart>
  ) =>
    request<{ success: true; sparePart: SparePart }>('/pieces', {
      method: 'PUT',
      body: JSON.stringify({ id: Number(id), ...updates }),
    }),

  deleteSparePart: (id: string) =>
    request<{ success: true }>(`/pieces?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // HISTORIQUES

  fetchLogs: (limit = 40, requestId?: string) =>
    request<{
      success: true;
      logs: PlatformLog[];
    }>(
      `/historiques?limit=${limit}${
        requestId ? `&demande_id=${encodeURIComponent(requestId)}` : ''
      }`
    ),

  // DASHBOARD

  fetchDashboardStats: () =>
    request<{
      success: true;
      stats: DashboardStats;
    }>('/dashboard'),
};
