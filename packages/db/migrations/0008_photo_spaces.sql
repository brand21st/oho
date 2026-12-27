-- The spaces of a property that its photos are sorted into, such as "Garden". Owners name them.
create table photo_spaces (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  name text not null check (char_length(name) between 1 and 60),
  details text not null default '' check (char_length(details) <= 200),
  position int not null check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, position),
  unique (tenant_id, property_id, id),
  foreign key (tenant_id, property_id) references properties (tenant_id, id) on delete cascade
);
alter table photo_spaces enable row level security;
alter table photo_spaces force row level security;
create policy tenant_isolation on photo_spaces
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select, insert, update, delete on photo_spaces to easybook_app;

-- A photo can only be in a space of its own property. Without its space it stays, unsorted.
alter table property_photos
  add column space_id uuid,
  add foreign key (tenant_id, property_id, space_id)
    references photo_spaces (tenant_id, property_id, id) on delete set null (space_id);

-- Spaces that have photos. `photos` are places in the list that public_stay gives, from 0.
create function public_stay_spaces(p_slug text)
returns table (name text, details text, photos int[])
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.name, s.details, array_agg(f.place order by f.place)
  from properties p
  cross join lateral (
    select space_id, (row_number() over (order by position) - 1)::int as place
    from property_photos where property_id = p.id) f
  join photo_spaces s on s.id = f.space_id
  where p.slug = p_slug and p.status = 'published'
  group by s.id
  order by s.position
$$;
revoke execute on function public_stay_spaces from public;
grant execute on function public_stay_spaces to easybook_app;
