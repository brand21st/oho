-- "search" became an address of its own in the public API. Keep in step with isStaySlug.
alter table properties drop constraint properties_slug_check;
alter table properties add constraint properties_slug_check
  check (slug ~ '^[a-z0-9-]{1,80}$' and slug not in ('prices', 'search'));

-- What one listing costs for a stay, and the reason it cannot be had, if there is one.
-- Guests count as adults up to the adult limit and as children after it. A unit is free when it has
-- nothing on any night; an unpaid hold that has run out no longer counts.
create function listing_stay(p_listing_id uuid, p_check_in date, p_check_out date, p_guests int,
  p_now timestamptz)
returns table (total_paise bigint, usual_paise bigint, reason text, min_nights int)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select price.total, price.usual,
    case
      when p_guests > r.max_adults + r.max_children then 'too_many_guests'
      when p_check_out - p_check_in < r.min_nights then 'min_nights'
      when c.free < case l.allocation_mode when 'all' then greatest(c.units, 1) else 1 end
        then 'sold_out'
    end,
    r.min_nights
  from listings l
  join rate_plans r on r.listing_id = l.id
  cross join lateral (select
    greatest(0, least(p_guests, r.max_adults) - r.included_adults) * r.extra_adult_paise
    + greatest(0, p_guests - r.max_adults) * r.extra_child_paise as paise) extra
  cross join lateral (
    select sum(coalesce(o.amount_paise, n.usual) + extra.paise)::bigint as total,
      sum(n.usual + extra.paise)::bigint as usual
    from (select p_check_in + g as night from generate_series(0, p_check_out - p_check_in - 1) g) d
    left join rate_overrides o on o.listing_id = l.id and o.night = d.night
    cross join lateral (select coalesce(
      case when extract(dow from d.night)::int = any (r.weekend_days) then r.weekend_paise end,
      r.base_paise) as usual) n) price
  cross join lateral (
    select count(*) as units,
      count(*) filter (where u.active and not exists (
        select from unit_nights t left join bookings b on b.id = t.booking_id
        where t.unit_id = u.id and t.night >= p_check_in and t.night < p_check_out
          and (b.status = 'awaiting_payment' and b.expires_at <= p_now) is not true)) as free
    from listing_units lu join units u on u.id = lu.unit_id where lu.listing_id = l.id) c
  where l.id = p_listing_id
$$;

-- Which of these stays can be had on these dates, each with its cheapest free room.
create function stays_for_dates(p_slugs text[], p_check_in date, p_check_out date, p_guests int,
  p_now timestamptz)
returns table (slug text, total_paise bigint, usual_paise bigint)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.slug, best.total_paise, best.usual_paise
  from properties p
  cross join lateral (
    select s.total_paise, s.usual_paise from listings l
    cross join lateral listing_stay(l.id, p_check_in, p_check_out, p_guests, p_now) s
    where l.property_id = p.id and l.active and s.reason is null
    order by s.total_paise limit 1) best
  where p.slug = any (p_slugs) and p.status = 'published'
$$;

create function rooms_for_dates(p_slug text, p_check_in date, p_check_out date, p_guests int,
  p_now timestamptz)
returns table (listing_id uuid, total_paise bigint, usual_paise bigint, reason text, min_nights int)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select l.id, s.* from properties p
  join listings l on l.property_id = p.id and l.active
  cross join lateral listing_stay(l.id, p_check_in, p_check_out, p_guests, p_now) s
  where p.slug = p_slug and p.status = 'published'
$$;

revoke execute on function listing_stay, stays_for_dates, rooms_for_dates from public;
grant execute on function stays_for_dates, rooms_for_dates to easybook_app;
