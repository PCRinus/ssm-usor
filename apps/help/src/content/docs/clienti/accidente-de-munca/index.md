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

## Deschide dosarul unui eveniment

Din pagina clientului, mergi la **Lucrători și instruiri**, deschide **Accidente de muncă** și alege **Anunță un eveniment**. Completează data, ora, locul exact, persoanele implicate și ce se știe despre împrejurări. Dacă urmarea pentru o victimă e încă neclară, alege **Nu știm încă** și revino la datele victimei când ai o confirmare.

În dosar vezi pașii pentru cazul ales, starea lor și următorul termen. Aplicația pregătește actele și calculează termenele pe baza datelor din dosar. Tu trimiți actele, consemnezi trimiterile și urmărești răspunsurile.

Dacă ai primit un certificat medical cu cod **accident de muncă**, vezi [Declarația lucrătorului](/clienti/accidente-de-munca/cazuri-si-urmari-speciale/#declarația-lucrătorului) pentru pașii de la certificat până la comunicare sau arhivare.

## Comunicarea evenimentului

Angajatorul comunică evenimentul de îndată, în cel mult **24 de ore de la producere**. Trimite comunicarea la inspectoratul teritorial de muncă (ITM), iar la confirmarea incapacității temporare de muncă, a invalidității sau a decesului, și la asigurător. După caz, comunică și organelor de urmărire penală (Legea nr. 319/2006, art. 27 alin. (1), și H.G. nr. 1425/2006, art. 2 pct. 16 și art. 108 alin. (1)).

În **Comunicarea evenimentului** pregătești formularul din anexa nr. 13. Verifică datele cerute la art. 109 din H.G. nr. 1425/2006, inclusiv împrejurările cunoscute, ocupația și vechimea fiecărei victime, starea civilă, copiii și celelalte persoane în întreținere. Poți actualiza datele lucrătorilor din acest pas. Pentru o valoare care era alta la data evenimentului, folosește valoarea din dosar. Verifică și completează în document câmpurile care au rămas goale.

În pasul de comunicare, folosește linkul **Comunicare eveniment** din **Formularul online**, dacă este afișat. Dacă aplicația arată ITM-ul sediului fiindcă lipsește județul locului, completează județul în datele evenimentului și verifică destinatarul. După depunere, folosește **Înregistrează trimiterea** și trece data, destinatarul și numărul de înregistrare primit. Dacă sunt victime ale altor angajatori, vezi [Pe cine mai anunți și cui trimiți o copie](/clienti/accidente-de-munca/dosarul-de-cercetare/#pe-cine-mai-anunți-și-cui-trimiți-o-copie).

## Ce urmează după comunicare

- [Cine cercetează și cine înregistrează](/clienti/accidente-de-munca/cine-cerceteaza-si-cine-inregistreaza/), inclusiv când alegi **Cercetează ITM**.
- [Termenele](/clienti/accidente-de-munca/termenele/), cu data de la care curge fiecare și când poți cere o prelungire.
- [Dosarul de cercetare](/clienti/accidente-de-munca/dosarul-de-cercetare/), cu declarațiile, probele, opisul și copiile.
- [FIAM și anexa](/clienti/accidente-de-munca/fiam-si-anexa/), cu verificarea înainte de semnare și destinatarii.
- [Cazuri și urmări speciale](/clienti/accidente-de-munca/cazuri-si-urmari-speciale/), pentru cercetarea ITM, accidentul ușor, certificatul medical și redeschidere.
- [Registrele clientului](/clienti/accidente-de-munca/cine-cerceteaza-si-cine-inregistreaza/#registrele-clientului), ca să vezi când intră un caz în documentul 7.1.
- [Documentele lucrătorului după un accident](/clienti/angajati/portal-si-act-aditional/#documentele-lucrătorului-după-un-accident), pentru ce poate descărca din portal.
