---
title: Importul lucrătorilor din fișe
description: Ce fotografiezi de pe fișele individuale de instruire, limitele importului, verificarea persoanelor și a rândurilor și ce rămâne de făcut după confirmare.
sidebar:
  order: 4
topics:
  - id: import.angajati
    heading: De unde pornești și ce fotografiezi
  - id: import.fise-gasite
    heading: Fișele găsite în documentație
  - id: import.ce-fotografiezi
    heading: Ce fotografiezi
  - id: import.limite
    heading: Cât intră într-un import
  - id: import.fotografii-neatribuite
    heading: Fotografiile neatribuite și paginile de continuare
  - id: import.post
    heading: Postul de lucru și locul de muncă
  - id: import.cnp
    heading: Datele obligatorii și CNP-ul
  - id: import.angajat-existent
    heading: Lucrători existenți, plecați sau reangajați
  - id: import.randuri
    heading: Rândurile de instruire și testul anual SU
  - id: import.test-verificat-pe-fisa
    heading: Testul la angajare verificat pe fișă
  - id: import.confirmare
    heading: Confirmarea, originalele și ce urmează
sources:
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - docs/architecture/adr-042-paper-history-as-written.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - packages/contracts/src/imports.ts
  - packages/contracts/src/employee-import-rules.ts
  - packages/import/src/employee-checks.ts
  - packages/import/src/sheet-people.ts
  - packages/import/src/employee-match.ts
  - apps/api/src/modules/imports/employees.ts
  - apps/api/src/modules/imports/sheet-steps.ts
  - apps/api/src/modules/imports/pipeline-files.ts
  - apps/app/src/features/imports/employees/employee-import-entry.tsx
  - apps/app/src/features/imports/employees/employee-upload-page.tsx
  - apps/app/src/features/imports/employees/employee-processing.tsx
  - apps/app/src/features/imports/employees/employee-hub.tsx
  - apps/app/src/features/imports/employees/review-groups.tsx
  - apps/app/src/features/imports/employees/unplaced-pages.tsx
  - apps/app/src/features/imports/employees/person-page.tsx
  - apps/app/src/features/imports/employees/person-decisions.tsx
  - apps/app/src/features/imports/employees/person-fields.tsx
  - apps/app/src/features/imports/employees/person-trainings.tsx
  - apps/app/src/features/imports/employees/employee-review-model.ts
  - apps/app/src/features/imports/employees/employee-confirm-dialog.tsx
  - supabase/migrations/20261101100100_hiring_test_after_app_training.sql
  - supabase/migrations/20261101100200_import_caps_per_kind.sql
  - supabase/migrations/20261101120000_apply_employee_import.sql
  - supabase/migrations/20261101140000_import_found_sheets.sql
  - supabase/migrations/20261112160000_paper_trainings_as_written.sql
---

Importul lucrătorilor citește fotografiile fișelor individuale de instruire și propune lucrătorii, instruirile și testele lor. Nimic nu se creează până confirmi.

## De unde pornești și ce fotografiezi

Pornește din pagina **Lucrători** a clientului, cu **Adaugă cu AI din fișe**, ori din **Importuri AI**, tabul **Lucrători**, cu **Import nou**. Dacă clientul nu are încă posturi de lucru, importă întâi documentația sau apasă **Continuă fără posturi** și adaugă-le la verificare.

### Fișele găsite în documentație

Dacă dosarul clientului a conținut fotografii de fișe, ele apar la **Adaugă cu AI din fișele găsite** și pe pagina de încărcare, cu **Adaugă-le**. Dacă renunți la import sau acesta se oprește, fișele revin disponibile.

### Ce fotografiezi

Fotografiază pentru fiecare lucrător, câte o pagină întreagă și clară cu rubricile de semnătură vizibile:

- fișa SSM și fișa SU, față și verso;
- fiecare pagină de continuare a instruirilor periodice;
- declarația privind traseul de deplasare, dacă este separată.

Ordinea nu contează, dar pune toate paginile aceleiași persoane în același import. Sunt acceptate fotografii **JPG**, **PNG**, **HEIC**, **PDF** scanate, foldere și arhive **ZIP**. Dezarhivează arhivele 7z ori RAR. Dublurile și fișierele neacceptate se pun deoparte fără să consume credite.

### Cât intră într-un import

Limitele sunt **500 de fotografii sau pagini PDF**, **25 MB** pe fișier și **1 GB** în total. Fotografiile JPG și PNG se micșorează înainte de încărcare, dar un PDF ori HEIC de peste 25 MB se pune deoparte imediat. Pentru un client mare, fă mai multe importuri, cu toate paginile unei persoane împreună. Costul este de 1 credit pe fotografie sau pagină PDF (vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai)).

## Fotografiile neatribuite și paginile de continuare

O pagină de continuare fără nume, CNP sau marcă se așază după funcție ori după ordinea încărcării și primește avertismentul **O pagină pusă după funcție** sau **O pagină pusă după ordine**. Verifică pe fotografie dacă aparține acelei persoane.

Paginile pe care aplicația nu le poate lega de nimeni apar în **Fotografii neatribuite**. Atribuie-le unei persoane sau lasă-le deoparte, caz în care nu ajung în fișierele nimănui. O zi de preluare scrisă de mână pe fișă apare ca notă informativă **Preluare consemnată pe fișă**.

## Postul de lucru și locul de muncă

Același text de funcție sau de loc de muncă se hotărăște o singură dată pentru toți lucrătorii care îl au pe fișe. Funcția de pe fișă rămâne **Funcția din contract**. Alegi un post existent ori apasă **Adaugă un post nou**, sau **Adaugă postul** dacă clientul nu are încă niciunul. Importul nu creează niciodată un post automat.

La un client cu mai multe puncte de lucru poți alege și **Fără loc de muncă deocamdată**. Lucrătorul se creează, dar fișa individuală cere punctul de lucru înainte de întocmire.

## Datele obligatorii și CNP-ul

Crearea cere nume, prenume, funcția din contract, data angajării și un post. Emailul și telefonul sunt opționale până la invitația în portal. Data angajării se ia de pe fișa SSM ori din declarația de traseu. Data de admitere de pe fișa SU intră la angajare doar dacă celelalte pagini nu scriu alta, dar rămâne pe instruirea SU la locul de muncă.

CNP-ul se verifică după cifra de control și data nașterii. Dacă lipsește o cifră lămurită de data nașterii, aplicația propune corectarea. Altfel îl scrii tu sau alegi **Lasă fără CNP**. Un CNP invalid nu grupează pagini și nu potrivește un lucrător existent.

## Lucrători existenți, plecați sau reangajați

Un lucrător existent identificat după CNP valid ori nume și data nașterii nu se dublează. Câmpurile goale se completează, valorile diferite păstrează aplicația dacă nu alegi **Folosește valoarea de pe fișă**, iar instruirile deja existente nu se dublează. O potrivire doar după nume cere confirmarea ta. Două persoane din import nu pot completa același lucrător.

O fișă cu data încetării este propusă oprită. Pornește comutatorul dacă vrei să preiei persoana ca fost lucrător, ori șterge data încetării pentru un lucrător actual.

La o potrivire cu un fost lucrător reangajat după plecare, importul nu reactivează fostul lucrător (vezi [Reangajarea](/clienti/angajati/plecare/#reangajarea)). Creează-l ca lucrător nou, corectează data angajării sau lasă-l deoparte. La crearea nouă, CNP-ul și marca fostului lucrător nu se copiază automat. Dacă ești peste treapta de lucrători de peste o lună, lasă deoparte lucrătorii noi ca să confirmi completarea celor existenți (vezi [Cât folosești](/organizatie/credite-si-sms/#cât-folosești)).

## Rândurile de instruire și testul anual SU

Se preiau toate instruirile de pe fișă, cu lipsurile păstrate goale. **Doar luna pe fișă** folosește prima zi a lunii. **Nesemnat pe fișă** este propus oprit și se preia doar dacă îl pornești. La **Semnătura nu se vede clar**, verifică fotografia.

Sunt semnalate fără blocaj:

- durata SSM periodică diferită de 60, 90 sau 120 de minute;
- SSM la angajare ori suplimentară sub o oră (HG 1425/2006, art. 80¹);
- SU la angajare sub 8 ore (OMAI 712/2005, art. 13 și 18);
- SU periodică sub 2 ore (OMAI 712/2005, art. 21) sau SU suplimentară sub 15 minute;
- o instruire periodică ori suplimentară cu data înaintea angajării.

O dată viitoare, o dată lipsă ori o instruire suplimentară fără motiv blochează confirmarea. Testul anual SU din tabel devine rezultat de test (OMAI 712/2005, art. 30). Dacă apare pe același rând cu instruirea periodică, amândouă se propun separat.

Rândurile mai multor persoane cu același domeniu, fel, zi, instructor cu aceeași funcție, verificator, durată, material și motiv devin o singură instruire în **Instruiri ținute**.

### Testul la angajare verificat pe fișă

Instruirea la angajare se încheie cu verificarea pe bază de test (HG 1425/2006, art. 89 alin. (1) și (2); OMAI 712/2005, art. 14 și 20). Când semnătura din rubrica „Verificat” se vede, importul înregistrează testul promovat pe hârtie cu acel examinator. Altfel, pornește **Testul la angajare: verificat pe fișă** dacă originalul este semnat ori lasă starea **Neverificat pe fișă** (vezi [După o instruire de pe fișa pe hârtie](/clienti/angajati/teste/#după-o-instruire-de-pe-fișa-pe-hârtie)).

## Confirmarea, originalele și ce urmează

Apasă **Creează lucrătorii…** după ce ai verificat cel puțin o persoană. Persoanele neverificate sau oprite rămân în afara importului și pot fi aduse într-un import nou.

Fiecare lucrător primește fotografiile lui în **Documente**. Un PDF cu mai multe persoane se împarte pe lucrători ca imagini și rămâne întreg în **Alte documente**.

Instruirile intră ca **Transcrisă de pe fișă**, fără cereri de semnare (vezi [Instruirile de pe fișa pe hârtie](/clienti/angajati/instruire/#instruirile-de-pe-fișa-pe-hârtie) și [Fișa individuală](/clienti/angajati/fise-si-atributii/#fișa-individuală-de-instruire)). Instruirea introductiv-generală se face la angajare, detașare, delegare ori pentru lucrătorul pus la dispoziție de un agent de muncă temporar, nu la schimbarea prestatorului (HG 1425/2006, art. 83).

Fișele pe hârtie rămân originalele semnate. Conducătorul locului de muncă le păstrează la client până la încetarea raporturilor de muncă (HG 1425/2006, art. 81 alin. (4) și (5); OMAI 712/2005, art. 50). După import, completează traseele lipsă și invită lucrătorii cu **Invită în portal lucrătorii din fișe** (vezi [Portalul](/clienti/angajati/portal/#invitarea-lucrătorilor-din-fișe) și [Actul adițional](/clienti/angajati/act-aditional/)).
