---
title: Datele firmei
description: Ce date ale firmei tale cer documentația, contractul de prestări servicii și facturile și ce se schimbă când le corectezi.
topics:
  - id: organizatie.date-firma
    heading: Ce date cere fiecare document
  - id: organizatie.date-firma-corectare
    heading: Dacă se schimbă datele firmei
sources:
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - docs/architecture/adr-029-billing-plans-and-trials.md
  - apps/app/src/features/organization/company-details-card.tsx
  - apps/app/src/features/organization/company-details-schema.ts
  - apps/app/src/features/clients/use-company-lookup.ts
  - apps/api/src/modules/document-data/routes.ts
  - apps/api/src/modules/document-data/handlers.ts
  - apps/api/src/modules/documents/context.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/present.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/api/src/modules/service-contracts/facts.ts
  - apps/api/src/modules/service-contracts/context.ts
  - apps/api/src/modules/work-accidents/documents.ts
  - apps/api/src/modules/work-accidents/fiam.ts
  - apps/api/src/modules/billing/store.ts
  - apps/portal/src/features/my-data/provider-box.tsx
---

În **Organizație** › **Date firmă** scrii datele firmei tale de servicii SSM, nu pe ale clienților. Le văd toți membrii, dar le modifică doar adminii (vezi [Rolurile](/organizatie/echipa/#rolurile)).

## Ce date cere fiecare document

Poți salva pagina incompletă. Tabelul arată ce trebuie să fie completat ca să generezi toată documentația SSM, toată documentația SU sau contractul. Când generezi din nou un singur document, îți sunt cerute doar datele pe care le tipărește.

| Document                        | Din **Date firmă**                                                                                                                            | Din **Abilitări**                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Documentația SSM                | denumirea juridică, numele și funcția reprezentantului legal                                                                                  |                                                                       |
| Documentația SU                 | denumirea juridică                                                                                                                            | numele și certificatul cadrului tehnic PSI                            |
| Contractul de prestări servicii | denumirea juridică, CUI-ul, numărul de la registrul comerțului, sediul, telefonul, numele și funcția reprezentantului legal, IBAN-ul și banca | certificatul de abilitare, numele și certificatul cadrului tehnic PSI |

Documentația SSM cere și **Nume și prenume** și **Titlu profesional** din [profilul](/organizatie/setari/#profil) celui care o generează. Denumirea juridică și CUI-ul sunt necesare și la [plata abonamentului](/organizatie/abonament/#alegerea-planului). Raportul semestrial pentru ITM se poate descărca și cu date lipsă, dar are nevoie de aproape toată pagina (vezi [Antetul](/organizatie/raport-itm/#antetul)).

## Căutarea la ANAF

**Caută la ANAF** înlocuiește aceleași date [ca la un client](/clienti/adaugare-si-modificare/#căutarea-la-anaf), în afară de codul CAEN, care nu apare aici. În plus, schimbă telefonul și IBAN-ul dacă ANAF le are. Verifică apoi și **Banca**, pentru că se poate schimba sau goli odată cu IBAN-ul. Reprezentantul legal, emailul, codul poștal și data înregistrării le scrii tu.

## Plătitor de TVA

Bifează opțiunea dacă firma ta este înregistrată în scopuri de TVA. Pe contractul de prestări servicii apar atunci CUI-ul cu prefixul RO și mențiunea „Prețurile nu includ TVA”. Dacă nu o bifezi, apare „Prestatorul nu este plătitor de TVA”.

De opțiune depind și sumele afișate la [facturile abonamentului](/organizatie/abonament/#plata-și-facturile).

## Telefon

Scrie numărul la care te pot suna clienții și lucrătorii lor. Apare în contract, în raportul pentru ITM și în formularul de accident (FIAM). În fișa obiectivului (7.1) este telefonul de serviciu al cadrului tehnic PSI. Lucrătorii îl văd în portal, ca să te sune dacă datele lor sunt greșite.

## Dacă se schimbă datele firmei

Documentele emise, contractele emise și facturile primite rămân cu datele vechi. Aplicația nu le marchează.

Ciornele din documentația SSM și SU pe care apare valoarea schimbată primesc starea **Date modificate**, la toți clienții. Ciornele din dosarul unui accident de muncă nu o primesc. Cât timp dosarul nu este încheiat, generează-le din nou. Ciorna unui contract, și la oferte, o primește numai dacă sunt completate toate datele cerute la generare. Pentru ciorne și pentru documentele emise, vezi [Stările unui document](/clienti/documente-ssm/#stările-unui-document).

Dacă se schimbă denumirea, forma juridică sau sediul social, trebuie reînnoit și certificatul de abilitare (vezi [Când reînnoiești certificatul](/organizatie/abilitari/#când-reînnoiești-certificatul)).

Numele organizației, ales la crearea ei, nu se schimbă odată cu **Denumire juridică**. Echipa ta îl vede în aplicație, iar lucrătorii în portal și în invitații. Deocamdată nu se poate schimba din aplicație.
