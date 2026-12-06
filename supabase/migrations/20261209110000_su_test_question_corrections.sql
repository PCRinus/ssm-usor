-- Three built-in SU questions corrected in place, as their fixed ids allow (ADR 024). An attempt
-- keeps the questions as they were shown, so a test already taken is not changed.

-- TASU 11 rested on OMAI 187/2010 art. 128 alin. (2), which applies to shops alone. OMAI
-- 163/2007 art. 149 alin. (1) applies to every client: „Controlul propriu al respectării
-- normelor, dispozițiilor și măsurilor de apărare împotriva incendiilor se efectuează de:
-- a) structurile cu atribuții de apărare împotriva incendiilor, constituite în cadrul operatorului
-- economic/instituției/localității pe baza unui grafic anual, trimestrial, lunar, zilnic; […]
-- c) șefii locurilor de muncă respective, zilnic sau pe schimb, după caz."
update public.test_questions
set text = 'Controlul propriu al respectării normelor de apărare împotriva incendiilor la locul de muncă se efectuează de:',
    options = '[{"text": "Persoanele cu atribuții de apărare împotriva incendiilor din unitate (cadrul tehnic sau persoana desemnată), pe baza unui grafic", "correct": true}, {"text": "Șefii locurilor de muncă, zilnic sau pe schimb, după caz", "correct": true}, {"text": "Numai inspectorii de la inspectoratul pentru situații de urgență", "correct": false}]'::jsonb,
    explanation = 'Controlul propriu îl fac cei care au atribuții de apărare împotriva incendiilor în unitate, după un grafic, și șefii locurilor de muncă, zilnic sau pe schimb. Nu se așteaptă controlul inspectorilor: regulile se verifică în fiecare zi, la locul de muncă.',
    citation = 'O.M.A.I. 163/2007, art. 149 alin. (1)'
where id = '00024002-0000-4000-8000-000000000011' and organization_id is null;

-- TPSU 6 asked about all three trainings, where OMAI 712/2005 art. 22 speaks of the periodic one
-- alone: „Instructajul periodic se execută pe baza tematicii anuale și a graficului de instruire,
-- aprobate de conducătorii instituțiilor, manageri sau patroni." Its wrong answer „Deciziei
-- angajatorului" was arguably right too, since the training decision names the trainers.
update public.test_questions
set text = 'Instructajul periodic în domeniul situațiilor de urgență se execută pe baza:',
    options = '[{"text": "Tematicii anuale și a graficului de instruire, aprobate de conducătorul unității", "correct": true}, {"text": "Instrucțiunilor proprii", "correct": false}, {"text": "Numai a instrucțiunilor afișate la locul de muncă", "correct": false}]'::jsonb,
    explanation = 'Instructajul periodic urmează tematica anuală și graficul de instruire, pe care le aprobă conducătorul unității. Tematica spune ce se predă fiecărei categorii de personal, iar graficul spune când.',
    citation = 'O.M.A.I. 712/2005, art. 22'
where id = '00024003-0000-4000-8000-000000000006' and organization_id is null;

-- TPSU 5 spoke of goods and packaging, a shop's words, and its explanation said more than the
-- article it cites. OMAI 163/2007 art. 110 alin. (1): „Este interzisă blocarea căilor de acces, de
-- evacuare și de intervenție cu materiale care reduc lățimea sau înălțimea liberă de circulație
-- stabilită ori care prezintă pericol de incendiu sau explozie, precum și efectuarea unor
-- modificări la acestea, prin care se înrăutățește situația inițială."
update public.test_questions
set text = 'Blocarea cu materiale a căilor de evacuare, salvare și intervenție în caz de incendiu, a hidranților, precum și a celorlalte mijloace de primă intervenție:',
    explanation = 'Este interzisă blocarea căilor de acces, de evacuare și de intervenție cu materiale care le reduc lățimea sau înălțimea liberă ori care prezintă pericol de incendiu sau explozie. Nici nu se fac la ele modificări care înrăutățesc situația inițială.'
where id = '00024003-0000-4000-8000-000000000005' and organization_id is null;
