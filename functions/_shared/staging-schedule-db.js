import postgres from 'postgres';

export async function withStagingScheduleDb(env, verifiedUserId, operation) {
  const fail = code => { throw Object.assign(new Error('Restricted staging database unavailable'), {code}); };
  if (env.BILLING_SCHEDULE_DB_TEST_ENABLED !== 'true') fail('PROBE_FLAG');
  if (env.BILLING_LIVE_CHECKOUT_ENABLED !== 'false') fail('LIVE_FLAG');
  if (!env.BILLING_STAGING_DB_PASSWORD) fail('PASSWORD_MISSING');
  if (!/^https:\/\/clijflnmtyqjexocbjqq\.supabase\.co\/?$/.test(env.BILLING_STAGING_SUPABASE_URL || '')) fail('STAGING_URL');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(verifiedUserId || '')) fail('IDENTITY_FORMAT');
  const sql = postgres({
    host: 'aws-1-ca-central-1.pooler.supabase.com',
    port: 6543, database: 'postgres',
    username: 'orbital_schedule_server.clijflnmtyqjexocbjqq',
    password: env.BILLING_STAGING_DB_PASSWORD,
    ssl: { rejectUnauthorized: true },
    prepare: false, max: 1, connect_timeout: 10, idle_timeout: 5
  });
  try {
    return await sql.begin(async tx => {
      await tx`set local role orbital_schedule_caller`;
      await tx`select set_config('request.jwt.claim.sub', ${verifiedUserId}, true)`;
      return operation(tx);
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
