begin;
select plan(6);

select is(
  (select citation from public.test_questions where id = '00024002-0000-4000-8000-000000000011'),
  'O.M.A.I. 163/2007, art. 149 alin. (1)',
  'TASU 11 rests on the own control every client keeps, not on the rules for shops'
);

select is(
  (select array_agg(o.option ->> 'text' order by o.position)
   from public.test_questions q,
     jsonb_array_elements(q.options) with ordinality as o (option, position)
   where q.id = '00024002-0000-4000-8000-000000000011' and (o.option ->> 'correct')::boolean),
  array[
    'Persoanele cu atribuții de apărare împotriva incendiilor din unitate (cadrul tehnic sau persoana desemnată), pe baza unui grafic',
    'Șefii locurilor de muncă, zilnic sau pe schimb, după caz'
  ],
  'TASU 11 has the two answers art. 149 alin. (1) names as correct'
);

select is(
  (select text from public.test_questions where id = '00024003-0000-4000-8000-000000000006'),
  'Instructajul periodic în domeniul situațiilor de urgență se execută pe baza:',
  'TPSU 6 asks about the periodic training alone, as OMAI 712/2005 art. 22 does'
);

select ok(
  (select text like 'Blocarea cu materiale %' from public.test_questions
   where id = '00024003-0000-4000-8000-000000000005'),
  'TPSU 5 speaks of materials, not of goods and packaging'
);

select ok(
  (select explanation like 'Este interzisă blocarea căilor de acces, de evacuare și de intervenție cu materiale %'
     and explanation not like '%scurt timp%' and explanation not like '%hidranți%'
   from public.test_questions where id = '00024003-0000-4000-8000-000000000005'),
  'TPSU 5 explains no more than OMAI 163/2007 art. 110 alin. (1) says'
);

select ok(
  (select options -> 0 ->> 'text' like 'Ies pe altă cale, fără fum%'
     and (options -> 0 ->> 'correct')::boolean
     and not exists (
       select 1 from jsonb_array_elements(options) as o (option)
       where o.option ->> 'text' like '%batistă%' and (o.option ->> 'correct')::boolean)
   from public.test_questions where id = '00024003-0000-4000-8000-000000000010'),
  'TPSU 10 sends no one through smoke with a wet handkerchief'
);

select * from finish();
rollback;
