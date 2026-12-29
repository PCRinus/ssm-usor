---
title: Firmă și puncte de lucru
description: Datele firmei, reprezentantul legal, persoana de contact, notițele și importurile AI de pe pagina Firmă și puncte de lucru.
topics:
  - id: detalii.date-firma
    heading: Datele firmei
  - id: detalii.reprezentant-legal
    heading: Reprezentantul legal
  - id: detalii.reprezentant-angajat
    heading: Administratorul este și lucrător al firmei
  - id: detalii.persoana-de-contact
    heading: Persoana de contact
  - id: detalii.notite
    heading: Notițele
  - id: detalii.importuri
    heading: Importurile AI
  - id: detalii.date-lipsa
    heading: Când documentele cer date de aici
sources:
  - docs/architecture/adr-005-document-generation.md
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - docs/architecture/adr-010-conditional-documents.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - packages/contracts/src/clients.ts
  - packages/contracts/src/document-data.ts
  - packages/contracts/src/documents.ts
  - packages/contracts/src/signatures.ts
  - apps/api/src/modules/document-data/handlers.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/api/src/modules/service-contracts/context.ts
  - apps/app/src/routes/_authenticated/clienti/$clientId/detalii.tsx
  - apps/app/src/features/clients/company-card.tsx
  - apps/app/src/features/clients/legal-representative-form.tsx
  - apps/app/src/features/clients/contact-card.tsx
  - apps/app/src/features/clients/owner-notes-card.tsx
  - apps/app/src/features/clients/details/company-people-panel.tsx
  - apps/app/src/features/clients/details/notes-panel.tsx
  - apps/app/src/features/imports/library/client-imports-card.tsx
  - apps/app/src/features/imports/library/waiting-import-panel.tsx
  - apps/app/src/features/clients/client-form-schema.ts
  - apps/app/src/features/clients/document-details/document-details-schema.ts
  - apps/app/src/features/missing-data/missing-rows.ts
  - apps/app/src/features/missing-data/way-back-bar.tsx
  - supabase/migrations/20261022100000_legal_representative_employee.sql
---

Pagina **Firmă și puncte de lucru** ține datele firmei, reprezentantul legal, persoana de contact, punctele de lucru și, pentru admini, notițele. Pe un client arhivat, pagina se poate doar citi (vezi [Un client arhivat](/clienti/#un-client-arhivat)).

Despre sediu și punctele de lucru, vezi [Sediul și punctele de lucru](/clienti/detalii/puncte-de-lucru/).

## Datele firmei

Denumirea și CUI-ul apar în capul paginii clientului. Le modifici tot de aici, cu **Modifică datele firmei**, împreună cu numărul din Registrul Comerțului, codul CAEN, sediul social și **Caută la ANAF**. Regulile câmpurilor și ale căutării la ANAF sunt în [Adăugarea și modificarea unui client](/clienti/adaugare-si-modificare/).

## Reprezentantul legal

Reprezentantul legal este persoana care reprezintă firma, de obicei administratorul. Numele și funcția se tipăresc exact cum le scrii în deciziile generate, în fișa obiectivului (7.1), în actul adițional privind semnarea electronică și în contractul de prestări servicii.

Fără numele și funcția reprezentantului legal nu poți genera documentațiile SSM și SU, nu poți genera contractul și lucrătorii nu pot primi actul adițional în portal.

### Administratorul este și lucrător al firmei

Bifează opțiunea când reprezentantul legal apare și în lista lucrătorilor clientului, apoi alege-l din **Lucrătorul**.

Cu legătura făcută, documentele îl numesc o singură dată, nu separat ca administrator și ca lucrător. Tot după ea aplicația îl deosebește de ceilalți lucrători, de exemplu când verifică dacă reprezentantul lucrătorilor nu este chiar reprezentantul legal. Fără legătură, aplicația compară numele, ceea ce poate încurca doi oameni cu același nume.

Dacă bifezi opțiunea și un singur lucrător are același nume, aplicația îl alege singură. Dacă alegi lucrătorul cât timp **Nume și prenume** este gol, aplicația completează numele din fișa lui.

## Persoana de contact

Persoana de contact poate fi alta decât reprezentantul legal. Poți salva clientul fără datele ei.

- Fișa obiectivului (7.1) tipărește telefonul și emailul ca date de contact ale firmei. Dacă numele coincide cu al reprezentantului legal, telefonul apare și ca telefon de serviciu al administratorului.
- Telefonul este necesar pentru fișele factorilor de risc profesional (**14**) și fișa lucrătorului pentru medicina muncii. Apare și în contract.

Persoana de contact nu are acces în portal. Lucrătorii intră în portal cu emailul și telefonul din pagina fiecăruia.

## Notițele

Notițele le văd doar adminii organizației. Nu apar în niciun document și nici în portal. Un client transformat dintr-o ofertă păstrează notițele scrise acolo.

## Importurile AI

Cât timp un import al clientului are instrucțiuni proprii sau evaluări de risc neconfirmate, acesta apare sus pe pagină cel mult 14 zile de la crearea sau completarea clientului. Apasă **Verifică importul** ca să le confirmi.

Importurile încheiate sau expirate rămân în partea de jos a paginii, sub **Importuri AI**, cu legătură spre fișierele și propunerile lor (vezi [Termenul de 14 zile și reluarea citirii](/clienti/import/instructiuni-si-evaluari/#termenul-de-14-zile-și-reluarea-citirii)).

## Când documentele cer date de aici

Lista datelor lipsă la generare te aduce direct la câmpul care lipsește pentru:

- numele și funcția reprezentantului legal, la documentațiile SSM și SU;
- [datele SU ale punctelor de lucru](/clienti/detalii/puncte-de-lucru/#datele-su), la documentația SU;
- adresa sediului, telefonul persoanei de contact și [condițiile de la punctele de lucru](/clienti/detalii/puncte-de-lucru/#fișa-pentru-medicina-muncii), la documentul **14**;
- adresa sediului, telefonul persoanei de contact, reprezentantul legal și, pentru fișa de solicitare, codul CAEN, la fișa lucrătorului pentru examenul medical;
- numărul din Registrul Comerțului, adresa sediului și reprezentantul legal cu funcția lui, la [contractul de prestări servicii](/clienti/contract/#datele-cerute-la-generare).

După salvare, apasă în bara de jos **Înapoi la Documentație SSM**, **Înapoi la Documentație SU** sau **Înapoi la contract**.
