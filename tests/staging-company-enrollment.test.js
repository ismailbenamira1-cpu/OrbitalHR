import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {handleCompanyEnrollment} from '../functions/_shared/company-enrollment.js';

const origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
const database='https://clijflnmtyqjexocbjqq.supabase.co';
const id='00000000-0000-4000-8000-000000000051';
const release={id:'commercial-2026-12-07-v3',termsSha:'f80bddf3d375b3341a42916c9059aaa6d637d04525dec19f9364223107d318fe',privacySha:'6bf726797950118be797a43c6cd66f1321610c8c8c626a5e1ca13577d3cf808b'};
const env={BILLING_PREVIEW_ENABLED:'true',BILLING_PREVIEW_ORIGIN:origin,LEGAL_ACCEPTANCE_TEST_ENABLED:'true',
  SUPABASE_URL:database,VITE_SUPABASE_URL:database,BILLING_STAGING_SUPABASE_URL:database,
  BILLING_STAGING_ANON_KEY:'anon',BILLING_STAGING_SERVICE_ROLE_KEY:'service',
  LEGAL_PUBLISHED_SNAPSHOT_JSON:JSON.stringify(release),
  ASSETS:{fetch:async request=>{
    const path=new URL(request.url).pathname;
    const html=!path.endsWith('.md');
    const bytes=await readFile(new URL('../public'+path+(html?'.html':''),import.meta.url));
    return new Response(bytes, {headers:{'Content-Type':html?'text/html':'text/plain'}});
  }},
};

test('restricted staging verifies and serves fixture documents before signing, scoped to test company identities',async()=>{
  const calls=[];
  let rehearsal=false;
  const fetcher=async(url,options)=>{
    calls.push(url);
    if(url.endsWith('/auth/v1/user'))return Response.json({id,aud:'authenticated',email_confirmed_at:'2026-12-09'});
    if(url.includes('/manual_account_closures?'))return Response.json([]);
    if(url.endsWith('/is_company_rehearsal_user'))return Response.json(rehearsal);
    if(url.endsWith('/get_company_enrollment_receipt'))return Response.json(null);
    if(url.endsWith('/can_start_company_enrollment'))return Response.json(true);
    if(url.includes('/legal_releases?'))return Response.json([{release_id:release.id,terms_sha256:release.termsSha,privacy_sha256:release.privacySha,effective_at:'2026-12-07'}]);
    if(url.includes('dpa_version=eq.orbitalhr-staging-fictional-dpa-v1'))return Response.json([{dpa_version:'orbitalhr-staging-fictional-dpa-v1',document_sha256:'bb604f4c8caf8116f677958603b459f7380aaace134e3546fd32840db26c6b16',effective_at:'2026-12-08'}]);
    if(url.endsWith('/complete_company_enrollment')){
      const body=JSON.parse(options.body);
      assert.equal(body.p_user,id);
      assert.equal(body.p_agreement.dpaSigned,true);
      return Response.json('complete');
    }
    assert.fail('Unexpected upstream request '+url);
  };
  const req=(body,base=origin)=>new Request(base+'/api/billing/company-enrollment',{
    method:'POST',headers:{Authorization:'Bearer test-token','Content-Type':'application/json'},body:JSON.stringify(body),
  });
  assert.equal((await handleCompanyEnrollment(req({action:'documents'},'https://orbitalhr.pages.dev'),env,fetcher)).status,503);
  assert.deepEqual(await (await handleCompanyEnrollment(req({action:'documents'}),env,fetcher)).json(),{available:false});
  rehearsal=true;
  const {agreement}=await (await handleCompanyEnrollment(req({action:'documents'}),env,fetcher)).json();
  assert.match(agreement.dpaUrl,/orbitalhr-staging-fictional-dpa-v1\/agreement\.md$/);
  assert.match(agreement.scheduleUrl,/security-schedule\.md$/);
  const signature=await handleCompanyEnrollment(req({...agreement,action:'sign',companyName:'Fictional Company',
    companyAddress:'55 Fictional Avenue',signatory:'Fictional Signer',signatoryRole:'Director',
    termsAccepted:true,privacyAcknowledged:true,dpaSigned:true,authorizedToBind:true,workerNoticesConfirmed:true,
  }),env,fetcher);
  assert.deepEqual(await signature.json(),{enrolled:true});
  assert.ok(calls.every(url=>url.startsWith(database+'/')));
});
