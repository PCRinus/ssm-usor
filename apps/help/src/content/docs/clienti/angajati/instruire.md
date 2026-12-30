---
title: Instruirea unui lucrător
description: Termenul și intervalul de instruire, înregistrarea instruirilor în aplicație și de pe fișa pe hârtie, instruirea suplimentară, modificarea, ștergerea și semnăturile.
topics:
  - id: angajati.instruire
    heading: Instruirile lucrătorului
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
  - id: angajati.semnaturi-instruire
    heading: Semnăturile unei instruiri
sources:
  - docs/architecture/adr-006-job-positions.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - docs/architecture/adr-042-paper-history-as-written.md
  - packages/contracts/src/trainings.ts
  - packages/contracts/src/job-positions.ts
  - apps/api/src/modules/trainings/proposal.ts
  - apps/api/src/modules/trainings/status.ts
  - apps/app/src/features/trainings/employee-training-tab.tsx
  - apps/app/src/features/trainings/client-trainings-page.tsx
  - apps/app/src/features/trainings/training-filters.ts
  - apps/app/src/features/trainings/training-dialog.tsx
  - apps/app/src/features/trainings/training-format.ts
  - apps/app/src/features/trainings/delete-training-dialog.tsx
  - apps/app/src/features/signatures/use-record-signatures.ts
  - apps/app/src/features/signatures/record-signatures.tsx
  - apps/portal/src/features/training/training-items.ts
  - apps/portal/src/features/training/record-signatures.tsx
  - supabase/migrations/20261016210000_training_records.sql
  - supabase/migrations/20261017100000_training_interval_source.sql
  - supabase/migrations/20261112160000_paper_trainings_as_written.sql
  - supabase/migrations/20261118140000_training_list.sql
---

Taburile **Instruire SSM** și **Instruire SU** ale unui lucrător strâng starea și termenul instruirii, testele, fiecare instruire la care a participat și fișa individuală. Pentru fișe și atribuții SSM, vezi [Fișele de instruire și atribuțiile SSM](/clienti/angajati/fise-si-atributii/). Pentru teste, vezi [Testele unui lucrător](/clienti/angajati/teste/).

## Instruirile lucrătorului

Lista **Instruiri** arată fiecare instruire a lucrătorului în acel domeniu. O instruire cu mai mulți participanți poartă eticheta **Instruire de grup**, care duce la ea pe pagina **Instruiri ținute** a clientului.

Pe tabul lucrătorului, semnătura lui apare **De semnat**, **Semnată**, când a semnat în aplicație sau în portal, ori **Semnată de mână**.

Pe **Instruiri ținute**, starea privește toate rubricile instruirii. **Semnată** înseamnă că nu mai este nimic de semnat și că instruirea are semnături electronice. **Semnată de mână** înseamnă că instruirea este transcrisă de pe fișa pe hârtie sau că toate rubricile au fost marcate semnate pe hârtie. **N de semnat** arată câte rubrici nu sunt încă semnate: câte una pentru fiecare participant, plus o singură dată rubricile celor care semnează pentru instruire. Intră aici și rubricile fără semnatar, cele semnate de mână dar nemarcate și cele cu semnătura anulată.

Pentru căutare și filtre, vezi [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/).

## Termenul următoarei instruiri

Termenul este ultima zi până la care lucrătorul trebuie instruit din nou. Aplicația pornește de la ziua ultimei instruiri periodice. Dacă nu există una, folosește ziua instruirii la locul de muncă, iar în lipsa ei, data angajării. La această zi adaugă intervalul de instruire.

- Până la prima instruire la angajare, lucrătorul nu are termen.
- După instruirea introductiv-generală singură, termenul se calculează tot de la data angajării.
- O instruire periodică suplimentară nu mută termenul, pentru că se face în plus față de cea programată (HG 1425/2006, art. 98).
- Fără interval stabilit nu există termen, iar [starea instruirii](/clienti/angajati/#starea-instruirii) rămâne **La zi**.

### Intervalul de instruire

Intervalul vine din locuri diferite în cele două domenii:

- **SSM**: intervalul propriu al postului, dacă există, sau intervalul din [programul de instruire SSM](/clienti/instruire/#instruire-ssm) al clientului pentru categoria de personal a postului.
- **SU**: întotdeauna intervalul din [programul de instruire SU](/clienti/instruire/#instruire-su) al clientului, pentru categoria de personal a postului. Un post nu are interval propriu pentru SU.

În SSM, intervalul se stabilește prin programul de instruire-testare (HG 1425/2006, art. 96 alin. (2)). Intervalele maxime din lege le găsești la linkurile de mai sus.

Dacă intervalul apare **Nestabilit**, apasă **Stabilește intervalul** ca să îl completezi în pagina **Program de instruire și responsabili** a clientului.

## Înregistrarea unei instruiri

Apasă **Înregistrează o instruire** pe tabul lucrătorului ca să înregistrezi o instruire doar pentru el. Tipul propus urmează ordinea legii: introductiv-generală, la locul de muncă, apoi periodică. O instruire cu mai mulți participanți o înregistrezi o singură dată pe pagina **Instruiri ținute** a clientului, iar ea apare la fiecare participant.

Ziua instruirii nu poate fi în viitor. Fiecare instruire păstrează numele postului pe care îl avea lucrătorul în ziua ei, chiar dacă trece ulterior pe alt post.

Instruirea la locul de muncă cuprinde și blocul **Admis la lucru**, cu ziua, numele și funcția celui care a admis lucrătorul la lucru.

Instruirile SU înregistrate și testele SU promovate intră și în raportul de evaluare 7.2 (vezi [Instruirile și testele din raportul 7.2](/clienti/documente-su/#instruirile-și-testele-din-raportul-72)).

### Instruirea periodică suplimentară

Alege tipul **Periodică suplimentară** și motivul. Motivele și durata propusă depind de domeniu.

La **SSM**, motivele sunt cazurile prevăzute de lege (HG 1425/2006, art. 98), iar durata propusă este de o oră, minimul legal (HG 1425/2006, art. 80¹):

- absență de peste 30 de zile lucrătoare;
- modificarea prevederilor de securitate și sănătate în muncă sau a instrucțiunilor proprii;
- reluarea activității după un accident de muncă;
- executarea unor lucrări speciale;
- introducerea unui echipament de muncă sau modificarea celui existent;
- modificarea tehnologiilor existente sau a procedurilor de lucru;
- introducerea unei noi tehnologii sau proceduri de lucru.

La **SU**, legea cere să refaci instruirea la locul de muncă, de cel puțin 8 ore, în aceste cazuri (OMAI 712/2005, art. 17¹ și 18):

- absență de peste 30 de zile calendaristice;
- modificarea procesului tehnologic;
- introducerea unor noi tehnologii;
- reluarea activității după un incendiu, o explozie sau altă situație de urgență.

Tot la **SU** poți alege modificarea regulilor sau a instrucțiunilor proprii de apărare împotriva incendiilor. Legea nu cere o instruire separată pentru acest motiv, așa că durata o scrii tu.

Pe fișa SSM, instruirile suplimentare au tabel propriu. Pe fișa SU apar în tabelul instruirilor periodice.

## Instruirile de pe fișa pe hârtie

Pentru instruirile ținute anterior pe hârtie, bifează **Transcrisă de pe fișa pe hârtie** în fereastra de înregistrare. Ce lipsește pe fișa originală lași gol: o instruire transcrisă se salvează și fără durată, material sau instructor. O instruire ținută în aplicație le cere pe toate. În aplicație și în portal, lipsurile apar ca „necompletată pe fișă”, „necompletat pe fișă” sau „nume neînscris pe fișă”. Pe fișa individuală din aplicație, acele câmpuri rămân goale.

Pentru termene corecte ajung instruirile la angajare și ultima instruire periodică. Semnăturile rămân pe fișa pe hârtie, așa că aplicația nu cere semnături electronice. Nu cere nici [testul la angajare](/clienti/angajati/teste/#după-o-instruire-de-pe-fișa-pe-hârtie), consemnat și el pe hârtie.

Poți transcrie astfel și instruirile unui fost lucrător. Scanul fișei pe hârtie îl încarci pe tabul **Documente**. Dacă ai fișele mai multor lucrători, folosește [importul din fișe](/clienti/import/angajati/).

## Modificarea și ștergerea unei instruiri

**Modifică** și **Șterge** schimbă instruirea pentru toți participanții ei.

O instruire cu semnături electronice nu se poate modifica sau șterge. Ca să o modifici, anulează întâi semnăturile cu **Anulează semnăturile** și scrie un motiv. O instruire care are orice semnătură, chiar anulată sau marcată pe hârtie, nu se mai poate șterge, pentru că semnăturile rămân în evidență.

O instruire transcrisă de pe fișa pe hârtie nu are semnături electronice de anulat. La prima semnătură electronică pe fișa SSM sau SU, instruirile transcrise din acel domeniu se tipăresc definitiv pe fișă. De atunci nu se mai pot modifica sau șterge. Verifică-le înainte de prima semnătură electronică.

## Semnăturile unei instruiri

O instruire ținută în aplicație are rubricile **Instruit** și **Instructor**. Se adaugă **Verificator**, când instruirea are un verificator, și **Admite la lucru**, când ai completat blocul **Admis la lucru**. Fișa SU tipărește doar rubricile celui instruit și ale instructorului.

Deschide rândul instruirii ca să vezi starea fiecărei rubrici. Lucrătorul își semnează rubrica în portal, iar tu semnezi rubricile tale de pe pagina [Semnături](/semnaturi/). Pentru o rubrică semnată de mână, apasă **Marchează semnat pe hârtie**.

Lucrătorului i se cere semnătura doar dacă, atunci când ai salvat instruirea, acceptase [invitația în portal](/clienti/angajati/portal/#accesul-la-portal), accesul nu îi fusese revocat și nu își retrăsese acordul de semnare. Dacă primește acces mai târziu, apasă **Modifică** și salvează din nou instruirea (vezi întâi [ce se întâmplă cu semnăturile date](#modificarea-și-ștergerea-unei-instruiri)).

O instruire transcrisă de pe fișa pe hârtie nu cere semnături. În locul rubricilor apare „Semnat pe hârtie: instruit, instructor” și, când instruirea îi are, verificatorul și cel care a admis la lucru.
