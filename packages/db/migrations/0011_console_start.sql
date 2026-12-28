-- What the owner app asks for first: who people are, and where a hotel is.
alter table members
  add column name text check (char_length(name) between 1 and 120),
  add column email text check (email = lower(email)),
  add column phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$');
alter table properties
  add column address text check (char_length(address) <= 300),
  add column pin_code text check (pin_code ~ '^[1-9][0-9]{5}$'),
  add column phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$');

-- A person's businesses, before one of them is chosen.
create function my_businesses(p_user_id uuid)
returns table (tenant_id uuid, tenant_name text, member_id uuid, role text,
  all_properties boolean, name text, email text, phone_e164 text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select m.tenant_id, t.name, m.id, m.role, m.all_properties, m.name, m.email, m.phone_e164
  from members m join tenants t on t.id = m.tenant_id
  where m.user_id = p_user_id order by m.created_at, m.id
$$;

-- Someone in two businesses has one name and phone in both. Null keeps what is saved.
create function save_contact(p_user_id uuid, p_name text, p_phone text, p_email text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update members set name = p_name, phone_e164 = coalesce(p_phone, phone_e164),
    email = coalesce(p_email, email), updated_at = now()
  where user_id = p_user_id
$$;
revoke execute on function my_businesses, save_contact from public;
grant execute on function my_businesses, save_contact to easybook_app;
