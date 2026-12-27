-- The API connects as easybook_app. Its password is set outside migrations, per environment.
-- The migration owner must be able to bypass row-level security (Supabase's postgres role can),
-- because the SECURITY DEFINER functions below run as that owner.
do $$
begin
  if not exists (select from pg_roles where rolname = 'easybook_app') then
    create role easybook_app login nosuperuser nobypassrls nocreatedb nocreaterole;
  end if;
exception when duplicate_object or unique_violation then null; -- created by a parallel migration
end $$;

grant usage on schema public to easybook_app;

-- Supabase opens every table and function in public to these two roles through its web API.
-- EasyBook reads data only through its own API, so they get nothing, now or in later migrations.
do $$
declare name text;
begin
  for name in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
    execute format('revoke all on all tables in schema public from %I', name);
    execute format('revoke all on all sequences in schema public from %I', name);
    execute format('revoke all on all functions in schema public from %I', name);
    execute format('alter default privileges in schema public revoke all on tables from %I', name);
    execute format('alter default privileges in schema public revoke all on sequences from %I', name);
    execute format('alter default privileges in schema public revoke all on functions from %I', name);
  end loop;
end $$;

do $$
declare name text;
begin
  for name in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'tenant_id'
  loop
    execute format('alter table %I enable row level security', name);
    execute format('alter table %I force row level security', name);
    execute format(
      'create policy tenant_isolation on %I
         using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)
         with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', name);
    execute format('grant select, insert, update, delete on %I to easybook_app', name);
  end loop;
end $$;

-- History is written once: the app can add audit rows and events but never change them.
revoke update, delete on audit_log, outbox from easybook_app;

alter table tenants enable row level security;
alter table tenants force row level security;
create policy tenant_isolation on tenants
  using (id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, update on tenants to easybook_app;

alter table tax_slabs enable row level security;
create policy read_all on tax_slabs for select to easybook_app using (true);
grant select on tax_slabs to easybook_app;

-- Lookups that happen before the tenant is known. pg_temp comes last in every search path, because
-- otherwise a temporary table could stand in for a real one while the function runs as its owner.

create function create_tenant(p_user_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare new_id uuid;
begin
  insert into tenants (name) values (p_name) returning id into new_id;
  insert into members (tenant_id, user_id, role, all_properties)
  values (new_id, p_user_id, 'owner', true);
  return new_id;
end $$;

create function memberships_for(p_user_id uuid)
returns table (tenant_id uuid, member_id uuid, role text, all_properties boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select m.tenant_id, m.id, m.role, m.all_properties from members m
  where m.user_id = p_user_id order by m.created_at, m.id
$$;

create function resolve_published_property(p_slug text)
returns table (tenant_id uuid, property_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.tenant_id, p.id from properties p where p.slug = p_slug and p.status = 'published'
$$;

create function resolve_booking_token(p_token_hash text)
returns table (tenant_id uuid, booking_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select b.tenant_id, b.id from bookings b where b.access_token_hash = p_token_hash
$$;

create function due_expiries(p_now timestamptz, p_max int)
returns table (tenant_id uuid, property_id uuid, booking_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select b.tenant_id, b.property_id, b.id from bookings b
  where b.status in ('requested', 'awaiting_payment') and b.expires_at <= p_now
  order by b.expires_at limit p_max
$$;

create function claim_outbox(p_max int) returns setof outbox
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select * from outbox where published_at is null order by seq limit p_max for update skip locked
$$;

create function mark_outbox_published(p_ids uuid[]) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update outbox set published_at = now() where id = any (p_ids)
$$;

revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to easybook_app;
