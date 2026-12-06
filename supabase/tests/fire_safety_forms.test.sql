begin;
select plan(2);

select results_eq(
  $$ select type_key, document_group::text, applies_when from public.built_in_document_types()
     where type_key in ('fire_training_schedule', 'fire_drills', 'fire_control_report', 'fire_outside_staff_training')
     order by type_key $$,
  $$ values
    ('fire_control_report', 'fire_safety_set', 'always'),
    ('fire_drills', 'fire_safety_set', 'always'),
    ('fire_outside_staff_training', 'fire_safety_set', 'always'),
    ('fire_training_schedule', 'fire_safety_set', 'always') $$,
  'every client gets the training schedule, the drills, the own control report and the outside staff record'
);

select results_eq(
  $$ select array_agg(type_key order by ordinality) from public.built_in_document_types() with ordinality
     where type_key in ('fire_training_themes', 'fire_training_schedule', 'fire_cover_tests',
       'fire_extinguisher_register', 'fire_drills', 'fire_control_report',
       'fire_outside_staff_training', 'fire_site_sheet') $$,
  $$ values (array['fire_training_themes', 'fire_training_schedule', 'fire_cover_tests',
       'fire_extinguisher_register', 'fire_drills', 'fire_control_report',
       'fire_outside_staff_training', 'fire_site_sheet']) $$,
  'the four come in the binder''s order, 3.2 after the themes and 6.5 to 6.7 after the extinguisher register'
);

select * from finish();
rollback;
