import { apiReply } from '../_shared/security.js';
// No provider requests, credentials, or user data are accessed in commercial mode.
export async function onRequest() {
  return apiReply({success:false,error:'External AI diagnostics are disabled in this release.'},410);
}
