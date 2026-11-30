-- Review draft. Apply after consolidated billing migration.
-- Manual verification: operator must establish company identity and authorized owner.
BEGIN;
ALTER TABLE public.organizations ADD COLUMN verified_company_key text UNIQUE;
ALTER TABLE public.organizations ADD CONSTRAINT verified_company_key_format CHECK (verified_company_key IS NULL OR verified_company_key ~ '^[a-z0-9][a-z0-9:._-]{5,159}$');
CREATE FUNCTION public.onboard_verified_company(p_user uuid,p_name text,p_company_key text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE org uuid;
BEGIN
 IF p_company_key IS NULL OR p_company_key !~ '^[a-z0-9][a-z0-9:._-]{5,159}$' THEN RAISE EXCEPTION 'Verified company key required'; END IF;
 IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id=p_user AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified account required'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(8675309);
 IF EXISTS(SELECT 1 FROM public.billing_accounts WHERE user_id=p_user) THEN RAISE EXCEPTION 'Existing billing account requires review'; END IF;
 INSERT INTO public.organizations(display_name,verified_company_key,created_by) VALUES(p_name,p_company_key,p_user) RETURNING id INTO org;
 INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES(org,p_user,'owner');
 INSERT INTO public.billing_accounts(user_id) VALUES(p_user);
 INSERT INTO public.organization_billing_owners(organization_id,user_id) VALUES(org,p_user);
 RETURN org;
END $$;
REVOKE ALL ON FUNCTION public.onboard_verified_company(uuid,text,text) FROM PUBLIC,anon,authenticated;
-- Operator SQL only: no service-role API grant needed.
COMMIT;
