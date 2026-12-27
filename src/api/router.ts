import { getPool, isDatabaseInitialized, runSerialized } from './db';
import { ensureBootstrap } from './schema';
import {
  ApiError,
  parseJsonBody,
  parseQueryParams,
  requireMethod,
  type ApiRequest,
} from './http';
import { requireAuth, type GmaoUserRow } from './helpers';
import { handleLogin, handleLogout, handleSetup, handleStatus } from './routes/auth';
import { handleUsers } from './routes/users';
import { handleStations } from './routes/stations';
import { handleBiens } from './routes/biens';
import { handlePannes } from './routes/pannes';
import { handleDemandes } from './routes/demandes';
import { handleInterventions } from './routes/interventions';
import { handleRapports } from './routes/rapports';
import { handlePermis } from './routes/permis';
import { handlePieces } from './routes/pieces';
import { handleHistoriques } from './routes/historiques';
import { handleDashboard } from './routes/dashboard';

/**
 * Single entry point for every API call. Runs entirely in the browser (or
 * under Node in the e2e tests): the frontend request layer calls
 * dispatchApiRequest() through localApi.ts — no HTTP server involved.
 */

// Routes where a successful POST creates a resource (HTTP 201, as in the
// original PHP backend).
const CREATED_ON_POST = new Set([
  'auth/setup',
  'users',
  'biens',
  'pieces',
  'demandes',
  'interventions',
  'rapports',
]);

interface RouteConfig {
  methods: string[];
  requiresAuth: boolean;
  handler: (
    req: ApiRequest,
    user: GmaoUserRow,
    method: string
  ) => Promise<Record<string, unknown>>;
}

const ROUTES: Record<string, RouteConfig> = {
  'auth/login': { methods: ['POST'], requiresAuth: false, handler: (req) => handleLogin(req) },
  'auth/logout': { methods: ['POST'], requiresAuth: false, handler: (req) => handleLogout(req) },
  'auth/setup': { methods: ['POST'], requiresAuth: false, handler: (req) => handleSetup(req) },
  'auth/status': { methods: ['GET'], requiresAuth: false, handler: (req) => handleStatus(req) },
  users: { methods: ['GET', 'POST', 'PUT', 'DELETE'], requiresAuth: true, handler: handleUsers },
  stations: { methods: ['GET'], requiresAuth: true, handler: (req, _user) => handleStations(req, _user) },
  biens: { methods: ['GET', 'POST', 'PUT', 'DELETE'], requiresAuth: true, handler: handleBiens },
  pannes: { methods: ['GET'], requiresAuth: true, handler: (req, _user) => handlePannes(req, _user) },
  demandes: { methods: ['GET', 'POST', 'PUT', 'DELETE'], requiresAuth: true, handler: handleDemandes },
  interventions: { methods: ['GET', 'POST', 'PUT'], requiresAuth: true, handler: handleInterventions },
  rapports: { methods: ['GET', 'POST'], requiresAuth: true, handler: (req, _user, method) => handleRapports(req, _user, method) },
  permis: { methods: ['GET', 'PUT'], requiresAuth: true, handler: (req, _user, method) => handlePermis(req, _user, method) },
  pieces: { methods: ['GET', 'POST', 'PUT', 'DELETE'], requiresAuth: true, handler: (req, _user, method) => handlePieces(req, _user, method) },
  historiques: { methods: ['GET'], requiresAuth: true, handler: (req, _user) => handleHistoriques(req, _user) },
  dashboard: { methods: ['GET'], requiresAuth: true, handler: (req, _user) => handleDashboard(req, _user) },
};

/** One API call to execute against the in-browser database. */
export interface LocalApiCall {
  method: string;
  /**
   * Path after the API base, e.g. "/auth/login" or "/demandes?station=TL".
   * A leading "/api" is tolerated and stripped.
   */
  path: string;
  /** Raw JSON body as a string (optional). */
  body?: string;
  /** Request headers; `authorization: "Bearer …"` carries the session. */
  headers?: Record<string, string>;
}

/** The result of one API call: HTTP status + JSON payload. */
export interface LocalApiResponse {
  status: number;
  payload: Record<string, unknown>;
}

/** Dispatches one API call. Safe to call concurrently (serialized inside). */
export async function dispatchApiRequest(call: LocalApiCall): Promise<LocalApiResponse> {
  return runSerialized(() => dispatchCore(call));
}

async function dispatchCore(call: LocalApiCall): Promise<LocalApiResponse> {
  try {
    if (!isDatabaseInitialized()) {
      throw new Error('Database not initialized — call initLocalDatabase() first.');
    }

    const pool = getPool();
    await ensureBootstrap(pool);

    const [rawPath, search = ''] = call.path.split('?');
    const route = rawPath
      .replace(/^\/api\/?/, '')
      .replace(/^\//, '')
      .replace(/\.php$/, '')
      .replace(/\/+$/, '');

    if (route === '') {
      return {
        status: 200,
        payload: {
          success: true,
          message: 'API Naftal GMAO — see README.md for the available endpoints.',
        },
      };
    }

    const apiReq: ApiRequest = {
      query: parseQueryParams(search),
      body: parseJsonBody(call.body ?? ''),
      headers: normalizeHeaders(call.headers),
    };

    const config = ROUTES[route];
    if (!config) {
      throw new ApiError('Endpoint introuvable.', 404);
    }

    const method = requireMethod(call.method, config.methods);

    const user: GmaoUserRow | null = config.requiresAuth
      ? await requireAuth(pool, apiReq)
      : null;

    const payload = await config.handler(apiReq, user as GmaoUserRow, method);

    const status = method === 'POST' && CREATED_ON_POST.has(route) ? 201 : 200;
    return { status, payload };
  } catch (error) {
    if (error instanceof ApiError) {
      delete error.payload.allow;
      return { status: error.status, payload: error.payload };
    }

    console.error('[Naftal GMAO API]', error);
    return {
      status: 500,
      payload: { success: false, message: 'Erreur serveur interne.' },
    };
  }
}

function normalizeHeaders(headers: Record<string, string> = {}): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}
