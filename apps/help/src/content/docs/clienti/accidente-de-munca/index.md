---
title: Accidente de muncă
description: Deschide dosarul unui eveniment, pregătește comunicarea și urmărește pașii pe care îi are de făcut angajatorul.
sidebar:
  order: 0
topics:
  - id: accidente.prezentare
    heading: Deschide dosarul unui eveniment
  - id: accidente.comunicare
    heading: Comunicarea evenimentului
sources:
  - docs/architecture/adr-050-work-accidents.md
  - apps/app/src/features/clients/client-sections.ts
  - apps/app/src/features/work-accidents/work-accidents-page.tsx
  - apps/app/src/features/work-accidents/intake-dialog.tsx
  - apps/app/src/features/work-accidents/work-accident-page.tsx
  - apps/app/src/features/work-accidents/steps/communication-step.tsx
  - apps/app/src/features/work-accidents/worker-facts.tsx
  - apps/app/src/features/work-accidents/sending-dialog.tsx
---

În **Accidente de muncă** ții câte un dosar pentru fiecare eveniment al clientului, de la comunicare până la înregistrare. Aplicația pregătește actele și calculează termenele. Tu trimiți actele, consemnezi trimiterile și urmărești răspunsurile.

## Deschide dosarul unui eveniment

Deschide **Accidente de muncă** din pagina clientului și apasă **Anunță un eveniment**. Completează data, ora, locul, persoanele implicate și ce știi despre eveniment. Dacă urmarea pentru o victimă nu este încă sigură, alege **Nu știm încă** și actualizeaz-o când ai o confirmare.

Dacă lucrătorul a adus un certificat medical cu cod „accident de muncă”, vezi [Declarația lucrătorului](/clienti/accidente-de-munca/cazuri-si-urmari-speciale/#declarația-lucrătorului).

## Comunicarea evenimentului

Angajatorul comunică orice eveniment de îndată, în cel mult 24 de ore de la producere. Comunicarea merge la inspectoratul teritorial de muncă (ITM), iar la confirmarea incapacității temporare de muncă, a invalidității sau a decesului, și la asigurător. După caz, se comunică și organelor de urmărire penală (Legea 319/2006, art. 27 alin. (1); HG 1425/2006, art. 2 pct. 16 și art. 108 alin. (1)).

În pasul **Comunicarea evenimentului** pregătești formularul din anexa 13. Verifică datele cerute de lege, inclusiv împrejurările cunoscute, ocupația, vechimea, starea civilă, copiii și celelalte persoane în întreținere ale fiecărei victime (HG 1425/2006, art. 109).

Poți actualiza aici datele lucrătorului. Dacă o valoare era alta la data evenimentului, alege **Doar în acest dosar, ca la data accidentului**. Datele lipsă rămân goale în document și le completezi acolo.

Trimite comunicarea prin linkul **Comunicare eveniment** din **Formularul online**, dacă apare. Dacă lipsește județul locului, aplicația arată ITM-ul sediului. Scrie județul în datele evenimentului și verifică destinatarul. După depunere, apasă **Înregistrează trimiterea** și scrie data, destinatarul și numărul de înregistrare. Dacă sunt victime ale altor angajatori, vezi [Pe cine mai anunți și cui trimiți o copie](/clienti/accidente-de-munca/dosarul-de-cercetare/#pe-cine-mai-anunți-și-cui-trimiți-o-copie).

## Ce urmează după comunicare

- [Cine cercetează și cine înregistrează](/clienti/accidente-de-munca/cine-cerceteaza-si-cine-inregistreaza/), inclusiv când bifezi **Cercetează ITM** și când intră dosarul în registre.
- [Termenele](/clienti/accidente-de-munca/termenele/), de când curge fiecare termen și cum ceri prelungirea cercetării.
- [Dosarul de cercetare](/clienti/accidente-de-munca/dosarul-de-cercetare/), cu declarațiile, probele, opisul, copiile și [documentele lucrătorului în portal](/clienti/accidente-de-munca/dosarul-de-cercetare/#documentele-lucrătorului-după-un-accident).
- [FIAM și anexa](/clienti/accidente-de-munca/fiam-si-anexa/), verificarea înainte de semnare și destinatarii.
- [Cazuri și urmări speciale](/clienti/accidente-de-munca/cazuri-si-urmari-speciale/), pentru cercetarea ITM, accidentul ușor, certificatul medical și redeschidere.
