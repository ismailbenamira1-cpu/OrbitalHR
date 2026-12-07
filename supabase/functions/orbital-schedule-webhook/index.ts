import {verifySandboxInvoiceEvent} from '../_shared/sandbox-invoice-webhook.js';
import postgres from 'npm:postgres@3.4.7';
import {reconcileSandboxWebhook} from '../_shared/sandbox-webhook-reconciliation.js';
import {sandboxScheduleTransport} from '../_shared/sandbox-schedule-transport.js';
import {webhookDatabaseGateway} from '../_shared/webhook-database-gateway.js';
const reply=(status:number)=>Response.json({status:status===200?'accepted':'unavailable'},{status,headers:{'Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return reply(405);
 if(Deno.env.get('SUPABASE_URL')!=='https://clijflnmtyqjexocbjqq.supabase.co'||Deno.env.get('BILLING_LIVE_CHECKOUT_ENABLED')!=='false')return reply(503);
 const enabled=Deno.env.get('BILLING_SCHEDULE_WEBHOOK_ENABLED');
 if(enabled!=='false'&&enabled!=='true')return reply(503);
 const password=Deno.env.get('BILLING_WEBHOOK_DB_PASSWORD'),secret=Deno.env.get('BILLING_SCHEDULE_WEBHOOK_SECRET'),stripe=Deno.env.get('BILLING_SCHEDULE_STRIPE_TEST_KEY');
 if(!password||!secret||!stripe)return reply(503);
 const signature=req.headers.get('stripe-signature')||'';
 if(!signature||!req.body)return reply(enabled==='false'?503:400);
 const reader=req.body.getReader();const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();return reply(413);}chunks.push(value);}}catch{return reply(400);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return reply(400);}
 if(enabled==='false'){
 try{const event=await verifySandboxInvoiceEvent({raw,signature,secret});if(!event)return reply(503);console.log('sandbox signature verified; no reconciliation',event.eventId);return Response.json({status:'signature_verified',reconciled:false},{status:503,headers:{'Cache-Control':'no-store'}});}catch{return reply(503);}
 }
 const sql=postgres({host:'aws-1-ca-central-1.pooler.supabase.com',port:6543,database:'postgres',username:'orbital_webhook_server.clijflnmtyqjexocbjqq',password,ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:10,idle_timeout:5});
 try{const gateway=webhookDatabaseGateway(sql);await reconcileSandboxWebhook({enabled:true,liveCheckoutEnabled:false,raw,signature,secret,transport:sandboxScheduleTransport({secret:stripe}),...gateway});return reply(200);}catch{return reply(503);}finally{await sql.end({timeout:5});}
});
