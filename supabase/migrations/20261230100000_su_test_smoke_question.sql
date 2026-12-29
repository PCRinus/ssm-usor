-- TPSU 10 taught walking through a smoke-filled room with a wet handkerchief over the face, which
-- does not hold back toxic gases. The own instructions (IPSU) now say so too. Corrected in place,
-- as its fixed id allows (ADR 024); an attempt keeps the questions as they were shown.
update public.test_questions
set text = 'Scara pe care coborâți de obicei este plină de fum. Ce faceți?',
    options = '[{"text": "Ies pe altă cale, fără fum; dacă nu există, rămân într-o încăpere fără fum, cu ușa închisă, sun la 112 și fac semne la fereastră", "correct": true}, {"text": "Îmi pun o batistă umedă pe față și cobor prin fum", "correct": false}, {"text": "Cobor cu liftul, ca să ajung mai repede afară", "correct": false}]'::jsonb,
    explanation = 'Fumul conține gaze toxice, de care o batistă umedă nu vă protejează. Dacă fumul vă prinde pe drum, mergeți aplecat, cât mai aproape de pardoseală, unde aerul este mai curat. Liftul se poate opri între etaje sau se poate umple de fum, de aceea nu se folosește la incendiu.',
    citation = 'IPSU, art. 166 lit. b)'
where id = '00024003-0000-4000-8000-000000000010' and organization_id is null;
