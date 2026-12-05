// Server-only, dormant. Verify raw bytes before parsing. Never accept client-supplied evidence.
export async function verifySandboxInvoiceEvent({raw,signature,secret,now=Date.now(),cryptoImpl=globalThis.crypto}){
 if(typeof raw!=='string'||raw.length>262144||typeof signature!=='string'||signature.length>4096||!/^whsec_[A-Za-z0-9]+$/.test(secret||'')||!Number.isFinite(now))throw Error('Invalid webhook');
 const parts=signature.split(',').map(x=>x.split('='));
 const times=parts.filter(x=>x[0]==='t');const signatures=parts.filter(x=>x[0]==='v1').map(x=>x[1]);
 if(times.length!==1||!/^\d+$/.test(times[0][1]||'')||Math.abs(now/1000-Number(times[0][1]))>300||!signatures.length)throw Error('Invalid webhook');
 const enc=new TextEncoder();const key=await cryptoImpl.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 let valid=false;
 for(const s of signatures){if(!/^[a-f0-9]{64}$/i.test(s||''))continue;const bytes=Uint8Array.from(s.match(/../g),x=>parseInt(x,16));if(await cryptoImpl.subtle.verify('HMAC',key,bytes,enc.encode(times[0][1]+'.'+raw)))valid=true;}
 if(!valid)throw Error('Invalid webhook');
 const event=JSON.parse(raw);
 if(event.livemode!==false||!/^evt_[A-Za-z0-9]+$/.test(event.id||''))throw Error('Sandbox event required');
 if(event.type!=='invoice.paid')return null;
 if(event.data?.object?.object!=='invoice'||!/^in_[A-Za-z0-9]+$/.test(event.data.object.id||''))throw Error('Invalid invoice event');
 return Object.freeze({eventId:event.id,invoiceId:event.data.object.id});
}
