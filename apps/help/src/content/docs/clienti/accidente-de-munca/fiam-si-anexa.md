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

FIAM este formularul pentru înregistrarea accidentului de muncă, prevăzut de Ordinul nr. 3/2007, art. 1 alin. (1) lit. a) și anexa nr. 1. Angajatorul care înregistrează accidentul îl completează pe baza procesului-verbal de cercetare, câte unul pentru fiecare persoană accidentată (H.G. nr. 1425/2006, art. 140 alin. (1)–(2)).

În pasul **FIAM** al persoanei pe care o înregistrează clientul, alege **Completează datele FIAM**. Datele cunoscute vin din dosar și din evidența clientului și a lucrătorului. Verifică dacă sunt cele de la data accidentului. Pentru o diferență care ține doar de caz, corectează valoarea în dosar, ca să păstrezi datele curente ale lucrătorului.

Pe traseul **ITM**, numărul procesului-verbal și data primirii lui vin din pasul **Procesul-verbal de cercetare de la ITM**. Completează-le acolo, iar pentru o corectură alege **Încarcă o versiune nouă** la acel pas.

## Codurile din FIAM

Caută în liste după denumire sau cod. În secțiunile J și K alegi tipul leziunii și partea corpului, mediul și procesul de muncă, activitatea fizică, abaterea, contactul, agenții materiali și cauzele. Folosește constatările din procesul-verbal pentru a alege fiecare cod. Formularul bifează codurile alese și urmează clasificările din model și precizările din Ordinul nr. 3/2007, art. 1 alin. (2) și anexele nr. 1 și 3.

## Ce verifici înainte de semnare

Deschide formularul generat și compară-l cu procesul-verbal și actele medicale. Verifică persoana accidentată, angajatorul care înregistrează, inspectoratul care ia în evidență accidentul, numărul și data procesului-verbal acolo unde se cer, urmările, codurile și descrierea accidentului. Dacă ai completat sau corectat datele după ce ai generat ciorna, alege **Generează din nou** din meniul documentului și verifică formularul înainte de a-l da angajatorului la semnat.

Formularul SSM Ușor urmează rubricile A–L ale modelului din anexa nr. 1, într-o punere în pagină proprie. Inspectoratele publică și variante proprii. Verifică varianta și cerințele de depunere ale ITM care va aviza formularul.

## Avizarea și exemplarele FIAM

Trimite **patru exemplare** pentru fiecare persoană accidentată, în cel mult **trei zile lucrătoare**. Pe traseul comisiei, termenul curge de la primirea avizului pe dosar și trimiți la ITM care a avizat. Pe traseul ITM, termenul curge de la primirea procesului-verbal și trimiți la ITM care a cercetat. Acesta verifică și avizează FIAM în cinci zile lucrătoare de la primire (H.G. nr. 1425/2006, art. 140 alin. (2)–(3)). În dosar, folosește **Înregistrează trimiterea** după expediere.

După avizare, angajatorul care înregistrează păstrează un exemplar la dosarul sau la procesul-verbal de cercetare și le distribuie pe celelalte persoanei accidentate, ITM și asigurătorului pe raza căruia își are sediul social, domiciliul ori reședința (H.G. nr. 1425/2006, art. 140 alin. (4)). Dacă ITM care a avizat și ITM care ia în evidență accidentul diferă, confirmă circuitul exemplarelor cu inspectoratul care avizează.

Dacă victima a fost propusă pentru pensionare odată cu emiterea deciziei de încadrare în grad de invaliditate, completează un exemplar și pentru dosarul de pensionare înaintat unității de expertiză medicală și recuperare a capacității de muncă (H.G. nr. 1425/2006, art. 140 alin. (5)).

## Anexa FIAM

La finalul incapacității temporare de muncă, consemnează perioadele și urmarea, apoi alege **Completează datele anexei** în pasul **Anexa FIAM**. Verifică numărul FIAM dat de ITM și actele care atestă durata. Anexa consemnează finalizarea incapacității prin reluarea activității, invaliditate sau deces (Ordinul nr. 3/2007, art. 1 alin. (1) lit. b), art. 3 și anexele nr. 2–3).

Transmite anexa în **cinci zile lucrătoare de la încheierea incapacității** la ITM la care s-a înregistrat accidentul, potrivit Ordinului nr. 3/2007, art. 3 alin. (1). H.G. nr. 1425/2006, art. 140 alin. (6), cere și ca angajatorul să anunțe în același termen ITM la care a înaintat FIAM. Dacă inspectoratele diferă, verifică destinatarii înainte de trimitere. Prezintă actele care dovedesc durata incapacității și înregistrează trimiterea la pasul anexei.
