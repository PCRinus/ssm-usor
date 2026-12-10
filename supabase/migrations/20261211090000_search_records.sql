create function public.search_records(
  p_client_terms text[],
  p_employee_terms text[]
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with
  client_terms as (
    select distinct
      t.term,
      replace(replace(replace(t.term, '\', '\\'), '%', '\%'), '_', '\_') as pattern,
      (char_length(t.term) >= 3 and t.term ~ '^[[:alpha:]]+$') as fuzzy
    from unnest(coalesce(p_client_terms, '{}'::text[])) as u(raw)
    cross join lateral (
      select lower(public.unaccent_immutable(btrim(u.raw))) as term
    ) as t
    where t.term <> ''
  ),
  employee_terms as (
    select distinct
      t.term,
      replace(replace(replace(t.term, '\', '\\'), '%', '\%'), '_', '\_') as pattern,
      (char_length(t.term) >= 3 and t.term ~ '^[[:alpha:]]+$') as fuzzy
    from unnest(coalesce(p_employee_terms, '{}'::text[])) as u(raw)
    cross join lateral (
      select lower(public.unaccent_immutable(btrim(u.raw))) as term
    ) as t
    where t.term <> ''
  ),
  filtered_companies as (
    select
      c.id,
      c.stage,
      c.legal_name,
      c.cui,
      c.vat_payer,
      c.locality,
      c.archived_at,
      lower(public.unaccent_immutable(c.legal_name || ' ' || c.cui || ' ' || coalesce(c.locality, ''))) as search_text
    from public.clients c
    where exists (select 1 from client_terms)
      and not exists (
        select 1
        from client_terms ct
        where not (
          lower(public.unaccent_immutable(c.legal_name || ' ' || c.cui || ' ' || coalesce(c.locality, ''))) like '%' || ct.pattern || '%'
          or (
            ct.fuzzy
            and ct.term operator(extensions.<%) lower(public.unaccent_immutable(c.legal_name || ' ' || c.cui || ' ' || coalesce(c.locality, '')))
          )
        )
      )
  ),
  scored_companies as (
    select
      f.id,
      f.stage,
      f.legal_name,
      f.cui,
      f.vat_payer,
      f.locality,
      f.archived_at,
      char_length(f.search_text) as text_len,
      (
        select sum(
          case
            when strpos(f.search_text, ct.term) = 1 then 4.0::double precision
            when strpos(w.words, ' ' || ct.term) > 0 then 3.0::double precision
            when strpos(f.search_text, ct.term) > 0 then 2.0::double precision
            else extensions.word_similarity(ct.term, f.search_text)::double precision
          end
        )
        from client_terms ct
      ) as score
    from filtered_companies f
    cross join lateral (
      select ' ' || regexp_replace(f.search_text, '[^[:alnum:]]+', ' ', 'g') as words
    ) as w
  ),
  top_clients as (
    select *
    from scored_companies
    where stage = 'client'::public.client_stage
    order by score desc, text_len asc, legal_name asc, id asc
    limit 6
  ),
  top_offers as (
    select *
    from scored_companies
    where stage = 'lead'::public.client_stage
    order by score desc, text_len asc, legal_name asc, id asc
    limit 6
  ),
  filtered_employees as (
    select
      e.id,
      e.client_id,
      c.legal_name as client_legal_name,
      e.last_name,
      e.first_name,
      e.job_title,
      e.employee_number,
      (e.status = 'terminated'::public.employee_status) as former,
      (c.archived_at is not null) as client_archived,
      lower(public.unaccent_immutable(e.last_name || ' ' || e.first_name)) as search_name
    from public.employees e
    -- Inner join so the clients policy hides workers of a lead from non-owners.
    join public.clients c on c.id = e.client_id
    where exists (select 1 from employee_terms)
      and e.archived_at is null
      and not exists (
        select 1
        from employee_terms et
        where not (
          lower(public.unaccent_immutable(e.last_name || ' ' || e.first_name)) like '%' || et.pattern || '%'
          or (
            et.fuzzy
            and et.term operator(extensions.<%) lower(public.unaccent_immutable(e.last_name || ' ' || e.first_name))
          )
          or coalesce(e.employee_number ilike '%' || et.pattern || '%', false)
        )
      )
  ),
  scored_employees as (
    select
      f.id,
      f.client_id,
      f.client_legal_name,
      f.last_name,
      f.first_name,
      f.job_title,
      f.employee_number,
      f.former,
      f.client_archived,
      char_length(f.search_name) as text_len,
      (
        select sum(
          greatest(
            case
              when strpos(f.search_name, et.term) = 1 then 4.0::double precision
              when strpos(w.name_words, ' ' || et.term) > 0 then 3.0::double precision
              when strpos(f.search_name, et.term) > 0 then 2.0::double precision
              when et.fuzzy and et.term operator(extensions.<%) f.search_name
                then extensions.word_similarity(et.term, f.search_name)::double precision
              else 0.0::double precision
            end,
            case
              when w.num_text = '' then 0.0::double precision
              when strpos(w.num_text, et.term) = 1 then 4.0::double precision
              when strpos(w.num_words, ' ' || et.term) > 0 then 3.0::double precision
              when strpos(w.num_text, et.term) > 0 then 2.0::double precision
              else 0.0::double precision
            end
          )
        )
        from employee_terms et
      ) as score
    from filtered_employees f
    cross join lateral (
      select
        ' ' || regexp_replace(f.search_name, '[^[:alnum:]]+', ' ', 'g') as name_words,
        lower(coalesce(f.employee_number, '')) as num_text,
        ' ' || regexp_replace(lower(coalesce(f.employee_number, '')), '[^[:alnum:]]+', ' ', 'g') as num_words
    ) as w
  ),
  top_employees as (
    select *
    from scored_employees
    order by score desc, text_len asc, last_name asc, first_name asc, id asc
    limit 6
  )
  select jsonb_build_object(
    'clients', jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'legal_name', r.legal_name,
            'cui', r.cui,
            'vat_payer', r.vat_payer,
            'locality', r.locality,
            'current_employee_count', (
              select count(*)::integer
              from public.employees e
              where e.client_id = r.id
                and e.status = 'active'::public.employee_status
                and e.archived_at is null
            ),
            'archived', (r.archived_at is not null)
          )
          order by r.score desc, r.text_len asc, r.legal_name asc, r.id asc
        )
        from (
          select *
          from top_clients
          order by score desc, text_len asc, legal_name asc, id asc
          limit 5
        ) as r
      ), '[]'::jsonb),
      'more', ((select count(*) from top_clients) > 5)
    ),
    'offers', jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'legal_name', r.legal_name,
            'cui', r.cui,
            'vat_payer', r.vat_payer,
            'locality', r.locality,
            'archived', (r.archived_at is not null)
          )
          order by r.score desc, r.text_len asc, r.legal_name asc, r.id asc
        )
        from (
          select *
          from top_offers
          order by score desc, text_len asc, legal_name asc, id asc
          limit 5
        ) as r
      ), '[]'::jsonb),
      'more', ((select count(*) from top_offers) > 5)
    ),
    'employees', jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'client_id', r.client_id,
            'client_legal_name', r.client_legal_name,
            'last_name', r.last_name,
            'first_name', r.first_name,
            'job_title', r.job_title,
            'employee_number', r.employee_number,
            'former', r.former,
            'client_archived', r.client_archived
          )
          order by r.score desc, r.text_len asc, r.last_name asc, r.first_name asc, r.id asc
        )
        from (
          select *
          from top_employees
          order by score desc, text_len asc, last_name asc, first_name asc, id asc
          limit 5
        ) as r
      ), '[]'::jsonb),
      'more', ((select count(*) from top_employees) > 5)
    )
  );
$$;

comment on function public.search_records(text[], text[]) is
  'ADR 052: searches the caller''s clients, offers and workers with prefix, word-start, substring and near-spelling ranking.';

revoke all on function public.search_records(text[], text[]) from public, anon;
grant execute on function public.search_records(text[], text[]) to authenticated;
