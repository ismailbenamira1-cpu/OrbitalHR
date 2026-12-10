// RLS-scoped roster loading: do not trust client-supplied employee assessments for AI output.
import { evaluateEmployee } from '../../src/data/evaluateEmployee.js';
import { reportingEmployee } from '../../src/data/reporting.js';
import { countStayDays, utcStayDate } from '../../src/data/stayDays.js';
import { apiReply, hasCompanyServiceAccess } from './security.js';
export async function loadOwnedRoster(request, env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  const token = request.headers.get('authorization');
  try {
    if (new URL(request.url).origin === 'https://orbitalhr.pages.dev' && env.COMPANY_SELF_SERVICE_ENABLED === 'true' &&
        !await hasCompanyServiceAccess(url,key,token)) {
      return {error:apiReply({success:false,error:'An active trial or subscription is required to run screening.'},403)};
    }
    const r = await fetch(url.replace(/\/$/,'') + '/rest/v1/employee_rosters?select=*&order=created_at.asc&limit=51', {
      headers: { apikey: key, authorization: token }, signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) return { error: apiReply({ success:false,error:'Unable to load your saved roster.' },503) };
    const rows = await r.json();
    if (!Array.isArray(rows)) throw Error('Invalid response');
    // Refuse incomplete dataset instead of presenting a partial roster as exhaustive.
    if (rows.length > 50) return { error: apiReply({ success:false,error:'The screening roster limit is 50 employees. Existing records remain accessible; contact support before generating a report.' },422) };
    const today = utcStayDate();
    const employees = rows.map(row=>({
      id:row.id,name:row.employee_name,homeCountry:row.home_country,hostRegion:row.host_region,
      role:row.role_level,daysUsed:countStayDays(row.days_used,row.stay_days_as_of,today),currentSetup:row.current_setup,
      certificateStatus:row.certificate_status,
      visaAuthorizedDays:row.visa_authorized_days,
      mexicoContinuousVisitorStay:row.mexico_continuous_visitor_stay === true,
      visaExtensionStatus:row.visa_extension_status,
      visaExtendedDays:row.visa_extended_days
    }));
    const evaluated=employees.map(e=>evaluateEmployee(e,employees,599));
    return { employees:evaluated.map(e=>({ id:e.id,...reportingEmployee(e) })) };
  } catch {
    return { error: apiReply({ success:false,error:'Unable to load your saved roster.' },503) };
  }
}
