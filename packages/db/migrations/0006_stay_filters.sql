-- The results page filters, counts and sorts in the API, so it needs every stay that matches the
-- place and guests, and how often each was viewed in the last 7 days.
drop function public_stays(date, text, int, text, text);
create function public_stays(p_today date, p_place text, p_guests int, p_kind text,
  p_amenity text default null)
returns table (slug text, name text, kind text, city text, state text, is_demo boolean,
  max_guests int, from_paise bigint, photos jsonb, amenities text[], trending boolean,
  offer_paise bigint, usual_paise bigint, views int)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.slug, p.name, p.kind, p.city, p.state, p.is_demo, i.max_guests, i.from_paise,
    stay_photos(p.id), p.amenities, i.trending, offer.offer_paise, offer.usual_paise,
    (select coalesce(sum(v.views), 0)::int from stay_views v
     where v.property_id = p.id and v.day between p_today - 6 and p_today)
  from stay_index i join properties p on p.id = i.property_id
  left join lateral (
    select o.* from listings l join rate_plans r on r.listing_id = l.id
    cross join lateral listing_offer(l.id, p_today) o
    where l.property_id = p.id and l.active
      and r.max_adults + r.max_children >= coalesce(p_guests, 1)
    order by o.offer_paise limit 1) offer on true
  where p.status = 'published'
    and i.max_guests >= coalesce(p_guests, 1)
    and (p_kind is null or p.kind = p_kind)
    and (p_amenity is null or p_amenity = any (p.amenities))
    -- strpos treats % and _ as ordinary text
    and (p_place is null or strpos(lower(concat_ws(', ', p.name, p.city, p.state)), lower(p_place)) > 0)
  order by md5(p.id::text) -- mixes places and types, in the same order every time
  limit 500
$$;
revoke execute on function public_stays from public;
grant execute on function public_stays to easybook_app;
