-- Photos that owners upload: what state each is in, and which ones are shown first.
alter table property_photos
  add column status text not null default 'ready'
    check (status in ('uploading', 'processing', 'ready', 'failed')),
  add column main_position int check (main_position between 0 and 4),
  add column upload_key text,
  add column failure text check (failure in ('unreadable', 'too_large')),
  alter column path drop not null,
  alter column width drop not null,
  alter column height drop not null,
  add constraint property_photos_ready_check check (
    status <> 'ready' or (path is not null and width is not null and height is not null)),
  -- Deferrable, so one transaction can give photos each other's places.
  drop constraint property_photos_property_id_position_key,
  add constraint property_photos_property_id_position_key
    unique (property_id, position) deferrable initially immediate,
  add constraint property_photos_property_id_main_position_key
    unique (property_id, main_position) deferrable initially immediate;
alter table photo_spaces
  drop constraint photo_spaces_property_id_position_key,
  add constraint photo_spaces_property_id_position_key
    unique (property_id, position) deferrable initially immediate;

-- The one place that decides the order guests see: main photos, then the first of each space in
-- turn, then the second of each, and so on. Photos in no space count as a last space.
create function ordered_photos(p_property_id uuid)
returns table (id uuid, space_id uuid, path text, alt text, width int, height int,
  "position" int, place int)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select r.id, r.space_id, r.path, r.shown_alt, r.width, r.height, r.position,
    (row_number() over (order by r.main_position nulls last, r.turn,
      r.space_position nulls last, r.position) - 1)::int
  from (
    select f.*, s.position as space_position,
      coalesce(nullif(f.alt, ''), concat_ws(' at ', s.name, p.name)) as shown_alt,
      row_number() over (partition by f.main_position is null, f.space_id order by f.position) as turn
    from property_photos f
    join properties p on p.id = f.property_id
    left join photo_spaces s on s.id = f.space_id
    where f.property_id = p_property_id and f.status = 'ready') r
$$;
revoke execute on function ordered_photos from public;

create or replace function stay_photos(p_property_id uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'path', path, 'alt', alt, 'width', width, 'height', height) order by place), '[]')
  from ordered_photos(p_property_id)
$$;

create or replace function public_stay_spaces(p_slug text)
returns table (name text, details text, photos int[])
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.name, s.details, array_agg(f.place order by f.position)
  from properties p
  cross join lateral ordered_photos(p.id) f
  join photo_spaces s on s.id = f.space_id
  where p.slug = p_slug and p.status = 'published'
  group by s.id
  order by s.position
$$;

-- Every business has unfinished uploads, and the daily clean-up belongs to none of them.
create function clear_stale_uploads(p_before timestamptz) returns setof text
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from property_photos where status = 'uploading' and updated_at < p_before
  returning upload_key
$$;
revoke execute on function clear_stale_uploads from public;
grant execute on function clear_stale_uploads to easybook_app;
