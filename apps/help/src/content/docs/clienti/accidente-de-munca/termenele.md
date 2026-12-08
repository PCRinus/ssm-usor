---
title: Termenele
description: Află de când curge fiecare termen al angajatorului și cum consemnezi o prelungire a cercetării.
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

## Termenele angajatorului

| Ce faci                                                                          | În cât timp                       | De când se calculează                                                           | Temei                                                                           |
| -------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Comunici evenimentul                                                             | De îndată, cel mult **24 de ore** | De la data și ora producerii                                                    | H.G. nr. 1425/2006, art. 2 pct. 16                                              |
| Închei cercetarea comisiei                                                       | **10 zile lucrătoare**            | De la data producerii evenimentului                                             | H.G. nr. 1425/2006, art. 120 alin. (1)                                          |
| Trimiți dosarul comisiei pentru avizare                                          | **5 zile lucrătoare**             | De la finalizarea cercetării                                                    | H.G. nr. 1425/2006, art. 125 alin. (1)                                          |
| Completezi dosarul returnat și refaci procesul-verbal potrivit observațiilor ITM | **5 zile lucrătoare**             | De la primirea dosarului returnat                                               | H.G. nr. 1425/2006, art. 125 alin. (4)–(5)                                      |
| Trimiți FIAM pentru avizare                                                      | **3 zile lucrătoare**             | De la primirea avizului pe dosar sau a procesului-verbal de cercetare de la ITM | H.G. nr. 1425/2006, art. 140 alin. (2)                                          |
| Trimiți anexa FIAM                                                               | **5 zile lucrătoare**             | De la încheierea incapacității temporare de muncă                               | H.G. nr. 1425/2006, art. 140 alin. (6), și Ordinul nr. 3/2007, art. 3 alin. (1) |

La termenele în zile lucrătoare, aplicația sare peste sâmbete, duminici și sărbători legale. Cele 24 de ore curg și în zilele nelucrătoare. Dacă deschizi dosarul mai târziu, termenul poate apărea deja depășit. Pagina dosarului arată termenul fiecărui pas pe baza datei consemnate. Pașii scadenți azi sau depășiți apar și pe **Dashboard**, la **Ce ai de făcut**.

## Cum ceri prelungirea cercetării

Dacă ai nevoie, de exemplu, de expertize, probe sau determinări de noxe, cere prelungirea **în scris și motivat**, în termenul inițial de 10 zile lucrătoare, la ITM pe raza căruia s-a produs evenimentul (H.G. nr. 1425/2006, art. 120 alin. (2)). Adaugă adresa la dosar, la **Alte acte (alin. 2)** (art. 122 alin. (2) lit. g) din aceeași hotărâre).

După ce ai noul termen, folosește **Prelungește termenul** în **Cercetarea comisiei** și completează **Noul termen** și **Motivul sau aprobarea ITM**. Cererea o trimiți separat la ITM. Când ai încheiat lucrul, alege **Cercetarea s-a încheiat** și trece data finalizării. Din ziua aceea se calculează termenul de trimitere a dosarului.

## Avizul ITM

În pasul **Avizul ITM**, alege **Avizul a venit** și trece data primirii.

Urmărește separat termenele autorităților. ITM analizează, avizează și restituie dosarul comisiei în cel mult șapte zile lucrătoare de la primire (H.G. nr. 1425/2006, art. 125 alin. (2)).

## Dosarul refăcut după returnare

Dacă ITM a returnat dosarul pentru completări, alege **Dosarul a fost returnat** și trece data la care l-ai primit. Urmează observațiile scrise ale ITM și pregătește o nouă versiune la **Dosarul refăcut după returnare**. Versiunea trimisă anterior rămâne în istoricul dosarului.
