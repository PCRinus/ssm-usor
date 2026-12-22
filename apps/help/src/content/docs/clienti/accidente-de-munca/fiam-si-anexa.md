---
title: FIAM și anexa
description: Completează un FIAM pentru fiecare persoană accidentată, verifică formularul înainte de semnare și trimite anexa la sfârșitul incapacității.
sidebar:
  order: 4
topics:
  - id: accidente.fiam
    heading: FIAM
  - id: accidente.coduri-fiam
    heading: Codurile din FIAM
  - id: accidente.verificare-fiam
    heading: Ce verifici înainte de semnare
  - id: accidente.trimitere-fiam
    heading: Avizarea și exemplarele FIAM
  - id: accidente.anexa-fiam
    heading: Anexa FIAM
sources:
  - docs/architecture/adr-050-work-accidents.md
  - apps/app/src/features/work-accidents/steps/simple-steps.tsx
  - apps/app/src/features/work-accidents/steps/date-steps.tsx
  - apps/app/src/features/work-accidents/sending-dialog.tsx
  - apps/app/src/features/work-accidents/evidence-section.tsx
  - apps/app/src/features/work-accidents/fiam/fiam-dialog.tsx
  - packages/contracts/src/fiam-codes.ts
  - packages/document-engine/src/fiam.ts
  - packages/document-engine/templates/case/work_accident_fiam.docx
  - packages/document-engine/templates/case/work_accident_fiam_annex.docx
---

## FIAM

FIAM este formularul pentru înregistrarea accidentului de muncă. Angajatorul care înregistrează accidentul completează câte unul pentru fiecare persoană accidentată, pe baza procesului-verbal de cercetare (HG 1425/2006, art. 140 alin. (1)–(2); Ordinul ministrului muncii 3/2007, art. 1 alin. (1) lit. a) și anexa 1).

În pasul **FIAM** al persoanei înregistrate de client, apasă **Completează datele FIAM**. Datele cunoscute vin din dosar și din evidența clientului și a lucrătorului. Dacă o valoare era alta la data accidentului, corecteaz-o doar în dosar, ca să păstrezi datele actuale ale lucrătorului.

Pe traseul **ITM**, numărul și data primirii procesului-verbal vin din pasul **Procesul-verbal de cercetare de la ITM**. Pentru o corectură, apasă **Încarcă o versiune nouă** la acel pas.

## Codurile din FIAM

Caută în liste după denumire sau cod. În secțiunile J și K alegi, după constatările din procesul-verbal, tipul leziunii, partea corpului, mediul și procesul de muncă, activitatea fizică, abaterea, contactul, agenții materiali și cauzele. Formularul bifează codurile alese după clasificările oficiale (Ordinul ministrului muncii 3/2007, art. 1 alin. (2) și anexele 1 și 3).

## Ce verifici înainte de semnare

Compară formularul generat cu procesul-verbal și cu actele medicale. Verifică persoana accidentată, angajatorul care înregistrează, ITM care ia în evidență accidentul, numărul și data procesului-verbal, urmările, codurile și descrierea. Dacă modifici datele după generarea ciornei, alege **Generează din nou** din meniul documentului înainte de semnare.

Formularul SSM Ușor păstrează rubricile A–L ale anexei 1 într-o punere în pagină proprie. Verifică varianta și cerințele de depunere ale ITM care avizează. Formularul și anexa păstrează rubrica „L.S.” din model, dar angajatorii nu au obligația să aplice ștampila (vezi [Dosarul trimis la ITM pentru avizare](/clienti/accidente-de-munca/dosarul-de-cercetare/#dosarul-trimis-la-itm-pentru-avizare)).

## Avizarea și exemplarele FIAM

Trimite 4 exemplare pentru fiecare persoană accidentată, în cel mult 3 zile lucrătoare. Pe traseul comisiei, termenul curge de la primirea avizului pe dosar și trimiți la ITM care a avizat. Pe traseul ITM, termenul curge de la primirea procesului-verbal și trimiți la ITM care a cercetat. ITM verifică și avizează FIAM în 5 zile lucrătoare de la primire (HG 1425/2006, art. 140 alin. (2)–(3)). Apasă **Înregistrează trimiterea** după expediere.

După avizare, angajatorul care înregistrează accidentul anexează un exemplar la dosar sau la procesul-verbal. Pe celelalte le dă persoanei accidentate, asigurătorului și ITM de la sediul social, domiciliul ori reședința angajatorului (HG 1425/2006, art. 140 alin. (4)). Dacă ITM care avizează și ITM care ia în evidență accidentul diferă, confirmă circuitul exemplarelor cu inspectoratul care avizează.

Dacă victima a fost propusă pentru pensionare odată cu emiterea deciziei de încadrare într-o grupă de invaliditate, completează un exemplar pentru dosarul de pensionare trimis unității de expertiză medicală și recuperare a capacității de muncă (HG 1425/2006, art. 140 alin. (5)).

## Anexa FIAM

La finalul incapacității temporare de muncă, consemnează perioadele și urmarea, apoi apasă **Completează datele anexei** în pasul **Anexa FIAM**. Verifică numărul FIAM dat de ITM și actele care atestă durata. Anexa consemnează reluarea activității, invaliditatea sau decesul (Ordinul ministrului muncii 3/2007, art. 1 alin. (1) lit. b), art. 3 și anexele 2 și 3).

Trimite anexa în 5 zile lucrătoare de la încheierea incapacității la ITM la care s-a înregistrat accidentul, împreună cu actele doveditoare (Ordinul ministrului muncii 3/2007, art. 3 alin. (1)–(2)). În același termen trebuie anunțat și ITM la care ai înaintat FIAM (HG 1425/2006, art. 140 alin. (6)). Dacă inspectoratele diferă, verifică destinatarii înainte de trimitere, apoi consemnează trimiterea.
