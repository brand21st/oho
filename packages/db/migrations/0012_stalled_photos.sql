-- Photos that wait to be prepared although their job may be lost. The hourly clean-up puts them in
-- the queue again. It belongs to no business, so it cannot read the table itself.
create function stalled_photos(p_before timestamptz)
returns table (photo_id uuid, tenant_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id, p.tenant_id from property_photos p
  where p.status = 'processing' and p.updated_at < p_before
$$;
revoke execute on function stalled_photos from public;
grant execute on function stalled_photos to easybook_app;
