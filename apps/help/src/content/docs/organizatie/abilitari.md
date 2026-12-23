---
title: Abilitările
description: Ce scrii din certificatul de abilitare SSM, când îl reînnoiești și ce completezi despre cadrul tehnic PSI, evaluatorul de riscuri și conducătorul serviciului extern.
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

În **Organizație** › **Abilitări** scrii actele și persoanele cu care firma ta prestează servicii SSM și SU. Le văd toți membrii, dar le modifică doar adminii (vezi [Rolurile](/organizatie/echipa/#rolurile)). Unele documente nu se generează fără ele (vezi [Ce date cere fiecare document](/organizatie/date-firma/#ce-date-cere-fiecare-document)).

## Certificatul de abilitare SSM

Copiază numărul, data și emitentul de pe certificatul firmei tale. Îl emite Comisia de abilitare și avizare din cadrul ITM (HG 1425/2006, art. 36 alin. (1) și anexa 9).

Toate trei apar în contractul de prestări servicii. Numărul și data apar și în raportul semestrial pentru ITM.

## Când reînnoiești certificatul

Certificatul nu are dată de expirare: este valabil până se modifică condițiile în care a fost emis (HG 1425/2006, anexa 9).

Trebuie reînnoit când se schimbă la serviciul extern (HG 1425/2006, art. 42 alin. (1) și (2)):

- forma juridică;
- denumirea sau numele;
- sediul social;
- conducătorul.

Depune cererea de reînnoire în cel mult 10 zile lucrătoare de la modificare, la secretariatul Comisiei de abilitare și avizare. Folosește modelul din anexa 8A, enumeră în cerere toate modificările și anexează documentele care le dovedesc (HG 1425/2006, art. 43).

Certificatul își pierde valabilitatea dacă serviciul nu mai îndeplinește condițiile de abilitare, nu a comunicat modificarea și nu a cerut reînnoirea la timp (HG 1425/2006, art. 42 alin. (4)). Separat, comisia retrage certificatul dacă serviciul:

- nu mai îndeplinește condițiile de abilitare (HG 1425/2006, art. 42 alin. (7));
- nu a depus la termen două [rapoarte semestriale](/organizatie/raport-itm/) consecutive (HG 1425/2006, art. 41 alin. (1)).

Aplicația nu îți amintește de termen și nu verifică valabilitatea certificatului. După ce primești certificatul nou, scrie aici numărul și data lui.

## Cadrul tehnic PSI

Scrie numele persoanei cu certificat de cadru tehnic, apoi seria și numărul certificatului ei. Fără ele, contractul de prestări servicii nu se generează, nici dacă oferi doar servicii SSM, pentru că șablonul cuprinde și servicii SU. Dacă nu le oferi, șterge clauzele despre ele din ciornă înainte să emiți contractul.

Numele apare în contract și în cele mai multe documente SU. Certificatul apare în contract, în decizia privind cadrul tehnic PSI (1.5), în fișa obiectivului (7.1) și în raportul de evaluare (7.2).

### Autorizația ISU

La **Autorizație ISU**, scrie numărul, data și inspectoratul care a emis autorizația firmei tale. Apare doar în decizia 1.5, care te numește atunci persoană juridică autorizată. Documentația SU se generează și fără autorizație, iar aplicația nu verifică dacă o ai.

O instituție publică sau un operator economic care nu este obligat să angajeze cadru tehnic are două variante (Legea 307/2006, art. 12 alin. (3) și art. 12² alin. (1)):

- desemnează un angajat propriu, care are și atribuții de apărare împotriva incendiilor;
- încheie contract cu o persoană fizică sau juridică autorizată de inspectoratul pentru situații de urgență.

Dacă la 13 martie 2026 aveai deja contracte prin care îndeplinești atribuții de cadru tehnic, trebuie să te autorizezi în cel mult 12 luni de la intrarea în vigoare a metodologiei de autorizare (OUG 17/2026, art. VIII alin. (2)). După autorizare, [înregistrezi clienții pe platforma IGSU](/clienti/contract/#exemplarul-semnat).

## Evaluatorul de riscuri

Dacă aceeași persoană coordonează toate evaluările de riscuri, oricine ar genera documentele, scrie atât **Nume și prenume**, cât și **Calitate**.

Dacă lipsește numele sau calitatea, coordonator este cel care generează documentele, cu **Titlu profesional** din [profilul lui](/organizatie/setari/#profil).

## Conducătorul serviciului extern

Scrie conducătorul trecut pe certificatul de abilitare.

La **Membru al echipei**, alege-l dacă are cont în organizație, ca să poată semna raportul în aplicație. Cu **Nu folosește aplicația**, semnează pe hârtie (vezi [Semnarea și trimiterea](/organizatie/raport-itm/#semnarea-și-trimiterea)).

Dacă alegi alt conducător cât timp raportul este la semnat, cererea în așteptare [se anulează](/organizatie/raport-itm/#ce-anulează-semnăturile).
