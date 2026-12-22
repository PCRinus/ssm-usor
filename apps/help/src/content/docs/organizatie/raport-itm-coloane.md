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

Valorile calculate urmează datele din aplicație până când pornești semnarea în aplicație sau marchezi raportul ca trimis (vezi [Raportul semestrial pentru ITM](/organizatie/raport-itm/)).

Numerele coloanelor sunt cele din modelul standard. În aplicație, unele au alt titlu: **CAEN** pentru Profil, **Total angajați** pentru Total salariați, **Cine a lucrat** pentru Persoana care a efectuat activitatea și **Ore alocate** pentru Timp alocat.

## De unde vine fiecare coloană

Coloana **0. Nr. crt.** numerotează rândurile în ordinea alfabetică a clienților. Sub fiecare valoare calculată apare sursa ei, ca să vezi ce lipsește.

### Activități desfășurate (coloana 1)

Anexa 10 cere activitățile desfășurate dintre cele de la art. 15. Coloana arată punctele din art. 15 alin. (1) pe care aplicația le vede făcute la client în semestru (HG 1425/2006, art. 15 alin. (1) și anexa 10, nota \*2); HG 955/2010):

- Standard, Timiș și Brașov: „Art. 15 alin. (1) pct. 1, 2, 7 din H.G. 1425/2006”;
- Bihor: „1;2;7”;
- Caraș-Severin: „Art. 15 pct. 1; pct. 2; pct. 7”.

Dintre documente contează doar cele emise în semestru, după data emiterii. Ciornele, coperțile și anexa privind semnarea electronică nu se socotesc. Nici documentele SU nu se socotesc, pentru că raportul cere doar activitățile SSM.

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

### Beneficiar, CAEN, angajați și participanți (coloanele 2–5)

- **2. Beneficiar**: denumirea clientului fără „S.C.”, cu forma juridică la sfârșit. Modelul Caraș-Severin adaugă sediul clientului, cu localitatea, adresa și județul.
- **3. CAEN**: codul CAEN actual al clientului.
- **4. Total angajați**: lucrătorii angajați până în ultima zi a semestrului și neplecați până atunci, fără cei arhivați ca greșeli. Aplicația nu știe cine are contract individual de muncă. Corectează numărul dacă ai înregistrat și persoane fără un astfel de contract.
- **5. Participanți la instruire**: lucrătorii, fiecare numărat o singură dată, fără cei arhivați, care au avut în semestru o instruire SSM, inclusiv pe hârtie, sau un test SSM.

### Evenimente (coloanele 6–12)

- **6 și 7. Da / Nu**: modelele standard și Brașov pun **X** la **Da** sau la **Nu**, iar Caraș-Severin scrie **DA** sau **NU**. În aceste trei modele, coloana 7 nu se modifică. Ca să apară răspunsul la **Nu**, scrie 0 la **Da**. Modelele Timiș și Bihor pun la **Da** suma coloanelor 8–12 și la **Nu** 0.
- **8–11. Evenimentele** produse în semestru, din dosarele de accident pe care clientul le înregistrează la el. Se numără dosarele, nu victimele:
  - **8. Accidente ușoare**: cel puțin o victimă cu urmări ușoare, niciuna mai gravă;
  - **9. Accidente de muncă**: cel puțin o victimă cu incapacitate temporară de muncă, invaliditate sau deces;
  - **10. Accidente de traseu sau de circulație**: indiferent de urmări;
  - **11. Incidente periculoase**.
- **12. Boli profesionale**: le scrii tu în aplicație.

Nu se numără dosarele încheiate cu „Nu este accident de muncă” sau „Declarație arhivată” și nici victimele înregistrate de alt angajator. La **Observații** apar persoanele dispărute, accidentele fără victimă și accidentele de muncă ale căror urmări nu se știu încă. Dacă ITM-ul vrea să numeri un astfel de accident, scrie-l în coloana potrivită. Persoana dispărută nu are coloană.

### Cauza, cine a lucrat, ore, controale și totaluri (coloanele 13–17)

- **13. Cauza producerii**: cauzele alese în FIAM. Modelul Caraș-Severin scrie codurile cu litera listei, de la a la d, de exemplu „a.01; c.092”. Modelul Bihor ia cauzele din FIAM doar când clientul are un singur eveniment. La mai multe, celula rămâne **De completat**.
- **14. Cine a lucrat**: membrii care au emis documente SSM în semestru sau au ținut instruiri SSM, adică au semnat ca instructor sau sunt trecuți ca instructor cu numele lor. Dacă la client au instruit și oamenii lui, verifică numele. Dacă scrii mai multe nume, desparte-le prin virgulă.
- **15. Ore alocate**: orele instruirilor SSM din semestru, fiecare instruire o singură dată, nu pe fiecare participant. O instruire fără durată se socotește cu 0 ore.
- **16. Controale ITM**: le scrii tu în aplicație.
- **17. Observații**: goală, în afara notelor din dosarele de accident.

**TOTAL** adună coloanele 8–12 și 15 și numără persoanele diferite de la coloana 14. Modelul Timiș adună și coloanele 6–7. Modelul Bihor adună coloanele 4–12 și 15 și lasă coloana 14 goală. În Excel totalurile sunt formule.

## Ce completezi de mână

Aplicația nu ține evidența acestor date, așa că le scrii tu:

- **12. Boli profesionale**: numărul lor la fiecare client.
- **13. Cauza producerii**, când accidentul nu are FIAM sau în FIAM nu sunt alese cauze:
  - Standard, Brașov și, pentru un singur eveniment, Bihor: cauza evenimentului;
  - Timiș: cauza scrisă în FIAM;
  - Caraș-Severin: codul cauzei, cu litera listei.
- **13. Cauza producerii la Bihor**, pentru mai multe evenimente: „conform P.V. cercetare avizat și înregistrat”, cu numărul și data fiecărui proces-verbal.
- **15. Ore alocate**: adaugă orele pentru evaluări, documente, controale, cercetarea accidentelor și celelalte activități.
- **16. Controale ITM**:
  - Standard și Brașov: controalele din semestru;
  - Timiș: tipul controlului din lista afișată în fereastră;
  - Bihor: numărul și data procesului-verbal al ultimului control din ultimii 3 ani, cu numele inspectorului;
  - Caraș-Severin: controalele din semestru, cu sancțiunile date.

Verifică și **Total angajați** și **Cine a lucrat**. La **Activități desfășurate**, completează celulele goale.

## Cum schimbi o valoare

Apasă pe o celulă, scrie valoarea la **Ce scrie în raport** și apasă **Salvează**. Celula rămâne marcată **Modificat de tine** și nu se mai schimbă odată cu datele din aplicație. Din aceeași fereastră revii la valoarea calculată, iar din fereastra clientului readuci toate valorile rândului cu **Revino la valorile calculate**.

Apasă **Completează o coloană** ca să pui aceeași valoare pe rândurile unde coloana este goală sau 0. Este util la primul raport, când semestrul are puține înregistrări. Orice celulă completată astfel se poate modifica sau readuce la valoarea calculată.
