import {authenticatePreview, billingServiceHeaders, previewConfig} from './billing-preview.js';
import {currentRelease} from './legal-acceptance-handler.js';
import {apiReply, readLimitedJson} from './security.js';

const stagingOrigin = 'https://gate5-restricted-db-runtime.orbitalhr.pages.dev';
const manifest = Object.freeze({
  releaseId:'commercial-2026-12-07-v3',
  dpaVersion:'orbitalhr-staging-fictional-dpa-v1',
  dpaSha:'bb604f4c8caf8116f677958603b459f7380aaace134e3546fd32840db26c6b16',
  scheduleSha:'b09a6d70698f57e6ffa13b75219068b12c55e33830c0475a938f45dbb9430738',
});
const sha256 = /^[a-f0-9]{64}$/;
const releaseId = /^[a-zA-Z0-9._-]{1,100}$/;
const textLimits = {companyName:[2,160], companyAddress:[8,300], signatory:[2,120], signatoryRole:[2,120]};
const confirmations = ['termsAccepted','privacyAcknowledged','dpaSigned','authorizedToBind','workerNoticesConfirmed'];

async function verifiedDocument(env, request, path, expected) {
  if (!env.ASSETS?.fetch || !sha256.test(expected || '')) return false;
  const response = await env.ASSETS.fetch(new Request(new URL(path, request.url)));
  if (!response.ok) return false;
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > 524288) return false;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('') === expected;
}

async function verifiedPackage(env, request, config, fetcher) {
  if (!manifest || !releaseId.test(manifest.dpaVersion || '') ||
      !sha256.test(manifest.dpaSha || '') || !sha256.test(manifest.scheduleSha || '')) return null;
  const legal = await currentRelease(config, env, request, fetcher);
  if (!legal || manifest.releaseId !== legal.id) return null;

  const result = await fetcher(config.url + '/rest/v1/legal_dpa_releases?select=dpa_version,document_sha256,effective_at&approved=eq.true&limit=2&dpa_version=eq.' + encodeURIComponent(manifest.dpaVersion),
    {headers:billingServiceHeaders(config),signal:AbortSignal.timeout(7500)});
  if (!result.ok) return null;
  const releases = await result.json();
  if (!Array.isArray(releases) || releases.length !== 1) return null;
  const [dpa] = releases;
  const effective = Date.parse(dpa.effective_at);
  if (dpa.dpa_version !== manifest.dpaVersion || dpa.document_sha256 !== manifest.dpaSha ||
      !Number.isFinite(effective) || effective > Date.now()) return null;

  const root = '/legal/company-onboarding/' + manifest.dpaVersion + '/';
  const dpaUrl = root + 'agreement.md';
  const scheduleUrl = root + 'security-schedule.md';
  const documents = await Promise.all([
    verifiedDocument(env, request, dpaUrl, manifest.dpaSha),
    verifiedDocument(env, request, scheduleUrl, manifest.scheduleSha),
  ]);
  if (!documents.every(Boolean)) return null;
  return {
    releaseId:legal.id, termsSha:legal.termsSha, privacySha:legal.privacySha, termsUrl:legal.termsUrl, privacyUrl:legal.privacyUrl,
    dpaVersion:manifest.dpaVersion, dpaSha:manifest.dpaSha, dpaUrl, scheduleSha:manifest.scheduleSha, scheduleUrl,
  };
}

function validatedSignature(body, agreement) {
  if (!confirmations.every(field => body[field] === true)) return null;
  for (const field of ['releaseId','termsSha','privacySha','dpaVersion','dpaSha','scheduleSha']) {
    if (body[field] !== agreement[field]) return null;
  }
  const identity = {};
  for (const [field,[minimum,maximum]] of Object.entries(textLimits)) {
    const value = typeof body[field] === 'string' ? body[field].trim() : '';
    if (value.length < minimum || value.length > maximum || /[\u0000-\u001f\u007f]/.test(value)) return null;
    identity[field] = value;
  }
  return identity;
}

const outcomes = {
  complete: [200, {enrolled:true}],
  invalid: [400, {error:'The company details or declarations are incomplete.'}],
  ineligible: [403, {error:'A confirmed, eligible sign-in is required.'}],
  work_email_required: [403, {error:'Sign in with your company work email to enroll.'}],
  account_unavailable: [409, {error:'A company account already exists or this sign-in is already linked. Use your existing company account.'}],
  release_unavailable: [503, {error:'Online signature is unavailable for this legal release.'}],
};

export async function handleCompanyEnrollment(request, env, fetcher = fetch) {
  if (new URL(request.url).origin !== stagingOrigin || env.LEGAL_ACCEPTANCE_TEST_ENABLED !== 'true') {
    return apiReply({available:false},503);
  }
  try {
    const config = previewConfig(env, request);
    if (!config) return apiReply({available:false},503);
    const user = await authenticatePreview(request, config, fetcher);
    if (!user) return apiReply({error:'Verified sign-in required'},401);
    const fixture = await fetcher(config.url + '/rest/v1/rpc/is_company_rehearsal_user', {
      method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},
      body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500),
    });
    if (!fixture.ok) return apiReply({available:false},503);
    if (await fixture.json() !== true) return apiReply({available:false},200);
    const {body,error} = await readLimitedJson(request, 4096);
    if (error) return error;
    if (!body || !['documents','sign'].includes(body.action)) return apiReply({error:'Invalid request'},400);

    if (body.action === 'documents') {
      const options = {method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},
        body:JSON.stringify({p_user:user}),signal:AbortSignal.timeout(7500)};
      const receipt = await fetcher(config.url + '/rest/v1/rpc/get_company_enrollment_receipt',options);
      if (!receipt.ok) return apiReply({available:false},503);
      const recorded = await receipt.json();
      if (recorded) {
        if (!releaseId.test(recorded.releaseId || '') || !releaseId.test(recorded.dpaVersion || '')) {
          return apiReply({available:false,receipt:recorded},200);
        }
        const releaseRoot = '/legal/releases/' + encodeURIComponent(recorded.releaseId) + '/';
        const dpaRoot = '/legal/company-onboarding/' + encodeURIComponent(recorded.dpaVersion) + '/';
        return apiReply({available:false,receipt:{...recorded,documents:{
          termsUrl:releaseRoot + 'terms.html', privacyUrl:releaseRoot + 'privacy.html',
          dpaUrl:dpaRoot + 'agreement.md', scheduleUrl:dpaRoot + 'security-schedule.md',
        }}},200);
      }
      const eligibility = await fetcher(config.url + '/rest/v1/rpc/can_start_company_enrollment',options);
      if (!eligibility.ok) return apiReply({available:false},503);
      if (await eligibility.json() !== true) return apiReply({available:false},200);
    }

    const agreement = await verifiedPackage(env, request, config, fetcher);
    if (!agreement) return apiReply({available:false,error:'Online signature is unavailable for this legal release.',code:'signature_package_unavailable'},503);
    if (body.action === 'documents') return apiReply({available:true,agreement},200);

    const identity = validatedSignature(body, agreement);
    if (!identity) return apiReply({error:'Review the current documents and complete every declaration.'},400);
    const {termsUrl,privacyUrl,dpaUrl,scheduleUrl,...evidence} = agreement;
    for (const field of confirmations) evidence[field] = true;
    const result = await fetcher(config.url + '/rest/v1/rpc/complete_company_enrollment', {
      method:'POST',headers:{...billingServiceHeaders(config),'Content-Type':'application/json'},
      body:JSON.stringify({p_user:user,p_identity:identity,p_agreement:evidence}),signal:AbortSignal.timeout(7500),
    });
    if (!result.ok) return apiReply({error:'Company enrollment could not be completed. Please retry.'},503);
    const outcome = await result.json();
    if (typeof outcome !== 'string' || !Object.hasOwn(outcomes,outcome)) return apiReply({error:'Company enrollment could not be confirmed.'},503);
    const [status,value] = outcomes[outcome];
    return apiReply(value,status);
  } catch {
    return apiReply({error:'Company enrollment is temporarily unavailable.'},503);
  }
}
