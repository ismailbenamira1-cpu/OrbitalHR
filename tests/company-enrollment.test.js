import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleCompanyEnrollment} from '../functions/_shared/company-enrollment.js';

const origin = 'https://orbitalhr.pages.dev';
const database = 'https://icqxruzjlnykxvpgzoyh.supabase.co';
const user = '00000000-0000-4000-8000-000000000051';
const releaseId = 'commercial-2026-12-07-v3';
const termsSha = 'f80bddf3d375b3341a42916c9059aaa6d637d04525dec19f9364223107d318fe';
const privacySha = '6bf726797950118be797a43c6cd66f1321610c8c8c626a5e1ca13577d3cf808b';
const dpaVersion = 'fictional-company-agreement';
const digest = async value => Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex');
const dpaSha = await digest('Fictional DPA');
const scheduleSha = await digest('Fictional security schedule');
const manifest = {releaseId, dpaVersion, dpaSha, scheduleSha};
const signed = {...manifest,termsSha,privacySha,action:'sign',
  companyName:'Example Fixture Ltd',companyAddress:'10 Fictional Avenue, Ottawa',
  signatory:'Fictional Signer',signatoryRole:'Director',termsAccepted:true,privacyAcknowledged:true,
  dpaSigned:true,authorizedToBind:true,workerNoticesConfirmed:true};
const env = {
  COMPANY_SELF_SERVICE_ENABLED:'true',LEGAL_ACCEPTANCE_PRODUCTION_ENABLED:'true',
  COMPANY_SIGNATURE_PACKAGE_JSON:JSON.stringify(manifest),
  SUPABASE_URL:database,VITE_SUPABASE_URL:database,BILLING_PRODUCTION_SUPABASE_URL:database,
  BILLING_PRODUCTION_ANON_KEY:'anon',BILLING_PRODUCTION_SERVICE_ROLE_KEY:'service',
  ASSETS:{fetch:async request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith('/agreement.md')) return new Response('Fictional DPA');
    if (path.endsWith('/security-schedule.md')) return new Response('Fictional security schedule');
    return new Response(await readFile(new URL('../public' + path + '.html', import.meta.url)),
      {headers:{'Content-Type':'text/html'}});
  }},
};
const request = (body, base = origin, auth = 'Bearer signed-in') => new Request(base + '/api/billing/company-enrollment',{
  method:'POST',headers:{Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify(body),
});

function fixture({existing = false, receipt = null, outcome = 'complete'} = {}) {
  const calls = [];
  const json = value => new Response(JSON.stringify(value));
  async function fetcher(url,options) {
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) return json({id:user,aud:'authenticated',email_confirmed_at:'2026-12-01'});
    if (url.includes('/manual_account_closures?')) return json([]);
    if (url.endsWith('/can_start_company_enrollment')) return json(!existing);
    if (url.endsWith('/get_company_enrollment_receipt')) {
      assert.equal(JSON.parse(options.body).p_user,user);
      return json(receipt);
    }
    if (url.includes('/legal_releases?')) return json([{release_id:releaseId,effective_at:'2026-12-07',terms_sha256:termsSha,privacy_sha256:privacySha}]);
    if (url.includes('/legal_dpa_releases?')) return json([{dpa_version:dpaVersion,effective_at:'2026-12-05',document_sha256:dpaSha}]);
    if (url.endsWith('/complete_company_enrollment')) {
      assert.equal(options.headers.apikey,'service');
      const body = JSON.parse(options.body);
      assert.equal(body.p_user,user);
      assert.equal(body.p_identity.signatory,'Fictional Signer');
      assert.equal(body.p_agreement.scheduleSha,scheduleSha);
      assert.equal(body.p_agreement.workerNoticesConfirmed,true);
      return json(outcome);
    }
    throw Error('Unexpected request');
  }
  return {calls,fetcher};
}

test('enrollment is disabled without activation and requires production sign-in',async () => {
  const m = fixture();
  assert.equal((await handleCompanyEnrollment(request(signed),{...env,COMPANY_SELF_SERVICE_ENABLED:'false'},m.fetcher)).status,503);
  assert.equal((await handleCompanyEnrollment(request(signed,'https://preview.example.org'),env,m.fetcher)).status,503);
  assert.equal((await handleCompanyEnrollment(request(signed,origin,''),env,m.fetcher)).status,401);
  assert.deepEqual(m.calls,[]);
});

test('the signed-in contact can view verified agreement links before signing',async () => {
  const m = fixture();
  const response = await handleCompanyEnrollment(request({action:'documents'}),env,m.fetcher);
  const data = await response.json();
  assert.equal(data.available,true);
  assert.match(data.agreement.dpaUrl,/agreement\.md$/);
  assert.match(data.agreement.scheduleUrl,/security-schedule\.md$/);
  assert.equal(m.calls.some(url => url.endsWith('/complete_company_enrollment')),false);

  const alreadyLinked = fixture({existing:true});
  const read = await handleCompanyEnrollment(request({action:'documents'}),env,alreadyLinked.fetcher);
  assert.deepEqual(await read.json(),{available:false});
  const receipt = {companyName:'Fictional Fixture',signedAt:'2026-12-09T09:00:00Z',releaseId,dpaVersion,launchPlan:'founding'};
  const enrolled = fixture({existing:true,receipt});
  const ownReceipt = await handleCompanyEnrollment(request({action:'documents',p_user:'forged'}),env,enrolled.fetcher);
  assert.deepEqual(await ownReceipt.json(),{available:false,receipt:{...receipt,documents:{
    termsUrl:'/legal/releases/'+releaseId+'/terms.html',
    privacyUrl:'/legal/releases/'+releaseId+'/privacy.html',
    dpaUrl:'/legal/company-onboarding/'+dpaVersion+'/agreement.md',
    scheduleUrl:'/legal/company-onboarding/'+dpaVersion+'/security-schedule.md',
  }}});
});

test('altered, stale or incomplete agreements never reach company enrollment',async () => {
  const m = fixture();
  const altered = {...env,ASSETS:{fetch: req => req.url.endsWith('security-schedule.md') ? new Response('Changed bytes') : env.ASSETS.fetch(req)}};
  for (const [body,config,status] of [[signed,altered,503],[{...signed,authorizedToBind:false},env,400],[{...signed,dpaSha:'0'.repeat(64)},env,400]]) {
    assert.equal((await handleCompanyEnrollment(request(body),config,m.fetcher)).status,status);
  }
  assert.equal(m.calls.some(url => url.endsWith('/complete_company_enrollment')),false);
});

test('the server records the authenticated signer and reports database eligibility outcomes',async () => {
  for (const [outcome,status] of [['complete',200],['work_email_required',403],['account_unavailable',409]]) {
    const m = fixture({outcome});
    assert.equal((await handleCompanyEnrollment(request({...signed,p_user:'forged'}),env,m.fetcher)).status,status);
  }
});

test('staging enrollment requires both rehearsal flags and the exact staging database', async () => {
  const base = 'https://preview.example.org';
  const staging = 'https://clijflnmtyqjexocbjqq.supabase.co';
  const config = {
    ...env,
    COMPANY_SELF_SERVICE_ENABLED:'false',
    COMPANY_SELF_SERVICE_TEST_ENABLED:'true',
    LEGAL_ACCEPTANCE_TEST_ENABLED:'true',
    LEGAL_PUBLISHED_SNAPSHOT_JSON:JSON.stringify({id:releaseId,termsSha,privacySha}),
    BILLING_PREVIEW_ENABLED:'true', BILLING_PREVIEW_ORIGIN:base,
    SUPABASE_URL:staging, VITE_SUPABASE_URL:staging, BILLING_STAGING_SUPABASE_URL:staging,
    BILLING_STAGING_ANON_KEY:'anon', BILLING_STAGING_SERVICE_ROLE_KEY:'service',
  };
  const blocked = fixture();
  for (const invalid of [
    {...config,COMPANY_SELF_SERVICE_TEST_ENABLED:'false'},
    {...config,LEGAL_ACCEPTANCE_TEST_ENABLED:'false'},
    {...config,BILLING_STAGING_SUPABASE_URL:database},
    {...config,BILLING_PREVIEW_ORIGIN:'https://unrelated.example.org'},
  ]) {
    assert.equal((await handleCompanyEnrollment(request(signed,base),invalid,blocked.fetcher)).status,503);
  }
  assert.deepEqual(blocked.calls,[]);

  const allowed = fixture();
  const documents = await handleCompanyEnrollment(request({action:'documents'},base),config,allowed.fetcher);
  assert.equal((await documents.json()).available,true);
  const response = await handleCompanyEnrollment(request(signed,base),config,allowed.fetcher);
  assert.deepEqual(await response.json(),{enrolled:true});
  assert.ok(allowed.calls.length > 0 && allowed.calls.every(url => url.startsWith(staging + '/')));
  assert.equal((await handleCompanyEnrollment(request(signed),config,blocked.fetcher)).status,503);
  assert.deepEqual(blocked.calls,[]);
});

test('production serves the registered commercial publication without a dashboard manifest',async()=>{
  const {publishedCommercialLegal:m}=await import('../functions/_shared/published-commercial-legal.js');
  const config={...env,COMPANY_SIGNATURE_PACKAGE_JSON:undefined,LEGAL_PUBLISHED_SNAPSHOT_JSON:undefined,
    ASSETS:{fetch:async asset=>{
      const path=new URL(asset.url).pathname;
      const file=path.endsWith('.md')?path:path+'.html';
      return new Response(await readFile(new URL('../public'+file,import.meta.url)),{
        headers:{'Content-Type':file.endsWith('.md')?'text/markdown':'text/html'},
      });
    }},
  };
  const base=fixture();
  function fetcher(url,options) {
    if(url.includes('/legal_releases?'))return Response.json([{release_id:m.releaseId,
      effective_at:'2026-12-09',terms_sha256:m.termsSha,privacy_sha256:m.privacySha}]);
    if(url.includes('/legal_dpa_releases?'))return Response.json([{dpa_version:m.dpaVersion,
      effective_at:'2026-12-09',document_sha256:m.dpaSha}]);
    return base.fetcher(url,options);
  }
  const documents=await handleCompanyEnrollment(request({action:'documents'}),config,fetcher);
  assert.equal(documents.status,200);
  const data=await documents.json();
  assert.equal(data.available,true);
  for(const [key,value] of Object.entries(m))assert.equal(data.agreement[key],value);
  const altered={...config,ASSETS:{fetch:asset=>asset.url.endsWith('security-schedule.md')
    ? new Response('Changed schedule') : config.ASSETS.fetch(asset)}};
  const denied=await handleCompanyEnrollment(request({action:'documents'}),altered,fetcher);
  assert.equal(denied.status,503);
});
