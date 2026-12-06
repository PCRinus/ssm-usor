-- Radar (ADR 049): organisations in a provider's zone with a recent public signal that they need
-- SSM or SU, and their published contacts.
--
-- The organisations, their signals and the locality centres are public facts shared by every
-- organization. Only the import writes them, with the secret key, and members have no access:
-- the API reads them for an owner whose plan has offers, filtered to the owner's zone. The zone
-- and the ignored organisations are each organization's own, and only its owners see them.

-- Public facts ------------------------------------------------------------------------------

create table public.radar_organizations (
  cui text primary key constraint radar_organizations_cui_format check (cui ~ '^[1-9][0-9]{1,9}$'),
  name text not null constraint radar_organizations_name_length check (char_length(btrim(name)) between 1 and 240),
  -- As the source writes it (SRL, SA, ...), or 'institutie_publica'.
  legal_form text,
  caen_code text constraint radar_organizations_caen_code_format check (caen_code ~ '^[0-9]{4}$'),
  county_code public.county_code not null,
  locality text not null constraint radar_organizations_locality_length check (char_length(btrim(locality)) between 1 and 120),
  address_line text,
  lat double precision,
  lon double precision,
  -- 'locality': no place of the organisation's own was matched; it is drawn at the locality's
  -- centre as an approximate pin.
  position_precision text constraint radar_organizations_position_precision_value
    check (position_precision in ('exact', 'locality')),
  website text,
  website_source text,
  phone text,
  phone_source text,
  email text,
  email_source text,
  updated_at timestamptz not null default now(),
  constraint radar_organizations_position_whole check (
    (lat is null and lon is null and position_precision is null)
    or (
      lat is not null and lon is not null and position_precision is not null
      and lat between -90 and 90 and lon between -180 and 180
    )
  ),
  constraint radar_organizations_contact_sources check (
    (website is null or coalesce(website_source in ('overture', 'onrc', 'anaf', 'institutii_publice'), false))
    and (phone is null or coalesce(phone_source in ('overture', 'onrc', 'anaf', 'institutii_publice'), false))
    and (email is null or coalesce(email_source in ('overture', 'onrc', 'anaf', 'institutii_publice'), false))
  )
);

create index radar_organizations_county_code_idx on public.radar_organizations (county_code);

create trigger radar_organizations_set_updated_at before update on public.radar_organizations
  for each row execute function public.set_updated_at();

create table public.radar_signals (
  id uuid primary key default gen_random_uuid(),
  cui text not null references public.radar_organizations (cui) on delete cascade,
  kind text not null constraint radar_signals_kind_value
    check (kind in ('angajeaza', 'firma_noua', 'crestere', 'achizitie')),
  happened_on date not null,
  -- 2 when the import found what makes the signal likely to need a provider now (for a job offer:
  -- first employees, a young firm or a new site), else 1. The list ranks by it before the date.
  strength smallint not null default 1 constraint radar_signals_strength_value check (strength in (1, 2)),
  -- Twelve months after happened_on; for a job offer, the offer's own expiry.
  expires_on date not null,
  -- What the signal's sentence is built from, per kind, in packages/contracts.
  facts jsonb not null constraint radar_signals_facts_object check (jsonb_typeof(facts) = 'object'),
  source text not null constraint radar_signals_source_value check (source in ('anofm', 'onrc', 'mf', 'seap')),
  source_ref text not null constraint radar_signals_source_ref_present check (source_ref <> ''),
  source_url text,
  -- An item is new for an owner when its newest signal was first seen after their last visit.
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint radar_signals_source_ref_key unique (source, source_ref)
);

create index radar_signals_cui_idx on public.radar_signals (cui);
create index radar_signals_expires_on_idx on public.radar_signals (expires_on);

create table public.radar_localities (
  county_code public.county_code not null,
  name text not null,
  -- The name without diacritics, punctuation or case, as the import matches it.
  name_key text not null,
  lat double precision not null constraint radar_localities_lat_range check (lat between -90 and 90),
  lon double precision not null constraint radar_localities_lon_range check (lon between -180 and 180),
  primary key (county_code, name_key)
);

comment on table public.radar_organizations is
  'Legal persons and public bodies Radar can show, with their published contacts and where each came from (ADR 049). Written by the import only.';
comment on table public.radar_signals is
  'Dated public facts that an organisation probably needs SSM or SU now: a job offer, a new registration, a grown headcount, a public purchase (ADR 049). Written by the import only.';
comment on table public.radar_localities is
  'Locality centres, for the default office and the approximate pins of Radar (ADR 049). Written by the import only.';

alter table public.radar_organizations enable row level security;
alter table public.radar_signals enable row level security;
alter table public.radar_localities enable row level security;

revoke all on table public.radar_organizations from anon, authenticated;
revoke all on table public.radar_signals from anon, authenticated;
revoke all on table public.radar_localities from anon, authenticated;

-- Each organization's own -------------------------------------------------------------------

-- No row, or no zone saved, means the defaults, worked out when read so that they follow the
-- organization's details: its own county, the office at its locality's centre and every kind of
-- signal. A visit keeps only last_visit_at and leaves the zone unsaved.
create table public.radar_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  -- Not an array of the county_code domain, which the generated types read as unknown[]. Null
  -- until an owner saves a zone; the office is saved with it.
  county_codes text[]
    constraint radar_settings_county_codes_valid check (
      county_codes is null
      or cardinality(county_codes) between 1 and 42
      and county_codes <@ array[
        'AB','AR','AG','BC','BH','BN','BT','BV','BR','B','BZ','CS','CL','CJ','CT','CV','DB',
        'DJ','GL','GR','GJ','HR','HD','IL','IS','IF','MM','MH','MS','NT','OT','PH','SM','SJ',
        'SB','SV','TR','TM','TL','VS','VL','VN'
      ]
    ),
  office_lat double precision,
  office_lon double precision,
  disabled_kinds text[] not null default '{}'
    constraint radar_settings_disabled_kinds_value
    check (disabled_kinds <@ array['angajeaza', 'firma_noua', 'crestere', 'achizitie']),
  last_visit_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  constraint radar_settings_office_with_zone check (county_codes is not null or office_lat is null),
  constraint radar_settings_office_whole check (
    (office_lat is null and office_lon is null)
    or (
      office_lat is not null and office_lon is not null
      and office_lat between -90 and 90 and office_lon between -180 and 180
    )
  )
);

create index radar_settings_updated_by_idx on public.radar_settings (updated_by) where updated_by is not null;

create trigger radar_settings_set_updated_at before update on public.radar_settings
  for each row execute function public.set_updated_at();

create table public.radar_dismissals (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- No foreign key: the import drops an organisation once its signals expire, and the choice to
  -- ignore it stays if a new signal brings it back.
  cui text not null constraint radar_dismissals_cui_format check (cui ~ '^[1-9][0-9]{1,9}$'),
  dismissed_by uuid default auth.uid() references auth.users (id) on delete set null,
  dismissed_at timestamptz not null default now(),
  primary key (organization_id, cui)
);

create index radar_dismissals_dismissed_by_idx on public.radar_dismissals (dismissed_by) where dismissed_by is not null;

comment on table public.radar_settings is
  'An organization''s Radar zone (counties, office) and the kinds of signal its owners turned off (ADR 049).';
comment on table public.radar_dismissals is
  'Organisations an organization''s owners chose to ignore in Radar (ADR 049).';

alter table public.radar_settings enable row level security;
alter table public.radar_dismissals enable row level security;

revoke all on table public.radar_settings from anon;
revoke all on table public.radar_dismissals from anon;
revoke delete on table public.radar_settings from authenticated;
revoke update on table public.radar_dismissals from authenticated;

create policy "owners read their radar settings"
  on public.radar_settings for select to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners write their radar settings"
  on public.radar_settings for insert to authenticated
  with check (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners change their radar settings"
  on public.radar_settings for update to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()))
  with check (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners read the organisations they ignore"
  on public.radar_dismissals for select to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners ignore an organisation"
  on public.radar_dismissals for insert to authenticated
  with check (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

create policy "owners stop ignoring an organisation"
  on public.radar_dismissals for delete to authenticated
  using (organization_id = (select public.current_organization_id()) and (select public.is_organization_owner()));

-- What Radar lists for an organization ------------------------------------------------------

-- One value rather than a set of rows: the map takes up to 2000 points, past PostgREST's
-- max_rows. Run with the secret key only, after the API has checked that the caller is an owner
-- of p_organization_id with the feature. `p_terms` come lowercase and without diacritics, as
-- clientSearchTerms makes them.
create function public.radar_results(
  p_organization_id uuid,
  p_county_codes text[],
  p_kinds text[],
  p_terms text[],
  p_dismissed boolean,
  p_offset integer,
  p_limit integer,
  p_office_lat double precision default null,
  p_office_lon double precision default null,
  p_max_km double precision default null
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with matched as (
    select
      o.cui,
      o.name,
      o.lat,
      o.lon,
      o.position_precision,
      latest.strength,
      latest.happened_on as latest_signal_on,
      latest.kind as latest_kind,
      latest.first_seen_at as newest_first_seen_at,
      case when p_office_lat is not null and o.lat is not null then
        2 * 6371 * asin(sqrt(
          power(sin(radians(o.lat - p_office_lat) / 2), 2)
          + cos(radians(p_office_lat)) * cos(radians(o.lat)) * power(sin(radians(o.lon - p_office_lon) / 2), 2)
        ))
      end as distance_km,
      d.dismissed_at
    from public.radar_organizations o
    join lateral (
      select
        max(s.strength) as strength,
        max(s.happened_on) as happened_on,
        max(s.first_seen_at) as first_seen_at,
        (array_agg(s.kind order by s.happened_on desc, s.first_seen_at desc))[1] as kind
      from public.radar_signals s
      where s.cui = o.cui
        and s.kind = any (p_kinds)
        and s.expires_on >= (pg_catalog.now() at time zone 'Europe/Bucharest')::date
      having count(*) > 0
    ) latest on true
    left join public.radar_dismissals d on d.organization_id = p_organization_id and d.cui = o.cui
    where o.county_code = any (p_county_codes)
      and (d.cui is not null) = p_dismissed
      and not exists (
        select 1 from unnest(p_terms) as term
        where strpos(lower(public.unaccent_immutable(o.name)) || ' ' || o.cui, term) = 0
      )
  ),
  filtered as (
    select * from matched
    where p_max_km is null or distance_km <= p_max_km
  ),
  page as (
    select * from filtered
    order by strength desc, latest_signal_on desc, name, cui
    offset p_offset limit p_limit
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'points', coalesce((
      select jsonb_agg(
        jsonb_build_object('cui', p.cui, 'lat', p.lat, 'lon', p.lon, 'precision', p.position_precision, 'kind', p.latest_kind)
        order by p.strength desc, p.latest_signal_on desc, p.name, p.cui
      )
      from (
        select * from filtered where lat is not null
        order by strength desc, latest_signal_on desc, name, cui
        limit 2000
      ) p
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(
        to_jsonb(o) || jsonb_build_object(
          'latest_signal_on', page.latest_signal_on,
          'newest_first_seen_at', page.newest_first_seen_at,
          'distance_km', page.distance_km,
          'dismissed_at', page.dismissed_at,
          'existing', (
            select jsonb_build_object('client_id', c.id, 'stage', c.stage)
            from public.clients c
            where c.organization_id = p_organization_id and c.cui = page.cui and c.archived_at is null
          ),
          'signals', (
            select jsonb_agg(
              jsonb_build_object(
                'kind', s.kind,
                'happened_on', s.happened_on,
                'strength', s.strength,
                'facts', s.facts,
                'source', s.source,
                'source_url', s.source_url
              )
              order by s.happened_on desc, s.first_seen_at desc
            )
            from public.radar_signals s
            where s.cui = page.cui
              and s.kind = any (p_kinds)
              and s.expires_on >= (pg_catalog.now() at time zone 'Europe/Bucharest')::date
          )
        )
        order by page.strength desc, page.latest_signal_on desc, page.name, page.cui
      )
      from page
      join public.radar_organizations o on o.cui = page.cui
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.radar_results(uuid, text[], text[], text[], boolean, integer, integer, double precision, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.radar_results(uuid, text[], text[], text[], boolean, integer, integer, double precision, double precision, double precision)
  to service_role;
