/**
 * Verifies that a database exported from one engine instance restores into
 * a fresh one (the browser reload path: IndexedDB bytes -> initLocalDatabase).
 */
import { initLocalDatabase, exportDatabase, getPool, q } from '../src/api/db';
import { dispatchApiRequest } from '../src/api/router';

// 1. Fresh engine + bootstrap (seeds users) + a write of our own.
await initLocalDatabase();
await dispatchApiRequest({ method: 'GET', path: '/auth/status' });
await dispatchApiRequest({
  method: 'POST',
  path: '/auth/login',
  body: JSON.stringify({ identifier: 'nobody@naftal.dz', password: 'x' }),
});
const pool = getPool();
const before = await q<{ total: number }>(pool, 'SELECT COUNT(*) AS total FROM users');
console.log('users in original db:', before[0].total);
if (before[0].total < 8) throw new Error('seed missing');

// Simulate a page reload: restore the exported bytes into a new module state
// by re-importing with a query cache-buster (tsx caches modules per path).
const bytes = exportDatabase();
console.log('exported bytes:', bytes.byteLength);

// 2. Restore into a fresh in-memory engine via a child process (module state
//    is a singleton here, so run a real restore in a subprocess).
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'naftal-restore-'));
const dbFile = join(dir, 'db.bin');
writeFileSync(dbFile, bytes);

const probe = `
import { readFileSync } from 'node:fs';
import { initLocalDatabase, getPool, q, exec } from '${new URL('../src/api/db.ts', import.meta.url).pathname}';
await initLocalDatabase({ saved: new Uint8Array(readFileSync('${dbFile}')) });
const pool = getPool();
const users = await q({ query: (sql, p) => pool.query(sql, p) }, 'SELECT COUNT(*) AS total FROM users');
if (users[0].total < 8) throw new Error('restore lost the users: ' + users[0].total);
await exec(pool, \"UPDATE users SET nom_complet = nom_complet WHERE id = 1\");
console.log('RESTORE_OK users=' + users[0].total);
`;
const probeFile = join(dir, 'probe.mts');
writeFileSync(probeFile, probe);

const result = spawnSync('npx', ['tsx', probeFile], { encoding: 'utf8', cwd: process.cwd() });
console.log(result.stdout.trim());
if (!result.stdout.includes('RESTORE_OK')) {
  console.error(result.stderr);
  process.exit(1);
}
console.log('restore test PASSED');
