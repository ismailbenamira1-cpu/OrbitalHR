import React, {useEffect, useState} from 'react';
import LegalDocumentLinks from './LegalDocumentLinks.jsx';
const launchTrial='The staging trial lasts 10 days and requires no card.';
const foundingPlan='Founding · CAD $99/month';
const standardPlan='Standard · CAD $149/month';
const launchPricing='Use fictional company details only.';
const foundingEnd='Founding ends after up to 12 monthly payments.';

const fields = [
  ['companyName','Company legal name',2,160],
  ['companyAddress','Company legal address',8,300],
  ['signatory','Your full name as electronic signature',2,120],
  ['signatoryRole','Your title or role',2,120],
];

const confirmations = [
  ['termsAccepted','I accept the Terms of Service on behalf of the company.'],
  ['privacyAcknowledged','I acknowledge the Privacy Notice.'],
  ['dpaSigned','I electronically sign the Data Processing Agreement and its security schedule on behalf of the company.'],
  ['authorizedToBind','I confirm that I am authorized to bind this company.'],
  ['workerNoticesConfirmed','I confirm that the company has lawful authority to provide the records and will give workers any required notice before entering their data.'],
];

export default function CompanyEnrollmentPanel({accessToken}) {
  const [agreement,setAgreement] = useState(null);
  const [receipt,setReceipt] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [packageUnavailable,setPackageUnavailable] = useState(false);

  async function request(body, signal) {
    return fetch('/api/billing/company-enrollment', {
      method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
      body:JSON.stringify(body),signal,
    });
  }

  useEffect(() => {
    setAgreement(null);
    setReceipt(null);
    setError('');
    setPackageUnavailable(false);
    const controller = new AbortController();
    request({action:'documents'},controller.signal)
      .then(response => response.json())
      .then(data => {
        if (controller.signal.aborted) return;
        if (data?.available === true) setAgreement(data.agreement);
        if (data?.receipt) setReceipt(data.receipt);
        setPackageUnavailable(data?.code === 'signature_package_unavailable');
      })
      .catch(() => {});
    return () => controller.abort();
  },[accessToken]);

  if (receipt) return <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
    <h3 className="text-lg font-bold text-slate-900">Company agreements recorded</h3>
    <p className="text-sm text-slate-700">{receipt.companyName} signed on {new Date(receipt.signedAt).toLocaleDateString()}.</p>
    <p className="text-sm text-slate-700">Terms and Privacy release {receipt.releaseId} · DPA {receipt.dpaVersion}</p>
    <LegalDocumentLinks release={receipt.documents}/>
    <p className="text-sm text-slate-700">{receipt.launchPlan === 'founding' ? foundingPlan : standardPlan}</p>
    <p className="text-sm text-slate-700">{launchTrial}</p>
    {receipt.launchPlan === 'founding' && <p className="text-sm text-slate-700">{foundingEnd}</p>}
  </section>;
  if (packageUnavailable) return <p role="status" className="rounded-xl border bg-white p-4 text-sm text-slate-700">
    Company agreements are temporarily unavailable. You can review the published Terms and Privacy Notice below.
  </p>;
  if (!agreement) return null;

  async function sign(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData(event.currentTarget);
      const identity = Object.fromEntries(fields.map(([field]) => [field, form.get(field)]));
      const signature = Object.fromEntries(confirmations.map(([field]) => [field, form.has(field)]));
      const response = await request({...agreement,...identity,...signature,action:'sign'});
      const result = await response.json();
      if (!response.ok || result.enrolled !== true) throw Error(result.error || 'Company enrollment could not be confirmed.');
      window.location.reload();
    } catch (failure) {
      setError(failure.message || 'Company enrollment is temporarily unavailable.');
      setBusy(false);
    }
  }

  return <form onSubmit={sign} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <h3 className="text-lg font-bold text-slate-900">Set up your company</h3>
    <p className="text-sm text-slate-700">Use only the assigned fictional company account to sign this staging agreement.</p>
    <p className="text-sm text-slate-700">{launchTrial} {launchPricing}</p>
    <p className="text-sm text-slate-700">{foundingPlan}. {standardPlan}. {foundingEnd}</p>
    <LegalDocumentLinks release={agreement}/>
    <fieldset disabled={busy} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([field,label,min,max]) => <label key={field} className="text-sm font-medium text-slate-700">
          {label}
          <input name={field} required minLength={min} maxLength={max}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>)}
      </div>

      <div className="space-y-2">
        {confirmations.map(([field,label]) => <label key={field} className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name={field} required className="mt-1" />{label}
        </label>)}
      </div>
      <button type="submit" className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? 'Recording signature…' : 'Sign and enroll company'}
      </button>
    </fieldset>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
  </form>;
}
