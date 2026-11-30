BEGIN;
LOCK TABLE public.employee_rosters IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.employee_rosters ADD COLUMN roster_slot integer;
WITH ranked AS (SELECT id,row_number() OVER(PARTITION BY user_id ORDER BY id)::integer AS slot FROM public.employee_rosters) UPDATE public.employee_rosters r SET roster_slot=ranked.slot FROM ranked WHERE r.id=ranked.id;
ALTER TABLE public.employee_rosters ALTER COLUMN roster_slot SET NOT NULL, ADD CONSTRAINT roster_slot_range CHECK(roster_slot BETWEEN 1 AND 50), ADD CONSTRAINT roster_owner_slot_unique UNIQUE(user_id,roster_slot);
CREATE FUNCTION public.assign_roster_slot() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.roster_slot IS DISTINCT FROM OLD.roster_slot THEN RAISE EXCEPTION 'Roster ownership and slot cannot change'; END IF;
  RETURN NEW;
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.user_id::text, 503050));
 SELECT s INTO NEW.roster_slot FROM pg_catalog.generate_series(1,50) s WHERE NOT EXISTS(SELECT 1 FROM public.employee_rosters r WHERE r.user_id=NEW.user_id AND r.roster_slot=s) ORDER BY s LIMIT 1;
 IF NEW.roster_slot IS NULL THEN RAISE EXCEPTION 'Maximum 50 employee records per account'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_roster_slot() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER enforce_roster_slot BEFORE INSERT OR UPDATE ON public.employee_rosters FOR EACH ROW EXECUTE FUNCTION public.assign_roster_slot();
COMMIT;