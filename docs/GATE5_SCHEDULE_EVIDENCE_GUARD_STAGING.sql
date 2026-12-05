begin;
create function public.guard_founding_schedule_evidence() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'Schedule evidence immutable'; end if;
 if (to_jsonb(new)-'schedule_id'-'subscription_id') is distinct from (to_jsonb(old)-'schedule_id'-'subscription_id') or (old.schedule_id is not null and (new.schedule_id is distinct from old.schedule_id or new.subscription_id is distinct from old.subscription_id)) then raise exception 'Schedule evidence immutable'; end if;
 return new;
end $$;
revoke all on function public.guard_founding_schedule_evidence() from public,anon,authenticated,service_role;
create trigger founding_schedule_evidence_guard before update or delete on public.founding_schedule_bindings for each row execute function public.guard_founding_schedule_evidence();
commit;