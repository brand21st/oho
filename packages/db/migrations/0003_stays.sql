alter table properties
  add column description text not null default '',
  add column city text not null default '',
  add column state text not null default '',
  add column amenities text[] not null default '{}',
  add column is_demo boolean not null default false,
  -- "prices" is an address of its own in the public API. Keep in step with isStaySlug.
  add constraint properties_slug_check check (slug ~ '^[a-z0-9-]{1,80}$' and slug <> 'prices');

create table property_photos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  path text not null,
  alt text not null,
  width int not null check (width > 0),
  height int not null check (height > 0),
  position int not null check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, position),
  foreign key (tenant_id, property_id) references properties (tenant_id, id) on delete cascade
);
alter table property_photos enable row level security;
alter table property_photos force row level security;
create policy tenant_isolation on property_photos
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update, delete on property_photos to easybook_app;

-- Calculated search values, one row per property. It spans tenants, so the app role has no direct
-- access and reads it only through the functions below.
create table stay_index (
  property_id uuid primary key references properties (id) on delete cascade,
  max_guests int not null,
  from_paise bigint not null,
  refreshed_at timestamptz not null default now()
);
alter table stay_index enable row level security;

-- Lowest price of one listing over 60 nights: date price, then weekend, then base.
create function listing_from_paise(p_listing_id uuid, p_today date) returns bigint
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select min(coalesce(
    o.amount_paise,
    case when extract(dow from d.night)::int = any (r.weekend_days) then r.weekend_paise end,
    r.base_paise))
  from rate_plans r
  cross join lateral (select p_today + n as night from generate_series(0, 59) n) d
  left join rate_overrides o on o.listing_id = r.listing_id and o.night = d.night
  where r.listing_id = p_listing_id
$$;

create function refresh_stay_index(p_today date) returns int
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare total int;
begin
  perform pg_advisory_xact_lock(hashtextextended('stay_index', 0)); -- one refresh at a time
  delete from stay_index;
  insert into stay_index (property_id, max_guests, from_paise)
  select l.property_id, max(r.max_adults + r.max_children), min(listing_from_paise(l.id, p_today))
  from listings l
  join rate_plans r on r.listing_id = l.id
  join properties p on p.id = l.property_id
  where l.active and p.status = 'published'
    and exists (select from listing_units lu join units u on u.id = lu.unit_id
                where lu.listing_id = l.id and u.active)
  group by l.property_id;
  get diagnostics total = row_count;
  return total;
end $$;

create function stay_photos(p_property_id uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'path', path, 'alt', alt, 'width', width, 'height', height) order by position), '[]')
  from property_photos where property_id = p_property_id
$$;

create function public_stays(p_place text, p_guests int, p_kind text)
returns table (slug text, name text, kind text, city text, state text, is_demo boolean,
  max_guests int, from_paise bigint, photos jsonb)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.slug, p.name, p.kind, p.city, p.state, p.is_demo, i.max_guests, i.from_paise,
    stay_photos(p.id)
  from stay_index i join properties p on p.id = i.property_id
  where p.status = 'published'
    and i.max_guests >= coalesce(p_guests, 1)
    and (p_kind is null or p.kind = p_kind)
    -- strpos treats % and _ as ordinary text
    and (p_place is null or strpos(lower(concat_ws(', ', p.name, p.city, p.state)), lower(p_place)) > 0)
  order by md5(p.id::text) -- mixes places and types, in the same order every time
  limit 60
$$;

-- Which of these stays are still public. Saved search results are checked with this.
create function still_public(p_slugs text[]) returns setof text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select slug from properties where slug = any (p_slugs) and status = 'published'
$$;

create function public_stay(p_slug text)
returns table (slug text, name text, kind text, city text, state text, is_demo boolean,
  max_guests int, photos jsonb, description text, amenities text[],
  check_in_time text, check_out_time text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.slug, p.name, p.kind, p.city, p.state, p.is_demo, i.max_guests, stay_photos(p.id),
    p.description, p.amenities, to_char(p.check_in_time, 'HH24:MI'), to_char(p.check_out_time, 'HH24:MI')
  from stay_index i join properties p on p.id = i.property_id
  where p.slug = p_slug and p.status = 'published'
$$;

create function public_stay_rooms(p_slug text, p_today date)
returns table (listing_id uuid, name text, description text, whole_property boolean,
  max_adults int, max_children int, from_paise bigint)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select l.id, l.name, l.description, l.allocation_mode = 'all', r.max_adults, r.max_children,
    listing_from_paise(l.id, p_today)
  from properties p
  join listings l on l.property_id = p.id and l.active
  join rate_plans r on r.listing_id = l.id
  where p.slug = p_slug and p.status = 'published'
    and exists (select from listing_units lu join units u on u.id = lu.unit_id
                where lu.listing_id = l.id and u.active)
  order by l.allocation_mode = 'all', 7, l.name
$$;

revoke execute on all functions in schema public from public;
grant execute on function refresh_stay_index, public_stays, still_public, public_stay,
  public_stay_rooms
  to easybook_app;
