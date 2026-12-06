-- Radar lists only what points to an organisation without a provider yet (ADR 049, decided with
-- Mircea on 2026-12-06): an organisation with a phone or an e-mail, through a new firm, a public
-- purchase, or a strong job offer or growth. Weak signals stay stored: they carry headcounts
-- between runs and serve the measuring run.
--
-- A job offer in another county than the seat's (București and Ilfov being one area) is a new
-- site: it lists the organisation to the providers of the work county, at the work locality's
-- centre, and not to the seat's. The import writes `workLocality` as the name of the matching
-- `radar_localities` row whenever it knows one, which is how the centre is found here.

create index radar_signals_work_county_idx on public.radar_signals ((facts ->> 'workCountyCode'))
  where kind = 'angajeaza' and strength = 2;

create index radar_localities_name_idx on public.radar_localities (county_code, name);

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
  with zone_signals as (
    -- Null site_county: the signal places the organisation at its seat.
    select
      s.id, s.cui, s.kind, s.strength, s.happened_on, s.first_seen_at,
      null::text as site_county,
      null::text as site_locality
    from public.radar_organizations o
    join public.radar_signals s on s.cui = o.cui
    where o.county_code = any (p_county_codes)
      and (o.phone is not null or o.email is not null)
      and s.kind = any (p_kinds)
      and (s.strength = 2 or s.kind in ('firma_noua', 'achizitie'))
      and s.expires_on >= (pg_catalog.now() at time zone 'Europe/Bucharest')::date
      and not (
        s.kind = 'angajeaza'
        and s.facts ->> 'workCountyCode' is not null
        and case s.facts ->> 'workCountyCode' when 'IF' then 'B' else s.facts ->> 'workCountyCode' end
          <> case o.county_code when 'IF' then 'B' else o.county_code end
      )
    union all
    -- Matched by the literal county, so an Ilfov zone also sees a București firm hiring in Ilfov.
    select
      s.id, s.cui, s.kind, s.strength, s.happened_on, s.first_seen_at,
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
      and s.expires_on >= (pg_catalog.now() at time zone 'Europe/Bucharest')::date
      and (o.phone is not null or o.email is not null)
  ),
  candidate_places as (
    select
      z.cui,
      z.site_county,
      z.site_locality,
      z.strength,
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
    from (
      select cui, site_county, site_locality, max(strength) as strength
      from zone_signals
      group by cui, site_county, site_locality
    ) z
    join public.radar_organizations o on o.cui = z.cui
    left join public.radar_localities l
      on z.site_county is not null and l.county_code = z.site_county and l.name = z.site_locality
    cross join lateral (
      select
        case when z.site_county is null then o.lat else l.lat end as lat,
        case when z.site_county is null then o.lon else l.lon end as lon
    ) pos
  ),
  -- The place of the strongest signal, so the row's lead sentence and its place agree; among
  -- equals the one nearest the office, then the seat. Only places within the distance asked count,
  -- or a far strong site would hide a near one.
  places as (
    select distinct on (cui) *
    from candidate_places
    where p_max_km is null or distance_km <= p_max_km
    order by cui, strength desc, distance_km nulls last, site_county nulls first, locality
  ),
  matched as (
    select
      o.cui,
      o.name,
      pl.site_county,
      pl.site_locality,
      pl.locality,
      pl.lat,
      pl.lon,
      pl.position_precision,
      pl.distance_km,
      agg.strength,
      agg.latest_signal_on,
      agg.latest_kind,
      agg.newest_first_seen_at,
      d.dismissed_at
    from (
      select
        cui,
        max(strength) as strength,
        max(happened_on) as latest_signal_on,
        max(first_seen_at) as newest_first_seen_at,
        (array_agg(kind order by happened_on desc, first_seen_at desc))[1] as latest_kind
      from zone_signals
      group by cui
    ) agg
    join public.radar_organizations o on o.cui = agg.cui
    join places pl on pl.cui = agg.cui
    left join public.radar_dismissals d on d.organization_id = p_organization_id and d.cui = o.cui
    where (d.cui is not null) = p_dismissed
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
          'locality', page.locality,
          'lat', page.lat,
          'lon', page.lon,
          'position_precision', page.position_precision,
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
                'kind', x.kind,
                'happened_on', x.happened_on,
                'strength', x.strength,
                'facts', x.facts,
                'source', x.source,
                'source_url', x.source_url
              )
              order by x.here desc, x.strength desc, x.happened_on desc, x.first_seen_at desc
            )
            from (
              select distinct on (s.id)
                s.*,
                z.site_county is not distinct from page.site_county
                  and z.site_locality is not distinct from page.site_locality as here
              from zone_signals z
              join public.radar_signals s on s.id = z.id
              where z.cui = page.cui
              order by s.id, here desc
            ) x
          )
        )
        order by page.strength desc, page.latest_signal_on desc, page.name, page.cui
      )
      from page
      join public.radar_organizations o on o.cui = page.cui
    ), '[]'::jsonb)
  );
$$;

comment on function public.radar_results(uuid, text[], text[], text[], boolean, integer, integer, double precision, double precision, double precision) is
  'The organisations with a phone or an e-mail that a listed signal places in the zone (ADR 049). A row''s place, distance and signals are those in the zone.';
