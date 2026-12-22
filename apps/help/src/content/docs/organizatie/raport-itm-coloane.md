---
title: Coloanele raportului pentru ITM
description: De unde ia aplicația fiecare coloană a raportului semestrial pentru ITM, ce puncte din art. 15 se socotesc, ce completezi de mână și cum modifici valorile.
topics:
  - id: organizatie.raport-itm-coloane
    heading: De unde vine fiecare coloană
  - id: organizatie.raport-itm-de-mana
    heading: Ce completezi de mână
  - id: organizatie.raport-itm-modificari
    heading: Cum schimbi o valoare
sources:
  - docs/architecture/adr-051-itm-semi-annual-report.md
  - packages/contracts/src/itm-reports.ts
  - apps/api/src/modules/itm-reports/compute.ts
  - apps/api/src/modules/itm-reports/render.ts
  - apps/app/src/features/itm-report/report-table.tsx
  - apps/app/src/features/itm-report/cell-dialog.tsx
  - apps/app/src/features/itm-report/row-dialog.tsx
  - apps/app/src/features/itm-report/fill-column-dialog.tsx
  - apps/app/src/features/itm-report/labels.ts
---

Valorile calculate urmăresc datele din aplicație până când pornești semnarea sau marchezi raportul ca trimis (vezi [Raportul semestrial pentru ITM](/organizatie/raport-itm/)).

Numerele coloanelor sunt cele din modelul standard. În aplicație, patru coloane au titluri scurte: **CAEN**, **Total angajați**, **Cine a lucrat** și **Ore alocate**.

## De unde vine fiecare coloană

Coloana **0. Nr. crt.** numerotează rândurile în ordinea alfabetică a clienților. Sub fiecare valoare calculată apare sursa ei, ca să vezi ce lipsește.

### Activități desfășurate (coloana 1)

Coloana arată punctele din art. 15 alin. (1) pe care aplicația le vede făcute la client în semestru (HG 1425/2006, art. 15 alin. (1) și anexa 10, nota \*2); HG 955/2010):

- Standard, Timiș și Brașov: „Art. 15 alin. (1) pct. 1, 2, 7 din H.G. 1425/2006”;
- Bihor: „1;2;7”;
- Caraș-Severin: „Art. 15 pct. 1; pct. 2; pct. 7”.

Dintre documente contează doar cele emise în semestru, după data emiterii. Ciornele, coperțile, anexa privind semnarea electronică și documentele SU nu se socotesc, pentru că raportul cere doar activitățile SSM.

Dacă aplicația nu găsește nicio activitate, celula rămâne goală, cu **De completat**. Aplicația nu pune aceeași frază la toți clienții, ca să nu declare activități nefăcute.

### Ce punct primește fiecare activitate

| Ce vede aplicația în semestru                                           | Punctul |
| ----------------------------------------------------------------------- | ------- |
| Evaluarea riscurilor; decizia privind echipa de evaluare a riscurilor   | 1       |
| Planul de prevenire și protecție                                        | 2       |
| Instrucțiunile proprii                                                  | 3       |
| Atribuțiile SSM pentru fișele posturilor                                | 4       |
| Fișa de atribuții semnată de un lucrător                                | 5       |
| Materialul pentru instruirea introductiv-generală                       | 6       |
| Tematica și programul de instruire                                      | 7 și 8  |
| Decizia privind instruirea; o instruire ținută; un test dat             | 7       |
| Testul la angajare                                                      | 8       |
| Decizia privind pericolul grav și iminent                               | 9       |
| Evidența zonelor cu risc ridicat și specific                            | 10      |
| Fișele de identificare a factorilor de risc profesional                 | 13      |
| Raportul de control; regulamentul de control intern                     | 17      |
| Lista internă a echipamentului individual de protecție                  | 20      |
| Dosar de accident cu o etapă încheiată sau un document emis în semestru | 22      |
| Registrele de evidență a evenimentelor; un FIAM emis                    | 23      |
| Decizia privind reprezentanții lucrătorilor                             | 26      |
| Decizia privind primul ajutor; informarea angajatorului                 | 33      |

### Beneficiar, CAEN, salariați și participanți (coloanele 2–5)

- **2. Beneficiar**: denumirea clientului fără „S.C.”, cu forma juridică la sfârșit. Modelul Caraș-Severin adaugă sediul clientului, cu localitatea, adresa și județul.
- **3. Profil**: codul CAEN actual al clientului.
- **4. Total salariați**: lucrătorii angajați până în ultima zi a semestrului și neplecați până atunci, fără cei arhivați ca greșeli. Aplicația numără toți lucrătorii înregistrați, pentru că nu știe cine are contract individual de muncă. Corectează unde contează.
- **5. Participanți la instruire**: lucrătorii distincți, fără cei arhivați, care au avut în semestru o instruire SSM, inclusiv pe hârtie, sau un test SSM.

### Evenimente (coloanele 6–12)

- **6 și 7. Da / Nu**: Standard și Brașov pun **X** la **Da** sau **Nu**. Coloana 7 urmează coloana 6: scrie 0 la **Da** pentru **X** la **Nu**. Caraș-Severin scrie **DA** sau **NU**. Timiș și Bihor pun suma coloanelor 8–12 la **Da** și 0 la **Nu**.
- **8–11. Evenimentele**: dosarele clientului din semestru, înregistrate la el, numărate pe dosar, nu pe victimă:
  - **8. Accidente ușoare**: cel puțin o victimă cu urmări ușoare, niciuna mai gravă;
  - **9. Accidente de muncă**: cel puțin o victimă cu incapacitate temporară de muncă, invaliditate sau deces;
  - **10. Accidente de traseu sau de circulație**: indiferent de urmări;
  - **11. Incidente periculoase**.
- **12. Boli profesionale**: se scriu de mână.

Dosarele „Nu este accident de muncă” sau „Declarație arhivată” și victimele altui angajator nu se numără. Accidentele fără victimă ori cu urmări necunoscute și persoanele dispărute apar la **Observații**. Scrie-le într-o coloană dacă ITM-ul o cere.

### Cauza, cine a lucrat, ore, controale și totaluri (coloanele 13–17)

- **13. Cauza producerii**: cauzele alese în FIAM. Caraș-Severin scrie codurile cu litera listei, de la a la d, de exemplu „a.01; c.092”. Bihor preia FIAM doar la un singur eveniment, iar la mai multe lasă **De completat**.
- **14. Persoana care a efectuat activitatea**: membrii care au emis documente SSM în semestru sau au ținut instruiri SSM, adică au semnat ca instructor sau au numele instructorului. Dacă la client au instruit și oamenii lui, verifică numele.
- **15. Timp alocat**: orele instruirilor SSM din semestru, o dată pe instruire, cu cel mult o zecimală. O instruire fără durată se socotește 0 ore.
- **16. Controale ITM**: se scriu de mână.
- **17. Observații**: goală, în afara notelor din dosarele de accident.

**TOTAL** adună coloanele 8–12 și 15 și numără persoanele distincte la coloana 14. Timiș adună și coloanele 6–7. Bihor adună coloanele 4–12 și 15 și lasă coloana 14 goală. În Excel totalurile sunt formule.

## Ce completezi de mână

Aplicația nu ține evidența acestor date, așa că le scrii tu:

- **12. Boli profesionale**: numărul lor la fiecare client.
- **13. Cauza producerii**, când lipsește din FIAM: cauza evenimentului la Standard și Brașov, cauza din FIAM la Timiș, codul cu litera listei la Caraș-Severin.
- **13. Cauza producerii la Bihor**, pentru mai multe evenimente: „conform P.V. cercetare avizat și înregistrat”, cu numărul și data fiecărui proces-verbal.
- **15. Timp alocat**: adaugă orele pentru evaluări, documente, controale și cercetarea accidentelor.
- **16. Controale ITM**:
  - Standard și Brașov: controalele din semestru;
  - Timiș: tipul controlului din lista afișată în fereastră;
  - Bihor: numărul și data procesului-verbal al ultimului control din ultimii 3 ani, cu numele inspectorului;
  - Caraș-Severin: controalele din semestru, cu sancțiunile date.

Verifică și **Total salariați**, **Activități desfășurate** unde celula este goală și **Persoana care a efectuat activitatea**.

## Cum schimbi o valoare

Apasă pe o celulă, scrie valoarea la **Ce scrie în raport** și apasă **Salvează**. Celula rămâne marcată **Modificat de tine** și nu se mai schimbă odată cu datele din aplicație. Din aceeași fereastră revii la valoarea calculată, iar din fereastra clientului readuci toate valorile rândului cu **Revino la valorile calculate**.

Apasă **Completează o coloană** ca să pui aceeași valoare pe rândurile unde coloana este goală sau 0. Este util la primul raport, când semestrul are puține înregistrări. Fiecare celulă completată astfel rămâne modificabilă și poate reveni la valoarea calculată.
