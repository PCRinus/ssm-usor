---
title: Abilitările
description: Ce scrii din certificatul de abilitare SSM, când îl reînnoiești și unde apar cadrul tehnic PSI, evaluatorul de riscuri și conducătorul serviciului extern.
topics:
  - id: organizatie.certificat-abilitare
    heading: Certificatul de abilitare SSM
  - id: organizatie.reinnoire-certificat
    heading: Când reînnoiești certificatul
  - id: organizatie.cadru-tehnic-psi
    heading: Cadrul tehnic PSI
  - id: organizatie.evaluator-riscuri
    heading: Evaluatorul de riscuri
  - id: organizatie.conducator-serviciu-extern
    heading: Conducătorul serviciului extern
sources:
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - docs/architecture/adr-015-risk-assessment.md
  - docs/architecture/adr-019-fire-safety-stage-three.md
  - docs/architecture/adr-051-itm-semi-annual-report.md
  - apps/app/src/features/organization/authorizations-card.tsx
  - apps/app/src/features/organization/authorizations-schema.ts
  - apps/api/src/modules/document-data/handlers.ts
  - apps/api/src/modules/documents/context.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/api/src/modules/service-contracts/facts.ts
  - apps/api/src/modules/service-contracts/context.ts
  - apps/api/src/modules/itm-reports/compute.ts
---

În **Organizație** › **Abilitări** scrii actele și persoanele cu care firma ta prestează servicii SSM și SU. Le văd toți membrii, dar le modifică doar adminii (vezi [Rolurile](/organizatie/echipa/#rolurile)). Ce lipsă oprește generarea unui document afli din [Ce date cere fiecare document](/organizatie/date-firma/#ce-date-cere-fiecare-document).

## Certificatul de abilitare SSM

Copiază numărul, data și emitentul de pe certificatul firmei tale. Îl emite Comisia de abilitare și avizare din cadrul ITM (HG 1425/2006, art. 36 alin. (2) și anexa 9).

Toate trei apar în contractul de prestări servicii. Numărul și data apar și în raportul semestrial pentru ITM.

Pe contract scrie că sunt anexate copii ale acestui certificat și ale certificatului de cadru tehnic PSI. Aplicația nu le atașează: adaugă-le tu când trimiți contractul la semnat.

## Când reînnoiești certificatul

Certificatul nu are dată de expirare: este valabil până se modifică condițiile în care a fost emis (HG 1425/2006, anexa 9).

Trebuie reînnoit când se schimbă la serviciul extern (HG 1425/2006, art. 42 alin. (1) și (2)):

- forma juridică;
- denumirea;
- sediul social;
- conducătorul.

În cel mult 10 zile lucrătoare de la modificare, depune la secretariatul Comisiei de abilitare și avizare cererea de reînnoire, după modelul din anexa 8A, și documentele care atestă modificarea (HG 1425/2006, art. 43). Certificatul își pierde valabilitatea dacă serviciul nu mai îndeplinește condițiile de abilitare, nu a comunicat modificarea și nu a cerut reînnoirea la timp (HG 1425/2006, art. 42 alin. (4)).

Aplicația nu îți amintește de termen și nu verifică valabilitatea certificatului. După ce primești certificatul nou, scrie aici numărul și data lui.

## Cadrul tehnic PSI

Scrie numele persoanei cu certificat de cadru tehnic, apoi seria și numărul certificatului ei. Completează-le și dacă oferi doar servicii SSM, pentru că le cere contractul de prestări servicii.

Numele apare în contract și în cele mai multe documente SU. Certificatul apare în contract, în decizia privind cadrul tehnic PSI (1.5), în fișa obiectivului (7.1) și în raportul de evaluare (7.2).

### Autorizația ISU

Scrie numărul, data și inspectoratul care a emis-o. Apare doar în decizia 1.5, iar documentația SU se generează și fără ea.

Un client care nu este obligat să angajeze cadru tehnic desemnează un angajat sau încheie contract cu o persoană fizică sau juridică autorizată de inspectoratul pentru situații de urgență (Legea 307/2006, art. 12 alin. (3) și art. 12² alin. (1)). Cine avea astfel de contracte la 13 martie 2026 are un termen de tranziție pentru autorizare (OUG 17/2026, art. VIII alin. (2)).

Aplicația nu verifică dacă ai autorizația.

## Evaluatorul de riscuri

Este coordonatorul evaluării riscurilor. Apare în decizia privind echipa de evaluare (1.2) și în evaluarea riscurilor (9.1). **Calitate** este textul de după nume, de exemplu „evaluator de riscuri atestat”.

Dacă nu îl completezi, coordonator este cel care generează documentele, cu **Titlu profesional** din [profilul lui](/organizatie/setari/#profil). Completează-l când evaluările le coordonează mereu aceeași persoană, oricine ar genera documentele.

## Conducătorul serviciului extern

Scrie conducătorul trecut pe certificatul de abilitare. El semnează raportul semestrial pentru ITM, alături de reprezentantul legal.

La **Membru al echipei**, alege-l dacă are cont în organizație, ca să poată semna raportul în aplicație. Cu **Nu folosește aplicația**, semnează pe hârtie (vezi [Semnarea și trimiterea](/organizatie/raport-itm/#semnarea-și-trimiterea)).
