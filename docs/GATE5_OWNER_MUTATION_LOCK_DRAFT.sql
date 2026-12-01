-- Sequential rollback-tested only. NOWAIT avoids waiting on organization lock after row acquisition. Mapping creation versus unmapped closure and concurrent tests remain pending.
begin;
create function public.coordinate_owner_mutation() returns trigger language plpgsql security invoker set search_path='' as $$
declare org uuid;
begin
 if tg_op='UPDATE' then
 if new.organization_id is distinct from old.organization_id or new.user_id is distinct from old.user_id then raise exception 'Ownership identity immutable'; end if;
 end if;
 if tg_op='DELETE' then org:=old.organization_id; else org:=new.organization_id; end if;
 perform 1 from public.organizations where id=org for update nowait;
 if not found then raise exception 'Organization unavailable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.coordinate_owner_mutation() from public,anon,authenticated,service_role;
create trigger coordinate_billing_owner before insert or update or delete on public.organization_billing_owners for each row execute function public.coordinate_owner_mutation();
create trigger coordinate_membership before insert or update or delete on public.organization_memberships for each row execute function public.coordinate_owner_mutation();
commit;