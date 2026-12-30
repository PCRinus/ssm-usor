---
title: Plecarea unui lucrător
description: Cum treci un lucrător plecat la foștii lucrători, ce rămâne din evidența lui, cum anulezi o greșeală și cum procedezi la reangajare.
topics:
  - id: angajati.plecare
    heading: Trecerea la foști lucrători
  - id: angajati.dupa-plecare
    heading: Ce rămâne după plecare
  - id: angajati.reactivare
    heading: Anularea trecerii la foști
  - id: angajati.reangajare
    heading: Reangajarea
  - id: angajati.stergere
    heading: Un lucrător nu se șterge
sources:
  - docs/architecture/adr-006-job-positions.md
  - docs/architecture/adr-010-conditional-documents.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-022-participants-and-the-portal.md
  - packages/contracts/src/employees.ts
  - apps/api/src/modules/employees/handlers.ts
  - apps/app/src/features/employees/employee-status-dialog.tsx
  - apps/app/src/features/employees/employee-layout.tsx
  - apps/app/src/features/employees/employee-page.tsx
  - supabase/migrations/20260918100000_employees.sql
  - supabase/migrations/20260918120000_employees_drop_suspended.sql
  - supabase/migrations/20261101191000_employee_identifiers_per_employment.sql
---

Un lucrător care pleacă trece la foștii lucrători ai clientului. Instruirile, fișele și fișierele lui rămân la dosar, ca dovezi și după încetarea contractului.

## Trecerea la foști lucrători

Apasă **Trece la foști lucrători…** de pe pagina lucrătorului sau din meniul rândului său din listă. Alege **Data încetării**, care nu poate fi înaintea datei angajării, și confirmă cu **Trece la foști**.

Concediile, șomajul tehnic și suspendarea contractului nu sunt plecări: lucrătorul rămâne lucrător actual. Dacă un lucrător lipsește peste 30 de zile lucrătoare pentru SSM (HG 1425/2006, art. 98) sau peste 30 de zile calendaristice pentru SU (OMAI 712/2005, art. 17¹), la revenire înregistrează o [instruire periodică suplimentară](/clienti/angajati/instruire/#instruirea-periodică-suplimentară).

## Ce rămâne după plecare

Din ziua în care îl treci la foști:

- lucrătorul apare la **Foști**, cu data încetării și eticheta **Fost lucrător**;
- nu mai are stare a instruirii sau a testării, iar testele nu îl mai așteaptă;
- nu mai intră în [numărul de lucrători al clientului](/clienti/angajati/#de-ce-contează-numărul-de-lucrători), după care se decide ce documente sunt necesare;
- nu mai ocupă postul, așa că un post rămas fără lucrători actuali [poate fi șters](/clienti/posturi/#ștergerea-unui-post).

Instruirile, rezultatele testelor, fișierele și cele două fișe individuale rămân neschimbate și le poți descărca oricând de la **Foști**, cât timp clientul există. Poți modifica în continuare datele lucrătorului și poți înregistra o instruire de pe o fișă pe hârtie mai veche.

Accesul la portal rămâne, ca lucrătorul să își poată vedea instruirile și fișele. Dacă angajatorul cere, revocă-l din **Acces la portal**, pe tabul **Portal** (vezi [Revocarea accesului](/clienti/angajati/portal/#revocarea-accesului)).

## Anularea trecerii la foști

Apasă **Anulează trecerea la foști…** de pe pagina fostului lucrător sau din meniul rândului de la **Foști**. Lucrătorul revine la cei actuali, iar data încetării se șterge.

Folosește această acțiune doar pentru o trecere făcută din greșeală sau cu o dată greșită. Pentru o dată greșită, anulează trecerea, apoi trece-l din nou la foști cu data corectă.

Nu poți anula trecerea cât timp un lucrător actual al clientului are același CNP sau aceeași marcă, de obicei rândul adăugat la reangajare. Evidența curentă a persoanei este pe acel rând.

## Reangajarea

Dacă un fost lucrător revine după o pauză, adaugă-l ca lucrător nou, cu data noii angajări. Instruirea lui începe din nou cu instruirile la angajare, iar rândul vechi rămâne la **Foști**, cu evidența anterioară.

Poți scrie același CNP și, dacă clientul o păstrează, aceeași marcă. Ele sunt unice doar printre lucrătorii actuali.

Dacă fostul rând are încă acces la portal, revocă accesul pe tabul **Portal** al fostului rând înainte să inviți rândul nou la aceeași adresă (vezi [Revocarea accesului](/clienti/angajati/portal/#revocarea-accesului)).

## Un lucrător nu se șterge

Aplicația nu șterge lucrători, nici pe cei plecați, și nu mută un lucrător la alt client. Trecerea la foști este singura schimbare de situație, iar evidența rămâne la clientul la care l-ai adăugat.
