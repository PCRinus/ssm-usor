---
title: Importul din documente și din fișe
description: Cum aduci în aplicație un client din documentația lui SSM și SU și lucrătorii lui din fotografiile fișelor individuale de instruire.
topics:
  - id: import.client
    heading: Importul unui client din documente
  - id: import.angajati
    heading: Importul lucrătorilor din fișe
  - id: import.pornire
    heading: De unde pornești
  - id: import.fise-gasite
    heading: Fișele găsite în documentație
  - id: import.ce-fotografiezi
    heading: Ce fotografiezi
  - id: import.limite
    heading: Cât intră într-un import
  - id: import.citire
    heading: Citirea fișelor
  - id: import.persoane
    heading: Lista persoanelor
  - id: import.fotografii-neatribuite
    heading: Fotografiile neatribuite
  - id: import.pagina-persoanei
    heading: Pagina unei persoane
  - id: import.post
    heading: Postul de lucru
  - id: import.loc-de-munca
    heading: Locul de muncă
  - id: import.cnp
    heading: CNP-ul de pe fișă
  - id: import.angajat-existent
    heading: Un lucrător pe care clientul îl are deja
  - id: import.fost-angajat
    heading: Cine a plecat din firmă
  - id: import.randuri
    heading: Rândurile de instruire
  - id: import.test-verificat-pe-fisa
    heading: Testul la angajare verificat pe fișă
  - id: import.salvare
    heading: Salvarea și cele 14 zile
  - id: import.confirmare
    heading: Crearea lucrătorilor
  - id: import.dupa-import
    heading: După import
  - id: import.originale
    heading: Originalele rămân la client
  - id: import.fara-reinstruire
    heading: Nicio instruire și niciun test de refăcut
  - id: import.portal
    heading: Portalul și actul adițional după import
  - id: import.instructiuni-proprii
    heading: Instrucțiunile proprii din documentație
  - id: import.evaluari-de-risc
    heading: Evaluările de risc din documentație
  - id: import.problema
    heading: O problemă cu importul
sources:
  - supabase/migrations/20261112160000_paper_trainings_as_written.sql
  - docs/architecture/adr-030-import-from-documents.md
  - docs/architecture/adr-041-su-import-questions-and-suggestions.md
  - packages/import/src/means-count.ts
  - packages/import/src/inference.ts
  - supabase/migrations/20261111160000_import_office_activity.sql
  - supabase/migrations/20261111140000_import_substances.sql
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - docs/architecture/adr-037-import-quality-and-alerts.md
  - apps/app/src/features/imports/report-import-button.tsx
  - apps/app/src/features/imports/upload-selection.ts
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - docs/architecture/adr-042-paper-history-as-written.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - packages/contracts/src/imports.ts
  - packages/contracts/src/import-workplace.ts
  - packages/contracts/src/billing.ts
  - docs/architecture/adr-034-own-instructions-as-app-text.md
  - docs/architecture/adr-036-risk-library-and-import.md
  - apps/app/src/features/imports/library/risks-model.ts
  - packages/import/src/risks-proposal.ts
  - packages/import/src/risks-roles.ts
  - supabase/migrations/20261102180100_apply_risk_import.sql
  - apps/api/src/modules/imports/library.ts
  - apps/app/src/features/imports/library/*.tsx
  - apps/app/src/features/imports/library/library-model.ts
  - apps/app/src/features/imports/library/next-steps-model.ts
  - apps/api/src/modules/credits/usage.ts
  - apps/app/src/features/imports/import-credits.ts
  - apps/app/src/features/imports/review-fields.tsx
  - apps/app/src/features/imports/review-parts.tsx
  - apps/app/src/features/imports/review-items.tsx
  - apps/app/src/features/job-positions/job-position-dialog.tsx
  - apps/app/src/features/imports/review-summary.ts
  - apps/app/src/features/imports/import-upload-page.tsx
  - apps/app/src/features/imports/upload-page.tsx
  - apps/app/src/features/imports/upload-parts.tsx
  - apps/app/src/features/imports/use-import-upload.ts
  - apps/app/src/routes/_authenticated/clienti/import/nou.tsx
  - apps/app/src/routes/_authenticated/clienti/$clientId/import.tsx
  - apps/app/src/routes/_authenticated/clienti/$clientId/angajati/import/nou.tsx
  - apps/app/src/features/imports/import-processing-page.tsx
  - apps/app/src/features/imports/reading-card.tsx
  - apps/app/src/features/imports/reading-status.ts
  - apps/app/src/features/imports/client-reading.tsx
  - apps/app/src/features/imports/employees/sheet-reading.tsx
  - apps/app/src/features/imports/read-set-aside-button.tsx
  - apps/app/src/features/imports/training-category.ts
  - apps/app/src/features/imports/phone-diff.ts
  - apps/api/src/modules/imports/payload.ts
  - apps/app/src/features/imports/credits-notices.tsx
  - apps/api/src/modules/imports/handlers.ts
  - apps/api/src/modules/imports/upload-handlers.ts
  - apps/api/src/modules/imports/review-handlers.ts
  - apps/api/src/modules/imports/source-handler.ts
  - apps/api/src/modules/imports/employees.ts
  - apps/api/src/modules/imports/cleanup.ts
  - packages/import/src/sheet-people.ts
  - packages/import/src/employee-match.ts
  - packages/import/src/employee-checks.ts
  - packages/contracts/src/home-address.ts
  - packages/contracts/src/employee-import-rules.ts
  - packages/contracts/src/client-import-rules.ts
  - apps/app/src/features/imports/start-ways.tsx
  - apps/app/src/features/imports/use-upload-form.ts
  - apps/app/src/features/imports/review-hub.tsx
  - apps/app/src/features/imports/review-section-page.tsx
  - apps/app/src/features/imports/import-action-bar.tsx
  - apps/app/src/features/imports/confirm-import-dialog.tsx
  - apps/app/src/features/imports/abandon-import-dialog.tsx
  - apps/app/src/features/imports/import-ready-notices.ts
  - apps/app/src/features/imports/open-imports.ts
  - apps/app/src/features/imports/employees/employee-import-entry.tsx
  - apps/app/src/features/imports/employees/employee-upload-page.tsx
  - apps/app/src/features/imports/employees/employee-processing.tsx
  - apps/app/src/features/imports/employees/employee-hub.tsx
  - apps/app/src/features/imports/employees/review-groups.tsx
  - apps/app/src/features/imports/employees/people-list.tsx
  - apps/app/src/features/imports/employees/unplaced-pages.tsx
  - apps/app/src/features/imports/employees/person-page.tsx
  - apps/app/src/features/imports/employees/use-person-viewer.ts
  - apps/app/src/features/imports/employees/person-decisions.tsx
  - apps/app/src/features/imports/employees/person-fields.tsx
  - apps/app/src/features/imports/employees/person-trainings.tsx
  - apps/app/src/features/imports/employees/person-sections.ts
  - apps/app/src/features/imports/photo-strip-model.ts
  - apps/app/src/features/imports/employees/viewer-aside.tsx
  - apps/app/src/features/imports/employees/employee-review-model.ts
  - apps/app/src/features/imports/employees/employee-confirm-dialog.tsx
  - apps/app/src/features/client-files/import-folder.tsx
  - supabase/migrations/20261101100100_hiring_test_after_app_training.sql
  - supabase/migrations/20261101100200_import_caps_per_kind.sql
  - supabase/migrations/20261101120000_apply_employee_import.sql
  - supabase/migrations/20261101140000_import_found_sheets.sql
  - apps/app/src/features/imports/spotlight.tsx
  - apps/app/src/features/imports/employees/spot-targets.ts
  - apps/api/src/modules/imports/client-steps.ts
  - apps/api/src/modules/imports/client-text.ts
  - packages/import/src/discovery.ts
  - apps/api/src/modules/imports/pipeline-files.ts
  - packages/import/src/reading.ts
  - packages/import/src/instructions-citations.ts
  - packages/import/src/instructions-cut.ts
  - packages/import/src/instructions-docx.ts
  - packages/import/src/docx.ts
  - packages/import/src/instructions-proposal.ts
  - apps/api/src/modules/imports/instruction-review.ts
  - apps/api/src/modules/imports/library-handlers.ts
  - packages/import/src/risks-read.ts
  - packages/import/src/sorting.ts
  - packages/contracts/src/legal-forms.ts
  - packages/contracts/src/name-match.ts
---

Un client pe care îl preiei vine cu un dosar: documentația SSM și SU (în dosarele mai vechi, PSI) scrisă de-a lungul anilor și fișele individuale de instruire completate de mână. Aplicația le citește și îți face o propunere. Alegerile tale se păstrează în propunere; datele se aplică la client sau la lucrători doar după confirmare.

Sunt două importuri, în această ordine: întâi clientul, din documentația lui, apoi lucrătorii, din fișele lor.

## Creditele importurilor

Citirea documentelor și a fotografiilor se socotește în credite AI. Un credit AI înseamnă o fotografie sau o pagină scanată citită.

- **Importul unui client** folosește 25 de credite pentru citirea documentelor, oricât de lungi ar fi, plus câte unul pentru fiecare fotografie și pagină scanată. Un PDF cu text, salvat din Word de exemplu, intră în cele 25. La un PDF scanat, se numără și coperta și paginile citite din care nu se preiau date. O pagină citită și pentru evaluări se numără o singură dată. Care pagini ale unui PDF sunt scanate se află abia la citire, așa că pagina de încărcare îți spune: „Folosește 25 de credite, plus 1 pentru fiecare pagină scanată.” Tot ea îți spune că, dacă le găsim, instrucțiunile proprii folosesc încă 25 (IPSSM) și 10 (IPSU), iar evaluările de risc încă 15.
- **Importul lucrătorilor** folosește un credit pentru fiecare fotografie și pentru fiecare pagină a unui PDF.
- **Instrucțiunile proprii** din documentația unui client se citesc separat, pentru biblioteca ta de instrucțiuni proprii: 25 de credite pentru cele SSM și 10 pentru cele SU, de fiecare dată când le citim. Dacă citirea lor nu reușește, creditele ei îți sunt returnate.
- **Evaluările de risc** din documentația unui client se citesc tot separat, pentru biblioteca ta de evaluări de risc și pentru fișele clientului: 15 credite de fiecare dată când le citim, returnate dacă citirea nu reușește.

### Câte credite ai

În perioada de probă ai 300 de credite AI pentru toată perioada. Un plan are în fiecare lună 2 credite AI pentru fiecare lucrător al treptei tale, plus 250: de exemplu 750 la 250 de lucrători, 3.250 la 1.500. Luna e cea a abonamentului, iar creditele nefolosite nu trec în luna următoare.

La prima plată primești, o singură dată, creditele AI de bun venit, ca să-ți aduci toți clienții în aplicație: 10 pentru fiecare lucrător al treptei, cel mult 10.000. Ele nu expiră și se folosesc după cele ale lunii. Dacă treci pe o treaptă mai mare sau de la Start la Profesional, primești pe loc diferența de credite a lunii; creditele de bun venit rămân cele primite la prima plată.

Dacă ai deschis ghidul de configurare, acesta se ascunde cât timp alegi și încarci fișierele. Reapare când ieși de pe pagina de încărcare.

Pe pagina de încărcare, la **Credite AI**, vezi estimarea pentru fișierele alese. La documentele unui client, intervalul include și ce am putea găsi în ele. Dacă alegi PDF-uri, vezi costul de pornire. Numărul paginilor scanate îl aflăm abia la citire.

Deschide **Detalii despre credite** ca să vezi câte credite mai ai din cele ale lunii și din cadoul de bun venit. Dacă adminul a pornit creditele AI extra, detaliile se deschid automat. Adminul vede și câte credite mai poate folosi până la plafon. Câte mai ai vezi oricând și pe pagina **Abonament**, în bara creditelor (vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai)).

Dacă organizația are de mai bine de o lună mai mulți lucrători activi decât treapta abonamentului, pagina de încărcare îți spune asta înainte să pornești. Importul din fișe poate completa lucrătorii pe care îi ai deja, dar nu poate adăuga lucrători noi: lasă-i deoparte pe cei noi, care nu se creează, ca să confirmi restul. Un client nou care vine cu lucrători se confirmă abia după ce treci pe o treaptă mai mare sau arhivezi clienții cu care nu mai lucrezi, ori îi treci la foști pe lucrătorii care nu mai lucrează la clienți (vezi [Cât folosești](/organizatie/credite-si-sms/#cât-folosești)).

### Când nu ajung creditele

Un import nou pornește doar dacă creditele rămase acoperă ce se știe dinainte: cele 25 ale citirii și fotografiile, la un client; toate fotografiile și paginile, la lucrători. Creditele rămase sunt cele ale lunii, cele de bun venit și, dacă adminul a pornit creditele AI extra, cele pe care le mai permite plafonul lui lunar (vezi [Extra](/organizatie/credite-si-sms/#extra)). Altfel **Încarcă și citește** rămâne oprit, iar pagina îți spune câte credite trebuie, câte îți mai rămân și când primești altele. La lucrători poți scoate o parte dintre fotografii și le imporți după reînnoire, cu toate fotografiile unei persoane în același import.

Cu creditele AI extra pornite, după creditele lunii și cele de bun venit se folosesc credite extra, în pachete de 100, câte 1,50 € pachetul, plus TVA, pe factura următoare, până la plafonul ales.

Un import pornit nu se oprește din lipsă de credite. Dacă documentele unui client au mai multe pagini scanate decât credite rămase, cu cele extra cu tot, importul se termină, iar diferența se scade din creditele lunii următoare: cu 4 credite peste, luna următoare, la 250 de lucrători, începe cu 746 în loc de 750. Înainte să creezi clientul vezi cât a folosit importul, de exemplu „Importul a folosit 34 de credite AI (25 + 9 pagini scanate)” sau, cu instrucțiunile proprii, „Importul a folosit 60 de credite AI (25 + 35 pentru instrucțiunile proprii)”.

### Creditele returnate

Dacă un import se oprește înainte să fie gata de verificat, primești înapoi toate creditele lui, iar pagina importului îți spune „Creditele AI ți-au fost returnate.” Un pachet de credite extra cumpărat pentru el rămâne plătit, dar creditele returnate le poți folosi în aceeași lună. Un import la care renunți după ce a fost citit nu se returnează: citirea s-a făcut.

## Importul unui client din documente

Pornești din **Clienți**, cu **Adaugă cu AI**, pentru un client nou, sau de pe pagina unui client existent, cu **Importă cu AI**. Încarci documentația unei singure firme: fișiere, un folder sau o arhivă ZIP, în PDF, DOC, DOCX, JPG, PNG sau HEIC, cel mult 150 de fișiere și 100 MB în total. Arhiva o deschide aplicația înainte de încărcare, așa că vezi ce intră. Un fișier ales de două ori, chiar sub alt nume sau din alt folder, se încarcă, se citește și se socotește o singură dată: copia apare la „Puse deoparte, nu se încarcă”, cu fișierul pe care îl repetă. Când scoți un fișier, îi scoți și copiile.

Înainte de **Încarcă și citește**, poți căuta un document după numele lui sau al folderului, inclusiv fără diacritice. Pe telefon, dacă ai ales un singur folder sau o arhivă, apasă săgeata de lângă nume ca să vezi lista. Căutarea nu schimbă ce trimiți. Scoți un fișier cu semnul de închidere de pe rândul lui sau refaci selecția cu **Scoate toate**.

Firma o recunoaștem după CUI și după denumire. Nu contează cum e scrisă forma juridică de la începutul sau de la sfârșitul denumirii, prescurtată sau în întregime: „S.P.N. Popescu”, „SPN Popescu” și „Societatea Profesională Notarială Popescu” sunt aceeași firmă, la fel „Popescu Ion PFA” și „Popescu Ion Persoană Fizică Autorizată” sau „Popescu Ion II” și „Popescu Ion Întreprindere Individuală”. La un cabinet medical nu contează nici „Dr.” din fața numelui. Ținem seama de formele societăților, ale cooperativelor și societăților agricole, ale persoanelor fizice autorizate, ale întreprinderilor individuale și familiale și ale vechilor asociații familiale, de birourile și societățile notariale, de cabinetele și societățile de avocați, medicale, de executori judecătorești și de insolvență. Două denumiri cu forme juridice diferite rămân două firme, de exemplu „Cabinet de avocat Ionescu” și „Cabinet Medical Individual Ionescu”, sau „Alfa SA” și „Alfa SRL”, afară de cazul în care le leagă același CUI. Dacă printre documente apare totuși altă firmă, îți spunem, iar documentele ei le încarci separat.

Dacă denumirea firmei apare la începutul unui document lung, iar în numele fișierului sau al folderului apare doar un cuvânt din ea, aplicația păstrează continuarea la aceeași firmă. Verifică pasajele în care apare o altă denumire sau un alt CUI. Acestea pot aparține altei firme.

Aplicația caută date și în tabele, anexe și pagini scanate, chiar dacă dosarul începe cu o copertă sau un formular gol. Din mai multe documente poate completa aceeași propunere. Îți propune datele firmei, punctele de lucru, posturile, persoanele cu atribuții, programul de instruire, datele SU și echipamentul de protecție. Le verifici pe secțiuni, apoi confirmi. Cu **Vezi în document**, lângă fiecare valoare, deschizi locul din document de unde a fost luată. La un client existent, o valoare pe care o ai deja în aplicație nu se schimbă decât dacă alegi tu valoarea din documente.

Dacă textul e prea lung pentru o singură citire, aplicația îl citește în mai multe părți. Primești o singură propunere pentru client. Când documentele se contrazic, poți verifica sursa fiecărei variante cu **Vezi în document**. Citirea datelor clientului costă tot 25 de credite. Fotografiile, paginile scanate și citirile pentru biblioteci se taxează separat.

Compară propunerile cu originalul, inclusiv valorile fără avertisment. Dacă unele pagini se citesc doar parțial, verifică ce lipsește. Dacă aplicația nu a reușit să citească un pasaj după două încercări, încearcă din nou importul. Dacă dosarul e prea mare pentru a fi parcurs, împarte-l în pachete mai mici pentru aceeași firmă.

În cele șapte secțiuni ale propunerii, bara de jos rămâne la vedere cât timp verifici. **Înapoi** și **Continuă** te duc între secțiuni, iar **Înapoi la propunere** te întoarce la lista lor. Din ultima secțiune, **Revizuiește importul** te duce înapoi la import, unde creezi sau completezi clientul după ce rezolvi alegerile și datele obligatorii. Bara rămâne la vedere și aici, precum și la IPSSM, IPSU și evaluările de risc. La capătul paginii, se oprește deasupra subsolului, ca să poți vedea și informațiile de acolo.

Bara arată **Se salvează…** cât timp păstrăm o schimbare și **Salvat în propunere** când e păstrată. Aceasta nu înseamnă că datele au fost aplicate la client. Datele lipsă și valorile de corectat au etichetă roșie, iar alegerile au etichetă galbenă, ca în lista secțiunilor. Numerele rămân afișate separat, inclusiv cât timp se salvează altă schimbare. O secțiune gata are aceeași etichetă verde **Gata** ca în listă; aceasta arată starea secțiunii, separat de starea salvării. Dacă salvarea nu reușește, folosește **Salvează din nou**; dacă altcineva a schimbat propunerea, **Reîncarcă propunerea** aduce versiunea nouă, iar schimbarea nesalvată trebuie refăcută.

Câmpurile opționale necompletate sunt marcate **Opțional** și pot rămâne goale. **De verificat** la o secțiune înseamnă o verificare fără blocaj, de exemplu un reprezentant legal care nu se preia automat ca lucrător. Pentru elementele nepreluate automat, motivul apare în listă și la începutul secțiunii; îl poți deschide ca să ajungi la elementul vizat. Celelalte avertismente apar lângă datele lor. Aceste verificări nu împiedică confirmarea.

Un clic pe **2 date lipsă**, de exemplu, te duce la primul bloc rămas de completat și îl marchează. Se focalizează doar blocul, fără să fie evidențiată sau aleasă o variantă din el. Până îl rezolvi, un nou clic te duce tot acolo; apoi te duce la următorul. Numărul alegerilor funcționează la fel. Din lista secțiunilor, se deschide întâi secțiunea potrivită.

### Ce intră în documente

Pe fiecare card, coloana **Ce intră în documente** arată valoarea care se scrie în documentele clientului. Unde ai de ales între două variante, ele stau una sub alta, iar cea aleasă are eticheta **Intră în documente**:

- **Scrierea corectată sau ca în document.** Un text scris numai cu majuscule sau fără diacritice e propus corectat, cu cuvintele schimbate marcate. Corectura atinge doar majusculele și diacriticele; numele, codurile și adresele rămân cum le scriu documentele. Vezi de la început ambele scrieri, fiecare cu butonul ei de selecție. Scrierea corectată e aleasă din start, cu eticheta **Intră în documente**. Dacă vrei textul original, selectează **Ca în document**; poți reveni apoi la **Scrierea corectată**.
- **Denumirea de la ANAF sau din documente.** Când la ANAF CUI-ul este înregistrat cu altă denumire decât cea din documente, e aleasă din start denumirea de la ANAF, cea valabilă acum. Contează și cum e scrisă forma juridică: „SPN Popescu” în documente nu e „SOCIETATEA PROFESIONALA NOTARIALA POPESCU” de la ANAF. Nu contează literele mari sau mici, diacriticele, spațiile, punctele și celelalte semne, nici vechiul „S.C.” din fața denumirii: „S.C. Alfa S.R.L.” în documente e „ALFA SRL” de la ANAF. Când e aceeași firmă și diferă doar felul în care e scrisă forma juridică, rândul îți spune asta, iar denumirea de la ANAF păstrează diacriticele și literele mari sau mici pe care documentele le dau acelorași cuvinte. Dacă vrei totuși denumirea din documente, alege **În documente**; când documentele numesc altă firmă decât ANAF, verifică întâi CUI-ul. Dacă alegi denumirea altei firme, rândul rămâne cu avertismentul, iar pe pagina importului, secțiunea **Identitatea clientului** rămâne **De verificat** și spune că la ANAF CUI-ul aparține altei firme. Până alegi una, cardul **Date firmă** îți amintește să te uiți la denumire.
- **Mai multe variante în documente.** Când documentele dau valori diferite, de exemplu două numere de telefon de contact, alegi una dintre ele. Dacă niciuna nu mai e valabilă, alege **Altă valoare** și scrie-o tu. Fumatul interzis în toată incinta și permis într-un loc amenajat, de exemplu la poartă, nu sunt două variante: e o singură regulă, fumatul permis numai în locurile amenajate, cu locul citit din documente, iar **Vezi în document** îți arată ambele pasaje. Ai de ales între reguli doar când documentele nu spun unde e locul pentru fumat.
- **Câte mijloace de stingere sunt.** Același stingător apare adesea în mai multe documente: în decizia de dotare, în lista mijloacelor de apărare și în evaluarea riscului de incendiu. Fiecare document îl numără o dată, așa că numerele nu se adună. Pentru fiecare punct de lucru și fiecare fel de mijloc, de exemplu stingătoarele P6, comparăm cât numără fiecare document. Când numerele sunt aceleași, preluăm stingătoarele din documentul care spune și încăperile. Când diferă, le vezi în secțiunea **Apărarea împotriva incendiilor**, la **Câte mijloace de stingere sunt**: fiecare număr, cu documentele care îl dau, cu încăperile și cu **Vezi în document**. Alegi numărul de acum, pentru că doar tu știi care document e cel valabil. Până alegi, stingătoarele acelea nu apar în listă, iar importul nu se poate confirma. Se preiau apoi doar cele din documentul ales, cu încăperile lui. Pentru un punct de lucru pe care nu-l preiei nu alegi nimic, iar mijloacele numărate acolo nu se preiau. Un mijloc de stingere sau o instalație pe care documentele nu le trec la niciun loc de muncă le punem la singurul punct de lucru unde se lucrează, chiar și când îți propunem că la sediul social nu se desfășoară activitate; dacă alegi apoi **Cu activitate**, rămân acolo și le muți tu cu **Schimbă**, dacă e cazul. Când clientul are mai multe puncte de lucru, mijloacele fără loc de muncă se numără și ele o singură dată, între ele: rândul lor îți spune că documentele nu le dau locul de muncă sau că locul pe care îl scriu nu e printre punctele de lucru citite, alegi numărul, apoi locul de muncă al fiecăruia, în listă. Un mijloc trecut fără număr, de exemplu „Bucătărie – pătură antifoc”, e preluat ca o bucată, iar rândul lui îți spune asta; dacă sunt mai multe, schimbi numărul cu **Schimbă**.
- **După ce alegi punctul de lucru.** Dacă ajung la același punct de lucru mijloace de același fel din documente diferite, păstrează rândurile dintr-un singur document. Oprește celelalte rânduri sau corectează tipul ori punctul de lucru cu **Schimbă**. Verifică și rândurile fără agent sau capacitate, care pot descrie mai multe tipuri de stingătoare. Dacă același total pe document apare la două puncte de lucru și locul nu reiese clar din pasaj, verifică documentele. Alege **Confirmă punctul de lucru** dacă sunt mijloace diferite sau oprește rândul în plus dacă se repetă. Dacă un document împarte același total pe mai multe rânduri, verifică fiecare rând rămas, inclusiv după ce ai oprit unul dintre ele.
- **Punctul de adunare și locul pentru fumat.** Le citim din documente, dar nu le preluăm cum sunt: apar pe ce se afișează la locul de muncă, iar dosarele le preiau des neschimbate de la un client la altul, de exemplu „parcarea din fața obiectivului”. Punctul de adunare al fiecărui punct de lucru îl vezi în secțiunea **Puncte de lucru**, la **Punctul de adunare**, iar locul pentru fumat în secțiunea **Apărarea împotriva incendiilor**, între regulile de fumat. Pentru fiecare alegi: păstrezi valoarea din documente, scrii alta la **Altă valoare** sau alegi **Lasă necompletat**; atunci nu se preia nimic și îl completezi mai târziu: punctul de adunare pe fișa punctului de lucru, locul pentru fumat pe fișa clientului. Până alegi, importul nu se poate confirma. Locul pentru fumat îl alegi doar când fumatul e permis în locurile amenajate, iar un punct de lucru pe care nu-l preiei nu îți cere nimic. La un client existent, valoarea pe care clientul o are deja rămâne, ca oricare alta. Când valoarea e propusă cu scrierea corectată, sub ea alegi scrierea, iar valoarea păstrată o ia pe cea aleasă.
- **Substanțele periculoase.** În secțiunea **Apărarea împotriva incendiilor**, cardul **Substanțe periculoase** îți arată dacă clientul utilizează substanțe periculoase și care sunt. Preluăm doar substanțele pe care documentele le numesc printre cele folosite sau păstrate la client, de exemplu în tabelul de materiale al evaluării riscurilor sau într-o listă de substanțe: detergenți, dezinfectanți, combustibili, uleiuri, vopsele sau butelii de gaz. Fiecare apare o singură dată, cu toate documentele care o numesc și cu **Vezi în document**, iar un rând ca „Detergenți și soluții de curățare” rămâne o singură substanță. Nu propunem o substanță doar pentru că activitatea clientului o presupune, nici un tip de deșeu din decizia privind deșeurile, ce se scurge sau se curăță la lucru, combustibilul unei instalații pomenite în treacăt, ca gazul centralei, sau un produs din măsurile de igienă și protecție. Când documentele numesc substanțe, răspunsul propus este **Se utilizează substanțe periculoase**, iar fiecare substanță are comutatorul ei. Când un document spune că nu se utilizează și niciunul nu numește vreuna, răspunsul propus este **Nu se utilizează substanțe periculoase**. Când documentele nu spun nimic, nu propunem niciun răspuns: rămâne **Nedecis**, fiindcă declarația că nu se utilizează o semnează reprezentantul legal, iar tăcerea documentelor nu înseamnă că nu sunt. Asta nu te oprește să confirmi importul; răspunzi mai târziu pe pagina clientului, dar până atunci documentele SU nu se pot genera. Când documentele numesc substanțe și spun totodată că nu se utilizează, alegi tu răspunsul, iar până atunci importul nu se poate confirma. Poți schimba oricând răspunsul propus, inclusiv în **Nedecis**; substanțele se preiau doar cu răspunsul **Se utilizează substanțe periculoase**. Se preiau doar cu denumirea, cu eticheta „Incompletă”: clasificarea și cantitatea se citesc de pe produs și se numără la client, așa că le completezi pe pagina clientului. La un client existent, răspunsul pe care îl are deja rămâne, ca orice valoare; dacă documentele spun altceva, alegi **În documente** ca să-l iei pe al lor. O substanță pe care clientul o are deja în listă, cu aceeași denumire, nu se adaugă a doua oară.
- **Sugestii din activitate.** De multe ori niciun document nu scrie, pentru un punct de lucru, materialele combustibile, sursele de aprindere, echipamentele și mijloacele de lucru, măsurile specifice sau norma de dotare cu stingătoare. Atunci ți le propunem noi, din ce spun documentele despre activitatea clientului: echipamentele și materialele din evaluarea riscurilor, felurile de deșeuri, activitatea și posturile, anexa de activitate din tematici, codul CAEN. Nu propunem niciodată o suprafață, un număr, o dată, un nume, o adresă sau un loc, și nici norma de dotare a unui șantier mobil. Ce scrie un document are întâietate: o valoare scrisă în documente o citim ca de obicei și nu propunem nimic în locul ei. Le vezi în secțiunea **Puncte de lucru**, la **Sugestii din activitate**, câte un rând pentru fiecare punct de lucru, fiecare valoare marcată „Sugestie din activitate”. La fiecare valoare, **Vezi în document** trece prin toate pasajele din care am scos-o, iar **Schimbă** și **Lasă necompletat** o modifică doar pe ea; **Revino la sugestie** îi aduce înapoi valoarea propusă. La final alegi pentru tot punctul de lucru: **Păstrează valorile de mai sus** sau **Lasă-le necompletate**. Dacă le-ai lăsat pe toate necompletate și alegi apoi **Păstrează valorile de mai sus**, sugestiile revin. Până alegi, importul nu se poate confirma și nicio sugestie nu se preia. O valoare lăsată necompletată nu se preia; lista datelor lipsă ți-o cere apoi, ca de obicei. După confirmare, valorile sunt ale tale, ca oricare altele. La un client existent, ce are deja punctul de lucru rămâne, iar un punct de lucru pe care nu-l preiei nu îți cere nimic.
- **Sediul social fără activitate.** Când documentele numesc un punct de lucru separat și nu pun la sediul social niciun post, mijloc de stingere sau încăpere, îți propunem că la sediul social nu se desfășoară activitate: sediul e doar adresa firmei. Îl vezi tot la **Sugestii din activitate**, cu **Vezi în document** pe pasajele care numesc punctul de lucru. Păstrezi sugestia sau alegi **Cu activitate**. Păstrată, sediul se preia fără date SU, fără punct de adunare și fără mijloace de stingere, iar documentele SU îl lasă deoparte (vezi [La sediul social se desfășoară activitate](/clienti/detalii/puncte-de-lucru/#la-sediul-social-se-desfășoară-activitate)). Mijloacele de stingere și instalațiile trecute la sediu nu se preiau: dispar din listă și din ce numără confirmarea, iar rândul sediului îți spune asta. Nu propunem asta când clientul nu ar mai avea alt punct de lucru, nici pentru un sediu pe care clientul îl are deja în aplicație: acolo rămâne răspunsul pe care îl are. Dacă sediul lui e deja fără activitate, importul nu îi adaugă nimic din cele de mai sus.
- **Două numere de telefon.** Numerele care au aceleași cifre, scrise cu alte spații sau cu +40 în față, sunt socotite unul singur. Când documentele dau numere cu cifre diferite, le vezi scrise la fel, grupate ca un număr de mobil sau de fix, iar cifrele prin care diferă sunt marcate, ca să deosebești o greșeală de tastare. Numărul ales intră în documente așa cum e scris în documentul lui.
- **Instruirea periodică pe categorii.** Secțiunea **Instruire** are două carduri, **Instruire SSM** și **Instruire SU**, ca pe pagina clientului: câte un bloc pentru fiecare categorie de personal în care preiei cel puțin un post, cu intervalul și lunile lui, apoi prima lună, zilele și durata, o singură dată. O categorie fără posturi preluate nu apare și nu primește interval la client; intervalul pe care i-l dau documentele revine aici dacă preiei un post din ea. Când documentele nu dau intervalul unei categorii cu posturi, la SSM e ales maximul legal: 6 luni pentru personalul de execuție și 12 luni pentru cel tehnico-administrativ (HG 1425/2006, art. 96). La SU e aleasă valoarea obișnuită: 3 luni pentru execuție și 6 luni pentru tehnico-administrativ. OMAI 712/2005, art. 26, nu dă un maxim pe categorii, ci intervale după ce face personalul: cel mult o lună pentru cel care sprijină serviciile de urgență, 1–3 luni pentru cel care lucrează direct cu mașini și instalații, 3–6 luni pentru personalul auxiliar și 1–6 luni pentru cel cu atribuții de organizare, conducere și control. La SSM și la SU, intervalul ales rămâne de făcut, iar importul nu se poate confirma, până dai clic pe el sau alegi **Alt interval**. Dacă clientul nu are încă program SU, importul îi pune și durata de 2 ore, minimul din OMAI 712/2005, art. 21, și calendarul instruirii SSM, acolo unde documentele SU nu le dau; le vezi pe cardul **Instruire SU** și le poți schimba. Când documentele dau două intervale, alegi unul, fiecare cu documentul lui. O valoare care nu e în listă, de exemplu 45 de minute, nu se poate alege: o vezi marcată „Nu e în listă”, iar dedesubt alegi durata. Ultima zi a instruirii nu poate fi înaintea primei; cardul îți spune ce zi să scrii. La un client existent, unde aplicația și documentele diferă, rămâne valoarea din aplicație dacă nu alegi **În documente** sau, când documentele dau mai multe, una dintre ele; diferența nu te oprește să confirmi importul.

**Schimbă** deschide doar câmpul de pe rândul lui, încadrat și marcat cu „Schimbi acum”; ce salvezi intră în documente în locul valorii din import. La un client nou, lângă CUI apare și **Plătitor de TVA**, ca la un client adăugat de mână. Căsuța e bifată când ANAF arată firma înregistrată în scopuri de TVA, iar un CUI scris cu prefixul RO o bifează la salvare. Pe card, CUI-ul unei firme plătitoare de TVA apare cu prefixul RO. Un câmp care lipsește din documente îl completezi cu **Completează**, iar o întrebare cu da sau nu o lămurești direct din rând.

În ferestrele de modificare ale acestor date, panoul **Din document** arată numele fișierului și pasajul original sub câmpuri. Butonul **Vezi în document** îl deschide în fișierul-sursă, fără să salveze ce ai modificat în formular. La un post de lucru, caseta **Activități desfășurate** folosește toată lățimea ferestrei.

Punctele de lucru, posturile, persoanele cu atribuții, mijloacele de stingere, instalațiile, substanțele periculoase și articolele de echipament au fiecare un comutator în dreapta primului rând. Pornit, se preia. Oprit, nu se creează la client: un rând propus de import se strânge pe loc la nume și „Nu e inclus” (sau „Nu e inclusă”), fără detalii și fără butoane, iar unul pe care l-ai pornit dintr-o casetă se întoarce în caseta lui. Îl pornești din nou oricând. Unele sunt propuse oprite, într-o casetă sub listă care spune de ce: un post doar de conducere a firmei, reprezentantul legal ca lucrător, ce apare doar în pasaje copiate de la altă firmă și echipamentul unui post pe care nu îl preiei. Când pornești unul, intră în listă. O valoare a firmei care pare copiată de la altă firmă are și ea comutatorul pe rândul ei, oprit din start.

Când două pasaje dau valori diferite pentru același punct de lucru sau post, verifică sursa fiecărei variante și alege ce preiei. Alegerea se păstrează dacă modifici alt câmp. Dacă păstrezi o valoare deja completată la client, nu mai trebuie să alegi între variantele din documente. De exemplu, dacă apar două puncte de adunare pentru același depozit, poți alege unul, scrie locul actual sau lăsa câmpul gol.

În **Posturi menționate doar în instrucțiuni** găsești posturi care s-ar putea să nu existe la client. Sunt debifate. Include un post doar după ce verifici că firma îl are. Un interval de instruire SSM scris pentru un post rămâne la acel post chiar dacă nu apare categoria de personal. Durata unei instruiri se propune separat, în minute. Dacă aplicația sugerează categoria după activitate, îți spune de unde vine sugestia.

Dacă imporți pentru un client existent, verifică **Destinație la client**. Acolo vezi la ce punct de lucru vor ajunge datele și dotările. Dacă denumirile doar seamănă, mai multe puncte corespund sau adresa contrazice numele, alegi punctul potrivit înainte de confirmare. Dacă aplicația propune o denumire nouă, dar pasajul din document redă numele unui punct existent, cu sau fără „Punct de lucru” în față, alegi și în acest caz destinația. Dacă punctul lipsește din lista clientului, alege **Adaugă un punct de lucru nou**. Un client poate avea un singur sediu social.

La punctele de lucru, **Adresă** și **Încăperi** sunt afișate separat, pentru verificare. La posturile de lucru vezi separat **Categorie de personal**, **Zona de lucru**, **Activități** și, când postul are un interval propriu, **Interval de instruire**. La responsabili vezi **Funcție**, **Responsabilități** și **Punct de lucru**. Când punctul de lucru este identificat în propunere, numele lui te duce la rândul său din import.

Articolele de echipament sunt numerotate în ordinea afișării. Datele și variantele de scriere folosesc lățimea rândului. Pe un ecran îngust sau cu meniul lateral deschis, butoanele de verificare și modificare trec sub nume. La echipamentul de protecție, **Post** te duce la postul identificat în propunere. **Risc acoperit** este textul preluat din lista de dotare cu echipament, **Alocare** arată modul de acordare, iar **Cantitate** și **Durată** sunt afișate separat când sunt precizate. Riscul acoperit nu este o legătură automată la un factor din evaluarea riscurilor. Cu **Vezi în document** verifici rândul original din lista de echipament.

În **Fișierele importului**, instrucțiunile cu tip cunoscut sunt grupate sub **Instrucțiuni pentru bibliotecă**. Când sarcina este disponibilă, **Vezi IPSSM** sau **Vezi IPSU** o deschide. Celelalte fișiere lăsate deoparte pot fi adăugate cu **Include în citirea clientului**, dacă e cazul.

Același fișier poate completa datele clientului și poate da instrucțiuni proprii și evaluări de risc pentru bibliotecile tale. Verifici și confirmi separat fiecare parte, după ce confirmi clientul.

Numele reprezentantului legal, al persoanei de contact și ale persoanelor cu atribuții le căutăm în toate documentele încărcate, și în cele citite separat pentru bibliotecă, ca instrucțiunile proprii. Când un document scrie numele cu una sau două litere altfel, de exemplu „Ionescu” într-unul și „Ioanescu” în altul, primești ambele scrieri ca variante, fiecare cu fișierul ei și cu **Vezi în document**. La reprezentantul legal și la persoana de contact alegi una dintre ele, ca la orice valoare pe care documentele o dau diferit, sau scrii alta cu **Altă valoare**. La o persoană cu atribuții, rândul ei îți spune „Documentele scriu numele în 2 feluri”, cu numele citit ales din start; dacă cealaltă scriere e cea corectă, o alegi tu.

Pe pagina **Citim documentele** vezi la ce pas a ajuns importul, de la pregătirea și sortarea fișierelor până la citirea și verificarea datelor. După sortare vezi o estimare a numărului de fișiere care vor rămâne la client. Numărul poate scădea dacă la citire găsim scanări ale altei firme. Un fișier poate apărea în mai multe categorii, de exemplu dacă are și datele firmei, și instrucțiuni proprii. Apasă pe **Fișierele importului** ca să vezi lista grupată pe categorii. Citirea continuă cât timp te uiți prin fișiere. Când se termină, apasă pe **Verifică propunerea**. Dacă apar documente ale altei firme, poți porni un alt import cu **Importă separat**.

Dacă imporți pentru un client existent, apasă pe numele lui ca să-i deschizi pagina sau pe **Alte documente** ca să vezi ce are deja în dosar. Fișierele din acest import ajung acolo după confirmare.

După încărcarea fișierelor, poți închide pagina. Citirea continuă în fundal. Cu **Vezi importurile de clienți** deschizi fila **Clienți** din **Importuri AI**. Importul rămâne în listă până confirmi sau renunți. Lista **Clienți** arată doar clienții creați, așa că un client nou din documente apare în ea abia după ce îl creezi. Dacă ai pornit tu importul și lucrezi între timp pe altă pagină din aplicație, îți apare o notificare când propunerea e gata, cu **Verifică propunerea**, sau când citirea s-a oprit.

Toate importurile echipei le găsești pe pagina **Importuri AI**, din meniul lateral, grupate în **De verificat**, **Se citesc** și **S-au oprit**. Cât timp un import te așteaptă la verificare, numărul lor stă lângă **Importuri AI** în meniul lateral, iar pe telefon îl vezi adunat pe butonul care deschide meniul. Vezi [Importuri AI](/clienti/importuri-ai/).

Documentele încărcate rămân la client, în **Alte documente**, pe un rând „Dosar importat pe …”, cu folderele lor. Vezi [Dosarele importate](/clienti/fisiere/#dosarele-importate). Fotografiile fișelor de instruire găsite printre ele sunt păstrate pentru importul lucrătorilor.

### Instrucțiunile proprii din documentație

O instrucțiune poate apărea în orice capitol. Subcapitolele aceleiași activități rămân împreună, chiar dacă fiecare are în titlu „Instrucțiuni specifice”. De exemplu, o instrucțiune poate cuprinde mai multe secțiuni despre echipamentele folosite. Compară textul cu originalul, mai ales când provine dintr-o scanare sau când sfârșitul instrucțiunii e neclar. Adresa, punctul de adunare și programul de instruire care urmează după ultimul articol se verifică la client.

La import, aplicația verifică separat și capitolele numerotate care indică în titlu activitatea și domeniul, SSM sau SU. Dacă găsește astfel o instrucțiune omisă la citire, ți-o propune pentru verificare. Apasă **Vezi în document** și verifică unde se termină ultimul articol, inclusiv rândurile de tabel care îi aparțin.

Când un document Word cuprinde instrucțiuni pentru mai multe firme, aplicația folosește numerotarea automată din Word ca să țină alineatele aceluiași articol împreună. Lasă deoparte pasajele care par să țină de altă firmă. Dacă un astfel de pasaj începe sau se termină în mijlocul unui paragraf sau al unui rând de tabel, aplicația lasă deoparte întregul paragraf sau rând.

Dacă un articol poate fi incomplet, vezi un avertisment chiar și când textul rămas coincide cu o instrucțiune din bibliotecă. Apasă **Vezi în document** și verifică unde încep și unde se termină regulile clientului. La o instrucțiune nouă poți completa textul cu **Editează textul** înainte să confirmi.

Dacă un titlu de secțiune depășește 300 de caractere, îl poți vedea în **Editează textul** împărțit între cuvinte în două sau mai multe titluri consecutive. Textul se păstrează integral, iar numerotarea articolelor rămâne aceeași.

Dacă anexa începe cu numărul ei pe un rând și titlul instrucțiunii pe următorul, aplicația le citește împreună și când sfârșitul e neclar.

Când ultimul capitol din document continuă numerotarea și articolele se pot delimita clar, îl poți citi direct la **Finalul instrucțiunii**, inclusiv când apare într-o notă de final în Word. De exemplu, dacă textul propus se oprește la articolul 80, iar în capitolul următor vezi articolele 81–84, alege **Include capitolul** dacă țin de aceeași instrucțiune sau **Încheie la art. 80** dacă nu țin de ea. Alegerea se salvează și e necesară pentru fiecare astfel de instrucțiune pe care o confirmi.

Dacă incluzi capitolul și ai deja textul complet în bibliotecă, îl folosim pe acela. Dacă ai doar instrucțiunea mai scurtă, textul complet intră în bibliotecă separat. După alegere poți corecta textul din pachet cu **Editează textul**. Dacă l-ai modificat și vrei să schimbi finalul, alege mai întâi **Revino la textul din pachet** în editor. Vei pierde corecturile făcute în editor.

Când numerotarea continuă, dar nu e clar ce articole urmează, primești un avertisment chiar și când textul coincide cu o instrucțiune din bibliotecă. Apasă **Vezi în document** și verifică dacă punctele următoare țin de aceeași activitate. La o instrucțiune nouă le poți adăuga cu **Editează textul**.

O regulă care descrie ce trebuie să treci într-un registru rămâne în instrucțiune. Dacă după reguli urmează un tabel nominal sau un registru cu numele lucrătorilor, textul propus se oprește înainte de titlul lui.

Instrucțiunile proprii din pachet (IPSSM și IPSU) se citesc separat, după ce propunerea clientului e gata, pentru biblioteca ta de [instrucțiuni proprii](/instructiuni/). Pe pagina importului apar sub secțiunile clientului, în grupul **Instrucțiuni proprii**, câte una pentru IPSSM și IPSU, fiecare cu starea ei: _se citește_, _de verificat_, _nimic nou_, _nu s-a putut citi_ sau _confirmat_.

Le poți deschide și verifica de îndată ce sunt citite, dar le confirmi după client, pentru că se aplică la posturile lui: până atunci bara de jos îți amintește să confirmi întâi clientul, iar **Înapoi la propunere** te duce la propunerea lui. Nu te țin pe loc: creezi clientul oricând. Dacă mai ai instrucțiuni de confirmat, după crearea clientului rămâi pe pagina importului, care începe cu ce mai ai de făcut (vezi [După crearea clientului](#după-crearea-clientului)), iar pagina clientului îl arată primul la **Ce e de făcut** și pagina **Firmă și puncte de lucru** începe cu ele, cu **Verifică importul**, până le confirmi. Le poți confirma timp de 14 zile de la crearea clientului; după aceea propunerea expiră și nu mai poate fi schimbată sau citită din nou.

Dacă o instrucțiune nu a putut fi preluată, vezi fișierul și motivul. Verifică în original unde începe și unde se termină instrucțiunea, dacă titlul unei secțiuni cuprinde și text din articol sau dacă mai multe alineate au ajuns pe un singur rând. Dacă un caracter nu poate fi salvat, verifică în original caracterele neobișnuite și rescrie-le când adaugi textul.

Poți adăuga instrucțiunea separat în bibliotecă, cu [Lipește text](/instructiuni/#lipește-text). Verifică împărțirea în articole înainte de salvare. Și aici se aplică aceleași limite pentru o instrucțiune, de 400 de articole și 200.000 de caractere în total, cu cel mult 300 de caractere într-un titlu de secțiune și 20.000 într-un paragraf.

La **Posturi de verificat**, compară ce scrie în tematică cu articolele din document. Adunăm intervalele citate pentru același post, inclusiv cele din luni diferite. Dacă o citare indică un document, un capitol sau un bloc întreg, iar o altă citare indică doar câteva articole din el, îl luăm în calcul în întregime. Când aceeași citare menționează și capitolul, și articolele, dar legătura dintre ele nu e clară, alegi tu instrucțiunile. Dacă numărul capitolului este urmat direct de articole, de exemplu „Cap. XIII Art. 6–7”, verificăm doar acele articole. Dacă articolele citate apar doar în partea comună, dar capitolul indicat conține instrucțiuni pentru o activitate, verifică ce se aplică postului. O introducere fără număr rămâne împreună cu articolele numerotate. Dacă intervalul trece peste o instrucțiune fără numere, verifică ce se aplică postului. Dacă intervalele acoperă doar o parte din instrucțiune sau un număr de la capătul intervalului apare în două instrucțiuni, alegi tu ce se aplică.

Deschide **Vezi tematica**, apoi **Alege instrucțiunile** la postul respectiv. Vezi numerele articolelor din pachet și poți deschide fiecare text cu **Vezi în document**. Bifează doar instrucțiunile care se aplică în întregime, inclusiv dintre cele pe care le ai deja în bibliotecă. Când mai multe texte folosesc aceeași instrucțiune din bibliotecă, o alegi o singură dată pentru post. Dacă o debifezi aici, o scoți de la acest post pentru toate acele texte. Alegerile se salvează pe măsură ce le faci. Cu **Schimbă instrucțiunile** poți reveni asupra lor.

Dacă postul din tematică nu are corespondent la client, alege postul potrivit la fiecare instrucțiune. Pentru cele din bibliotecă, deschide mai întâi **Vezi care e** sau **Vezi care sunt**.

Dacă textul e deja în bibliotecă și nu ai de ales finalul, nu ți se cere din nou. Deasupra listei vezi câte sunt, de exemplu „7 instrucțiuni din pachet sunt deja în biblioteca ta”: la confirmare, posturile primesc instrucțiunea ta. Fiecare instrucțiune nouă sau asemănătoare are un card cu titlul ei și, pe rânduri, ce hotărăști pentru ea, fiecare rând cu butonul lui. Un rând care încă așteaptă o alegere e marcat cu galben, iar sus cardul îți spune ce mai ai de făcut, de exemplu „Mai ai de ales posturile”, sau „Gata de confirmat”. Rândurile sunt:

- **Titlul în bibliotecă**, pe care îl schimbi cu **Redenumește**. Titlul pierde începutul comun („Instrucțiuni proprii … privind”), iar unul scris numai cu majuscule e propus cu literă mare doar la început, cu prescurtări ca SSM, SU, PSI sau EIP păstrate; cel din pachet rămâne scris dedesubt, după „Din document”. Dacă ai deja o instrucțiune cu același titlu, SSM sau SU, sau dacă pachetul are două cu același titlu, propunerea adaugă numele clientului în paranteză, iar la nevoie și un număr. Titlul propus are cel mult 200 de caractere, cât primește biblioteca: unul mai lung e scurtat;
- **Categoria**, pe care o schimbi cu **Schimbă categoria**;
- **Posturile** la care se aplică, după tematica de instruire, cu **Alege posturile** sau **Schimbă posturile**. Fără posturi, instrucțiunea intră doar în bibliotecă;
- **Textul**, cu numărul de articole. **Vezi în document** deschide fișierul la începutul instrucțiunii, iar **Editează textul** deschide textul în formularul instrucțiunii, ca să corectezi un articol sau să scoți numele clientului. Sub el apar avertismentele textului, de exemplu când numerotarea nu s-a putut citi, când un articol din pachet nu are text și a fost lăsat deoparte, când un tabel a fost trecut ca text sau când textul numește clientul.

Comutatorul din dreapta titlului hotărăște dacă preiei instrucțiunea. Oprit, cardul se strânge pe loc la titlu, cu „Nu e inclusă” lângă comutator: instrucțiunea nu intră în bibliotecă și nu se aplică la niciun post. Pornit din nou, cardul revine cu tot ce ai ales la el.

Cardul unei instrucțiuni **asemănătoare** păstrează titlul din pachet, iar rândul **Seamănă cu** numește instrucțiunea din biblioteca ta. **Vezi ce diferă** îți arată articolele adăugate, cele care lipsesc și cele schimbate, cu cuvintele schimbate marcate. La **Ce primesc posturile** alegi **Cea din bibliotecă**, ca posturile să primească instrucțiunea ta așa cum e, sau **Cea din pachet**, ca textul din pachet să intre în bibliotecă separat, cu titlul și categoria lui. Propunerea e „Cea din bibliotecă”, în afară de cazul în care pachetul are articole pe care instrucțiunea ta nu le are; rândul rămâne marcat până alegi tu una dintre ele, chiar și pe cea propusă.

Schimbările se salvează pe măsură ce le faci, cu starea salvării în bara de jos. Bara arată aceeași stare ca în lista importului. Până creezi clientul, mesajul **Creează întâi clientul** îți amintește de ce nu poți confirma încă. Când nu e nimic nou, sarcina spune „Nimic nou în pachet”, iar confirmarea doar aplică instrucțiunile tale la posturi. La confirmare, instrucțiunile noi intră în bibliotecă și toate se aplică la posturile alese; un post care o avea deja nu o primește de două ori.

Dacă citirea nu reușește, vezi motivul și **Citește din nou**. Creditele citirii care nu a reușit îți sunt date înapoi, iar o citire nouă le folosește din nou (25 pentru IPSSM, 10 pentru IPSU), iar clientul și cealaltă parte rămân cum sunt. Totalul importului le arată separat, de exemplu „Importul a folosit 60 de credite AI (25 + 35 pentru instrucțiunile proprii)”.

### Evaluările de risc din documentație

Evaluarea riscurilor din pachet și planul ei de prevenire și protecție se citesc separat, după ce propunerea clientului e gata, pentru biblioteca ta de [evaluări de risc](/evaluari-de-risc/) și pentru fișele de evaluare a riscurilor ale clientului. Pe pagina importului apar în grupul **Evaluări de risc**, după instrucțiunile proprii, cu aceleași stări: _se citește_, _de verificat_, _nimic nou_, _nu s-a putut citi_ sau _confirmat_. Fișele pe care le ai deja în bibliotecă tot îți cer confirmarea, fiindcă ea le scrie pe fișele clientului: sarcina spune atunci „Le ai deja în bibliotecă; confirmă ca să le scriem pe fișele clientului”. _Nimic nou_ apare doar când confirmarea n-ar scrie nimic, nici în bibliotecă, nici la client. Ca și instrucțiunile, le poți verifica de îndată ce sunt citite, dar le confirmi după client, în cel mult 14 zile de la crearea lui; până atunci **Înapoi la propunere**, în bara de jos, te duce la propunerea clientului, iar pagina clientului îți amintește de ele.

Dacă documentele sunt prea lungi pentru o singură citire, aplicația păstrează evaluările și planurile identificate. Din celelalte documente Word citește tabelele, pasajele relevante și pasajele vecine. Dacă textul tot nu încape, vezi motivul în propunere.

Aplicația folosește metoda INCDPM. Dacă documentul folosește altă metodă sau metoda nu e clară, vezi o atenționare. Poți verifica factorii și măsurile citite, iar clasele rămân necompletate. Un factor fără clase apare debifat. Verifică evaluarea înainte de a completa clasele și de a include factorul.

Fiecare evaluare de risc din pachet are un card, cu numele scurt propus pentru bibliotecă și felul ei: post de lucru, grupuri sensibile sau o fișă în afara posturilor, de exemplu „Vizitatori”. Sus, cardul îți spune ce mai ai de făcut sau „Gata de confirmat”, iar deasupra cardurilor vezi la câte evaluări mai ai de ales și câți factori au ceva de verificat. Rândurile cardului sunt:

- **Posturile** cărora li se aplică evaluarea, după titlul ei din document, cu **Schimbă posturile**. O evaluare pentru mai multe posturi se scrie pe fișa fiecăruia. Un titlu care nu numește niciun post al clientului rămâne marcat până alegi postul, cu **Alege posturile**, sau o lași **Doar în bibliotecă**. Evaluarea grupurilor sensibile și celelalte evaluări din afara posturilor merg la fișele clientului cu același nume;
- **Fișa existentă**, când postul are deja o fișă cu factori, de exemplu „Postul are deja o fișă cu 18 factori”: **Adaugă după cei existenți**, **Înlocuiește** sau **Lasă cum e**, care e propunerea;
- **În bibliotecă**, cu numele sub care intră evaluarea. Evaluarea nouă a unui post intră mereu în bibliotecă, ca s-o poți folosi și la alți clienți: rândul spune „Intră ca evaluare nouă, cu numele …” și de unde vine numele. Numele propus spune munca pe care o evaluează fișa, de exemplu „Activități de birou” sau „Lucrări de sudură”; fără un astfel de nume, e locul de muncă din titlul fișei, de exemplu „Birou”, iar când nici acesta nu e scris, postul. Un nume scris numai cu majuscule e propus cu literă mare doar la început, cu prescurtări ca SSM, SU sau EIP păstrate. Un nume care conține numele clientului sau al unei persoane de la client nu e propus. **Redenumește** îl schimbă, cu munca, locul de muncă, posturile și numele din document ca variante de un clic. Un nume pe care biblioteca îl are deja, chiar și la o evaluare arhivată, e propus cu numele clientului după el, de exemplu „Bucătar (Pensiunea Valea Verde)”, iar rândul îți spune de ce, cu **Vezi pe cea din bibliotecă**; un nume luat îl refuză și **Redenumește**, când îl salvezi. O fișă cu aceiași factori și aceleași clase ca o evaluare a ta nu se adaugă din nou: rândul spune „Folosește evaluarea din bibliotecă”, cu **Deschide în bibliotecă**, iar factorii scriși la client se leagă de ea. Una care doar seamănă cu o evaluare a ta are deasupra rândul **Seamănă cu**, cu „Ai deja o evaluare asemănătoare”, câți factori sunt la fel, câți doar în pachet și câți doar în evaluarea ta, iar **Ce diferă** îți arată care sunt, inclusiv cei cu alte clase sau alte măsuri. Alegi **Folosește ce ai**, ca evaluarea ta să rămână cum e, sau **Adaugă ca nouă**, ca fișa din pachet să intre separat, sub numele ei; rândul rămâne marcat până alegi. O fișă copiată în pachet după alta urmează alegerea celei pe care o copiază. Fișa grupurilor sensibile și celelalte fișe din afara posturilor nu țin de un post, așa că rămân doar la client și nu intră în bibliotecă;
- **Sistemul de muncă**: mijloacele de producție, mediul de muncă și expunerea, preluate din document;
- **Factorii**, cu câți se preiau. Sub el vezi factorii de verificat, iar **Arată toți** îi arată pe toți, grupați pe componente. Fiecare are descrierea, grupa, clasele, nivelul calculat, măsurile și câmpurile planului de prevenire, iar în dreapta primului rând un comutator. **Schimbă** deschide factorul în formularul fișei de evaluare a riscurilor, ca să-i schimbi clasele, măsurile sau planul, iar **Vezi în document** deschide fișierul la rândul lui. Un factor oprit nu intră nici în bibliotecă, nici pe fișa clientului. Unul propus de import pe care îl oprești se strânge pe loc la descriere și „Nu e inclus”; unul propus oprit, de exemplu fiindcă îi lipsește o clasă, rămâne deschis, cu ce îi lipsește. Îl pornești din nou oricând; când i-ai oprit pe toți cei propuși, **Include-i pe toți** îi pornește deodată.

Clasele de gravitate și de probabilitate sunt judecata evaluatorului, așa că le preluăm cum sunt scrise și nu le schimbăm noi. Îți arătăm însă, la factor: un nivel tipărit care nu se potrivește cu grila metodei, de exemplu „Nivel în document: 2, după metodă: 3” (fișa ia nivelul grilei), o consecință care ține de altă clasă de gravitate, un factor citit dintr-un PDF („Verifică”), fiindcă dintr-un PDF factorul, măsurile lui și câmpurile planului sunt transcrise, nu copiate, și o persoană numită în câmpurile planului, care rămâne doar pe fișa clientului, nu și în bibliotecă. Când la o fișă cele mai multe niveluri tipărite se potrivesc cu grila doar dacă citești gravitatea în locul probabilității și invers, cardul îți spune „Gravitatea și probabilitatea par inversate în document: verifică clasele”; nici atunci nu le inversăm noi. Persoana care răspunde, din plan, o scriem întreagă când e unul dintre rolurile obișnuite: „Cond. loc munca”, „Responsabil SSM,SU” sau „Serv extern” devin „Conducătorul locului de muncă”, „Responsabilul SSM și SU” și „Serviciul extern de prevenire și protecție”, fiecare o singură dată și în această ordine; ce nu e unul dintre aceste roluri rămâne cum e scris, după ele. Un factor inacceptabil fără nicio măsură îți spune că planul de prevenire nu are măsură pentru el și că nivelul lui cere una. Când pe fișă e trecut un nivel acceptabil, dar clasele dau după grilă un nivel inacceptabil, mesajul le spune pe amândouă, de exemplu „Pe fișă e trecut nivelul 3, dar gravitatea 7 și probabilitatea 2 dau nivelul 4”: de aceea factorul nu are rând în plan. Adaugi o măsură cu **Schimbă** sau verifici clasele. Un factor căruia îi lipsește o clasă, componenta sau grupa rămâne oprit până le alegi cu **Schimbă**; dacă îl pornești înainte, se deschide formularul lui.

Sub **Rânduri fără factor** găsești rândurile din planul de prevenire pe care nu le-am putut lega de un factor. Deschide lista și verifică postul trecut în plan, dacă apare, apoi riscul și măsurile cu **Vezi în document**. Același risc poate apărea la mai multe posturi. Când evaluarea e în PDF și planul în Word, o descriere identică nu este suficientă pentru a prelua măsurile. Aplicația verifică și postul. Dacă nu poate identifica o singură fișă și un singur factor pentru fiecare risc din rând, îl lasă pentru verificare.

- Dacă vezi lângă rând un factor cu o formulare asemănătoare, compară cele două descrieri. Pentru același risc, folosește **Schimbă factorul de pe fișă** ca să completezi măsurile și câmpurile planului. Nu le copiem automat.
- Dacă riscul ține de acest post și lipsește de pe fișă, **Adaugă ca factor** îl preia cu măsurile, termenul și persoana care răspunde din plan. Tu alegi clasele, componenta și grupa.
- Dacă rândul ține de alt post sau nu se aplică, lasă-l în document. Nu intră în import.

Rândurile pe care nu le-am putut pune pe nicio fișă le vezi la sfârșit, sub **Rânduri pe care nu le preluăm**, cu **Vezi în document**; dacă un rând ține de un post, îl adaugi după confirmare pe fișa lui.

Cardul evaluării afișează numele scurt ales pentru ea. **Titlul din document** deschide denumirea completă din sursă, fără să o schimbe.

Bara de confirmare rămâne jos pe ecran cât timp verifici. Arată aceeași stare ca în lista importului, starea salvării și ce mai ai de ales sau de corectat. Până creezi clientul, mesajul **Creează întâi clientul** îți amintește de ce nu poți confirma încă. Mesajele despre alegeri și valori de corectat se actualizează când oprești sau pornești un factor. Dacă biblioteca are deja numele ales sau unui factor inclus îi lipsesc clasele, mesajul de la confirmare numește evaluarea la care ai de schimbat ceva.

La confirmare, evaluările pe care le adaugi intră în bibliotecă, cu factorii, măsurile, textele sistemului de muncă și câmpurile planului ca valori propuse. Factorii incluși se scriu pe fișele de evaluare a riscurilor ale clientului, după alegerea ta pentru fiecare post, iar fișele care lipsesc se creează. Fiecare factor scris la client arată din ce evaluare a bibliotecii vine, așa că **Unde este folosită** e corectă de la început. Evaluarea riscurilor (9.1) și planul de prevenire (10) ale clientului se actualizează apoi ca după orice schimbare a fișelor.

Citirea evaluărilor de risc folosește 15 credite de fiecare dată când le citim. Dacă nu reușește, vezi motivul și **Citește din nou**, iar creditele citirii care nu a reușit îți sunt date înapoi. Totalul importului le arată separat, de exemplu „Importul a folosit 75 de credite AI (25 + 35 pentru instrucțiunile proprii + 15 pentru evaluările de risc)”.

### După crearea clientului

După ce creezi sau completezi clientul, rămâi pe pagina importului. Dacă pachetul avea instrucțiuni proprii sau evaluări de risc pe care nu le-ai confirmat încă, pagina începe cu **Ce mai ai de făcut**: ziua până la care le poți confirma, de exemplu „Până pe 19 noiembrie · mai ai 14 zile”, apoi câte un rând pentru IPSSM, IPSU și evaluările de risc, fiecare cu ce e de verificat și cu butonul care te duce la el: **Verifică IPSSM**, **Verifică IPSU** sau **Verifică evaluările**. O parte care încă se citește sau a cărei citire s-a oprit își arată starea în rând, iar butonul ei e **Vezi IPSSM**, **Vezi IPSU** sau **Vezi evaluările**. Dedesubt, la **Gata**, sunt datele clientului, cu **Deschide clientul**, și ce ai confirmat deja, fiecare cu **Vezi**. Ce n-ai confirmat în cele 14 zile apare separat, la **Au expirat**.

Când nu mai ai nimic de confirmat, pagina spune „Importul e încheiat.” și ce s-a preluat, de exemplu „Datele clientului, instrucțiunile și evaluările de risc sunt preluate. Poți genera documentația clientului.”, cu **Deschide clientul**. Sub ea, la **Ce am preluat**, vezi datele clientului și fiecare parte confirmată.

La importurile unui client revii oricând din pagina lui **Firmă și puncte de lucru**. Un import cu părți de verificat e primul lucru de pe pagină, cu câte părți mai ai și până când, de exemplu „2 părți de verificat până pe 19 noiembrie”, și cu **Verifică importul**. Celelalte sunt la sfârșitul paginii, sub **Importuri AI**, cel mai nou primul, cu ziua, cine l-a pornit, dacă a creat sau a completat clientul, câte fișiere a avut și cum s-a încheiat: **Încheiat** sau, când a trecut termenul, „Instrucțiunile au expirat” ori „Evaluările au expirat”. Rândul deschide pagina importului. Vezi [Importurile AI](/clienti/detalii/#importurile-ai).

## Importul lucrătorilor din fișe

Documentația nu are lista lucrătorilor. Oamenii, cu CNP-ul, data angajării și toate instruirile lor, sunt pe fișele individuale de instruire. Importul lucrătorilor le citește din fotografii și îți propune lucrătorii clientului, cu instruirile și testele de pe fișe.

### De unde pornești

Importul lucrătorilor pornește din pagina **Lucrători** a unui client sau de pe pagina **Importuri AI**, din tabul **Lucrători**, cu **Import nou**, unde alegi întâi clientul. Pe pagina clientului ai trei căi:

- **Adaugă manual**: completezi tu datele unei persoane, fără AI;
- **Adaugă cu AI din fișele găsite**, cu numărul de fotografii: deschide încărcarea cu fotografiile de fișe găsite la importul documentației deja adăugate;
- **Adaugă cu AI din fotografii noi**: încarci tu fotografiile. Când nu există fișe găsite în documentație, butonul se numește **Adaugă cu AI din fișe**.

La un client fără lucrători, cele trei căi apar ca trei carduri în locul listei. La un client cu lucrători, sunt butoane deasupra listei.

Dacă clientul nu are încă posturi de lucru, încărcarea îți recomandă să imporți întâi documentația: ea aduce posturile, iar lucrătorii intră direct pe ele. Poți merge și mai departe, cu **Continuă fără posturi**, și adaugi posturile pe parcurs.

### Fișele găsite în documentație

Când documentația importată a unui client conține fotografii de fișe de instruire, aplicația ți le oferă cât timp niciun import de lucrători nu le-a folosit: pe pagina **Lucrători** a clientului, ca a doua cale, și pe pagina de încărcare, „Din documentația importată pe …”, cu **Adaugă-le**. Astfel le găsești și dacă ai pornit de la fotografii noi.

O fotografie găsită se citește și se păstrează la fel ca una încărcată de tine. Dacă importul care a luat-o e abandonat sau se oprește, ți se oferă din nou.

### Ce fotografiezi

Fotografiezi fișele individuale de instruire pe hârtie ale fiecărui lucrător:

- fișa SSM și fișa SU, fiecare cu fața și verso-ul;
- fiecare pagină de continuare a tabelului instruirilor periodice;
- declarația privind traseul de deplasare, dacă e pe o pagină separată.

O pagină pe fotografie, întreagă, dreaptă și clară, cu rubricile de semnătură vizibile. Ordinea nu contează: după citire, aplicația grupează paginile pe persoane. Ține însă toate paginile unei persoane în același import.

Poți încărca fotografii JPG, PNG și HEIC, PDF-uri scanate, un folder sau o arhivă ZIP. Arhiva o deschide aplicația înainte de încărcare, așa că vezi ce intră; o arhivă 7z sau RAR o dezarhivezi întâi și tragi folderul. Ce nu e fotografie sau PDF e pus deoparte și nu se încarcă. O fotografie sau un PDF ales de două ori, chiar sub alt nume, se încarcă, se citește și se socotește o singură dată: copia apare la „Puse deoparte, nu le citim”, cu fișierul pe care îl repetă. Când scoți un fișier, îi scoți și copiile. Fotografiile le micșorăm înainte de încărcare, ca să urce mai repede.

Fotografiile alese apar ca miniaturi numerotate. Apasă pe una ca să vezi dacă fișa se citește. Treci la următoarea cu butoanele de jos sau cu săgețile tastaturii. Scoți o fotografie greșită cu **Scoate fotografia** în fotografia deschisă. Pe calculator poți folosi și semnul de închidere din colțul miniaturii, care apare când treci cu mouse-ul peste ea. Numărul fotografiilor și totalurile se actualizează pe loc, iar o fișă găsită în documentație, odată scoasă, îți rămâne oferită cu **Adaugă-le**. PDF-urile și, în cele mai multe browsere, fotografiile HEIC nu se pot arăta înainte de încărcare, dar se citesc la fel ca celelalte.

### Cât intră într-un import

Într-un import de lucrători intră cel mult 500 de fotografii sau pagini PDF, cel mult 25 MB un fișier și 1 GB în total. Pe pagina de încărcare vezi câte fotografii ai ales și cât ocupă; când te apropii de una dintre limite, vezi și cât ai folosit din fiecare.

Fotografiile JPG și PNG se socotesc după ce le micșorăm, așa că o fotografie mare nu e oprită când o alegi, iar totalul îl vezi aproximativ, de exemplu „cam 250 MB”. Dacă o fotografie are tot peste 25 MB după micșorare, îți spunem care e. Un PDF sau o fotografie HEIC de peste 25 MB e pusă deoparte de cum o alegi.

Un client mai mare îl imporți în mai multe importuri, cu fișele fiecărei persoane în același import. Un import făcut mai târziu completează lucrătorii creați de cel dinainte, ca pe orice lucrător pe care clientul îl are deja.

### Citirea fișelor

După **Încarcă și citește**, pe pagina **Citim fișele** vezi trei pași. Aplicația pregătește fișierele, citește fișele, apoi grupează paginile pe persoane și verifică datele. O bifă pe miniatură arată că fișierul a fost citit. Dacă ai încărcat și PDF-uri, numărătoarea este pe fișiere. Un PDF cu mai multe pagini se numără o singură dată. Apasă pe o fotografie ca să o vezi mărită.

După încărcarea fișierelor, poți închide pagina. Citirea continuă în fundal. Cu **Vezi importurile de lucrători** deschizi fila **Lucrători** din **Importuri AI**. Cât timp se citesc fișele, deasupra listei din pagina **Lucrători** a clientului vezi un rând cu câte fotografii s-au citit și **Vezi importul**. Când persoanele sunt gata de verificat, rândul spune câte te așteaptă, cu **Continuă importul**. Dacă ai pornit tu importul și lucrezi între timp pe altă pagină din aplicație, îți apare o notificare când fișele sunt citite, cu câte persoane te așteaptă și **Verifică persoanele**, care te duce direct la ele.

O pagină ajunge la o persoană după CNP, dacă cifra lui de control se potrivește; fără un CNP valid, după nume, chiar dacă e scris puțin diferit pe pagini sau cu prenumele înaintea numelui; fără CNP și fără nume, după marcă. Două prenume care diferă doar printr-o literă la sfârșit, ca Daniel și Daniela, sau doar prin terminația de feminin, ca Alexandru și Alexandra, sunt două persoane, de exemplu un soț și o soție cu același nume de familie. Două pagini cu același nume, dar cu date de naștere diferite, scrise pe fișă sau citite din CNP, rămân la persoane diferite; o singură cifră diferită sau ziua și luna citite una în locul celeilalte nu le despart, pentru că pot fi o greșeală de citire. Pe o pagină cu CNP valid contează data din CNP. Invers, aceeași dată de naștere ține la un loc paginile unei persoane chiar dacă numele ei e citit greșit în mai multe litere pe una dintre ele. Paginile cu nume, CNP sau marcă se grupează primele, oricare ar fi ordinea în care le-ai încărcat. O pagină de continuare fără niciunul dintre ele merge apoi la persoana a cărei funcție o scrie, în coloana „Specialitatea” sau „Ocupația”, și e semnalată „O pagină pusă după funcție”. Dacă pagina nu scrie funcția sau funcția nu arată spre o singură persoană, merge după pagina dinaintea ei, în ordinea încărcării, și e semnalată „O pagină pusă după ordine”.

## Lista persoanelor

**Verifică lucrătorii propuși** e împărțită în secțiuni: **Posturi de lucru**, **Locuri de muncă** (doar când clientul are mai multe și fișele nu se potrivesc exact), **Persoane** și **Fotografii neatribuite**. Fiecare secțiune spune în dreapta ce mai are de făcut, de exemplu „3 de hotărât”, „7 de verificat” sau „2 de atribuit”, ori **Gata**.

**Posturi de lucru** și **Locuri de muncă** arată funcțiile și locurile scrise pe fișe care nu se potrivesc exact cu ale clientului, fiecare cu persoanele care o au. Ce hotărăști acolo se aplică tuturor celor care au același text pe fișă, așa că nu se mai cere la fiecare persoană. Dacă clientul nu are încă niciun post, secțiunea îți spune asta, iar **Adaugă postul** îl creează pe cel scris pe fișe.

În **Persoane**, fiecare rând arată postul, data angajării, câte instruiri și câte fotografii are persoana și, alături, ce are de hotărât pe fișele ei, de exemplu „2 de hotărât: Domiciliul și funcția diferă între fișe · Lipsește data la o instruire”. Semnalările care nu opresc nimic, ca „O pagină pusă după ordine”, apar dedesubt. Printre ele, „Preluare consemnată pe fișă: 03.10.2022” arată că pe una dintre fișe e scrisă de mână ziua în care un nou serviciu de prevenire a preluat clientul; pe pagina persoanei o vezi deasupra instruirilor, cu precizarea că instruirile dinainte au fost făcute sub alt serviciu de prevenire. Dacă ziua preluării nu se citește întreagă sau e în viitor, nota e doar „Preluare consemnată pe fișă”, iar pe pagina persoanei vezi rândul așa cum e scris pe fișă. Un clic pe rând deschide pagina persoanei. Persoanele sunt grupate așa:

- **Cu ceva de hotărât**: au pe fișele lor ceva de ales sau de completat;
- **Așteaptă doar postul**: nu au nimic de hotărât pe fișe, doar postul sau locul de muncă hotărât mai sus;
- **Încă nedeschise**: nu au nimic de hotărât; devin verificate când treci de pe pagina lor la următoarea;
- **Verificați**: o persoană cu ceva de hotărât devine verificată după ce ai hotărât. Redevine de verificat când o corectură, o pagină pe care i-o dai sau o alegere îi lasă din nou ceva de hotărât;
- **Lăsați deoparte**: nu se creează și nu se numără printre cei de verificat. Aici e și cine a plecat din firmă, cât timp nu-l preiei cu comutatorul lui.

Comutatorul din dreapta fiecărui rând e același cu cel de lângă numele persoanei, pe pagina ei: oprit, o lasă deoparte, iar rândul se strânge la nume, cu „Nu e inclus”; pornit din nou, o ia înapoi la verificat.

Jos, o bară rămâne mereu pe ecran. Arată ce mai e de făcut, de exemplu „3 posturi de hotărât”, „5 persoane cu ceva de hotărât” sau „2 fotografii de atribuit”; un clic pe una te duce la secțiunea ei. Tot acolo vezi că alegerile s-au salvat, câte persoane ai verificat, până când se păstrează importul, **Creează lucrătorii…** și **Continuă cu …**, care te duce la următoarea persoană de verificat. Pe telefon, cât timp scrii, bara păstrează doar ce e de făcut.

### Fotografiile neatribuite

O pagină pe care aplicația nu o poate lega de nicio persoană apare în **Fotografii neatribuite**, cu felul paginii și ce rânduri s-au citit pe ea. Un clic oriunde pe rând deschide atribuirea: o dai unei persoane de pe fișe sau o lași deoparte. O pagină lăsată deoparte nu ajunge la fișierele nimănui.

Un clic pe miniatură deschide fotografia mare, peste pagină; treci la celelalte fotografii neatribuite cu butoanele de jos sau cu săgețile tastaturii, iar **Atribuie…** deschide atribuirea chiar pentru fotografia pe care o vezi. Și în fereastra de atribuire, **Deschide mare**, de lângă butoanele de mărire, o deschide mare.

## Pagina unei persoane

Pagina unei persoane are o singură coloană: sus numele, cu postul, data angajării, câte instruiri și câte fotografii are, apoi **De hotărât**, **Datele de pe fișe**, pe trei grupuri, și instruirile, pe domenii. Comutatorul de lângă nume spune dacă persoana intră în import: oprit, o lasă deoparte, cu „Nu e inclus”; pornit din nou, o ia înapoi la verificat. La confirmare se creează doar persoanele incluse și verificate; cele încă de verificat rămân în afara importului. Sub nume vezi clientul pentru care imporți, iar în dreapta lui, „Persoana 3 din 8” și săgețile de lângă el te duc la persoana anterioară sau la următoarea. Săgeata din stânga numelui te întoarce la import.

Fotografiile persoanei stau în bara de jos, numerotate. Conturul arată fotografia deschisă ultima dată sau, când ajungi la o secțiune, prima ei fotografie. Când secțiunea de pe ecran trimite la puține fotografii, cel mult cinci și sub 40% dintre ele, acestea sunt subliniate; altfel nu e subliniată niciuna. Când treci cu mouse-ul peste o fotografie sau ajungi la ea cu tastatura, o vezi puțin mai mare, cu felul paginii. Cu tastatura, banda e un singur pas: săgețile trec de la o fotografie la alta, iar Enter o deschide. Un clic pe ea o deschide mare, peste pagină, cu butoanele de mărire; treci la celelalte cu săgețile de sub ea, cu săgețile tastaturii sau cu un clic pe banda de dedesubt, iar pe telefon și glisând stânga-dreapta. Când nu încap toate, banda se derulează, cu „17 din 30” lângă ea. Numerele de lângă variante, rânduri și titlurile secțiunilor deschid și ele fotografia lor.

Deschisă din numărul de lângă o valoare, fotografia îți arată unde e scrisă valoarea pe fișă: restul fotografiei e întunecat, locul valorii rămâne luminat, cu un chenar verde deschis, iar fotografia se mărește și se mută ca să-l vezi. La un rând de instruire e luminat tot rândul, iar la o variantă de la **De hotărât**, locul ei pe fiecare fotografie pe care apare. E luminat ce scrie pe fișă, chiar dacă ai schimbat valoarea între timp. Ca să vezi toată fotografia, apasă **Luminează tot**, deasupra butoanelor de mărire; apasă din nou ca să revii. Deschisă din bandă, sau când treci la altă fotografie decât a valorii, fotografia apare întreagă, fără nimic luminat. La fel o vezi și când nu am găsit locul valorii pe ea, de exemplu în primele minute după ce fișele sunt citite.

Numerele de lângă o variantă deschid fotografia mare cu alegerea ei alături. Alegi varianta chiar acolo: eticheta „de hotărât” scade pe loc și apare „Aleasă”. Fotografiile pe care apare varianta aleasă sau cea de sub mouse sunt subliniate în banda de sub fotografie. **Mai departe: …** te duce la următoarea alegere deschisă, cu fotografia ei; la ultima, **Gata, închide** închide fotografia. O valoare scrisă la **Altă valoare** se folosește și când apeși **Mai departe**, fără **Folosește**; dacă n-ai scris nimic, alegerea rămâne deschisă și treci mai departe. Ca să schimbi o alegere făcută, alegi altă variantă. Dacă ștergi valoarea scrisă la **Altă valoare** și apeși **Mai departe**, alegerea se redeschide. Când o alegere nu s-a putut salva, vezi asta chiar lângă ea, cu **Salvează din nou**.

O fotografie deschisă din bandă arată alături **Pe această fotografie**: alegerile, rândurile de instruire și testele de pe pagină care trimit la ea, primele cinci, apoi **Încă …**. Cu mouse-ul, rândul de sub cursor își subliniază fotografiile, iar un clic îl deschide: o alegere, chiar lângă fotografia mare, un rând de instruire, pe pagină. Pe telefon, prima atingere subliniază, a doua deschide. Tot pe telefon, alegerea stă sub fotografie; cât scrii, banda se ascunde, iar **Mai departe** rămâne deasupra tastaturii.

Tot în bară, eticheta „4 de hotărât” te duce, la fiecare clic, la următorul lucru de hotărât de pe pagină; când nu mai e nimic, arată **Gata**. Sub ea vezi starea salvării: „Salvat în propunere”, „Se salvează…” sau „Ultima schimbare nu s-a salvat.”, cu **Salvează din nou**. **Persoana următoare** te duce la persoana următoare; la ultima persoană, **Înapoi la listă** te duce înapoi la listă. Când treci mai departe, persoana fără nimic de hotărât e marcată verificată. Pe telefon, cât timp scrii, bara păstrează doar eticheta și starea salvării.

La **Datele de pe fișe**, fiecare rând are în față un semn: bifa verde arată o valoare în regulă, punctul galben ceva de hotărât sau de completat, iar liniuța gri un câmp gol, care nu e obligatoriu și rămâne „Necompletat”. Lângă titlul cardului vezi câte lucruri mai ai de hotărât pe el. O valoare citită greșit o corectezi cu un clic pe rândul ei sau cu butonul **Modifică** al grupului ei. Ce scrii în fereastră înlocuiește valoarea citită de pe fișă: rândul arată apoi eticheta „Modificat de tine” și, dedesubt, ce scria pe fișă, de exemplu „De pe fișă: Manager busines developement”. Domiciliul, funcția și traseul spre locul de muncă se văd întregi, pe câte rânduri e nevoie, dar rămân un singur text: Enter salvează, ca în celelalte câmpuri, iar un rând nou dintr-un text lipit devine spațiu.

Ca să fie creat, un lucrător are nevoie de nume, prenume, funcția din contract, data angajării și un post. Când una dintre ele lipsește de pe fișe, rândul ei spune „Lipsește de pe fișe. E obligatoriu pentru crearea lucrătorului.” Emailul și telefonul nu sunt obligatorii: le scrii când îl inviți în portal. Când fișele aceleiași persoane scriu valori diferite, de exemplu două date ale angajării, la **De hotărât** alegi una dintre variante, fiecare cu numerele fotografiilor pe care apare (cel mult două, apoi „+N”), sau, dacă niciuna nu e cea corectă, **Altă valoare**, unde o scrii tu și apeși **Folosește**. Varianta aleasă rămâne pe pagină până treci la altă persoană, așa că o poți schimba oricând. Domiciliul scris o dată cu județul și o dată fără, cu sau fără „str.”, „nr.” sau „mun.”, cu alte virgule, fără diacritice sau cu părțile în altă ordine e o singură adresă, iar lucrătorul o primește în varianta cea mai completă. Alegi doar când adresele diferă prin localitate, stradă, număr, bloc, scară, etaj sau apartament, ori când una are bloc sau apartament și cealaltă nu, pentru că poate fi o mutare. Data angajării se ia de pe fișa SSM sau din declarația privind traseul. Fișa SU scrie de obicei admiterea la lucru cu o zi sau două mai târziu, după instruirea ei la locul de muncă, așa că data ei se folosește pentru angajare doar când celelalte pagini nu scriu niciuna; ea rămâne oricum la instruirea SU la locul de muncă, ca „Admis la lucru”.

### Postul de lucru

Funcția scrisă pe fișă e potrivită cu posturile clientului:

- când se potrivește exact cu un post, lucrătorul îl primește fără să te întrebe;
- când seamănă cu un post, ți-l propune, iar tu îl confirmi sau alegi altul;
- când nu seamănă cu niciunul, alegi un post existent sau **Adaugă un post nou** (**Adaugă postul**, când clientul nu are încă niciun post), care deschide aceeași fereastră ca pe pagina **Posturi și riscuri**.

Aceeași funcție scrisă pe fișele mai multor persoane o hotărăști o singură dată, pentru toate. Funcția de pe fișă rămâne funcția din contract a lucrătorului. Importul nu creează niciodată un post fără să-l alegi tu.

### Locul de muncă

Locul de muncă scris pe fișă e tratat ca postul: dacă se potrivește cu un loc de muncă al clientului, lucrătorul îl primește; dacă nu se potrivește sau fișa nu scrie niciunul, alegi tu, o singură dată pentru toți cei cu același text. La un client cu un singur loc de muncă nu te întreabă nimic.

Poți alege și **Fără loc de muncă deocamdată**. Lucrătorul se creează, iar locul îl completezi după; până atunci, fișa lui individuală îl arată ca lipsă, când clientul are mai multe puncte de lucru.

### CNP-ul de pe fișă

CNP-ul citit e verificat după cifra de control și după data nașterii. Când o cifră nu se citește și data nașterii o lămurește, aplicația îți propune CNP-ul corectat. Altfel îl scrii tu sau alegi **Lasă fără CNP** și îl completezi mai târziu, pe pagina lucrătorului.

Un CNP valid, dar greșit, îl corectezi la **Date personale**. Un CNP a cărui cifră de control nu se potrivește nu e folosit nici la gruparea paginilor, nici la găsirea unui lucrător existent.

### Un lucrător pe care clientul îl are deja

O persoană cu același CNP ca un lucrător al clientului, sau cu același nume și aceeași dată a nașterii, nu se dublează: importul îl completează. Câmpurile goale se umplu de pe fișă, iar o valoare care diferă de cea din aplicație apare la **Diferă de aplicație**, unde valoarea din aplicație rămâne dacă nu alegi **Folosește valoarea de pe fișă**. Domiciliul de pe fișă care e aceeași adresă cu cea din aplicație, scrisă doar cu mai multe sau mai puține detalii, ca mai sus, nu apare acolo.

O persoană fără un CNP valid și fără data nașterii, de obicei cu paginile de continuare aduse de un import ulterior, îți e propusă ca lucrătorul clientului cu același nume, dacă e unul singur. Confirmi că e el sau alegi că e altă persoană, care se creează ca lucrător nou. Două persoane din import nu pot completa același lucrător.

O instruire de pe fișă care e deja în aplicație, același domeniu, același fel și aceeași zi, nu se adaugă a doua oară. Vezi câte sunt și le poți afișa.

### Cine a plecat din firmă

O fișă cu data încetării e propusă cu comutatorul de lângă nume oprit, iar cardul plecării îți spune ce înseamnă. Pornește-l dacă vrei să-l ai în evidență: îl preluăm ca fost lucrător, cu instruirile lui, și apare la **Foști**. Dacă treci la persoana următoare fără să-l pornești, rămâne lăsat deoparte. Dacă ștergi data încetării înainte să treci mai departe, persoana e propusă inclusă, ca lucrător actual; dacă era deja lăsată deoparte, o iei înapoi cu comutatorul de lângă nume. Dacă scrii o dată a încetării la cineva verificat, care nu e deja lucrător al clientului, e lăsat deoparte până îl preiei.

Când persoana se potrivește cu un fost lucrător al clientului, vezi asta pe pagina ei. Dacă fișa scrie o dată a angajării de după plecarea lui, persoana a fost reangajată, iar în aplicație o reangajare e un lucrător nou (vezi [Reangajarea](/clienti/angajati/plecare/#reangajarea)). Importul nu reactivează fostul lucrător, iar persoana are ceva de hotărât până alegi una dintre:

- o creezi ca lucrător nou; importul nu-i trece CNP-ul și marca fostului lucrător, iar după import le poți completa pe rândul nou;
- corectezi data angajării, dacă a fost citită greșit;
- o lași deoparte.

### Rândurile de instruire

Se preiau toate instruirile de pe fișă, nu doar cele de care depinde termenul: introductiv-generală, la locul de muncă, periodice și suplimentare, cu ziua, durata, cine a instruit, funcția lui și materialul, așa cum le scrie fișa. Ce nu e scris pe fișă rămâne necompletat și nu se ia de nicăieri altundeva: tabelul instruirilor periodice al fișei nu are o rubrică pentru numele instructorului, iar o instruire de acum câțiva ani a fost adesea ținută de alt serviciu de prevenire decât cel de azi. În locul valorii lipsă vezi „nume neînscris pe fișă”, „necompletat pe fișă” sau „necompletată pe fișă”. Dacă știi valoarea, o scrii cu creionul rândului; altfel instruirea se preia așa, fără să oprească nimic. „Admis la lucru”, cu ziua și cine l-a admis, merge la instruirea la locul de muncă. Un rând îl corectezi cu un clic pe el sau cu creionul lui ori îl scoți oprind comutatorul din dreapta lui. Un rând propus de import se strânge atunci pe loc la felul și data instruirii, cu „Nu e inclusă”; unul propus oprit, de exemplu nesemnat, rămâne deschis, cu motivul. Îl pornești din nou oricând. Testul la angajare și testul anual au și ele comutatorul lor.

Unele rânduri poartă o etichetă:

- **Doar luna pe fișă**: fișa scrie doar luna și anul; ziua devine prima zi a lunii;
- **Nesemnat pe fișă**: rândul e completat, dar rubrica de semnătură e goală; e propus oprit și se preia doar dacă îl pornești;
- **Semnătura nu se vede clar**: verifică pe fotografie.

O durată scrisă în ore, de exemplu „8 ore” sau „1h30”, e citită în minute. Sunt semnalate, dar nu opresc nimic:

- o instruire SSM periodică cu altă durată decât 60, 90 sau 120 de minute;
- o instruire SSM la angajare sau suplimentară mai scurtă de o oră, cât cer normele cel puțin (HG 1425/2006, art. 80¹);
- o instruire SU la angajare mai scurtă de 8 ore, cât cer normele (OMAI 712/2005, art. 13 și 18);
- o instruire SU periodică mai scurtă de 2 ore (OMAI 712/2005, art. 21);
- o instruire SU suplimentară mai scurtă de 15 minute;
- o dată dinaintea angajării.

Se preiau așa dacă nu le schimbi. O instruire cu data în viitor, fără dată sau, la cea suplimentară, fără motiv trebuie corectată.

Testul anual SU consemnat în tabelul instruirilor periodice devine un rezultat de test. OMAI 712/2005 cere atât instruirea periodică (art. 21), cât și, anual, o verificare pe bază de teste, consemnată în fișa individuală (art. 30). Un rând care consemnează doar testul devine numai rezultatul testului. Un rând în care testul e scris împreună cu instruirea periodică din aceeași zi, de exemplu cu materialul predat urmat de „Testare”, devine amândouă: instruirea periodică, printre celelalte rânduri, și testul anual, sub ele, fiecare cu comutatorul lui. Dacă aplicația are deja instruirea din acea zi, rândul ei nu mai apare, dar testul scris pe el ți se propune în continuare. Ziua rândului e și a testului, așa că o corectezi o singură dată. Dacă testului nu i s-a citit ziua, o ai de completat: alege creionul testului anual. Un test fără examinator scris pe fișă se preia fără examinator, cu „nume neînscris pe fișă”; dacă fișa scrie doar numele sau doar funcția examinatorului, completezi și cealaltă valoare.

**După import** îți arată cum va arăta instruirea lucrătorului în aplicație cu alegerile de acum: starea, ultima instruire periodică și testul la angajare. Rândurile mai multor persoane cu același domeniu, același fel, aceeași zi, același instructor cu aceeași funcție, același verificator (un nume scris o dată cu „dl.” sau cu PFA după el e al aceleiași persoane), aceeași durată și același material devin o singură instruire în **Instruiri ținute**, cu toți participanții ei. Altfel devin instruiri separate în aceeași zi.

### Testul la angajare verificat pe fișă

Instruirea la angajare se încheie cu testul. În SSM, rezultatul se consemnează în fișă (HG 1425/2006, art. 89 alin. (1) și (2)); în SU, cei instruiți sunt verificați pe bază de teste la sfârșitul instructajului introductiv general și înainte de admiterea definitivă la lucru (OMAI 712/2005, art. 14 și 20). Pe fișă, cel care a verificat cunoștințele semnează în rubrica „Verificat”. Când semnătura lui se vede, importul înregistrează testul la angajare ca promovat pe hârtie, cu el ca examinator: testul SSM din blocul fișei SSM, testul SU din blocul fișei SU. Testul ia ziua rândului semnat, așa cum o lași după corecturi, și urmează paginile când le muți de la o persoană la alta.

Când semnătura nu se vede, vezi „Testul la angajare nu a putut fi verificat pe fișă: semnătura nu se vede clar sau lipsește.” Dacă semnătura e pe original, pornește comutatorul de la **Testul la angajare: verificat pe fișă** și, dacă îl știi, scrie examinatorul care nu s-a citit. Altfel, lucrătorul ajunge cu testarea în starea **Neverificat pe fișă** (vezi [Starea testării](/clienti/angajati/#starea-testării)), iar rezultatul îl poți înregistra și mai târziu, pe pagina lui.

## Salvarea și cele 14 zile

Tot ce verifici și schimbi se salvează pe loc. Poți închide pagina și continua mai târziu: importul deschis apare pe un rând deasupra listei din pagina **Lucrători** a clientului, de exemplu „Un import din fișe așteaptă verificarea: 9 persoane, până pe 2 dec.”, cu **Continuă importul**.

Un import la care nu mai lucrezi se păstrează 14 zile de la ultima schimbare; data o vezi pe rândul din pagina **Lucrători** și în bara de jos a importului, „Se păstrează până pe …”. După aceea se oprește, iar fotografiile încărcate se șterg după încă 14 zile. La fel se întâmplă când alegi **Renunță la import**: nu se creează și nu se modifică niciun lucrător. Separat, păstrăm o copie a fiecărui import 12 luni de la încheierea lui, ca să îmbunătățim citirea documentelor, așa cum descrie acordul de prelucrare a datelor; la ea avem acces doar noi.

## Crearea lucrătorilor

Lucrătorii se creează o singură dată, la final, cu **Creează lucrătorii…** din bara de jos; butonul se poate folosi după ce ai verificat cel puțin o persoană. Fereastra îți arată ce se adaugă: lucrătorii noi, cei existenți care se completează, foștii lucrători preluați, instruirile ținute, testele la angajare verificate pe fișă și fotografiile. Arată și ce rămâne de făcut după: emailurile și telefoanele lipsă, testele neverificate pe fișă, traseele de deplasare lipsă și valorile neobișnuite. Dacă la creare o valoare tot nu se poate salva, fereastra le numește pe toate cele refuzate, nu doar prima, iar tu le corectezi pe paginile persoanelor și încerci din nou.

Poți crea lucrătorii și înainte să-i verifici pe toți. Fereastra îi numește pe cei încă de verificat: ei și cei lăsați deoparte rămân în afara acestui import, iar un import nou îi poate aduce mai târziu. Nu poți crea doar o parte acum și restul din același import.

## După import

Lucrătorii apar în lista clientului, cu instruirile, testele și starea lor calculată ca la orice lucrător. Pe pagina **Lucrători** vezi câți au fost creați și ce urmează.

Fiecare lucrător are pe tabul **Documente** un folder „Fișe importate pe …” cu fotografiile fișelor lui. Dintr-un PDF scanat cu fișele mai multor persoane, fiecare lucrător primește doar paginile lui, ca imagini, iar PDF-ul întreg rămâne o singură dată la fișierele clientului, în **Alte documente**.

Instruirile importate apar ca **Transcrisă de pe fișă**, semnate de mână, iar deschise, cu rândul „Semnat pe hârtie: …”, cu rubricile semnate pe fișă. Pentru ele nu se cere nicio semnătură, nici în aplicație, nici în portal, iar pe fișa individuală din aplicație apar cu mențiunea „transcris; semnat pe hârtie”. Sub titlul fișei scrie atunci că rândurile cu mențiunea „transcris” sunt copiate de pe fișa pe hârtie și că originalul, cu semnăturile, se păstrează la angajator. Instruirile ținute de acum înainte se semnează ca de obicei.

### Originalele rămân la client

Ce ai în aplicație e o transcriere a fișei, nu un înlocuitor al ei. Fișa de instruire individuală pe hârtie rămâne originalul semnat: o păstrează conducătorul locului de muncă, la client, de la angajare până la încetarea raporturilor de muncă (HG 1425/2006, art. 81 alin. (4) și (5)); de fișa SU răspunde tot conducătorul locului de muncă (OMAI 712/2005, art. 50). Normele nu prevăd înlocuirea fișei pe hârtie cu o transcriere a ei, așa că originalul rămâne la client.

### Nicio instruire și niciun test de refăcut

Lucrătorii importați lucrează deja la client, așa că nu li se cere din nou instruirea la angajare. Instruirea introductiv-generală se face la angajare, la detașarea sau delegarea unui lucrător de la altă firmă și pentru lucrătorul pus la dispoziție de un agent de muncă temporară (HG 1425/2006, art. 83). Schimbarea prestatorului SSM sau transcrierea fișelor nu e niciunul dintre aceste cazuri.

Nici testul la angajare nu li se mai cere: testul care a încheiat o instruire la angajare de pe hârtie s-a dat pe hârtie (HG 1425/2006, art. 89; OMAI 712/2005, art. 14 și 20). Nu apare în portal și nu se numără pe **Dashboard**. Starea testării unui lucrător importat e, pe fiecare domeniu, **Promovat**, **Neverificat pe fișă** sau, în SU, **Anual scadent**; e **Fără test** în domeniul în care fișele nu au instruirea la angajare.

Termenul următoarei instruiri periodice se socotește de la datele de pe fișe. OMAI 712/2005 cere o verificare anuală pe bază de test, consemnată în fișa individuală (art. 30); aplicația o cere la 12 luni de la ultimul test SU promovat. Dacă fișa nu consemnează niciun test anual, lucrătorul poate apărea cu testarea SU **Anual scadent** imediat după import. E o obligație pe care clientul o are cu adevărat.

### Portalul și actul adițional după import

Importul nu invită pe nimeni în portal: invitația rămâne o acțiune a ta. După confirmare, pagina **Lucrători** îți arată **Invită în portal lucrătorii din fișe**, cu care îi inviți pe toți odată; emailurile și telefoanele pe care fișele nu le au le scrii acolo. Cardul rămâne pe pagina **Lucrători** și la vizitele următoare, cu data importului și câți lucrători mai ai de invitat, până când toți sunt invitați sau în portal ori până alegi **Ascunde**. Ascuns, nu mai apare pentru acel import în browserul în care lucrezi. Dacă mai multe importuri au lucrători de invitat, cardul îl arată pe cel mai recent; după ce îi inviți sau îl ascunzi, apare următorul.

Lucrătorii importați sunt lucrători existenți, cu contractul de muncă încheiat înainte. Ca să semneze instruirile în portal, semnează întâi actul adițional privind semnarea electronică. Instruirile de pe fișe rămân semnate pe hârtie: în portal apar ca transcrise de pe fișa pe hârtie, fără nimic de semnat. Vezi [Portalul lucrătorilor](/clienti/angajati/portal/) și [Actul adițional privind semnarea electronică](/clienti/angajati/act-aditional/).

## O problemă cu importul

Dacă aplicația a citit greșit un document, a lăsat deoparte ceva ce trebuia citit sau citirea s-a oprit, spune-ne. Ai **Raportează o problemă cu importul** în capul paginii unde verifici importul unui client, în capul paginii unde verifici importul lucrătorilor și pe paginile instrucțiunilor proprii și ale evaluărilor de risc din import. Pe un import a cărui citire s-a oprit, butonul e în mesajul care spune de ce. Butonul rămâne și după ce ai creat sau completat clientul ori ai creat lucrătorii, în capul paginii importului, așa că poți semnala o greșeală pe care o observi abia după confirmare.

Când îl apeși, aflăm despre ce import e vorba, așa că ne uităm la documentele lui și la ce s-a citit din ele fără să ni le trimiți din nou. Se deschide apoi fereastra de suport, aceeași ca la **Raportează o problemă** din meniul lateral: scrie acolo ce nu e în regulă, de exemplu ce valoare e greșită și în ce document, iar răspunsul îl primești tot acolo. Dacă fereastra de suport nu se poate deschide în browserul tău, aplicația îți spune că am primit semnalarea și îți arată adresa contact@ssmusor.ro, cu **Copiază adresa** și **Deschide aplicația de e-mail**, ca să ne scrii acolo ce nu e în regulă.

Semnalarea nu folosește credite și nu schimbă importul: îl verifici, îl confirmi sau renunți la el ca înainte.
