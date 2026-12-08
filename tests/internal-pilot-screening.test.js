import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest as employeeBrief } from '../functions/api/employee-summary.js';
import { onRequest as rosterOverview } from '../functions/api/compliance-assistant.js';

const stagingOrigin = 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
const employeeId = 'f5000000-0000-4000-8000-000000000001';
const environments = [
  ['production', 'https://orbitalhr.pages.dev', 'https://icqxruzjlnykxvpgzoyh.supabase.co', {
    BILLING_LIVE_ENFORCEMENT_ENABLED: 'true',
  }],
  ['restricted staging', stagingOrigin, 'https://clijflnmtyqjexocbjqq.supabase.co', {
    INTERNAL_PILOT_STAGING_ENABLED: 'true', SCREENING_STAGING_ENTITLEMENT_ENABLED: 'true', BILLING_PREVIEW_ORIGIN: stagingOrigin,
  }],
];

for (const [name, origin, database, flags] of environments) {
test(name + ' screens only for an active pilot and preserves the standard entitlement check', async (t) => {
  const env = { SUPABASE_URL: database, SUPABASE_ANON_KEY: 'fictional', ...flags };
  let pilotStatus;
  let paths;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { origin: destination, pathname } = new URL(url);
    assert.equal(destination, database);
    paths.push(pathname);
    assert.equal(options.headers.Authorization ?? options.headers.authorization, 'Bearer fictional');
    switch (pathname) {
      case '/auth/v1/user':
        return Response.json({ id: 'fictional', aud: 'authenticated', email_confirmed_at: '2026-01-01' });
      case '/rest/v1/rpc/internal_pilot_status':
        return pilotStatus === null ? Response.json({}, { status: 503 }) : Response.json(pilotStatus);
      case '/rest/v1/rpc/has_billing_entitlement':
        return Response.json(false);
      case '/rest/v1/rpc/consume_ai_daily_quota':
        return Response.json(true);
      case '/rest/v1/employee_rosters':
        return Response.json([{
          id: employeeId, employee_name: 'EMP-0001', home_country: 'Canada', host_region: 'United Kingdom',
          role_level: 'Individual Contributor', days_used: 10, current_setup: 'Home Payroll',
        }]);
      default:
        assert.fail('Unexpected request to ' + pathname);
    }
  });

  for (const [handler, body, resultField] of [
    [employeeBrief, { employeeId }, 'summary'],
    [rosterOverview, { query: 'Full saved roster compliance review' }, 'answer'],
  ]) {
    for (const [status, expected] of [['active', 200], ['blocked', 403], ['standard', 402], [null, 503], [{}, 503]]) {
      pilotStatus = status;
      paths = [];
      const request = new Request(origin + '/api/screening', {
        method: 'POST',
        headers: { Authorization: 'Bearer fictional' },
        body: JSON.stringify(body),
      });
      const response = await handler({ request, env });
      assert.equal(response.status, expected);
      assert.equal(paths.includes('/rest/v1/rpc/has_billing_entitlement'), status === 'standard');
      assert.equal(paths.includes('/rest/v1/rpc/consume_ai_daily_quota'), status === 'active');
      assert.equal(paths.includes('/rest/v1/employee_rosters'), status === 'active');
      if (status === 'active') {
        const result = await response.json();
        assert.equal(result.mode, 'structured-screening');
        assert.equal(result.providerAvailable, false);
        assert.match(result[resultField], /EMP-0001/);
      }
    }
  }
});
}
