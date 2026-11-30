-- Activate only after verified onboarding and production billing UI are operational.
BEGIN;
REVOKE ALL ON FUNCTION public.has_billing_entitlement() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.has_billing_entitlement() TO authenticated;
CREATE POLICY billing_roster_insert ON public.employee_rosters AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_billing_entitlement()));
CREATE POLICY billing_roster_update ON public.employee_rosters AS RESTRICTIVE FOR UPDATE TO authenticated USING ((SELECT public.has_billing_entitlement())) WITH CHECK ((SELECT public.has_billing_entitlement()));
COMMIT;
-- Existing owner SELECT and DELETE policies remain unchanged.
