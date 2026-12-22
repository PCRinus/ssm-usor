---
title: Lucrători
description: Ce înseamnă stările instruirii și ale testării și ce documente depind de numărul de lucrători.
topics:
  - id: angajati.stare-instruire
    heading: Starea instruirii
  - id: angajati.stare-testare
    heading: Starea testării
  - id: angajati.numar-angajati
    heading: De ce contează numărul de lucrători
  - id: angajati.cautare
    heading: Căutarea și filtrele
  - id: angajati.toti-angajatii
    heading: Lucrătorii tuturor clienților
sources:
  - docs/architecture/adr-010-conditional-documents.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-024-knowledge-tests.md
  - packages/contracts/src/employees.ts
  - packages/contracts/src/organization-employees.ts
  - packages/contracts/src/trainings.ts
  - packages/contracts/src/tests.ts
  - apps/api/src/modules/employees/handlers.ts
  - apps/app/src/features/employees/employees-page.tsx
  - apps/app/src/features/employees/organization-employees-page.tsx
  - apps/app/src/features/employees/worker-filters.tsx
  - apps/app/src/features/trainings/training-state-badge.tsx
  - apps/app/src/features/knowledge-tests/test-state-badge.tsx
  - supabase/migrations/20261016210000_training_records.sql
  - supabase/migrations/20261017100000_training_interval_source.sql
  - supabase/migrations/20261020100000_knowledge_tests.sql
  - supabase/migrations/20261101100100_hiring_test_after_app_training.sql
  - supabase/migrations/20260923110000_client_current_employee_count.sql
  - supabase/migrations/20261118120000_employee_list.sql
---

Aici ții evidența lucrătorilor unui client. Pe baza ei se întocmesc fișele individuale de instruire, se dau testele din portal și se cer semnăturile.

Adaugă lucrătorii [din formular](/clienti/angajati/adaugare-si-editare/) sau, cu AI, [din fotografiile fișelor lor de instruire](/clienti/import/#importul-lucrătorilor-din-fișe). Când un lucrător pleacă, [trece-l la foști](/clienti/angajati/plecare/).

## Starea instruirii

Fiecare lucrător actual are o stare pentru SSM și una pentru SU. Aplicația o calculează din instruirile înregistrate și din [termenul următoarei instruiri](/clienti/angajati/instruire-si-teste/#termenul-următoarei-instruiri).

- **Neinstruit**: nu este înregistrată nicio instruire la angajare în acel domeniu, nici introductiv-generală, nici la locul de muncă.
- **La zi**: mai sunt mai mult de 30 de zile până la termen.
- **Scadentă**: termenul este azi sau în următoarele 30 de zile. Programează instruirea periodică.
- **Depășită**: termenul a trecut. Ține instruirea periodică și înregistreaz-o.

După instruirea la angajare, un lucrător fără interval de instruire apare tot **La zi**, pentru că nu are un termen care să poată fi depășit. Deschide pagina lui și apasă **Stabilește intervalul**.

## Starea testării

Starea spune dacă lucrătorul are de dat un test, separat pentru SSM și pentru SU. Vezi și [când are lucrătorul de dat un test](/clienti/angajati/instruire-si-teste/#când-îl-așteaptă-un-test).

- **Fără test**: nu este înregistrată instruirea după care se dă testul la angajare: introductiv-generală pentru SSM, la locul de muncă pentru SU.
- **De susținut**: instruirea este înregistrată, iar testul la angajare nu este promovat. Lucrătorul îl dă în portal sau pe hârtie.
- **Neverificat pe fișă**: instruirea este transcrisă de pe fișa pe hârtie, iar testul dat după ea nu este înregistrat. Lucrătorul nu are de dat un test în portal. Dacă pe original scrie că testul a fost promovat, [înregistrează rezultatul](/clienti/angajati/instruire-si-teste/#rezultatul-de-pe-hârtie).
- **Promovat**: lucrătorul a promovat testul. Pentru SU, starea ține 12 luni de la ultimul test promovat.
- **Anual scadent**: apare doar la SU, când au trecut 12 luni de la ultimul test promovat. Rămâne până când lucrătorul promovează testul anual.

## De ce contează numărul de lucrători

Numărul de lucrători actuali decide ce documente îi trebuie clientului:

- **De la 10 lucrători**, setul SSM cuprinde și [decizia privind reprezentanții lucrătorilor](/clienti/documente-ssm/#documentele-care-nu-se-aplică) (1.5), iar setul SU cuprinde și [documentele obligatorii de la acest prag](/clienti/documente-su/#documentele-cerute-de-la-10-lucrători).
- **De la 50 de lucrători**, legea cere în plus un comitet de securitate și sănătate în muncă și pe cineva din firmă pentru prevenire și protecție. Aplicația nu generează documentele lor. Vezi [De la 50 de lucrători](/clienti/documente-ssm/#de-la-50-de-lucrători).

Ține lista la zi: un lucrător plecat care nu este trecut la foști este numărat în continuare. Un document generat rămâne în set și dacă numărul scade sub 10.

Pentru documentele SU, pragul din lege este cel de la care o întreprindere este considerată mică, adică 10 salariați (OMAI 163/2007, art. 20 alin. (1)). Întreprinderile mici se stabilesc după numărul mediu anual de salariați (Legea 346/2004, art. 4 și 5), iar aplicația numără lucrătorii actuali.

## Căutarea și filtrele

Poți căuta după nume și după marcă, nu și după CNP.

La filtrul **Testare**, opțiunea **La zi** îi arată pe cei care au promovat testul și la SSM, și la SU. Celelalte opțiuni îi arată pe cei care au starea aleasă în cel puțin un domeniu.

## Lucrătorii tuturor clienților

Pagina **Lucrători** din meniul lateral îi arată pe lucrătorii tuturor clienților activi. Lucrătorii clienților arhivați nu apar.

Nu poți căuta după numele clientului: pentru un singur client, alege filtrul **Client**. Adaugă un lucrător nou de pe pagina clientului.
