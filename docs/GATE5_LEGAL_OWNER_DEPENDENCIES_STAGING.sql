begin;
alter table public.organizations add column verified_company_key text unique check (verified_company_key is null or verified_company_key ~ '^[a-z0-9][a-z0-9:._-]{5,159}$');
CREATE TABLE public.organization_billing_owners (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL UNIQUE REFERENCES public.billing_accounts(user_id) ON DELETE RESTRICT,
 verified_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (organization_id,user_id) REFERENCES public.organization_memberships(organization_id,user_id) ON DELETE RESTRICT
);
ALTER TABLE public.organization_billing_owners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_billing_owners FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.organization_billing_owners TO service_role;

revoke insert on public.organization_billing_owners from service_role;
commit;