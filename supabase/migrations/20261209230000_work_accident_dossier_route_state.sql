-- The dossier's pieces, section b and its signature footer follow the route, so a route change makes a draft stale.
create or replace function public.work_accident_dossier_source_state(p_case_id uuid)
returns text language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    a.occurred_at,
    coalesce(a.route_override, a.suggested_route),
    a.minor_dossier_requested,
    (select jsonb_agg(jsonb_build_array(r.id, d.title, r.docx_path, r.pdf_path, s.sha256) order by r.id)
     from public.client_documents d
     join public.document_revisions r on r.document_id = d.id and r.status = 'issued'
     left join public.document_signed_copies s on s.revision_id = r.id and s.confirmed_at is not null
     where d.work_accident_case_id = a.id and d.type_key in (
       'accident_investigation_report', 'accident_scene_note', 'accident_communication',
       'accident_commission_appointment', 'accident_scene_changes', 'work_accident_fiam', 'work_accident_fiam_annex'
     )),
    (select jsonb_agg(jsonb_build_array(s.id, s.victim_id, s.role, s.filed_at,
       s.signed_pdf_path, s.paper_original_path, s.typed_copy_path, s.signature_evidence_path,
       e.first_name, e.last_name) order by s.id)
     from public.work_accident_statements s
     left join public.employees e on e.id = s.employee_id
     where s.case_id = a.id and s.state = 'in_dossier' and s.role <> 'medical_declaration'),
    (select jsonb_agg(jsonb_build_array(f.id, f.replaces_id, f.dossier_section, f.sha256) order by f.id)
     from public.work_accident_evidence_files f
     where f.case_id = a.id and f.ready_at is not null and f.deleting_at is null),
    (select jsonb_agg(to_jsonb(t) || jsonb_build_object('first_name', e.first_name, 'last_name', e.last_name)
       order by t.employee_id, t.sequence)
     from public.work_accident_training_sheet_copies(a.id) t
     left join public.employees e on e.id = t.employee_id),
    (select jsonb_agg(jsonb_build_array(m.id, m.name, m.user_id, m.sort_order) order by m.id)
     from public.work_accident_commission_members m where m.case_id = a.id)
  )::text, 'UTF8')), 'hex')
  from public.work_accident_cases a
  where a.id = p_case_id and a.organization_id = (select public.current_organization_id());
$$;
revoke all on function public.work_accident_dossier_source_state(uuid) from public, anon;
grant execute on function public.work_accident_dossier_source_state(uuid) to authenticated;
