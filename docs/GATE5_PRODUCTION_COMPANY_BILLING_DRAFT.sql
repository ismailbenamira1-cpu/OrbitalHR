-- REVIEW DRAFT ONLY. Requires organization and billing foundation schemas.
-- One verified billing owner per company; no existing users automatically enrolled.
BEGIN;
CREATE TABLE public.organization_billing_owners (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL UNIQUE REFERENCES public.billing_accounts(user_id) ON DELETE RESTRICT,
 verified_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (organization_id,user_id) REFERENCES public.organization_memberships(organization_id,user_id) ON DELETE RESTRICT
);
ALTER TABLE public.organization_billing_owners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_billing_owners FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.organization_billing_owners TO service_role;
-- Stable mapping: reassignment requires a separately reviewed transfer procedure.
CREATE FUNCTION public.is_verified_billing_owner(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS (
 SELECT 1 FROM public.organization_billing_owners b
 JOIN public.organizations o ON o.id=b.organization_id
 JOIN public.organization_memberships m ON m.organization_id=b.organization_id AND m.user_id=b.user_id
 WHERE b.user_id=p_user AND o.lifecycle_state='active'
 AND m.role='owner' AND m.membership_state='active'
 )
$$;
REVOKE ALL ON FUNCTION public.is_verified_billing_owner(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_billing_owner(uuid) TO service_role;
-- Required before activation: enforce this predicate inside allocation and binding RPCs,
-- verify company identity manually, prevent duplicate organizations, and test closure.
-- Existing user-level roster policies remain unchanged.
COMMIT;
