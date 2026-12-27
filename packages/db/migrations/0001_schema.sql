-- Money is whole paise. Stay dates are calendar dates in India. Timestamps are UTC.
-- Foreign keys between tenant tables include tenant_id, so a row cannot point at another tenant.

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  user_id uuid not null,
  role text not null check (role in ('owner', 'manager', 'front_desk', 'housekeeping')),
  all_properties boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, user_id)
);
create index members_user on members (user_id);

create table properties (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  slug text not null unique,
  name text not null,
  kind text not null check (kind in ('hotel', 'resort', 'homestay')),
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'changes_requested', 'approved', 'published', 'suspended')),
  booking_mode text not null default 'instant' check (booking_mode in ('instant', 'request')),
  payment_mode text not null default 'full' check (payment_mode in ('full', 'deposit', 'at_property')),
  deposit_percent int check (deposit_percent between 1 and 99),
  cancellation_policy text not null default 'free_1_day'
    check (cancellation_policy in ('free_1_day', 'free_7_days', 'non_refundable')),
  gst_registered boolean not null default false,
  hold_minutes int not null default 30 check (hold_minutes > 0),
  request_hours int not null default 12 check (request_hours > 0),
  approval_payment_minutes int not null default 120 check (approval_payment_minutes > 0),
  check_in_time time not null default '14:00',
  check_out_time time not null default '11:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  check (payment_mode <> 'deposit' or deposit_percent is not null)
);

create table member_properties (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  member_id uuid not null,
  property_id uuid not null,
  created_at timestamptz not null default now(),
  unique (member_id, property_id),
  foreign key (tenant_id, member_id) references members (tenant_id, id) on delete cascade,
  foreign key (tenant_id, property_id) references properties (tenant_id, id) on delete cascade
);

create table units (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  name text not null,
  housekeeping_status text not null default 'clean'
    check (housekeeping_status in ('clean', 'dirty', 'repair')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (property_id, name),
  foreign key (tenant_id, property_id) references properties (tenant_id, id)
);

create table listings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  name text not null,
  description text not null default '',
  allocation_mode text not null default 'any' check (allocation_mode in ('any', 'all')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, property_id) references properties (tenant_id, id)
);
create index listings_property on listings (property_id);

create table listing_units (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  listing_id uuid not null,
  unit_id uuid not null,
  created_at timestamptz not null default now(),
  unique (listing_id, unit_id),
  foreign key (tenant_id, listing_id) references listings (tenant_id, id) on delete cascade,
  foreign key (tenant_id, unit_id) references units (tenant_id, id) on delete cascade
);
create index listing_units_unit on listing_units (unit_id);

create table rate_plans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  listing_id uuid not null unique,
  base_paise bigint not null check (base_paise >= 0),
  weekend_paise bigint check (weekend_paise >= 0),
  weekend_days int[] not null default '{5,6}' check (weekend_days <@ '{0,1,2,3,4,5,6}'), -- 0 = Sunday
  included_adults int not null check (included_adults >= 1),
  max_adults int not null,
  max_children int not null default 0 check (max_children >= 0),
  extra_adult_paise bigint not null default 0 check (extra_adult_paise >= 0),
  extra_child_paise bigint not null default 0 check (extra_child_paise >= 0),
  min_nights int not null default 1 check (min_nights between 1 and 90),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_adults >= included_adults),
  foreign key (tenant_id, listing_id) references listings (tenant_id, id) on delete cascade
);

create table rate_overrides (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  listing_id uuid not null,
  night date not null,
  amount_paise bigint not null check (amount_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (listing_id, night),
  foreign key (tenant_id, listing_id) references listings (tenant_id, id) on delete cascade
);

create table guests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  name text not null,
  phone_e164 text not null,
  whatsapp_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, phone_e164)
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  listing_id uuid not null,
  guest_id uuid not null,
  guest_name text not null, -- as typed for this booking; the guest record is never renamed by a visitor
  reference text not null unique,
  source text not null check (source in ('website', 'walk_in', 'phone')),
  status text not null check (status in ('requested', 'awaiting_payment', 'confirmed', 'checked_in',
    'checked_out', 'declined', 'expired', 'cancelled', 'no_show')),
  check_in date not null,
  check_out date not null,
  quantity int not null check (quantity >= 1),
  adults int not null check (adults >= 1),
  children int not null check (children >= 0),
  quote jsonb not null,
  total_paise bigint not null check (total_paise >= 0),
  cancellation_policy text not null
    check (cancellation_policy in ('free_1_day', 'free_7_days', 'non_refundable')),
  expires_at timestamptz,
  idempotency_key text not null,
  request_hash text not null,
  access_token_hash text not null unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (check_out > check_in),
  unique (tenant_id, id),
  unique (property_id, idempotency_key),
  foreign key (tenant_id, property_id) references properties (tenant_id, id),
  foreign key (tenant_id, listing_id) references listings (tenant_id, id),
  foreign key (tenant_id, guest_id) references guests (tenant_id, id)
);
create index bookings_property_dates on bookings (property_id, check_in, check_out);
create index bookings_expiry on bookings (expires_at) where status in ('requested', 'awaiting_payment');

create table booking_units (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  booking_id uuid not null,
  unit_id uuid not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  unique (booking_id, unit_id),
  foreign key (tenant_id, booking_id) references bookings (tenant_id, id) on delete cascade,
  foreign key (tenant_id, unit_id) references units (tenant_id, id)
);

create table unit_blocks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  property_id uuid not null,
  unit_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  reason text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on > starts_on),
  unique (tenant_id, id),
  foreign key (tenant_id, property_id) references properties (tenant_id, id),
  foreign key (tenant_id, unit_id) references units (tenant_id, id)
);

-- The primary key is what makes a double booking impossible.
create table unit_nights (
  tenant_id uuid not null,
  property_id uuid not null,
  unit_id uuid not null,
  night date not null,
  booking_id uuid,
  block_id uuid,
  created_at timestamptz not null default now(),
  primary key (unit_id, night),
  check (num_nonnulls(booking_id, block_id) = 1),
  foreign key (tenant_id, property_id) references properties (tenant_id, id),
  foreign key (tenant_id, unit_id) references units (tenant_id, id),
  foreign key (tenant_id, booking_id) references bookings (tenant_id, id) on delete cascade,
  foreign key (tenant_id, block_id) references unit_blocks (tenant_id, id) on delete cascade
);
create index unit_nights_property on unit_nights (property_id, night);
create index unit_nights_booking on unit_nights (booking_id);

create table outbox (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  tenant_id uuid not null,
  property_id uuid not null,
  type text not null,
  payload jsonb not null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, property_id) references properties (tenant_id, id)
);
create index outbox_unpublished on outbox (seq) where published_at is null;

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index audit_log_entity on audit_log (tenant_id, entity_type, entity_id);

create table tax_slabs (
  id uuid primary key default gen_random_uuid(),
  from_paise bigint not null check (from_paise >= 0),
  to_paise bigint check (to_paise >= from_paise),
  rate_bps int not null check (rate_bps between 0 and 10000),
  effective_from date not null,
  created_at timestamptz not null default now(),
  unique (effective_from, from_paise)
);
