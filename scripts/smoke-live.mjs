const BACKEND_BASE_URL = (process.env.BACKEND_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '');
const FRONTEND_BASE_URL = (process.env.FRONTEND_URL || 'http://localhost:3001').replace(/\/$/, '');

const FRONTEND_ROUTES = [
  '/login',
  '/register',
  '/dashboard',
  '/billing',
  '/cv',
  '/jobs',
  '/resumes',
  '/cover-letters',
  '/admin',
  '/audit',
];

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  const data =
    parsed && typeof parsed === 'object' && 'data' in parsed ? parsed.data : parsed;

  return { response, parsed, data };
}

async function login(email, password) {
  const { response, parsed, data } = await fetchJson(`${BACKEND_BASE_URL}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  assert(
    response.ok,
    `Login gagal untuk ${email}: HTTP ${response.status} - ${JSON.stringify(parsed)}`,
  );

  const accessToken = data?.tokens?.accessToken || data?.accessToken;
  assert(typeof accessToken === 'string' && accessToken.length > 0, `Token kosong untuk ${email}`);
  return accessToken;
}

async function main() {
  console.log(`🚀 Running FreshCareer Live Smoke Check`);
  console.log(`   Backend : ${BACKEND_BASE_URL}`);
  console.log(`   Frontend: ${FRONTEND_BASE_URL}\n`);

  // 1. Health & Readiness + Backend Security Headers
  const health = await fetchJson(`${BACKEND_BASE_URL}/health`);
  assert(health.response.status === 200, `GET /health harus 200, dapat ${health.response.status}`);
  assert(
    !health.response.headers.get('x-powered-by'),
    'Backend masih mengekspos header X-Powered-By',
  );
  assert(
    health.response.headers.get('x-content-type-options') === 'nosniff',
    'Header X-Content-Type-Options: nosniff tidak ditemukan di backend',
  );
  assert(
    health.response.headers.get('x-frame-options') === 'DENY',
    'Header X-Frame-Options: DENY tidak ditemukan di backend',
  );

  const ready = await fetchJson(`${BACKEND_BASE_URL}/health/ready`);
  assert(ready.response.status === 200, `GET /health/ready harus 200, dapat ${ready.response.status}`);
  console.log('✅ [1/5] Backend health/readiness (200 OK) & security headers terverifikasi');

  // 2. Candidate Flow (aulia.rahma@mail.com)
  const candidateToken = await login('aulia.rahma@mail.com', 'Password123!');
  const authCandidate = { Authorization: `Bearer ${candidateToken}` };

  const balance = await fetchJson(`${BACKEND_BASE_URL}/credits/balance`, { headers: authCandidate });
  assert(balance.response.status === 200, `GET /credits/balance gagal: ${balance.response.status}`);
  assert(
    typeof balance.data?.availableBalance === 'number',
    'Response /credits/balance tidak valid',
  );

  const plans = await fetchJson(`${BACKEND_BASE_URL}/billing/plans`, { headers: authCandidate });
  assert(plans.response.status === 200, `GET /billing/plans gagal: ${plans.response.status}`);
  const planCodes = Array.isArray(plans.data) ? plans.data.map((p) => p.code) : [];
  for (const requiredCode of ['FREE', 'PRO_MONTHLY', 'CAREER_PASS']) {
    assert(
      planCodes.includes(requiredCode),
      `Paket ${requiredCode} tidak ditemukan di /billing/plans (ada: ${planCodes.join(', ')})`,
    );
  }

  const billingStatus = await fetchJson(`${BACKEND_BASE_URL}/billing/status`, {
    headers: authCandidate,
  });
  assert(
    billingStatus.response.status === 200,
    `GET /billing/status gagal: ${billingStatus.response.status}`,
  );
  assert(Array.isArray(billingStatus.data?.invoices), '/billing/status harus memuat array invoices');
  console.log(
    `✅ [2/5] Candidate flow OK (Saldo tersedia: ${balance.data.availableBalance} kredit, Paket: ${planCodes.join(', ')})`,
  );

  // 3. Admin Flow (admin@freshcareer.id)
  const adminToken = await login('admin@freshcareer.id', 'Password123!');
  const authAdmin = { Authorization: `Bearer ${adminToken}` };

  const adminOverview = await fetchJson(`${BACKEND_BASE_URL}/admin/overview`, {
    headers: authAdmin,
  });
  assert(
    adminOverview.response.status === 200,
    `GET /admin/overview gagal: ${adminOverview.response.status}`,
  );

  const reconciliation = await fetchJson(`${BACKEND_BASE_URL}/admin/ledger-reconciliation`, {
    headers: authAdmin,
  });
  assert(
    reconciliation.response.status === 200,
    `GET /admin/ledger-reconciliation gagal: ${reconciliation.response.status}`,
  );
  assert(
    reconciliation.data?.discrepancyCount === 0,
    `Rekonsiliasi ledger menemukan selisih: ${reconciliation.data?.discrepancyCount}`,
  );

  const auditLogs = await fetchJson(`${BACKEND_BASE_URL}/admin/audit-logs`, {
    headers: authAdmin,
  });
  assert(
    auditLogs.response.status === 200,
    `GET /admin/audit-logs gagal: ${auditLogs.response.status}`,
  );
  console.log(
    `✅ [3/5] Admin SOC2 flow OK (Ledger discrepancyCount = ${reconciliation.data.discrepancyCount})`,
  );

  // 4. RBAC Enforcement Check (Candidate cannot call Admin endpoints)
  const forbiddenCheck = await fetchJson(`${BACKEND_BASE_URL}/admin/overview`, {
    headers: authCandidate,
  });
  assert(
    forbiddenCheck.response.status === 403,
    `RBAC gagal: Kandidat memanggil /admin/overview harus 403, dapat ${forbiddenCheck.response.status}`,
  );
  console.log('✅ [4/5] RBAC guard OK (Candidate -> /admin/overview ditolak 403)');

  // 5. Frontend SSR/Static Routes & Security Headers
  for (const route of FRONTEND_ROUTES) {
    const res = await fetch(`${FRONTEND_BASE_URL}${route}`, { redirect: 'manual' });
    assert(
      res.status === 200,
      `Frontend route ${route} gagal: HTTP ${res.status}`,
    );
    if (route === '/login') {
      assert(
        res.headers.get('x-frame-options') === 'DENY',
        'Header X-Frame-Options: DENY tidak ditemukan di frontend',
      );
      assert(
        res.headers.get('x-content-type-options') === 'nosniff',
        'Header X-Content-Type-Options: nosniff tidak ditemukan di frontend',
      );
    }
  }
  console.log(`✅ [5/5] Frontend ${FRONTEND_ROUTES.length}/${FRONTEND_ROUTES.length} routes -> HTTP 200 OK`);

  console.log('\n🎉 ALL LIVE SMOKE CHECKS PASSED!');
}

main().catch((err) => {
  console.error('\n❌ LIVE SMOKE CHECK FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
