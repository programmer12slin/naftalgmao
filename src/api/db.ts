import * as sqlJs from 'sql.js';
import type { Database as SqlJsDatabase } from 'sql.js';
/**
 * Database access for the Naftal GMAO app — 100 % client side.
 *
 * The whole API (this module, the router and every route file) runs in the
 * visitor's browser: SQLite is compiled to WebAssembly via sql.js, the
 * database is seeded from the original phpMyAdmin dump on first visit and
 * persisted to IndexedDB between visits. The same code runs under Node in
 * the e2e tests (sql.js falls back to plain WASM there, no browser APIs).
 *
 * Because a static site has no server, this replaces both former drivers
 * (node:sqlite and mysql2/TiDB). Exports keep the names the routes were
 * written against: getPool / q / exec / runSerialized.
 */

export type DbClient = {
  query(sql: string, params?: unknown): Promise<unknown[]>;
};

/** A database handle that queries can run against. */
export type DbTarget = DbClient;

/** A connection with explicit transaction control. */
export interface TransactionalConnection extends DbClient {
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
}

// ======================================================
// Driver / mode
// ======================================================

/** Single mode now — kept because schema.ts branches on it. */
export function getDriverMode(): 'sqlite' {
  return 'sqlite';
}

// ======================================================
// sql.js engine
// ======================================================

type InitSqlJsFn = (config?: sqlJs.SqlJsConfig) => Promise<sqlJs.SqlJsStatic>;

const initSqlJsFn: InitSqlJsFn =
  (sqlJs as unknown as { initSqlJs?: InitSqlJsFn }).initSqlJs ??
  ((sqlJs as unknown as { default: InitSqlJsFn }).default as InitSqlJsFn);

let db: SqlJsDatabase | null = null;
let initPromise: Promise<void> | null = null;

export interface InitOptions {
  /** Bytes of a previously exported database (restores saved state). */
  saved?: Uint8Array;
  /** Resolves the .wasm file location — browsers pass a Vite `?url` import. */
  locateFile?: (file: string) => string;
}

/**
 * Initializes the in-memory SQLite engine. Restores `saved` bytes when
 * given, otherwise starts from an empty database (seeded later by
 * ensureBootstrap on the first request).
 */
export function initLocalDatabase(options: InitOptions = {}): Promise<void> {
  if (db) {
    return Promise.resolve();
  }
  if (!initPromise) {
    initPromise = (async () => {
      const engine = await initSqlJsFn(
        options.locateFile ? { locateFile: options.locateFile } : undefined
      );
      const handle: SqlJsDatabase =
        options.saved && options.saved.length > 0
          ? new engine.Database(options.saved)
          : new engine.Database();
      handle.exec('PRAGMA foreign_keys = ON');
      db = handle;
    })();
  }
  return initPromise;
}

/** Serializes the whole database (for IndexedDB persistence). */
export function exportDatabase(): Uint8Array {
  return requireDb().export();
}

/** True once initLocalDatabase() has completed. */
export function isDatabaseInitialized(): boolean {
  return db !== null;
}

function requireDb(): SqlJsDatabase {
  if (!db) {
    throw new Error('Database not initialized — call initLocalDatabase() first.');
  }
  return db;
}

// ======================================================
// Query adapter (same contract as the former mysql2/node:sqlite adapters)
// ======================================================

/**
 * Adapts sql.js to the shape the routes expect:
 * query(sql, params) -> [rows] for reads, [{affectedRows, insertId}] for writes.
 */
class SqljsClient implements DbClient {
  query(sql: string, params: Record<string, unknown> | unknown[] = []): Promise<unknown[]> {
    return Promise.resolve(this.runQuery(sql, params));
  }

  private runQuery(sql: string, params: Record<string, unknown> | unknown[]): unknown[] {
    const handle = requireDb();
    const dialectSql = toSqliteDialect(sql);
    const isRead = /^\s*(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(dialectSql);
    const hasPlaceholders = /[:@$][A-Za-z_][A-Za-z0-9_]*/.test(dialectSql);
    const noParams =
      (Array.isArray(params) && params.length === 0) ||
      (typeof params === 'object' && params !== null && Object.keys(params).length === 0);

    // DDL and seed statements (no placeholders) go through exec(), which
    // accepts multiple statements and bodies containing semicolons
    // (e.g. CREATE TRIGGER).
    if (!isRead && !hasPlaceholders && noParams) {
      handle.exec(dialectSql);
      return [{ affectedRows: 0, insertId: 0 }];
    }

    // Parameterless reads can also use exec(): it returns {columns, values}
    // chunks directly.
    if (isRead && !hasPlaceholders) {
      const results = handle.exec(dialectSql);
      const rows: Record<string, unknown>[] = [];
      for (const result of results) {
        for (const row of result.values) {
          const record: Record<string, unknown> = {};
          result.columns.forEach((column, index) => {
            record[column] = row[index];
          });
          rows.push(record);
        }
      }
      return [rows];
    }

    const stmt = handle.prepare(dialectSql);
    try {
      stmt.bind(bindParams(dialectSql, params));

      if (isRead) {
        const rows: Record<string, unknown>[] = [];
        while (stmt.step()) {
          rows.push(stmt.getAsObject());
        }
        return [rows];
      }

      // One step() executes the whole INSERT/UPDATE/DELETE; getRowsModified()
      // then reports every row it changed.
      stmt.step();
      const affectedRows = handle.getRowsModified();
      const lastRow = handle.exec('SELECT last_insert_rowid() AS id');
      const insertId = Number(lastRow[0]?.values[0]?.[0] ?? 0);
      return [{ affectedRows, insertId }];
    } finally {
      stmt.free();
    }
  }
}

/** Rewrites the few MySQL-only constructs used by this API into SQLite. */
function toSqliteDialect(sql: string): string {
  return sql
    .replace(/\bFOR\s+UPDATE\b/gi, '')
    .replace(/\bNOW\s*\(\s*\)/gi, "datetime('now')")
    // GROUP_CONCAT(x ORDER BY y SEPARATOR ', ') → GROUP_CONCAT(x, ', ' ORDER BY y)
    .replace(
      /GROUP_CONCAT\s*\(\s*([^)]+?)\s+ORDER\s+BY\s+([^)]+?)\s+SEPARATOR\s+'([^']*)'\s*\)/gi,
      (_match, expr: string, order: string, separator: string) =>
        `GROUP_CONCAT(${expr.trim()}, '${separator}' ORDER BY ${order.trim()})`
    );
}

/** SQL values must never be undefined; booleans are stored as 0/1. */
function toSqlValue(value: unknown): sqlJs.SqlValue {
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  return value as sqlJs.SqlValue;
}

/**
 * Builds the sql.js bind object: only the parameters actually referenced by
 * the statement, keyed with their exact prefix (:name / @name / $name).
 */
function bindParams(
  sql: string,
  params: Record<string, unknown> | unknown[]
): sqlJs.BindParams {
  if (Array.isArray(params)) {
    return params.map(toSqlValue);
  }

  const referenced = new Set<string>();
  for (const match of sql.matchAll(/[:@$][A-Za-z_][A-Za-z0-9_]*/g)) {
    referenced.add(match[0]);
  }

  const bound: Record<string, sqlJs.SqlValue> = {};
  for (const name of referenced) {
    const key = name.slice(1);
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      bound[name] = toSqlValue(params[key]);
    }
  }
  return bound;
}

// ======================================================
// Pool shim (single shared connection)
// ======================================================

class SqljsPool implements DbClient {
  private readonly client = new SqljsClient();

  query(sql: string, params?: unknown): Promise<unknown[]> {
    return this.client.query(sql, params as Record<string, unknown> | unknown[]);
  }

  /**
   * The app runs on a single SQLite connection shared by all requests; the
   * dispatcher serializes requests, so transactions never interleave and
   * these methods can operate on the shared handle directly.
   */
  async getConnection(): Promise<TransactionalConnection> {
    const handle = requireDb();
    return {
      query: (sql: string, params?: unknown) =>
        this.client.query(sql, params as Record<string, unknown> | unknown[]),
      beginTransaction: async () => void handle.exec('BEGIN'),
      commit: async () => void handle.exec('COMMIT'),
      rollback: async () => void handle.exec('ROLLBACK'),
      release: () => undefined,
    };
  }
}

const pool = new SqljsPool();

/** Returns the shared database pool. */
export function getPool(): DbClient & { getConnection(): Promise<TransactionalConnection> } {
  return pool;
}

/**
 * Serializes request handling (one writer, shared connection) so
 * transactions never interleave.
 */
let queue: Promise<unknown> = Promise.resolve();

export function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

// ======================================================
// Shared helpers
// ======================================================

/** Runs a query and returns the rows. */
export async function q<T = Record<string, unknown>>(
  client: DbTarget,
  sql: string,
  params: Record<string, unknown> | unknown[] = {}
): Promise<T[]> {
  const [rows] = await client.query(sql, params as never);
  return rows as T[];
}

/** Runs a write query and returns affectedRows / insertId. */
export async function exec(
  client: DbTarget,
  sql: string,
  params: Record<string, unknown> | unknown[] = {}
): Promise<{ affectedRows: number; insertId: number }> {
  const [result] = await client.query(sql, params as never);
  const info = result as { affectedRows?: number; insertId?: number };
  return { affectedRows: info.affectedRows ?? 0, insertId: info.insertId ?? 0 };
}
