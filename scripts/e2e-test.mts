/**
 * End-to-end test of the in-browser API. Exercises the full GMAO workflow:
 * auth -> declaration -> validation -> transmission -> planification ->
 * avancement -> rapport -> cloture, plus permis, dashboard, logs and CRUD.
 *
 * The tests call dispatchApiRequest() directly — exactly the code path the
 * browser uses (same router, same sql.js database) — so everything except
 * the IndexedDB persistence layer is covered.
 *
 * Run with: npm run test:e2e
 */
import bcrypt from 'bcryptjs';
import { initLocalDatabase, getPool, exec } from '../src/api/db';
import { dispatchApiRequest } from '../src/api/router';

const PASSWORD = 'Passw0rd!2026';

let failures = 0;
let checks = 0;

function check(label: string, condition: boolean, extra = ''): void {
  checks++;
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures++;
    console.log(`  FAIL  ${label} ${extra}`);
  }
}

async function api(
  method: string,
  path: string,
  options: { token?: string | null; body?: unknown } = {}
): Promise<{ status: number; json: Record<string, any> }> {
  const result = await dispatchApiRequest({
    method,
    path,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    headers: options.token ? { authorization: `Bearer ${options.token}` } : {},
  });
  return { status: result.status, json: result.payload };
}

async function login(identifier: string): Promise<string> {
  const { status, json } = await api('POST', '/auth/login', {
    body: { identifier, password: PASSWORD, remember: true },
  });
  if (status !== 200 || !json.token) {
    throw new Error(`login failed for ${identifier}: ${status} ${JSON.stringify(json)}`);
  }
  return json.token as string;
}

try {
  // ------------------------------------------------------------
  // Start the in-browser engine (same sql.js/WASM database as the browser)
  await initLocalDatabase();

  console.log(`\n[1] Bootstrap + status`);
  const status1 = await api('GET', '/auth/status');
  check('GET /auth/status 200', status1.status === 200);
  check('databaseConnected true', status1.json.databaseConnected === true);
  check('needsSetup false (seeded users)', status1.json.needsSetup === false);

  // Give every seeded account a known password for the test.
  const passwordHash = bcrypt.hashSync(PASSWORD, 10);
  await exec(getPool(), 'UPDATE users SET password_hash = :hash', { hash: passwordHash });

  // ------------------------------------------------------------
  console.log('\n[2] Auth');
  const badLogin = await api('POST', '/auth/login', {
    body: { identifier: 'romaissabensahnoun2@gmail.com', password: 'wrong' },
  });
  check('wrong password 401', badLogin.status === 401, `got ${badLogin.status}`);

  const adminToken = await login('romaissabensahnoun2@gmail.com');
  const noAuth = await api('GET', '/users');
  check('GET /users without token 401', noAuth.status === 401, `got ${noAuth.status}`);

  const me = await api('GET', '/auth/status', { token: adminToken });
  check('authenticated status', me.json.authenticated === true && me.json.user?.role === 'admin');
  check('user shortName format', typeof me.json.user?.shortName === 'string');

  // ------------------------------------------------------------
  console.log('\n[3] Stations / users / pannes');
  const stations = await api('GET', '/stations', { token: adminToken });
  check('14 stations', stations.json.stations?.length === 14, `got ${stations.json.stations?.length}`);
  check('3 services', stations.json.services?.length === 3);

  const users = await api('GET', '/users', { token: adminToken });
  check('admin sees non-intervenants (7)', users.json.users?.length === 7, `got ${users.json.users?.length}`);
  check('8 roles listed', users.json.roles?.length === 8);

  const pannes = await api('GET', '/pannes', { token: adminToken });
  check('failureTypes returned (31 active)', Array.isArray(pannes.json.failureTypes) && pannes.json.failureTypes.length === 31, `got ${pannes.json.failureTypes?.length}`);

  // ------------------------------------------------------------
  console.log('\n[4] Create demandeur + declare panne');
  const newUser = await api('POST', '/users', {
    token: adminToken,
    body: {
      name: 'test demandeur',
      email: 'test.demandeur@naftal.dz',
      role: 'demandeur',
      roleLabel: 'Demandeur (Tlemcen)',
      password: PASSWORD,
      stationCode: 'R1322',
    },
  });
  check('POST /users 201', newUser.status === 201, `got ${newUser.status}`);
  check('new demandeur has station R1322', newUser.json.user?.stationCode === 'R1322');

  const dupUser = await api('POST', '/users', {
    token: adminToken,
    body: {
      name: 'x',
      email: 'test.demandeur@naftal.dz',
      role: 'hse',
      password: PASSWORD,
    },
  });
  check('duplicate email 409', dupUser.status === 409, `got ${dupUser.status}`);

  const demandeurToken = await login('test.demandeur@naftal.dz');
  const forbid = await api('GET', '/users', { token: demandeurToken });
  check('demandeur GET /users 403', forbid.status === 403, `got ${forbid.status}`);

  const demande = await api('POST', '/demandes', {
    token: demandeurToken,
    body: {
      failureTypeId: 12,
      urgency: 'Critique',
      description: 'Fuite importante détectée sur la piste GPL.',
      safetyShutdown: true,
    },
  });
  check('POST /demandes 201', demande.status === 201, `got ${demande.status}`);
  const demandeRef = demande.json.request?.id as string;
  check('reference DI- format', /^DI-\d{8}-/.test(demandeRef ?? ''), demandeRef);
  check('status en_attente_district', demande.json.request?.status === 'en_attente_district');
  check('timeline has 5 steps', demande.json.request?.timeline?.length === 5);
  check('shortDate French format', /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(demande.json.request?.shortDate ?? ''));

  // ------------------------------------------------------------
  console.log('\n[5] Workflow: district -> tech -> maintenance');
  const districtToken = await login('jamal@naftal.dz');
  const validated = await api('PUT', '/demandes', {
    token: districtToken,
    body: { id: demandeRef, action: 'validate_district' },
  });
  check('validate_district 200', validated.status === 200, `got ${validated.status}`);
  check('statut validee_district', validated.json.request?.status === 'validee_district');

  const techToken = await login('adel@naftal.dz');
  const transmitted = await api('PUT', '/demandes', {
    token: techToken,
    body: {
      id: demandeRef,
      action: 'transmit_tech',
      service: 'Service Maintenance GPL & Pression',
    },
  });
  check('transmit_tech 200', transmitted.status === 200, `got ${transmitted.status}`);
  check('statut transmise_maintenance', transmitted.json.request?.status === 'transmise_maintenance');
  check('assignedService set', transmitted.json.request?.assignedService === 'Service Maintenance GPL & Pression');

  // ------------------------------------------------------------
  console.log('\n[6] Planification + permis auto');
  const maintToken = await login('omar@naftal.dz');
  const planned = await api('POST', '/interventions', {
    token: maintToken,
    body: {
      requestId: demandeRef,
      diagnosis: 'Remplacement du joint de pompe.',
      parts: 'Kit joints + consommables standards',
      technicianIds: [20],
    },
  });
  check('POST /interventions 201', planned.status === 201, `got ${planned.status}`);
  check('statut en_cours_maintenance', planned.json.request?.status === 'en_cours_maintenance');
  check('interventionId INT- format', /^INT-\d{8}-/.test(planned.json.request?.interventionId ?? ''));
  check('permit auto-created (PT-)', /^PT-\d{8}-/.test(planned.json.request?.permitId ?? ''), planned.json.request?.permitId);

  const wrongTech = await api('POST', '/interventions', {
    token: maintToken,
    body: { requestId: demandeRef, diagnosis: 'x', parts: 'y', technicianIds: [999] },
  });
  check('unknown technician 404', wrongTech.status === 404, `got ${wrongTech.status}`);

  // ------------------------------------------------------------
  console.log('\n[7] Avancement + rapport');
  const intervToken = await login('nori@naftal.dz');
  const progress = await api('PUT', '/interventions', {
    token: intervToken,
    body: {
      requestId: demandeRef,
      progressLabel: 'En cours (75%)',
      startDate: '27/12/2026 08:00',
      endDate: '27/12/2026 12:00',
      workDone: 'Démontage et remplacement du joint en cours.',
    },
  });
  check('PUT /interventions 200', progress.status === 200, `got ${progress.status}`);
  check('progressLabel updated', progress.json.request?.progressLabel === 'En cours (75%)');

  const report = await api('POST', '/rapports', {
    token: intervToken,
    body: {
      requestId: demandeRef,
      startDate: '27/12/2026 08:00',
      endDate: '27/12/2026 11:30',
      workDone: 'Joint remplacé et pompe testée avec succès.',
    },
  });
  check('POST /rapports 201', report.status === 201, `got ${report.status}`);
  check('reportCode RAP-...pdf', /^RAP-.+\.pdf$/.test(report.json.reportCode ?? ''));
  check('statut fin_a_valider', report.json.request?.status === 'fin_a_valider');

  const fetchedReport = await api('GET', `/rapports?request_id=${demandeRef}`, {
    token: intervToken,
  });
  check('GET report 200', fetchedReport.status === 200, `got ${fetchedReport.status}`);
  check('report technicians listed', fetchedReport.json.report?.technicians?.length === 1);
  check('durationMinutes computed', fetchedReport.json.report?.durationMinutes === 210, `got ${fetchedReport.json.report?.durationMinutes}`);

  // ------------------------------------------------------------
  console.log('\n[8] Clôture + HSE permis');
  const centreToken = await login('mounir@naftal.dz');
  const closed = await api('PUT', '/demandes', {
    token: centreToken,
    body: { id: demandeRef, action: 'close_centre' },
  });
  check('close_centre 200', closed.status === 200, `got ${closed.status}`);
  check('statut cloturee', closed.json.request?.status === 'cloturee');

  const hseToken = await login('rania@naftal.dz');
  const permits = await api('GET', '/permis', { token: hseToken });
  check('GET /permits 200 (2 permits)', permits.status === 200 && permits.json.permits?.length === 2);
  const newPermit = permits.json.permits.find(
    (p: any) => p.requestId === demandeRef
  );
  check('new permit found', Boolean(newPermit));

  const toggled = await api('PUT', '/permis', {
    token: hseToken,
    body: { id: newPermit.id, toggleItemId: 'c3' },
  });
  check('toggle checklist', toggled.json.permit?.docsAttached === 3, `got ${toggled.json.permit?.docsAttached}`);

  const decision = await api('PUT', '/permis', {
    token: hseToken,
    body: { id: newPermit.id, decision: 'valide', observations: 'Consignation vérifiée.' },
  });
  check('permit decision valide', decision.json.permit?.status === 'valide');

  // ------------------------------------------------------------
  console.log('\n[9] Dashboard / logs / visibility');
  const dashboard = await api('GET', '/dashboard', { token: adminToken });
  check('dashboard totalRequests >= 4', dashboard.json.stats?.totalRequests >= 4, `got ${dashboard.json.stats?.totalRequests}`);
  check('dashboard closed >= 2', dashboard.json.stats?.closed >= 2);
  check('breakdownByType array', Array.isArray(dashboard.json.stats?.breakdownByType));

  const logs = await api('GET', `/historiques?demande_id=${demandeRef}`, { token: adminToken });
  check('request history >= 7 entries', logs.json.logs?.length >= 7, `got ${logs.json.logs?.length}`);

  const demandeurList = await api('GET', '/demandes', { token: demandeurToken });
  check('demandeur sees only own requests', demandeurList.json.requests?.length === 1, `got ${demandeurList.json.requests?.length}`);

  const centreList = await api('GET', '/demandes', { token: centreToken });
  check('centre sees only maintenance statuses', centreList.json.requests?.every(
    (r: any) => ['en_cours_maintenance', 'fin_a_valider', 'cloturee'].includes(r.status)
  ));

  // ------------------------------------------------------------
  console.log('\n[10] Biens / pieces CRUD');
  const newAsset = await api('POST', '/biens', {
    token: adminToken,
    body: { name: 'Balance poids lourds', stationCode: 'R1322', zone: 'Piste PL' },
  });
  check('POST /biens 201', newAsset.status === 201, `got ${newAsset.status}`);
  const assetId = newAsset.json.asset?.id;

  const updatedAsset = await api('PUT', '/biens', {
    token: adminToken,
    body: { id: assetId, status: 'En maintenance' },
  });
  check('PUT /biens status', updatedAsset.json.asset?.status === 'En maintenance');

  const parts = await api('GET', '/pieces', { token: adminToken });
  check('GET /pieces 6+', parts.json.spareParts?.length >= 6);
  const part = parts.json.spareParts[0];
  const stockUpdate = await api('PUT', '/pieces', {
    token: adminToken,
    body: { id: part.id, stock: 99 },
  });
  check('PUT /pieces stock', stockUpdate.json.sparePart?.stock === 99);

  const fullEdit = await api('PUT', '/pieces', {
    token: maintToken,
    body: {
      id: part.id,
      reference: part.reference,
      name: 'Désignation modifiée e2e',
      category: 'Utilités',
      minStock: 7,
      unit: 'kit',
      location: 'Magasin Tlemcen · Z-99',
    },
  });
  check(
    'PUT /pieces full edit',
    fullEdit.json.sparePart?.name === 'Désignation modifiée e2e' &&
      fullEdit.json.sparePart?.minStock === 7 &&
      fullEdit.json.sparePart?.unit === 'kit' &&
      fullEdit.json.sparePart?.location === 'Magasin Tlemcen · Z-99'
  );

  const createdPart = await api('POST', '/pieces', {
    token: maintToken,
    body: {
      reference: 'PR-E2E-999',
      name: 'Pièce test e2e',
      category: 'Consommables',
      stock: 5,
      minStock: 2,
      unit: 'pièce',
      location: 'Magasin Tlemcen · E2E',
    },
  });
  check('POST /pieces 201', createdPart.status === 201, `got ${createdPart.status}`);

  const duplicateRef = await api('POST', '/pieces', {
    token: maintToken,
    body: {
      reference: 'PR-E2E-999',
      name: 'Doublon',
      stock: 1,
    },
  });
  check('POST /pieces duplicate 422', duplicateRef.status === 422, `got ${duplicateRef.status}`);

  const removedPart = await api('DELETE', `/pieces?id=${createdPart.json.sparePart?.id}`, {
    token: maintToken,
  });
  check('DELETE /pieces', removedPart.status === 200, `got ${removedPart.status}`);

  const afterDelete = await api('GET', '/pieces', { token: maintToken });
  check(
    'deleted part gone',
    !afterDelete.json.spareParts?.some((p: any) => p.reference === 'PR-E2E-999')
  );

  // ------------------------------------------------------------
  console.log('\n[11] Logout / cleanup');
  const logout = await api('POST', '/auth/logout', { token: intervToken });
  check('logout 200', logout.status === 200);
  const afterLogout = await api('GET', '/demandes', { token: intervToken });
  check('token invalidated after logout', afterLogout.status === 401, `got ${afterLogout.status}`);

  const unknown = await api('GET', '/does-not-exist');
  check('unknown endpoint 404', unknown.status === 404, `got ${unknown.status}`);

  console.log(`\n=========================================`);
  console.log(`${checks - failures}/${checks} checks passed${failures ? `, ${failures} FAILED` : ''}`);
  console.log(`=========================================`);
  process.exit(failures === 0 ? 0 : 1);
} catch (error) {
  console.error('\nE2E crashed:', error);
  process.exit(1);
}
