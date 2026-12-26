-- Adds a category to the stay search: an amenity the place must list.
drop function public_stays(text, int, text);

create function public_stays(p_place text, p_guests int, p_kind text, p_amenity text default null)
returns table (slug text, name text, kind text, city text, state text, is_demo boolean,
  max_guests int, from_paise bigint, photos jsonb)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.slug, p.name, p.kind, p.city, p.state, p.is_demo, i.max_guests, i.from_paise,
    stay_photos(p.id)
  from stay_index i join properties p on p.id = i.property_id
  where p.status = 'published'
    and i.max_guests >= coalesce(p_guests, 1)
    and (p_kind is null or p.kind = p_kind)
    and (p_amenity is null or p_amenity = any (p.amenities))
    -- strpos treats % and _ as ordinary text
    and (p_place is null or strpos(lower(concat_ws(', ', p.name, p.city, p.state)), lower(p_place)) > 0)
  order by md5(p.id::text) -- mixes places and types, in the same order every time
  limit 60
$$;

revoke execute on function public_stays from public;
grant execute on function public_stays to easybook_app;
