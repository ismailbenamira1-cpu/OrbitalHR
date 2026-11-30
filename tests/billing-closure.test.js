import test from 'node:test';
import assert from 'node:assert/strict';
import {authenticatePreview} from '../functions/_shared/billing-preview.js';
const id='e92b26f4-5dce-4b1b-92a0-4f5db369af01';
const config={url:'https://clijflnmtyqjexocbjqq.supabase.co',anon:'test'};
const request=new Request('https://example.invalid',{headers:{Authorization:'Bearer synthetic'}});
function mock(markers,status=200){
 return async (url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id,aud:'authenticated',email_confirmed_at:'2026-01-01'});
  assert.ok(url.includes('/rest/v1/manual_account_closures?'));
  assert.equal(opts.headers.Authorization,'Bearer synthetic');
  return Response.json(markers,{status});
 };
}
test('active account remains authorized',async()=>assert.equal(await authenticatePreview(request,config,mock([])),id));
test('closed account denied',async()=>assert.equal(await authenticatePreview(request,config,mock([{user_id:id}])),null));
test('closure lookup fails closed',async()=>assert.rejects(authenticatePreview(request,config,mock({},503))));
test('malformed closure response fails closed',async()=>assert.rejects(authenticatePreview(request,config,mock({}))));
