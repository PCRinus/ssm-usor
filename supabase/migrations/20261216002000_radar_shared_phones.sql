create or replace function public.radar_results(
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
  with dates as (
    select (pg_catalog.now() at time zone 'Europe/Bucharest')::date as today
  ),
  -- Filtering the comparison by zone or search would hide a shared number as soon as
  -- the user looked up a single company. One row per CUI keeps multiple signals from counting twice.
  active_phones as (
    select o.cui,
      substring(regexp_replace(o.phone, '[^0-9+]', '', 'g')
        from '^(?:(?:[+]|00)?40)?0?([237][0-9]{8})$') as national_number
    from public.radar_organizations o
    where o.phone is not null
      and exists (
        select 1 from public.radar_signals s
        where s.cui = o.cui
          and s.expires_on >= (select today from dates)
          and (s.strength = 2 or s.kind in ('firma_noua', 'achizitie'))
          and (s.kind <> 'firma_noua' or s.happened_on between (select today - 90 from dates) and (select today from dates))
      )
  ),
  compared_phones as (
    select cui, count(*) over (partition by national_number) > 1 as shared
    from active_phones
    where national_number is not null
  ),
  zone_signals as (
    select
      s.id, s.cui, s.kind, s.happened_on, s.first_seen_at, s.facts,
      null::text as site_county,
      null::text as site_locality
    from public.radar_organizations o
    join public.radar_signals s on s.cui = o.cui
    where o.county_code = any (p_county_codes)
      and (o.phone is not null or o.email is not null or s.kind = 'firma_noua')
      and (s.kind <> 'firma_noua' or s.happened_on between (select today - 90 from dates) and (select today from dates))
      and s.kind = any (p_kinds)
      and (s.strength = 2 or s.kind in ('firma_noua', 'achizitie'))
      and s.expires_on >= (select today from dates)
      and not (
        s.kind = 'angajeaza'
        and s.facts ->> 'workCountyCode' is not null
        and case s.facts ->> 'workCountyCode' when 'IF' then 'B' else s.facts ->> 'workCountyCode' end
          <> case o.county_code when 'IF' then 'B' else o.county_code end
      )
    union all
    -- Matched by the literal county, so an Ilfov zone also sees a București firm hiring in Ilfov.
    select
      s.id, s.cui, s.kind, s.happened_on, s.first_seen_at, s.facts,
      s.facts ->> 'workCountyCode',
      s.facts ->> 'workLocality'
    from public.radar_signals s
    join public.radar_organizations o on o.cui = s.cui
    where s.kind = 'angajeaza'
      and s.strength = 2
      and 'angajeaza' = any (p_kinds)
      and (s.facts ->> 'workCountyCode') = any (p_county_codes)
      and (s.facts ->> 'workCountyCode') <> o.county_code
      and s.facts ->> 'workLocality' is not null
      and s.expires_on >= (select today from dates)
      and (o.phone is not null or o.email is not null)
  ),
  candidate_places as (
    select
      z.cui,
      z.site_county,
      z.site_locality,
      z.id, z.kind, z.happened_on, z.first_seen_at, z.facts,
      coalesce(z.site_locality, o.locality) as locality,
      pos.lat,
      pos.lon,
      case when z.site_county is null then o.position_precision when pos.lat is not null then 'locality' end
        as position_precision,
      case when p_office_lat is not null and pos.lat is not null then
        2 * 6371 * asin(sqrt(
          power(sin(radians(pos.lat - p_office_lat) / 2), 2)
          + cos(radians(p_office_lat)) * cos(radians(pos.lat)) * power(sin(radians(pos.lon - p_office_lon) / 2), 2)
        ))
      end as distance_km
    from zone_signals z
    join public.radar_organizations o on o.cui = z.cui
    left join public.radar_localities l
      on z.site_county is not null and l.county_code = z.site_county and l.name = z.site_locality
    cross join lateral (
      select
        case when z.site_county is null then o.lat else l.lat end as lat,
        case when z.site_county is null then o.lon else l.lon end as lon
    ) pos
  ),
  nearby as (
    select *,
      case
        when kind = 'firma_noua' then 4
        when kind = 'angajeaza' and facts -> 'employees' in ('0'::jsonb, '1'::jsonb, '2'::jsonb) then 3
        when kind = 'achizitie' then 1
        else 2
      end as priority
    from candidate_places
    where p_max_km is null or distance_km <= p_max_km
  ),
  places as (
    select distinct on (cui) *,
      cui in (select cui from compared_phones where shared) as phone_shared,
      max(happened_on) over (partition by cui) as latest_signal_on,
      max(first_seen_at) over (partition by cui) as newest_first_seen_at
    from nearby
    order by cui, priority desc, distance_km nulls last, site_county nulls first, locality,
      happened_on desc, first_seen_at desc, id
  ),
  ranked as (
    select pl.*, d.dismissed_at,
      row_number() over (order by
        (o.phone is not null or o.email is not null) desc,
        (c.id is null) desc,
        pl.priority desc,
        (pl.phone_shared and o.email is null),
        case
          when pl.distance_km <= 10 then 0
          when pl.distance_km <= 30 then 1
          when pl.distance_km is not null then 2
          else 3
        end,
        pl.happened_on desc, pl.distance_km nulls last, o.name, pl.cui
      ) as rank,
      case when c.id is not null then jsonb_build_object('client_id', c.id, 'stage', c.stage) end as existing
    from places pl
    join public.radar_organizations o on o.cui = pl.cui
    left join public.clients c
      on c.organization_id = p_organization_id and c.cui = pl.cui and c.archived_at is null
    left join public.radar_dismissals d on d.organization_id = p_organization_id and d.cui = o.cui
    where (d.cui is not null) = p_dismissed
      and not exists (
        select 1 from unnest(p_terms) as term
        where strpos(lower(public.unaccent_immutable(o.name)) || ' ' || o.cui, term) = 0
      )
  ),
  page as (
    select * from ranked order by rank offset p_offset limit p_limit
  )
  select jsonb_build_object(
    'total', (select count(*) from ranked),
    'points', coalesce((
      select jsonb_agg(
        jsonb_build_object('cui', p.cui, 'lat', p.lat, 'lon', p.lon, 'precision', p.position_precision, 'kind', p.kind)
        order by p.rank
      )
      from (
        select * from ranked where lat is not null
        order by rank
        limit 2000
      ) p
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(
        to_jsonb(o) || jsonb_build_object(
          'locality', page.locality,
          'lat', page.lat,
          'lon', page.lon,
          'position_precision', page.position_precision,
          'latest_signal_on', page.latest_signal_on,
          'newest_first_seen_at', page.newest_first_seen_at,
          'distance_km', page.distance_km,
          'dismissed_at', page.dismissed_at,
          'existing', page.existing,
          'phone_shared', page.phone_shared,
          'signals', (
            select jsonb_agg(
              jsonb_build_object(
                'kind', x.kind,
                'happened_on', x.happened_on,
                'strength', x.strength,
                'facts', x.facts,
                'source', x.source,
                'source_url', x.source_url
              )
              order by x.here desc, x.priority desc, x.happened_on desc, x.first_seen_at desc, x.id
            )
            from (
              select distinct on (s.id)
                s.*, z.priority,
                z.site_county is not distinct from page.site_county
                  and z.site_locality is not distinct from page.site_locality as here
              from nearby z
              join public.radar_signals s on s.id = z.id
              where z.cui = page.cui
              order by s.id, here desc
            ) x
          )
        )
        order by page.rank
      )
      from page
      join public.radar_organizations o on o.cui = page.cui
    ), '[]'::jsonb)
  );
$$;

comment on function public.radar_results(uuid, text[], text[], text[], boolean, integer, integer, double precision, double precision, double precision) is
  'Live Radar leads within the requested area. Only recent registrations can appear without a phone or email (ADR 049).';
