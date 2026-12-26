-- How often people looked at each stay per day. It spans tenants, so like stay_index it is only
-- reached through the functions below.
create table stay_views (
  property_id uuid not null references properties (id) on delete cascade,
  day date not null,
  views int not null default 1,
  primary key (property_id, day)
);
alter table stay_views enable row level security;
alter table stay_index add column trending boolean not null default false;

create function count_stay_view(p_slug text, p_day date) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into stay_views as v (property_id, day)
  select id, p_day from properties where slug = p_slug and status = 'published'
  on conflict (property_id, day) do update set views = v.views + 1
$$;

create or replace function refresh_stay_index(p_today date) returns int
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

  -- Trending is earned: the four most viewed of the last 7 days, with at least 20 views each.
  update stay_index i set trending = true
  from (select v.property_id from stay_views v join stay_index s on s.property_id = v.property_id
        where v.day between p_today - 6 and p_today
        group by v.property_id having sum(v.views) >= 20
        order by sum(v.views) desc, v.property_id limit 4) top
  where top.property_id = i.property_id;
  delete from stay_views where day < p_today - 60;
  return total;
end $$;

-- Tonight's offer on one listing: a date price at least 5% below what this weekday normally costs,
-- while a room is still free. The booking engine charges the same date price.
create function listing_offer(p_listing_id uuid, p_today date)
returns table (offer_paise bigint, usual_paise bigint)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.amount_paise, n.usual
  from listings l
  join rate_plans r on r.listing_id = l.id
  join rate_overrides o on o.listing_id = l.id and o.night = p_today
  cross join lateral (select coalesce(
    case when extract(dow from p_today)::int = any (r.weekend_days) then r.weekend_paise end,
    r.base_paise) as usual) n
  cross join lateral (
    select count(*) as units,
      count(*) filter (where u.active and not exists (
        select from unit_nights t where t.unit_id = u.id and t.night = p_today)) as free
    from listing_units lu join units u on u.id = lu.unit_id where lu.listing_id = l.id) c
  where l.id = p_listing_id and o.amount_paise > 0 and o.amount_paise * 100 <= n.usual * 95
    and c.free >= case l.allocation_mode when 'all' then greatest(c.units, 1) else 1 end
$$;

drop function public_stays(text, int, text, text);
create function public_stays(p_today date, p_place text, p_guests int, p_kind text,
  p_amenity text default null)
returns table (slug text, name text, kind text, city text, state text, is_demo boolean,
  max_guests int, from_paise bigint, photos jsonb, amenities text[], trending boolean,
  offer_paise bigint, usual_paise bigint)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.slug, p.name, p.kind, p.city, p.state, p.is_demo, i.max_guests, i.from_paise,
    stay_photos(p.id), p.amenities, i.trending, offer.offer_paise, offer.usual_paise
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
  limit 60
$$;

drop function public_stay_rooms(text, date);
create function public_stay_rooms(p_slug text, p_today date)
returns table (listing_id uuid, name text, description text, whole_property boolean,
  max_adults int, max_children int, from_paise bigint, offer_paise bigint, usual_paise bigint)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select l.id, l.name, l.description, l.allocation_mode = 'all', r.max_adults, r.max_children,
    listing_from_paise(l.id, p_today), o.offer_paise, o.usual_paise
  from properties p
  join listings l on l.property_id = p.id and l.active
  join rate_plans r on r.listing_id = l.id
  left join lateral listing_offer(l.id, p_today) o on true
  where p.slug = p_slug and p.status = 'published'
    and exists (select from listing_units lu join units u on u.id = lu.unit_id
                where lu.listing_id = l.id and u.active)
  order by l.allocation_mode = 'all', 7, l.name
$$;

revoke execute on function count_stay_view, listing_offer, public_stays, public_stay_rooms
  from public;
grant execute on function count_stay_view, public_stays, public_stay_rooms to easybook_app;
