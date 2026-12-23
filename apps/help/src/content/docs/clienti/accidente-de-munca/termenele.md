---
title: Termenele
description: De când curge fiecare termen al angajatorului și cum consemnezi prelungirea cercetării sau returnarea dosarului.
sidebar:
  order: 2
topics:
  - id: accidente.termene
    heading: Termenele angajatorului
  - id: accidente.prelungire
    heading: Cum ceri prelungirea cercetării
  - id: accidente.aviz-itm
    heading: Avizul ITM
  - id: accidente.dosarul-refacut
    heading: Dosarul refăcut după returnare
sources:
  - docs/architecture/adr-050-work-accidents.md
  - apps/app/src/features/work-accidents/case-steps.tsx
  - apps/app/src/features/work-accidents/steps/date-steps.tsx
  - apps/app/src/features/work-accidents/work-accident-labels.ts
  - packages/contracts/src/work-accident-deadlines.ts
---

Aplicația calculează termenele angajatorului din datele consemnate în dosarul accidentului. La clienții activi, un dosar neîncheiat al cărui cel mai apropiat termen este azi sau a trecut apare și pe **Dashboard**, la [**Ce ai de făcut**](/cum-functioneaza/dashboard/#ce-ai-de-făcut).

## Termenele angajatorului

| Ce faci                                                                          | În cât timp                       | De când se calculează                                              | Temei                                                                                 |
| -------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Comunici evenimentul                                                             | De îndată, cel mult **24 de ore** | De la data și ora producerii                                       | HG 1425/2006, art. 2 pct. 16                                                          |
| Închei cercetarea comisiei                                                       | **10 zile lucrătoare**            | De la data producerii evenimentului                                | HG 1425/2006, art. 120 alin. (1)                                                      |
| Trimiți dosarul comisiei pentru avizare                                          | **5 zile lucrătoare**             | De la finalizarea cercetării                                       | HG 1425/2006, art. 125 alin. (1)                                                      |
| Completezi dosarul returnat și refaci procesul-verbal potrivit observațiilor ITM | **5 zile lucrătoare**             | De la primirea dosarului returnat                                  | HG 1425/2006, art. 125 alin. (4)–(5)                                                  |
| Trimiți FIAM pentru avizare                                                      | **3 zile lucrătoare**             | De la primirea avizului pe dosar sau a procesului-verbal de la ITM | HG 1425/2006, art. 140 alin. (2)                                                      |
| Trimiți anexa FIAM                                                               | **5 zile lucrătoare**             | De la încheierea incapacității temporare de muncă                  | HG 1425/2006, art. 140 alin. (6); Ordinul ministrului muncii 3/2007, art. 3 alin. (1) |

La termenele în zile lucrătoare, aplicația sare peste sâmbete, duminici și sărbători legale. Cele 24 de ore pentru comunicare curg și în zilele nelucrătoare. Dacă deschizi dosarul mai târziu, termenul poate apărea deja depășit.

## Cum ceri prelungirea cercetării

Dacă ai nevoie de expertize, probe sau determinări de noxe, cere prelungirea în scris și motivat, în termenul inițial de 10 zile lucrătoare, la ITM pe raza căruia s-a produs evenimentul (HG 1425/2006, art. 120 alin. (2)). Încarcă adresa la dosar, în rubrica **Alte acte (alin. 2)** (HG 1425/2006, art. 122 alin. (2) lit. g)).

După aprobare, apasă **Prelungește termenul** în **Cercetarea comisiei** și completează **Noul termen** și **Motivul sau aprobarea ITM**. Cererea o trimiți separat la ITM. Când închei cercetarea, apasă **Cercetarea s-a încheiat** și scrie data finalizării. Din acea zi curge termenul de trimitere a dosarului.

## Avizul ITM

În pasul **Avizul ITM**, apasă **Avizul a venit** și scrie data primirii.

Urmărește separat termenele autorităților. ITM analizează, avizează și restituie dosarul comisiei în cel mult 7 zile lucrătoare de la primire (HG 1425/2006, art. 125 alin. (2)).

## Dosarul refăcut după returnare

Dacă ITM a returnat dosarul pentru completări, apasă **Dosarul a fost returnat** în pasul **Avizul ITM** și scrie data primirii. Urmează observațiile scrise ale ITM și pregătește o versiune nouă la **Dosarul refăcut după returnare**. Versiunea trimisă anterior rămâne în istoric.
