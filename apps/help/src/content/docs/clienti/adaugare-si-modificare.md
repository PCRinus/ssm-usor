---
title: Adăugarea și modificarea unui client
description: Cum adaugi un client manual, cum preiei datele de la ANAF și ce documente folosesc codul CAEN, Registrul Comerțului și sediul social.
topics:
  - id: clienti.cui
    heading: CUI-ul
  - id: clienti.cui-invalid
    heading: CUI invalid
  - id: clienti.cautare-anaf
    heading: Căutarea la ANAF
  - id: clienti.firma-inactiva
    heading: Firmă inactivă
  - id: clienti.cui-folosit
    heading: CUI folosit deja
  - id: clienti.caen
    heading: Codul CAEN
  - id: clienti.registrul-comertului
    heading: Numărul din Registrul Comerțului
  - id: clienti.sediu-social
    heading: Sediul social
  - id: clienti.modificare
    heading: Modificarea datelor
sources:
  - docs/architecture/adr-005-document-generation.md
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - packages/contracts/src/clients.ts
  - packages/contracts/src/cui.ts
  - packages/contracts/src/caen.ts
  - apps/api/src/modules/clients/handlers.ts
  - apps/api/src/modules/clients/records.ts
  - apps/api/src/modules/companies/anaf.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/api/src/modules/documents/risk-assessment.ts
  - apps/api/src/modules/service-contracts/context.ts
  - apps/app/src/features/clients/client-form.tsx
  - apps/app/src/features/clients/client-fields.tsx
  - apps/app/src/features/clients/client-form-schema.ts
  - apps/app/src/features/clients/use-client-form.ts
  - apps/app/src/features/clients/use-company-lookup.ts
  - apps/app/src/features/clients/company-card.tsx
  - apps/app/src/features/missing-data/missing-rows.ts
---

Orice membru poate adăuga un client din **Clienți**, cu **Adaugă manual**. Pentru salvare ajung **CUI** și **Denumire**. Restul câmpurilor le poți completa mai târziu pe pagina [Firmă și puncte de lucru](/clienti/detalii/). Dacă ai deja dosarul SSM și SU al firmei, folosește **Adaugă cu AI** (vezi [Importul unui client](/clienti/import/client/)).

## CUI-ul

Scrie CUI-ul cu sau fără prefixul RO și cu spații, puncte ori cratime: aplicația păstrează doar cifrele.

Prefixul RO arată că firma este plătitoare de TVA. Un CUI scris cu RO salvează firma ca plătitoare de TVA chiar dacă nu ai bifat **Plătitor de TVA**.

### CUI invalid

Aplicația verifică formatul și cifra de control a CUI-ului: între 2 și 10 cifre, fără 0 la început, cu sau fără RO. Verifică cifrele pe certificatul de înregistrare sau pe o factură a firmei.

### CUI folosit deja

Într-o organizație, un CUI aparține unei singure firme.

- Dacă firma este deja în **Clienți**, caut-o în listă.
- Dacă este la **Arhivați**, un admin o reactivează de acolo (vezi [Reactivarea unui client](/clienti/#reactivarea-unui-client)).
- Dacă este printre **Oferte**, un admin o transformă în client din [Oferte](/oferte/#transformarea-în-client).

## Căutarea la ANAF

Apasă **Caută la ANAF** ca să preiei datele publice ale firmei: **Denumire**, **Plătitor de TVA**, **Cod CAEN**, **Nr. Registrul Comerțului**, **Județ**, **Localitate** și **Adresă**.

Datele de la ANAF înlocuiesc ce era scris în aceste câmpuri, inclusiv cu un câmp gol când ANAF nu are acea informație. Diacriticele cu sedilă devin automat diacritice cu virgulă.

Nimic nu se salvează până nu apeși **Salvează și deschide clientul**, **Salvează și adaugă alt client** sau **Salvează**. Dacă ANAF nu găsește firma ori nu răspunde, completează câmpurile manual.

### Firmă inactivă

Mesajul de firmă inactivă arată că firma figurează inactivă la ANAF. Aplicația te lasă să o salvezi: verifică situația firmei cu clientul înainte să lucrezi pentru ea.

## Codul CAEN

Alege activitatea principală a firmei din lista claselor CAEN Rev. 3.

Codul este opțional la salvare. Apare în evaluarea riscurilor (9.1), în fișa obiectivului (7.1) și în contractul de prestări servicii, și este cerut la descărcarea fișei de solicitare a examenului medical.

## Numărul din Registrul Comerțului

Scrie numărul de ordine, de exemplu „J40/1234/2020”. Este opțional la salvare, dar contractul de prestări servicii nu se generează fără el. Fișa obiectivului (7.1) îl tipărește sau lasă rândul de completat dacă lipsește.

## Sediul social

**Județ**, **Localitate** și **Adresă** sunt opționale la salvare. Contractul de prestări servicii și documentul **14** le cer pe toate trei. Fișa obiectivului (7.1) le tipărește ca adresă a firmei și, dacă lipsesc, preia adresa punctului de lucru marcat ca sediu social.

Dacă bifezi **La sediul social se desfășoară activitate**, aplicația adaugă automat sediul social și ca punct de lucru, cu adresa completată aici. Altfel, adaugi punctele de lucru pe pagina **Firmă și puncte de lucru** (vezi [Când adresa sediului diferă](/clienti/detalii/puncte-de-lucru/#când-adresa-sediului-diferă)).

## Modificarea datelor

Modifici datele firmei pe pagina **Firmă și puncte de lucru**, cu **Modifică datele firmei**, inclusiv denumirea, CUI-ul și căutarea la ANAF. Reprezentantul legal și persoana de contact se completează tot acolo (vezi [Firmă și puncte de lucru](/clienti/detalii/)).

Documentele deja generate păstrează datele din ziua generării. După o modificare, generează din nou documentele în care vrei să apară datele noi.
