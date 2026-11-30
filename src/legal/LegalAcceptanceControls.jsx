import React,{useState} from 'react';
// Mount only after an approved, immutable release is supplied by the server.
// Never pass internal draft content to this component.
export default function LegalAcceptanceControls({release,onAccept,busy=false}){
 if(!release?.approved||!release.id||!release.termsUrl||!release.privacyUrl||! /^[a-f0-9]{64}$/.test(release.termsSha||'')||! /^[a-f0-9]{64}$/.test(release.privacySha||''))return null;
 for(const link of [release.termsUrl,release.privacyUrl]){
  try{const u=new URL(link,window.location.origin);if(u.origin!==window.location.origin||u.username||u.password)return null;}catch{return null;}
 }
 return <AcceptanceForm key={JSON.stringify([release.id,release.termsSha,release.privacySha,release.termsUrl,release.privacyUrl])} release={release} onAccept={onAccept} busy={busy}/>;
}
function AcceptanceForm({release,onAccept,busy}){
 const [terms,setTerms]=useState(false),[privacy,setPrivacy]=useState(false);
 return <fieldset disabled={busy} className="space-y-3 rounded-lg border p-4">
 <legend className="font-semibold">Legal documents</legend>
 <p className="text-sm">Document release: {release.id}</p>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)}/><span>I agree to the <a className="underline" href={release.termsUrl} target="_blank" rel="noopener noreferrer">Terms of Service</a> on behalf of my company.</span></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/><span>I acknowledge the <a className="underline" href={release.privacyUrl} target="_blank" rel="noopener noreferrer">Privacy Notice</a>.</span></label>
 <button type="button" disabled={busy||!terms||!privacy} onClick={()=>onAccept({action:'accept',release:release.id,termsSha:release.termsSha,privacySha:release.privacySha,termsAccepted:terms,privacyAcknowledged:privacy})} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Record legal acceptance</button>
 </fieldset>;
}
