---
title: Testele unui lucrător
description: Când îl așteaptă un test pe lucrător, cum îl dă în portal sau pe hârtie, cine este examinatorul și unde ajunge fișa de test.
topics:
  - id: angajati.testare
    heading: Testarea lucrătorului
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
sources:
  - docs/architecture/adr-024-knowledge-tests.md
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - docs/architecture/adr-042-paper-history-as-written.md
  - packages/contracts/src/tests.ts
  - apps/api/src/modules/tests/handlers.ts
  - apps/api/src/modules/portal/test-handlers.ts
  - apps/api/src/modules/trainings/sheet.ts
  - apps/app/src/features/knowledge-tests/employee-tests-card.tsx
  - apps/app/src/features/knowledge-tests/test-result-dialog.tsx
  - apps/app/src/features/knowledge-tests/test-sheet-line.tsx
  - supabase/migrations/20261020100000_knowledge_tests.sql
  - supabase/migrations/20261101100100_hiring_test_after_app_training.sql
  - supabase/migrations/20261112160000_paper_trainings_as_written.sql
---

Secțiunea **Testare** de pe taburile **Instruire SSM** și **Instruire SU** arată dacă lucrătorul are un test de dat, rezultatele promovate și încercările din portal.

## Testarea lucrătorului

Un test îl așteaptă pe lucrător după instruirea la angajare și, în SU, în fiecare an. Pentru un lucrător fără portal, înregistrezi rezultatul de pe hârtie.

Pentru semnificația fiecărei stări, vezi [Starea testării](/clienti/angajati/#starea-testării). Întrebările testelor, comune tuturor clienților organizației tale, le gestionezi pe pagina [Teste](/teste/).

## Când îl așteaptă un test

Un test nu se trimite manual. El îl așteaptă pe lucrător automat, de îndată ce este îndeplinită condiția:

- **Testul la angajare SSM** (TASSM): după ce înregistrezi instruirea introductiv-generală ținută în aplicație. Testul încheie această instruire (HG 1425/2006, art. 89 alin. (1)).
- **Testul la angajare SU** (TASU): după ce înregistrezi instruirea la locul de muncă ținută în aplicație. Un singur test acoperă cele două verificări la angajare din OMAI 712/2005 (vezi [Cele trei teste](/teste/#cele-trei-teste)).
- **Testul anual SU** (TPSU): OMAI 712/2005 cere o verificare anuală pe bază de test, consemnată în fișa individuală (art. 30). Aplicația cere testul la 12 luni de la ultimul test SU promovat, până când lucrătorul îl promovează.

În SSM nu există test periodic. Cât timp testul la angajare este **De susținut**, pe tab apare un avertisment. Aplicația nu blochează nimic: admiterea la lucru rămâne decizia angajatorului.

### După o instruire de pe fișa pe hârtie

O instruire la angajare transcrisă de pe fișa pe hârtie s-a încheiat deja cu testul consemnat pe fișă (HG 1425/2006, art. 89 alin. (2)), așa că aplicația nu mai cere testul la angajare în portal.

Dacă cea mai recentă instruire la angajare din domeniu este transcrisă și nu există niciun test promovat înregistrat, starea este **Neverificat pe fișă**. Testul nu apare în portal, nu se numără pe **Dashboard** și nu dă avertisment. Dacă pe original scrie că testul a fost promovat, înregistrează rezultatul de pe hârtie.

Dacă ții ulterior în aplicație o nouă instruire la angajare, testul îl așteaptă din nou normal. Testul anual SU este cerut la 12 luni de la ultimul test SU promovat, indiferent cum a fost înregistrată instruirea.

## Testul în portal

Un lucrător cu acces la portal vede testul acolo. Pentru modul în care se extrag cele 10 întrebări, pragul de 70 % și reluarea imediată, vezi [Cum se alcătuiește un test](/teste/#cum-se-alcătuiește-un-test).

La **Încercări în portal** vezi fiecare încercare, scorul și dacă a fost promovată. **În curs** arată o încercare neterminată, pe care lucrătorul o poate continua de unde a rămas.

## Rezultatul de pe hârtie

Pentru un lucrător fără portal, tipărește testul din documentația clientului (5.1 în SSM, 4.1 și 4.2 în SU). După ce îl promovează, apasă **Înregistrează un rezultat de pe hârtie** și completează testul, ziua testului și examinatorul. Ziua testului nu poate fi în viitor.

Pentru un test consemnat pe o fișă veche fără examinator, lasă goale numele și funcția: rezultatul apare cu „nume neînscris pe fișă”. Dacă scrii una dintre ele, completeaz-o și pe cealaltă.

Butonul apare cât timp testul la angajare este **De susținut** sau **Neverificat pe fișă**. În SU, apare și pentru testul anual, după primul test promovat ori cât timp starea este **Neverificat pe fișă**. Un test nepromovat nu se înregistrează.

## Examinatorul

Examinatorul se tipărește pe fișa individuală, în rândul rezultatului. Aplicația îl propune automat:

- în SSM: pe cel care a ținut instruirea introductiv-generală, pentru un test în portal. Pentru un rezultat de pe hârtie propune specialistul SSM al organizației;
- în SU: pe cadrul tehnic PSI al organizației. În portal, dacă acesta nu este numit, propune persoana care a ținut instruirea introductiv-generală.

Dacă aplicația nu are pe cine propune, apare „nenumit încă” și butonul **Numește examinatorul**. Poți schimba examinatorul cu **Modifică examinatorul** până când acesta semnează fișa de test, electronic sau pe hârtie.

## Fișa de test

Un test promovat în portal are **Fișa de test**, un PDF cu întrebările, răspunsurile alese, scorul și calificativul. O semnează lucrătorul și examinatorul. Pentru o semnătură de mână, apasă **Marchează semnat pe hârtie**. Un rezultat de pe hârtie nu are fișă de test, pentru că semnăturile sunt pe exemplarul tipărit.

Pe fișa individuală SSM, rezultatele apar în blocul „Rezultatele testărilor”. Pe fișa SU, fiecare test promovat apare ca rând în tabelul instruirilor periodice, de exemplu „Verificare anuală pe bază de test (TPSU): admis”.
