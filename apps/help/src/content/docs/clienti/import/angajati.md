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
    heading: Lucrătorii pe care clientul îi are deja
  - id: import.randuri
    heading: Rândurile de instruire
  - id: import.test-verificat-pe-fisa
    heading: Testul la angajare verificat pe fișă
  - id: import.confirmare
    heading: Confirmarea și ce urmează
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

Pornește din pagina **Lucrători** a clientului, cu **Adaugă cu AI din fișe**. La un client fără lucrători, butonul este **Adaugă primul lucrător cu AI**. Când există fișe găsite în documentație, butonul este **Adaugă cu AI din fotografii noi**. Poți porni și din **Importuri AI**, tabul **Lucrători**, cu **Import nou**. Dacă clientul nu are încă posturi de lucru, importă întâi documentația sau apasă **Continuă fără posturi** și adaugă-le la verificare.

### Fișele găsite în documentație

Dacă dosarul clientului a conținut fotografii de fișe, ele apar la **Adaugă cu AI din fișele găsite** și pe pagina de încărcare, cu **Adaugă-le**. Dacă renunți la import sau acesta se oprește, fișele revin disponibile.

### Ce fotografiezi

Fă câte o fotografie pentru fiecare pagină, întreagă și clară, cu rubricile de semnătură vizibile. Pentru fiecare lucrător ai nevoie de:

- fișa SSM și fișa SU, față și verso;
- fiecare pagină de continuare a instruirilor periodice;
- declarația privind traseul de deplasare, dacă este separată.

Ordinea nu contează, dar pune toate paginile aceleiași persoane în același import. Sunt acceptate fotografii **JPG**, **PNG**, **HEIC**, **PDF** scanate, foldere și arhive **ZIP**. Dezarhivează arhivele 7z ori RAR. Dublurile și fișierele neacceptate se pun deoparte fără să consume credite.

### Cât intră într-un import

Limitele sunt **500 de fotografii sau pagini PDF**, **25 MB** pe fișier și **1 GB** în total. Fotografiile JPG și PNG se micșorează înainte de încărcare, dar un PDF ori HEIC de peste 25 MB se pune deoparte imediat. Pentru un client mare, fă mai multe importuri, cu toate paginile unei persoane împreună. Costul este de 1 credit pe fotografie sau pagină PDF (vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai)).

## Fotografiile neatribuite și paginile de continuare

O pagină de continuare fără nume, CNP sau marcă se așază după funcție ori după ordinea încărcării. Primește avertismentul **O pagină pusă după funcție** sau **O pagină pusă după ordine**. Verifică pe fotografie dacă aparține acelei persoane.

Paginile pe care aplicația nu le poate lega de nimeni apar în **Fotografii neatribuite**. Atribuie-le unei persoane sau lasă-le deoparte, caz în care nu ajung în fișierele nimănui.

Dacă pe fișă este scrisă de mână ziua în care un nou serviciu de prevenire a preluat clientul, vezi nota **Preluare consemnată pe fișă**. Ea nu blochează nimic.

## Postul de lucru și locul de muncă

Același text de funcție sau de loc de muncă se hotărăște o singură dată pentru toți lucrătorii care îl au pe fișe. Funcția de pe fișă rămâne **Funcția din contract**. Alegi un post existent ori apasă **Adaugă un post nou**, sau **Adaugă postul** dacă clientul nu are încă niciunul. Importul nu creează niciodată un post automat.

La un client cu mai multe puncte de lucru poți alege și **Fără loc de muncă deocamdată**. Lucrătorul se creează, dar fișa individuală cere punctul de lucru înainte de întocmire.

## Datele obligatorii și CNP-ul

Crearea cere nume, prenume, funcția din contract, data angajării și un post. Emailul și telefonul sunt opționale până la invitația în portal. Data angajării se ia de pe fișa SSM ori din declarația de traseu. Data admiterii la lucru de pe fișa SU devine data angajării doar dacă nicio altă pagină nu dă o dată. Ea rămâne oricum la instruirea SU la locul de muncă.

CNP-ul se verifică după cifra de control și data nașterii. Când o cifră nu se citește sau o cifră din dată nu se potrivește cu data nașterii, aplicația poate propune CNP-ul corectat. Altfel îl scrii tu sau alegi **Lasă fără CNP**. Un CNP cu cifra de control greșită nu este folosit la gruparea paginilor și nici la găsirea unui lucrător existent.

## Lucrătorii pe care clientul îi are deja

Un lucrător pe care clientul îl are deja, găsit după CNP ori după nume și data nașterii, nu se creează a doua oară. Se completează câmpurile goale. Unde fișa spune altceva, rămâne valoarea din aplicație, dacă nu alegi **Folosește valoarea de pe fișă**. Instruirile existente nu se adaugă a doua oară.

Dacă fișa nu are CNP valid și nici data nașterii, iar un singur lucrător are același nume, confirmă că este el sau alege că este altă persoană. Două persoane din import nu pot completa același lucrător.

Dacă ești peste treapta de lucrători de peste o lună, lasă deoparte lucrătorii noi ca să confirmi completarea celor existenți (vezi [Cât folosești](/organizatie/credite-si-sms/#cât-folosești)).

### Persoanele plecate sau reangajate

Dacă fișa are o dată a încetării, comutatorul persoanei este oprit și ea nu se preia. Pornește-l ca să o preiei ca fost lucrător. Dacă este lucrător actual, șterge data încetării.

Dacă persoana este un fost lucrător reangajat, importul nu îl trece înapoi la lucrătorii actuali (vezi [Reangajarea](/clienti/angajati/plecare/#reangajarea)). Creează-l ca lucrător nou sau lasă-l deoparte. Corectează data angajării doar dacă a fost citită greșit. CNP-ul și marca fostului lucrător nu se copiază automat.

## Rândurile de instruire

Se preiau toate instruirile de pe fișă, iar ce lipsește rămâne gol. La **Doar luna pe fișă**, data devine prima zi a lunii. Un rând **Nesemnat pe fișă** are comutatorul oprit și se preia doar dacă îl pornești. La **Semnătura nu se vede clar**, verifică fotografia.

Sunt semnalate fără blocaj:

- durata SSM periodică diferită de 60, 90 sau 120 de minute;
- SSM la angajare ori suplimentară sub o oră (HG 1425/2006, art. 80¹);
- SU la angajare sub 8 ore (OMAI 712/2005, art. 13 și 18);
- SU periodică sub 2 ore (OMAI 712/2005, art. 21);
- SU suplimentară sub 8 ore (OMAI 712/2005, art. 17¹ și 18) sau, când motivul lipsește ori este schimbarea instrucțiunilor, sub 15 minute;
- o instruire periodică ori suplimentară cu data înaintea angajării.

O dată viitoare, o dată lipsă ori o instruire suplimentară fără motiv blochează confirmarea.

Când mai multe persoane au același domeniu, fel de instruire, dată, instructor, verificator, durată, material și motiv, aplicația creează o singură instruire în **Instruiri ținute**. Și funcțiile instructorului și verificatorului trebuie să fie aceleași.

### Testul anual SU

În SU se face anual o verificare pe bază de test, consemnată în fișa individuală (OMAI 712/2005, art. 30). Testul anual din tabel devine rezultat de test. Dacă stă pe același rând cu instruirea periodică, se preiau și instruirea, și testul. Fără un test anual pe fișă, lucrătorul poate apărea cu **Anual scadent** imediat după import.

### Testul la angajare verificat pe fișă

Instruirea introductiv-generală SSM se încheie cu o verificare pe bază de teste, iar rezultatul se consemnează în fișă (HG 1425/2006, art. 89 alin. (1) și (2)). În SU, verificarea se face la sfârșitul instructajului introductiv general și înainte de admiterea definitivă la lucru (OMAI 712/2005, art. 14 și 20).

Când semnătura din rubrica „Verificat” se vede, importul înregistrează testul promovat pe hârtie cu acel examinator. Altfel, pornește **Testul la angajare: verificat pe fișă** dacă originalul este semnat ori lasă starea **Neverificat pe fișă** (vezi [După o instruire de pe fișa pe hârtie](/clienti/angajati/teste/#după-o-instruire-de-pe-fișa-pe-hârtie)).

## Confirmarea și ce urmează

Apasă **Creează lucrătorii…** după ce ai verificat cel puțin o persoană. Persoanele neverificate și cele cu comutatorul oprit rămân în afara importului și pot fi aduse într-un import nou.

Fiecare lucrător primește fotografiile lui în **Documente**. Un PDF cu mai multe persoane se împarte pe lucrători ca imagini și rămâne întreg în **Alte documente**.

Instruirile intră ca **Transcrisă de pe fișă**, fără cereri de semnare (vezi [Instruirile de pe fișa pe hârtie](/clienti/angajati/instruire/#instruirile-de-pe-fișa-pe-hârtie) și [Fișa individuală](/clienti/angajati/fise-si-atributii/#fișa-individuală-de-instruire)).

### Fără instruiri de refăcut

Lucrătorii importați lucrează deja la client, așa că nu li se cere din nou instruirea la angajare. Instruirea introductiv-generală se face la angajare, la detașare, la delegare și pentru lucrătorul pus la dispoziție de un agent de muncă temporară (HG 1425/2006, art. 83). Schimbarea prestatorului SSM sau transcrierea fișelor nu este unul dintre aceste cazuri.

### Originalele și portalul

Fișele pe hârtie rămân originalele semnate. Fișa SSM o păstrează conducătorul locului de muncă, la client, de la angajare până la încetarea raporturilor de muncă (HG 1425/2006, art. 81 alin. (4) și (5)). Conducătorul locului de muncă răspunde și de păstrarea fișei SU (OMAI 712/2005, art. 50).

După import, completează traseele lipsă și invită lucrătorii cu **Invită în portal lucrătorii din fișe** (vezi [Portalul](/clienti/angajati/portal/#invitarea-lucrătorilor-din-fișe) și [Actul adițional](/clienti/angajati/act-aditional/)).
