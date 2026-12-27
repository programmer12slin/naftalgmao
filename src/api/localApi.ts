import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { dispatchApiRequest } from './router';
import { exportDatabase, initLocalDatabase } from './db';

/**
 * Browser entry point of the API.
 *
 * The frontend's request layer (src/services/api.ts) calls localApiFetch()
 * instead of the network fetch(): the request is dispatched to the router
 * against the in-browser SQLite database (sql.js/WebAssembly). On first
 * visit the database is created and seeded; every change is then persisted
 * to IndexedDB, so data survives page reloads.
 */

const IDB_NAME = 'naftal_gmao';
const IDB_STORE = 'state';
const IDB_KEY = 'database';
const SAVE_DEBOUNCE_MS = 400;

// ======================================================
// IndexedDB persistence
// ======================================================

function openIndexedDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function loadPersistedDatabase(): Promise<Uint8Array | undefined> {
  const idb = await openIndexedDb();
  if (!idb) {
    return undefined;
  }
  return new Promise((resolve) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const request = tx.objectStore(IDB_STORE).get(IDB_KEY);
    request.onsuccess = () => {
      const value = request.result;
      resolve(value instanceof Uint8Array ? value : undefined);
    };
    request.onerror = () => resolve(undefined);
  });
}

async function persistDatabase(bytes: Uint8Array): Promise<void> {
  const idb = await openIndexedDb();
  if (!idb) {
    return;
  }
  const tx = idb.transaction(IDB_STORE, 'readwrite');
  tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced save of the whole database to IndexedDB. */
function scheduleSave(): void {
  if (typeof indexedDB === 'undefined') {
    return;
  }
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      void persistDatabase(exportDatabase());
    } catch (error) {
      console.error('[Naftal GMAO] IndexedDB save failed:', error);
    }
  }, SAVE_DEBOUNCE_MS);
}

// ======================================================
// Engine bootstrap
// ======================================================

let readyPromise: Promise<void> | null = null;

function ensureReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const saved = await loadPersistedDatabase();
      await initLocalDatabase({
        saved,
        locateFile: (file: string) => (file.endsWith('.wasm') ? wasmUrl : file),
      });
    })();
  }
  return readyPromise;
}

// ======================================================
// Fetch shim
// ======================================================

/**
 * Drop-in replacement for fetch() against the in-browser API.
 * Returns a real Response so the existing service layer (status, ok,
 * json()) keeps working unchanged.
 */
export async function localApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  await ensureReady();

  const method = (init.method ?? 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? init.body : undefined;
  const headers = (init.headers ?? {}) as Record<string, string>;

  const result = await dispatchApiRequest({ method, path, body, headers });

  if (method !== 'GET' && method !== 'HEAD') {
    scheduleSave();
  }

  return new Response(JSON.stringify(result.payload), {
    status: result.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
