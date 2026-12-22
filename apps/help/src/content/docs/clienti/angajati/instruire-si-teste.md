---
title: Instruirea și testele unui lucrător
description: Ce arată taburile Instruire SSM și Instruire SU ale unui lucrător și pagina Instruiri ținute a clientului, cum se calculează termenul, când îl așteaptă un test, cum se întocmește fișa individuală și cum se semnează fișa atribuțiilor SSM.
topics:
  - id: angajati.instruire
    heading: Taburile de instruire
  - id: angajati.termen-instruire
    heading: Termenul următoarei instruiri
  - id: angajati.interval-instruire
    heading: Intervalul de instruire
  - id: angajati.inregistrare-instruire
    heading: Înregistrarea unei instruiri
  - id: angajati.instruire-suplimentara
    heading: Instruirea periodică suplimentară
  - id: angajati.instruire-de-pe-hartie
    heading: Instruirile de pe fișa pe hârtie
  - id: angajati.modificare-instruire
    heading: Modificarea și ștergerea unei instruiri
  - id: angajati.testare
    heading: Testarea
  - id: angajati.test-la-angajare
    heading: Când îl așteaptă un test
  - id: angajati.test-in-portal
    heading: Testul în portal
  - id: angajati.rezultat-de-pe-hartie
    heading: Rezultatul de pe hârtie
  - id: angajati.examinator
    heading: Examinatorul
  - id: angajati.fisa-de-test
    heading: Fișa de test
  - id: angajati.fisa-individuala
    heading: Fișa individuală de instruire
  - id: angajati.fisa-date-lipsa
    heading: Ce lipsește pentru fișă
  - id: angajati.fisa-originale
    heading: Copia de citire și originalele
  - id: angajati.semnaturi-instruire
    heading: Semnăturile unei instruiri
  - id: angajati.atributii-ssm
    heading: Fișa de luare la cunoștință a atribuțiilor SSM
sources:
  - supabase/migrations/20261112160000_paper_trainings_as_written.sql
  - docs/architecture/adr-006-job-positions.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - docs/architecture/adr-024-knowledge-tests.md
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - docs/architecture/adr-042-paper-history-as-written.md
  - packages/contracts/src/trainings.ts
  - packages/contracts/src/tests.ts
  - packages/contracts/src/job-positions.ts
  - apps/api/src/modules/trainings/sheet.ts
  - apps/api/src/modules/documents/annual-report.ts
  - apps/app/src/features/trainings/employee-training-tab.tsx
  - apps/app/src/features/trainings/client-trainings-page.tsx
  - apps/app/src/features/trainings/training-filters.ts
  - apps/app/src/features/trainings/training-dialog.tsx
  - supabase/migrations/20261118140000_training_list.sql
  - apps/app/src/features/trainings/training-format.ts
  - apps/portal/src/features/training/training-records-list.tsx
  - apps/app/src/features/trainings/delete-training-dialog.tsx
  - apps/app/src/features/knowledge-tests/employee-tests-card.tsx
  - apps/app/src/features/knowledge-tests/test-result-dialog.tsx
  - apps/app/src/features/training-sheets/training-sheet-readiness.tsx
  - apps/app/src/features/training-sheets/training-sheet-download.tsx
  - apps/app/src/features/signatures/use-record-signatures.ts
  - apps/app/src/features/missing-data/missing-rows.ts
  - docs/architecture/adr-046-ssm-duties-for-job-descriptions.md
  - packages/contracts/src/duties-acknowledgements.ts
  - apps/app/src/features/duties-acknowledgements/duties-acknowledgement-card.tsx
  - apps/app/src/features/duties-acknowledgements/duties-format.ts
  - supabase/migrations/20261016210000_training_records.sql
  - supabase/migrations/20261017100000_training_interval_source.sql
  - supabase/migrations/20261020100000_knowledge_tests.sql
  - supabase/migrations/20261101100100_hiring_test_after_app_training.sql
---

Pe pagina unui lucrător, **Instruire SSM** și **Instruire SU** adună tot ce ține de instruirea lui în acel domeniu: starea și termenul, testele, fiecare instruire la care a participat și fișa individuală.

## Taburile de instruire

Cele două taburi arată la fel. Sus ai **Descarcă fișa SSM** (sau **SU**), **Previzualizează** și **Înregistrează o instruire**; cât timp angajatul nu are nicio instruire în acel domeniu, **Înregistrează o instruire** e în panoul **Instruiri**, gol încă. Pe telefon, butoanele stau unul sub altul, cu **Înregistrează o instruire** primul. Dedesubt:

- **Starea instruirii**: Neinstruit, La zi, Scadentă sau Depășită (vezi [Starea instruirii](/clienti/angajati/));
- **Următoarea instruire**: termenul, sau de ce nu există încă unul;
- **Intervalul de instruire**: la câte luni se repetă instruirea periodică și de unde vine intervalul;
- **Ultima instruire periodică**;
- **Fișa de luare la cunoștință a atribuțiilor SSM**, doar pe tabul **Instruire SSM** (vezi „Fișa de luare la cunoștință a atribuțiilor SSM”);
- **Testare**: starea testării, rezultatele și încercările din portal;
- **Instruiri**: tabelul instruirilor lucrătorului în acel domeniu.

Tabelul are o instruire pe rând, cea mai nouă sus: ziua, tipul instruirii, durata, cine a instruit și **Semnătura** lucrătorului: **De semnat**, **Semnată**, cu un lacăt, când a semnat-o în aplicație sau în portal, sau **Semnată de mână**. Sub tip scrie **Transcrisă de pe fișă** pentru o instruire de pe fișa pe hârtie, iar la o instruire cu mai mulți participanți, **Instruire de grup** cu numărul lor: linkul te duce la ea pe pagina **Instruiri ținute** a clientului, cu rândul ei deschis. Poți ordona după zi sau durată, apăsând pe titlul coloanei.

Săgeata de la începutul rândului, sau un clic pe rând, îl deschide: vezi materialul, cine a verificat, motivul unei instruiri suplimentare, admiterea la lucru, observațiile și rubricile de semnătură (vezi „Semnăturile unei instruiri”).

**Filtre** restrânge tabelul după **Perioada** (de la o zi până la alta, oricare dintre ele putând lipsi), **Mod de înregistrare** (ținute în aplicație sau transcrise de pe fișă), **Tipul instruirii** și **Semnătura**. Filtrele alese apar deasupra tabelului, fiecare cu un X care îl scoate, iar numărul arată câte instruiri rămân din câte are lucrătorul.

## Instruirile ținute ale clientului

Pagina **Instruiri ținute** a clientului are câte un rând pentru fiecare instruire ținută, cu toți participanții ei. **Toate**, **SSM** și **SU** aleg domeniul; **Înregistrează o instruire** propune domeniul ales, iar la **Toate**, SSM.

Fiecare rând arată ziua, tipul instruirii (cu domeniul sub el și, pentru o instruire de pe fișa pe hârtie, **Transcrisă de pe fișă**), durata, cine a instruit, câți participanți a avut și **Semnături**:

- **N de semnat**: câte rubrici nu sunt încă semnate, ale participanților și ale celor care semnează pentru instruire, fiecare rubrică a lor socotită o dată. Intră aici și rubrica fără semnatar, cea semnată de mână dar nemarcată încă și cea a cărei semnătură a fost anulată;
- **Semnată**, cu un lacăt: instruirea are semnături electronice și nu se mai poate modifica;
- **Semnată de mână**: instruirea e transcrisă de pe fișa pe hârtie, al cărei original e semnat, sau toate rubricile ei au fost marcate cu **Marchează semnat pe hârtie**.

Săgeata de la începutul rândului, sau un clic pe rând, îl deschide: materialul, cine semnează pentru instruire (cine a instruit, cine a verificat, cine a admis la lucru) și fiecare participant, cu semnătura lui. Numele unui participant te duce în tabul lui de instruire din acel domeniu.

Caseta de căutare găsește instruirile după numele unui participant. Nu caută după CNP: ce cauți rămâne în adresa paginii. **Filtre** restrânge lista după **Tipul instruirii**, **Semnături** (de semnat, semnate în aplicație, semnate de mână), **Perioada** și **Mod de înregistrare**. Poți ordona după zi, durată, cine a instruit sau numărul de participanți. Lista are 25 de instruiri pe pagină.

## Termenul următoarei instruiri

Termenul e ultima zi până la care lucrătorul trebuie instruit din nou. Aplicația îl calculează așa: ia ziua ultimei instruiri periodice; dacă nu există, ziua instruirii la locul de muncă; dacă nici ea nu e înregistrată, data angajării. La ea adaugă intervalul de instruire.

De exemplu: un lucrător instruit la locul de muncă pe 10 martie 2026, cu un interval de 6 luni, are termenul pe 10 septembrie 2026. După periodica din 4 septembrie 2026, termenul devine 4 martie 2027.

Câteva cazuri:

- Până la prima instruire la angajare, lucrătorul nu are termen: vezi „După instruirea la angajare”.
- După instruirea introductiv-generală singură, termenul se socotește tot de la data angajării.
- O instruire periodică suplimentară nu mută termenul, pentru că se face în plus față de cea programată (HG 1425/2006, art. 98).
- Fără interval stabilit, nu există termen: vezi „Intervalul de instruire nu este stabilit”, iar starea rămâne La zi.

### Intervalul de instruire

Intervalul vine din locuri diferite în cele două domenii:

- **SSM**: intervalul propriu al postului, dacă postul are unul; altfel, intervalul din programul de instruire al clientului pentru categoria de personal a postului. Sub interval scrie „din postul …” sau „din programul de instruire al clientului”, cu link spre locul unde îl schimbi.
- **SU**: întotdeauna intervalul din datele de instruire SU ale clientului, pentru categoria de personal a postului. Un post nu își poate avea propriul interval SU.

În SSM, intervalul se stabilește prin programul de instruire-testare și nu poate depăși 6 luni; pentru personalul tehnico-administrativ, cel mult 12 luni (HG 1425/2006, art. 96 alin. (2), (2¹) și (3)).

**Nestabilit** înseamnă că programul clientului nu are încă un interval pentru categoria lucrătorului. **Stabilește intervalul** te duce în programul de instruire al clientului.

## Înregistrarea unei instruiri

**Înregistrează o instruire** deschide formularul cu acest lucrător ca singur participant. Tipul propus urmează ordinea legii: întâi introductiv-generală, apoi la locul de muncă, apoi periodică. O instruire la care au participat mai mulți lucrători o înregistrezi o singură dată, din pagina **Instruiri ținute** a clientului, și apare la fiecare participant.

Ziua instruirii nu poate fi în viitor: o instruire se înregistrează după ce a avut loc. Fiecare instruire păstrează denumirea postului pe care îl avea lucrătorul în ziua ei, chiar dacă trece apoi pe alt post.

Instruirea la locul de muncă cuprinde și „admis la lucru”: ziua, numele și funcția celui care l-a admis pe lucrător la lucru. Pe fișă, blocul apare sub această instruire.

Instruirile SU înregistrate trec și în raportul de evaluare din setul SU (7.2). Când clientul are cel puțin o instruire SU înregistrată în perioada raportului, semestrul lui sau, pentru raportul pe semestrul II al unui client cu cel puțin 10 lucrători, întregul an, rândul „Instruirile efectuate și rezultatele testării” arată, pe fiecare tip de instruire, câte instruiri s-au ținut și câți lucrători au participat, cu lunile instruirilor periodice, apoi, din rezultatele consemnate, câți lucrători au promovat fiecare test SU în aceeași perioadă. Un test picat nu se consemnează, așa că raportul nu spune câți l-au dat. O instruire fără niciun participant nu se numără. Fără nicio instruire SU înregistrată în acea perioadă, rândul rămâne de completat, ca să nu arate mai puțin decât s-a făcut pe hârtie. După ce înregistrezi instruiri, generează din nou raportul ca să le cuprindă.

### Instruirea periodică suplimentară

Alegi tipul **Periodică suplimentară** și motivul, unul dintre cazurile din HG 1425/2006, art. 98:

- absență de peste 30 de zile lucrătoare;
- modificarea prevederilor de securitate și sănătate în muncă sau a instrucțiunilor proprii;
- reluarea activității după un accident de muncă;
- executarea unor lucrări speciale;
- introducerea unui echipament de muncă sau modificarea celui existent;
- modificarea tehnologiilor existente sau a procedurilor de lucru;
- introducerea unei noi tehnologii sau proceduri de lucru.

Pe fișa SSM, instruirile suplimentare au tabelul lor. Pe fișa SU apar în tabelul instruirilor periodice.

### Instruirile de pe fișa pe hârtie

Pentru un lucrător a cărui instruire s-a ținut până acum pe hârtie, înregistrează instruirile trecute bifând **Transcrisă de pe fișa pe hârtie** în formular: ziua, durata, materialul și cine a instruit, ca pe fișă. Ce nu e scris pe fișă lași necompletat: o instruire de pe hârtie se salvează și fără durată, material sau instructor, iar în aplicație și în portal vezi în locul lor „necompletată pe fișă”, „necompletat pe fișă” sau „nume neînscris pe fișă”. Pe fișa individuală din aplicație căsuța rămâne goală. O instruire ținută în aplicație are nevoie de toate. Semnăturile unei instruiri transcrise rămân pe fișa pe hârtie: pentru ea nu se cere nicio semnătură electronică, nici în aplicație, nici în portal, chiar dacă lucrătorul are cont. În tabel apare cu **Transcrisă de pe fișă** și **Semnată de mână**, iar deschisă, cu rândul „Semnat pe hârtie: …” (vezi „Semnăturile unei instruiri”).

Ca termenele să fie corecte, sunt de ajuns instruirile la angajare și ultima instruire periodică. Fotografia sau scanul fișei pe hârtie îl încarci pe tabul **Documente** al lucrătorului.

Când ai fișele mai multor lucrători, nu le transcrie de mână: importul din fișe le citește din fotografii, cu toate instruirile lor. Vezi [Importul lucrătorilor din fișe](/clienti/import/#importul-lucrătorilor-din-fișe).

Testul la angajare care a încheiat o instruire de pe hârtie s-a dat tot pe hârtie, așa că aplicația nu i-l mai cere lucrătorului. Dacă pe fișă testul e consemnat ca promovat, înregistrează-l cu **Înregistrează un rezultat de pe hârtie**: vezi „Când îl așteaptă un test”.

Poți înregistra astfel și instruirile unui fost lucrător.

### Modificarea și ștergerea unei instruiri

**Modifică** și **Șterge** sunt în meniul cu trei puncte de la capătul rândului și schimbă instruirea pentru toți participanții ei. Dacă a avut mai mulți, dialogul îți spune câți.

O instruire semnată electronic nu se mai poate modifica și nici șterge: în meniu vezi de ce. Ca s-o corectezi, anulează întâi semnăturile, cu un motiv. O instruire care are orice semnătură, chiar anulată sau pe hârtie, nu se mai poate șterge, pentru că semnăturile rămân în evidență.

O instruire de pe fișa pe hârtie nu are semnături electronice de anulat. La prima semnătură electronică pe fișa SSM sau SU a unui lucrător, fișa lui tipărește ca text instruirile de pe hârtie ale domeniului, iar o fișă semnată nu se mai schimbă. De atunci, acele instruiri nu se mai pot nici modifica, nici șterge. Verifică deci instruirile transcrise de pe hârtie înainte ca lucrătorul să semneze electronic prima instruire ținută în aplicație.

## Testarea

Panoul **Testare** arată starea testării, ce urmează, rezultatele și încercările din portal. Stările sunt explicate în [Starea testării](/clienti/angajati/). Întrebările testelor, aceleași pentru toți clienții, le alegi și le scrii pe pagina [Teste](/teste/).

### Când îl așteaptă un test

Un test nu se trimite. Îl așteaptă pe lucrător de la sine, din momentul în care e îndeplinită condiția:

- **Testul la angajare SSM** (TASSM), după ce înregistrezi instruirea introductiv-generală ținută în aplicație, pe care o încheie (HG 1425/2006, art. 89 alin. (1)).
- **Testul la angajare SU** (TASU), după ce înregistrezi instruirea la locul de muncă ținută în aplicație. OMAI 712/2005 cere câte o verificare pe bază de teste: la sfârșitul instructajului introductiv-general (art. 14) și înainte de admiterea definitivă la lucru, după instructajul la locul de muncă (art. 20). Aplicația le acoperă deocamdată cu un singur test, după instruirea la locul de muncă.
- **Testul anual SU** (TPSU). OMAI 712/2005 cere o verificare anuală pe bază de test, consemnată în fișa individuală (art. 30); aplicația o cere la 12 luni de la ultimul test SU promovat, până lucrătorul îl promovează.

În SSM nu există test periodic.

O instruire la angajare preluată de pe fișa pe hârtie s-a încheiat cu testul consemnat pe fișă (HG 1425/2006, art. 89 alin. (2)), așa că testul la angajare nu îl mai așteaptă pe lucrător. Dacă cea mai recentă instruire la angajare a domeniului e de pe hârtie și nu e înregistrat niciun test promovat, starea testării e **Neverificat pe fișă**: „Testul la angajare nu a putut fi verificat pe fișă: semnătura nu se vede clar sau lipsește.” Testul nu apare în portal, nu se numără pe **Dashboard** și nu apare niciun avertisment. Dacă originalul arată testul promovat, înregistrează-l ca rezultat de pe hârtie. Importul din fișe face asta singur acolo unde semnătura verificatorului se vede pe fotografie. Dacă după aceea ții în aplicație o nouă instruire la angajare, testul îl așteaptă din nou ca de obicei.

Testul anual SU nu depinde de unde vine instruirea: e cerut la 12 luni de la ultimul test promovat.

Cât timp testul la angajare nu e promovat, vezi un avertisment pe tab. Aplicația doar semnalează lipsa: nu blochează nimic. Admiterea la lucru rămâne decizia angajatorului.

### Testul în portal

Un lucrător cu acces la portal găsește testul acolo. Primește 10 întrebări alese la întâmplare din banca de întrebări a organizației și promovează cu 7 răspunsuri complet corecte din 10. Poate relua testul imediat, de câte ori e nevoie; întrebările se trag și se amestecă din nou la fiecare încercare.

La **Încercări în portal** vezi fiecare încercare cu scorul ei și dacă a fost promovată. **În curs** înseamnă o încercare începută și neterminată; lucrătorul o poate continua de unde a rămas.

### Rezultatul de pe hârtie

Pentru un lucrător fără portal, tipărește testul din documentele clientului (5.1 în setul SSM; 4.1 și 4.2 în setul SU). După ce l-a completat și l-a promovat, alege **Înregistrează un rezultat de pe hârtie** și completează testul, ziua în care l-a susținut, examinatorul și funcția lui. Pentru un test consemnat pe o fișă veche care nu scrie examinatorul, lasă goale numele și funcția examinatorului: rezultatul se înregistrează fără examinator și apare cu „nume neînscris pe fișă”. Dacă scrii unul dintre ele, îl completezi și pe celălalt.

Butonul apare cât timp testul la angajare e de susținut sau neverificat pe fișă și, în SU, pentru testul anual: oricând după primul test promovat, iar la un lucrător neverificat pe fișă și fără el, pentru testele anuale consemnate pe fișa pe hârtie. Ziua nu poate fi în viitor. Un test nepromovat nu se înregistrează: contează susținerea următoare.

### Examinatorul

Examinatorul apare pe fișa individuală, în rândul rezultatului. Aplicația îl propune:

- în SSM, pe cel care a ținut instruirea introductiv-generală a lucrătorului; la un rezultat de pe hârtie, pe specialistul SSM al organizației;
- în SU, pe cadrul tehnic PSI al organizației sau, dacă nu e numit, pe cel care a ținut instruirea introductiv-generală.

Dacă nu are pe cine propune, scrie „nenumit încă” și ai **Numește examinatorul**. Îl poți schimba cu **Modifică examinatorul** până când examinatorul semnează fișa de test.

### Fișa de test

Un test promovat în portal are fișa lui de test: un PDF cu întrebările, răspunsurile alese, scorul și calificativul, pe care îl semnează lucrătorul și examinatorul. Îl găsești sub rezultat. Un rezultat de pe hârtie nu are fișă de test, pentru că testul s-a semnat pe exemplarul tipărit.

Pe fișa individuală SSM, rezultatele apar în blocul „Rezultatele testărilor”. Pe fișa SU, fiecare test promovat apare ca rând în tabelul instruirilor periodice, de exemplu „Verificare anuală pe bază de test (TPSU): admis”.

## Fișa individuală de instruire

Fiecare lucrător are două fișe: fișa de instruire individuală SSM, după modelul din anexa nr. 11 la normele metodologice aprobate prin HG 1425/2006, și fișa individuală de instructaj în domeniul situațiilor de urgență, după modelul din anexa la dispozițiile generale aprobate prin OMAI 712/2005 (art. 46).

O fișă nu e un document din setul clientului. Se întocmește în momentul în care o descarci sau o previzualizezi, din datele lucrătorului și din instruirile lui de atunci, ca PDF. Nu are versiuni și nu se editează. Tipărește:

- datele de identificare ale lucrătorului;
- instruirile la angajare, fiecare cu ziua, durata, cine a instruit și materialul;
- blocul „admis la lucru”;
- un rând pentru fiecare instruire periodică și, pe fișa SSM, fiecare instruire suplimentară;
- rânduri goale până la capătul paginii, în care intră instruirile următoare.

O instruire preluată de pe fișa pe hârtie apare pe fișă cu mențiunea „transcris; semnat pe hârtie” în locul semnăturilor, iar numele celor care au instruit și au verificat rămân dedesubt. Cât timp fișa are măcar un astfel de rând, sub titlu scrie: „Rândurile cu mențiunea „transcris” sunt copiate de pe fișa pe hârtie. Originalul, cu semnăturile, se păstrează la angajator.” Fișa din aplicație nu înlocuiește fișa pe hârtie: clientul o păstrează în continuare.

### Ce lipsește pentru fișă

O fișă se întocmește chiar dacă multe câmpuri sunt goale; ele se tipăresc goale. Doar două lipsuri o opresc:

- **Traseul de deplasare**, pentru fișa SSM;
- **Punctul de lucru**, pentru ambele fișe, când clientul are mai multe puncte de lucru active.

Atunci vezi pe tab „Fișa SSM nu se poate întocmi încă” și **Vezi ce lipsește**. Fiecare rând din listă te duce la câmpul de completat, iar după salvare te poți întoarce la fișă. Câmpurile sunt explicate în [Datele pentru fișa de instruire](/clienti/angajati/adaugare-si-editare/).

### Copia de citire și originalele

După prima semnătură electronică, fișa se păstrează semnată, rând cu rând. Când se umple, continuă pe o fișă nouă.

- **Descarcă fișa SSM (copie de citire)**, și la fel pentru SU, îți dă toate fișele lucrătorului într-un singur PDF, bun de citit și de tipărit. Copia nu are semnături valabile.
- **Originalele** îți dă fiecare fișă semnată, cu semnăturile ei verificabile: „Fișa 1”, apoi „Fișa 2 (continuare)” și așa mai departe. Pe acestea le arăți la un control.

## Semnăturile unei instruiri

Fiecare instruire înregistrată în aplicație are rubrici de semnătură: **Instruit**, **Instructor** și, unde fișa le are, **Verificator** și **Admite la lucru**. Fișa SU are doar rubricile celui instruit și ale celui care a instruit.

Rubricile le vezi deschizând rândul instruirii în tabul lucrătorului. Lucrătorul își semnează rubrica din portal, cu un cod primit pe email sau prin SMS. Rubricile tale, de instructor, verificator sau examinator, le semnezi de pe pagina **Semnături**, mai multe deodată cu un singur cod (vezi [Semnături](/semnaturi/)). O rubrică semnată de mână o marchezi cu **Marchează semnat pe hârtie**.

O instruire de pe fișa pe hârtie nu are rubrici de semnat și nu cere nicio semnătură, nici în aplicație, nici în portal: semnăturile ei sunt pe fișa pe hârtie. În locul rubricilor scrie „Semnat pe hârtie: instruit, instructor”, la care se adaugă verificatorul și cel care admite la lucru când instruirea îi are. Pe fișa individuală, rândul ei apare cu mențiunea „transcris; semnat pe hârtie”. O fișă semnată întocmită înainte ca fișele să scrie „transcris” rămâne cum era: rândurile adăugate pe ea mai târziu primesc tot mențiunea „semnat pe hârtie”.

## Fișa de luare la cunoștință a atribuțiilor SSM

Legea nr. 319/2006, art. 13 lit. d), cere angajatorului să stabilească pentru fiecare lucrător, prin fișa postului, atribuțiile și răspunderile lui în domeniul securității și sănătății în muncă. Documentul 13 din Documentație SSM le scrie, câte o anexă pentru fiecare post, iar H.G. nr. 1425/2006, art. 15 alin. (1) pct. 4, face din propunerea lor o activitate a serviciului de prevenire și protecție. Fișa de luare la cunoștință e exemplarul lucrătorului: anexa postului lui, cu atribuțiile rolurilor pe care le are (conducătorul locului de muncă, prim ajutor, pericol grav și iminent, reprezentantul lucrătorilor), sub care semnează că le-a primit, le-a citit și le-a înțeles.

Cardul fișei e pe tabul **Instruire SSM**, sub starea instruirii:

- **Stare**: **De semnat**, **Semnată pe hârtie**, cu ziua semnării, sau **De semnat din nou**, cu motivul;
- **Fișa**: anexa din documentul 13 și ziua în care a fost emis, cu postul și rolurile lucrătorului;
- **Scan**: scanul fișei semnate, dacă l-ai atașat;
- **Semnată anterior**: fișa semnată înainte, când trebuie semnată din nou;
- **Ce urmează**: pasul următor.

Fișa se întocmește din ultimul document 13 emis; o ciornă nu contează. Nu se păstrează în aplicație: o primești ca PDF în momentul în care o descarci.

Când se schimbă textul atribuțiilor SSM din documentul 13 după ce l-ai emis, fișa nu se mai descarcă până nu generezi și emiți din nou documentul 13: altfel ar spune altceva decât documentul emis.

### Fișa semnată pe hârtie

Deocamdată fișa se semnează de mână, chiar și de un lucrător care semnează electronic instruirile, pentru că actul adițional privind semnarea electronică acoperă doar fișele de instruire. Alege **Descarcă fișa pentru semnare pe hârtie** și dă-o lucrătorului s-o semneze. Apoi alege **Înregistrează fișa semnată pe hârtie…** și completează:

- **Data semnării**, care nu poate fi în viitor și nici înaintea zilei în care a fost emis documentul 13;
- **Scanul fișei**, opțional: îl încarci sau îl alegi dintre fișierele lucrătorului. Un scan nou se salvează în tabul **Documente** al lucrătorului. Fișierul altui lucrător sau o pagină păstrată dintr-un import nu se poate folosi.

Dacă între timp documentul 13 a fost emis din nou sau lucrătorul a trecut pe alt post, înregistrarea nu se face: descarcă fișa nouă și dă-o la semnat. O fișă înregistrată din greșeală, chiar și una care trebuie semnată din nou, o ștergi cu **Șterge înregistrarea…**; scanul ei rămâne în **Documente**.

Starea fișei o vezi și în lista lucrătorilor, sub post, iar filtrul **Atribuții SSM** îi găsește pe cei care au de semnat. **Noi, nesemnate** înseamnă că fișa este de semnat din nou. **Postul lipsește din doc. 13** înseamnă că postul nu are anexă în document (vezi [Când nu există fișă](#când-nu-există-fișă)). Cât timp clientul nu are documentul 13 emis, filtrul nu găsește pe nimeni.

### De semnat din nou

Fișa semnată rămâne valabilă cât timp anexa postului și rolurile lucrătorului sunt cele de la semnare. Devine **De semnat din nou**:

- de îndată, când lucrătorul trece pe un post cu alte atribuții;
- când un document 13 emis mai târziu schimbă anexa postului;
- când lucrătorul primește ori pierde un rol, dar abia după ce documentul 13 este generat și emis din nou, pentru că rolurile se iau din documentul 13 emis.

Un document 13 generat și emis din nou fără să schimbe anexa postului nu schimbă nimic: se compară doar atribuțiile, nu numele și datele din ele. Fișa semnată înainte rămâne la dosar și o vezi la **Semnată anterior**, cu scanul ei.

### Când nu există fișă

- **Documentul 13 nu este emis încă**: generează-l și emite-l din Documentație SSM; până atunci, cardul spune doar atât.
- **Postul lucrătorului e arhivat**: postul nu mai are anexă în documentul 13. **Schimbă postul** mută lucrătorul pe un post curent.
- **Postul e mai nou decât documentul 13**: postul a fost creat după ultima emitere, deci nu are anexă. Generează și emite din nou documentul 13.

La un client arhivat și la un fost lucrător, cardul arată starea fișei, dar fișa nu se mai descarcă pentru semnare și nu se mai înregistrează.
