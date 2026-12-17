create or replace function audit.kept_values(p_columns text[], p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_object_agg(c, jsonb_build_array(p_old -> c, p_new -> c))
  from unnest(p_columns) as c
  where (p_old -> c) is distinct from (p_new -> c)
    -- An unsigned refill can publish identical bytes. Recovery needs proof for each path.
    or (c = 'digest' and 'storage_path' = any(p_columns)
        and (p_old -> 'storage_path') is distinct from (p_new -> 'storage_path'));
$$;
