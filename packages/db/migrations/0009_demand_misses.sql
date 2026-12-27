-- Dates people wanted at a stay and could not have, for pricing advice. It holds nothing about who
-- searched. Owners' tools may read it; rows are only added through the function below.
create table demand_misses (
  tenant_id uuid not null,
  property_id uuid not null,
  searched_on date not null,
  check_in date not null,
  check_out date not null check (check_out > check_in),
  guests int not null check (guests > 0),
  reason text not null check (reason in ('sold_out', 'min_nights', 'too_many_guests')),
  count int not null default 1,
  primary key (property_id, searched_on, check_in, check_out, guests, reason),
  foreign key (tenant_id, property_id) references properties (tenant_id, id) on delete cascade
);
alter table demand_misses enable row level security;
alter table demand_misses force row level security;
create policy tenant_isolation on demand_misses
  using (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  with check (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
grant select on demand_misses to easybook_app;

create function record_demand_miss(p_slug text, p_today date, p_check_in date, p_check_out date,
  p_guests int, p_reason text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  delete from demand_misses m using properties p
  where p.slug = p_slug and m.property_id = p.id and m.searched_on < p_today - 400;

  insert into demand_misses as m
    (tenant_id, property_id, searched_on, check_in, check_out, guests, reason)
  select tenant_id, id, p_today, p_check_in, p_check_out, p_guests, p_reason
  from properties where slug = p_slug and status = 'published'
  on conflict (property_id, searched_on, check_in, check_out, guests, reason)
    do update set count = m.count + 1
$$;
revoke execute on function record_demand_miss from public;
grant execute on function record_demand_miss to easybook_app;
