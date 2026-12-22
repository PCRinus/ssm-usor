---
title: Instrucțiuni proprii și evaluări de risc din documente
description: Cum verifici și confirmi IPSSM, IPSU și evaluările de risc din dosarul importat, în termenul de 14 zile după crearea clientului.
sidebar:
  label: Instrucțiuni și evaluări
  order: 3
topics:
  - id: import.instructiuni-proprii
    heading: Instrucțiunile proprii din documente
  - id: import.evaluari-de-risc
    heading: Evaluările de risc din documente
sources:
  - docs/architecture/adr-034-own-instructions-as-app-text.md
  - docs/architecture/adr-036-risk-library-and-import.md
  - packages/contracts/src/imports.ts
  - packages/import/src/instructions-proposal.ts
  - packages/import/src/risks-proposal.ts
  - apps/api/src/modules/imports/library.ts
  - apps/api/src/modules/imports/library-handlers.ts
  - apps/api/src/modules/imports/instruction-review.ts
  - apps/app/src/features/imports/library/confirmed-hub.tsx
  - apps/app/src/features/imports/library/library-group.tsx
  - apps/app/src/features/imports/library/library-task-page.tsx
  - apps/app/src/features/imports/library/instruction-row.tsx
  - apps/app/src/features/imports/library/body-edit-dialog.tsx
  - apps/app/src/features/imports/library/position-instructions.tsx
  - apps/app/src/features/imports/library/risks-task-page.tsx
  - apps/app/src/features/imports/library/risk-sheet-card.tsx
  - apps/app/src/features/imports/library/risk-factor-rows.tsx
  - apps/app/src/features/imports/library/risk-plan-rows.tsx
  - apps/app/src/features/imports/library/part-task.tsx
  - apps/app/src/features/imports/library/library-model.ts
  - apps/app/src/features/imports/library/risks-model.ts
  - apps/app/src/features/imports/library/next-steps-model.ts
  - supabase/migrations/20261102130200_library_part_expiry.sql
  - supabase/migrations/20261102180100_apply_risk_import.sql
---

Același dosar al unui client poate conține instrucțiuni proprii (IPSSM, IPSU) și evaluări de risc. Ele se citesc separat, după propunerea clientului, și se confirmă după crearea sau completarea lui.

## Termenul de 14 zile și reluarea citirii

Poți verifica instrucțiunile și evaluările imediat ce sunt citite. Nu trebuie să le verifici ca să creezi clientul, dar le confirmi abia după el, pentru că se aplică la posturile lui.

Ai **14 zile** de la crearea sau completarea clientului ca să confirmi fiecare parte. Până atunci revii la ele din **Importuri AI** sau de pe [Firmă și puncte de lucru](/clienti/detalii/#importurile-ai). După 14 zile, părțile neconfirmate expiră, nu se mai pot schimba ori reciti și trebuie adăugate manual în biblioteci.

Dacă o citire se oprește, primești creditele înapoi și poți apăsa **Citește din nou**, fără să atingi clientul sau celelalte părți (vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai)).

## Instrucțiunile proprii din documente

IPSSM și IPSU apar separat, fiecare cu starea lui. Confirmarea adaugă instrucțiunile noi în [Instrucțiuni proprii](/instructiuni/) și le aplică posturilor alese, fără dubluri. Confirmă și când starea este **Nimic nou**, ca instrucțiunile existente din bibliotecă să se aplice la posturi. Ai 14 zile de la crearea sau completarea clientului ca să le confirmi.

### Ce verifici la instrucțiuni

- Textul: compară-l cu originalul prin **Vezi în document**, mai ales pentru scanări ori avertismente.
- Finalul: când apare **Finalul instrucțiunii**, alege **Include capitolul** sau **Încheie la art. …**. Fără această alegere nu poți confirma. Ca să schimbi finalul după ce ai corectat textul, deschide **Editează textul** și alege **Revino la textul din pachet**. Corecturile se pierd.
- O instrucțiune asemănătoare cu una din bibliotecă: deschide **Vezi ce diferă** și alege **Cea din bibliotecă** ori **Cea din pachet**.
- Posturile: la **Posturi de verificat**, deschide **Vezi tematica** și **Alege instrucțiunile** care se aplică integral. Fără posturi, instrucțiunea intră doar în bibliotecă. O instrucțiune cu comutatorul oprit nu intră nicăieri.

### Instrucțiuni nepreluate și limite

O instrucțiune care nu a putut fi citită apare cu fișierul și motivul. Adaug-o manual cu [Lipește text](/instructiuni/#lipește-text).

O instrucțiune poate avea cel mult 200 de caractere în titlu, 400 de articole și 200.000 de caractere în total. Un titlu de secțiune are cel mult 300 de caractere, iar un paragraf cel mult 20.000.

## Evaluările de risc din documente

Evaluările și planul de prevenire din pachet se citesc pentru biblioteca [Evaluări de risc](/evaluari-de-risc/) și pentru fișele clientului. Starea **Nimic nou** apare doar când confirmarea nu ar scrie nimic nici în bibliotecă, nici la client. Confirmă în 14 zile de la crearea sau completarea clientului.

Aplicația folosește metoda I.N.C.D.P.M. Dacă documentul folosește altă metodă sau metoda nu este clară, primești avertisment, iar factorii vin fără clase. Nu se preiau până nu îi completezi cu **Schimbă**.

### Ce alegi la evaluări

- Posturile: alege-le sau lasă evaluarea **Doar în bibliotecă**. Fișa grupurilor sensibile și celelalte fișe în afara posturilor intră doar la client, nu în bibliotecă.
- Un post care are deja o fișă cu factori: este ales **Lasă cum e**, deci pe fișă nu se scrie nimic. Alege **Adaugă după cei existenți** sau **Înlocuiește** dacă vrei factorii din document.
- Numele în bibliotecă: trebuie să fie unic, inclusiv față de evaluările arhivate. Pentru o evaluare asemănătoare, deschide **Ce diferă** și alege **Folosește ce ai** ori **Adaugă ca nouă**.

### Avertismentele pe factori

Clasele de gravitate și probabilitate rămân cum le-a scris evaluatorul, dar verifică avertismentele:

- nivel tipărit diferit de grila metodei, unde fișa preia nivelul grilei, sau gravitate și probabilitate inversate în document;
- factor inacceptabil fără măsură de prevenire;
- factor transcris dintr-un PDF, marcat **Verifică: citit dintr-un PDF**;
- o persoană numită în câmpurile planului, care rămâne doar pe fișa clientului, nu în bibliotecă.

Un factor fără clasă, componentă ori grupă nu se preia până nu îl completezi cu **Schimbă**.

### Rândurile din plan

Sub **Rânduri fără factor** apar rândurile din plan nelegate de un factor. Verifică-le cu **Vezi în document** și alege **Schimbă factorul de pe fișă**, **Adaugă ca factor** ori lasă-le în document. Rândurile de sub **Rânduri pe care nu le preluăm** le poți adăuga manual după confirmare.

### Ce scrie confirmarea evaluărilor

La confirmare, evaluările noi intră în bibliotecă, iar factorii incluși se scriu pe fișele clientului, cu legătura **Unde este folosită**. Evaluarea riscurilor (9.1) și planul de prevenire și protecție (10) ale clientului apar apoi ca documente de actualizat.
