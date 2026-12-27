/**
 * Minimal HTTP plumbing for the in-browser API — pure TypeScript, no Node
 * or browser APIs. The router and every route share these helpers; the
 * frontend's request layer calls the router directly (see localApi.ts).
 */

/** An API request: parsed query, parsed JSON body and request headers. */
export interface ApiRequest {
  /** Parsed query string parameters. */
  query: Record<string, string>;
  /** Parsed JSON body (empty object when absent or not an object). */
  body: Record<string, unknown>;
  /** Request headers (lowercased keys), at least `authorization` is used. */
  headers: Record<string, string>;
}

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown>;

  constructor(message: string, status = 400, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = { success: false, message, ...extra };
  }
}

/** Parses a raw JSON body the way the original PHP backend did. */
export function parseJsonBody(raw: string): Record<string, unknown> {
  if (raw.trim() === '') {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw new ApiError('Format JSON invalide.', 400);
  }
}

/** Parses a URL search string ("?a=1&b=2") into a plain object. */
export function parseQueryParams(search: string): Record<string, string> {
  const query: Record<string, string> = {};
  new URLSearchParams(search.replace(/^\?/, '')).forEach((value, key) => {
    query[key] = value;
  });
  return query;
}

/** Validates the HTTP method against the allowed list for a route. */
export function requireMethod(method: string, allowed: string[]): string {
  const upper = (method ?? 'GET').toUpperCase();
  if (!allowed.includes(upper)) {
    throw new ApiError('Méthode HTTP non autorisée.', 405, {
      allow: allowed.join(', '),
    });
  }
  return upper;
}

/** Extracts the Bearer token from request headers. */
export function getBearerToken(headers: Record<string, string>): string | null {
  const header = headers.authorization ?? '';
  const match = /Bearer\s+(.+)/i.exec(header);
  if (!match) {
    return null;
  }
  const token = match[1].trim();
  return token !== '' ? token : null;
}
