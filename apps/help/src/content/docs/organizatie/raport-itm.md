---
title: Raportul semestrial pentru ITM
description: Raportul de activitate pe care serviciul extern îl trimite la ITM de două ori pe an, cum îl completează aplicația din datele tale, ce scrii de mână și cum îl semnezi și îl trimiți.
topics:
  - id: organizatie.raport-itm
    heading: Ce este raportul
  - id: organizatie.raport-itm-termen
    heading: Termenul
  - id: organizatie.raport-itm-model
    heading: Modelul raportului
  - id: organizatie.raport-itm-antet
    heading: Antetul
  - id: organizatie.raport-itm-clienti
    heading: Clienții din raport
  - id: organizatie.raport-itm-coloane
    heading: De unde vine fiecare coloană
  - id: organizatie.raport-itm-de-mana
    heading: Ce completezi de mână
  - id: organizatie.raport-itm-modificari
    heading: Cum schimbi o valoare
  - id: organizatie.raport-itm-semnare
    heading: Semnarea și trimiterea
  - id: organizatie.raport-itm-trimis
    heading: Marcat ca trimis
sources:
  - docs/architecture/adr-051-itm-semi-annual-report.md
  - packages/contracts/src/itm-reports.ts
  - apps/api/src/modules/itm-reports/compute.ts
  - apps/api/src/modules/itm-reports/handlers.ts
  - apps/api/src/modules/itm-reports/render.ts
  - apps/api/src/modules/itm-reports/reminder.ts
  - apps/app/src/features/dashboard/dashboard-page.tsx
  - apps/app/src/routes/_authenticated/organizatie/raport-itm.tsx
  - apps/app/src/features/itm-report/itm-report-page.tsx
  - apps/app/src/features/itm-report/report-header-section.tsx
  - apps/app/src/features/itm-report/report-table.tsx
  - apps/app/src/features/itm-report/cell-dialog.tsx
  - apps/app/src/features/itm-report/row-dialog.tsx
  - apps/app/src/features/itm-report/fill-column-dialog.tsx
  - apps/app/src/features/itm-report/add-client-dialog.tsx
  - apps/app/src/features/itm-report/mark-sent-dialog.tsx
  - apps/app/src/features/itm-report/labels.ts
  - apps/app/src/features/itm-report/start-signing-dialog.tsx
  - apps/app/src/features/itm-report/signing-section.tsx
  - apps/api/src/modules/itm-reports/signing.ts
---

Raportul semestrial de activitate îl pregătești în **Organizație**, la tabul **Raport ITM**. Tabul îl văd doar adminii organizației.

## Ce este raportul

Un serviciu extern de prevenire și protecție întocmește, pentru fiecare semestru, un raport de activitate după modelul din anexa nr. 10 la normele metodologice de aplicare a Legii nr. 319/2006, aprobate prin H.G. nr. 1425/2006 (art. 34 alin. (1)). Raportul arată, client cu client, ce activități de prevenire și protecție ai desfășurat, câți lucrători au fost instruiți, ce evenimente s-au produs, cine a lucrat și cât timp.

Raportul e al serviciului, nu al unui client: unul pe semestru, pentru toată organizația. Semestrul I ține de la 1 ianuarie la 30 iunie, semestrul al II-lea de la 1 iulie la 31 decembrie, după ora României.

Aplicația completează raportul din ce ai înregistrat: clienții și contractele lor, lucrătorii, instruirile, testele, documentele emise și dosarele de accident. Tu verifici valorile, scrii ce aplicația nu are de unde ști, îl descarci, îl semnezi și îl trimiți.

Raportul e inclus în orice plan.

## Termenul

Raportul pleacă la ITM-ul județului în care serviciul își are sediul, în 15 zile de la încheierea semestrului (H.G. nr. 1425/2006, art. 34 alin. (2)):

- raportul pe semestrul I, până pe **15 iulie**;
- raportul pe semestrul al II-lea, până pe **15 ianuarie** al anului următor.

Lipsa raportului se sancționează cu amendă de la 5.000 la 10.000 de lei (Legea nr. 319/2006, art. 40), iar după două rapoarte consecutive netrimise la termen, certificatul de abilitare se retrage (H.G. nr. 1425/2006, art. 41 alin. (1)).

Din prima zi după încheierea semestrului, pe **Dashboard**, la **Ce ai de făcut**, adminii văd **Raportul semestrial pentru ITM**, cu semestrul și termenul. Rămâne acolo până marchezi raportul ca trimis (vezi [Marcat ca trimis](#marcat-ca-trimis)) și se face roșu după ce termenul a trecut. Nu primești email. Dacă organizația ta a fost creată în aplicație după încheierea semestrului, Dashboardul nu îți amintește de raportul acelui semestru, dar îl poți pregăti la fel din tab.

Lista **Semestrul** din tab are ultimul semestru încheiat și semestrele pentru care ai început deja un raport. Un semestru care nu s-a încheiat nu are raport.

## Modelul raportului

Unele ITM-uri cer raportul pe un formular al lor. Toate păstrează cele 18 coloane ale anexei nr. 10, în aceeași ordine, dar diferă în antet, în felul în care se completează unele celule și în tipul fișierului. **Modelul raportului** îl alege aplicația după județul sediului din **Date firmă**, fiindcă acolo trimiți raportul:

- **ITM Timiș** (Excel), pentru un sediu în județul Timiș. E modelul pe care ITM Timiș îl trimite serviciilor, cu un rând pe client.
- **ITM Bihor, Iași, Neamț** (Excel), pentru un sediu în județele Bihor, Iași sau Neamț. E formularul Excel pe care îl publică cele trei ITM-uri, cu antetul, coloanele și notele lui.
- **ITM Caraș-Severin** (Word), pentru un sediu în județul Caraș-Severin. E formularul ITM Caraș-Severin, cu titlul „Raport de activitate pentru semestrul … anul …”, legenda tipurilor de evenimente și notele lui despre coloanele 1, 13 și 16.
- **ITM Brașov, Covasna** (Word), pentru un sediu în județele Brașov sau Covasna. E formularul publicat de cele două ITM-uri, cu rândul „Semestrul … / Anul …” sub titlu, fără fax și fără data înregistrării la registrul comerțului în antet, și cu legenda coloanelor A, B și C. Coloanele sunt numerotate de la 0 la 16; coloana de observații nu are număr.
- **Standard, anexa nr. 10** (Word), pentru toate celelalte județe. E anexa nr. 10 așa cum e în lege, cu nota de subsol \*2) în forma dată de H.G. nr. 955/2010 și cu două schimbări: coloana controalelor are numărul 16 (în imaginea anexei apare a doua oară cu numărul 15), iar sub titlu apare rândul „Semestrul … anul …”, ca raportul să spună ce perioadă acoperă.

Poți alege oricând modelul standard în locul celui ales după județ. Fără județ în **Date firmă**, modelul e cel standard. Modelul se poate schimba până marchezi raportul ca trimis, dar nu cât timp raportul e în semnare (vezi [Semnarea și trimiterea](#semnarea-și-trimiterea)).

## Antetul

Antetul ia datele organizației:

- din **Date firmă**: denumirea, sediul cu județul și localitatea, **Cod poștal**, **Telefon**, **Email**, CUI-ul, numărul și **Data înregistrării** la registrul comerțului și reprezentantul legal, cu numele și funcția lui;
- din **Abilitări**: numărul și data certificatului de abilitare și **Conducătorul serviciului extern**.

Adresa de email din **Date firmă** e cea pe care o arată raportul, nu cea de facturare. Rândul de fax al modelelor care îl au rămâne gol.

Când lipsește ceva, antetul îți arată ce, cu **Completează în Date firmă** sau **Completează în Abilitări**, care te duc direct la câmp.

**Numărul și data raportului** sunt numărul de ieșire din registrul firmei tale (nota de subsol \*1) din anexa nr. 10). Le scrii pe raport.

## Clienții din raport

În raport intră fiecare client pe care l-ai servit în semestru, oricât de puțin, pe câte un rând:

- **Cu contract de prestări**: de la data de început a contractului. Un contract care nu se reînnoiește singur se încheie la data de început plus durata lui, minus o zi. Arhivarea clientului încheie și ea serviciul.
- **Fără contract**: de la prima activitate SSM înregistrată la el (o instruire, un test, un document emis sau un dosar de accident), până e arhivat. Un client fără contract și fără nicio activitate înregistrată nu intră.

Data la care ai adăugat clientul în aplicație nu contează: când începi să folosești aplicația, clienții îi adaugi după ce lucrai deja pentru ei.

Un client cu care ai încheiat colaborarea în mai a primit servicii din ianuarie până în mai, așa că apare în raport. Un client la care n-ai avut activitate în semestru apare cu zerouri. Un semestru fără niciun client dă tot un raport, „pe 0”: cu antetul completat și tabelul fără rânduri, cu TOTAL 0.

Când apeși pe numele clientului, fereastra îți spune de ce e în raport (de exemplu, contractul cu datele lui). Cu **Scoate din raport** îl scoți. Rămâne sub tabel, la **Scos din raport de tine**, de unde îl aduci înapoi cu **Pune înapoi**. Un client pe care aplicația nu l-a pus în raport îl adaugi cu **Adaugă un client**, sub tabel.

## De unde vine fiecare coloană

Sub fiecare valoare calculată, tabelul scrie de unde vine, de exemplu „lucrători la 31 decembrie” sau „3 instruiri, 6 h”. Așa vezi repede unde lipsesc date. Valorile urmează datele din aplicație: un lucrător angajat sau o instruire introdusă mai târziu apar în raport fără să le scrii din nou, până pornești semnarea în aplicație sau marchezi raportul ca trimis.

Numerele și denumirile coloanelor sunt cele din modelul standard. În tabelul din aplicație, unele au un nume mai scurt: **CAEN** pentru Profil, **Total angajați**, **Cine a lucrat** pentru Persoana care a efectuat activitatea și **Ore alocate** pentru Timp alocat.

- **0. Nr. crt.** Rândurile, numerotate în ordinea alfabetică a clienților.
- **1. Activități desfășurate.** Punctele din art. 15 alin. (1) din H.G. nr. 1425/2006 pe care aplicația le vede făcute la client în semestru, de exemplu „Art. 15 alin. (1) pct. 1, 2, 7 din H.G. 1425/2006”. Modelul Bihor cere doar numerele punctelor, „1;2;7”, iar modelul Caraș-Severin le scrie „Art. 15 pct. 1; pct. 2; pct. 7”, cum arată nota lui. Nota \*2) a anexei cere activitățile de prevenire și protecție dintre cele de la art. 15. Contează doar documentele emise în semestru, după data emiterii; ciornele și coperțile nu contează. Un client la care aplicația nu vede nimic are celula goală, cu „De completat”: aplicația nu scrie aceeași frază la toți clienții, pentru că ar declara activități care poate nu s-au făcut, într-un raport pe care îl semnezi.
- **2. Beneficiar.** Denumirea clientului, fără „S.C.” în față și cu forma juridică la sfârșit. Modelul Caraș-Severin cere și sediul clientului, după denumire: localitatea, adresa și județul din fișa clientului.
- **3. Profil.** Codul CAEN al clientului, cel de acum.
- **4. Total salariați.** Lucrătorii clientului în ultima zi a semestrului: angajați până atunci și neplecați. Lucrătorii arhivați ca greșeli nu se numără. Aplicația nu știe care lucrători au contract individual de muncă, așa că numără lucrătorii înregistrați; corectezi unde contează.
- **5. Participanți la instruire.** Lucrătorii, fiecare o singură dată, care au avut în semestru o instruire SSM, de orice fel, inclusiv cele de pe hârtie, sau un test SSM.
- **6 și 7. Dacă s-au înregistrat evenimente: Da / Nu.** În modelele standard și Brașov, un X la **Da** dacă au fost evenimente, altfel la **Nu**. X-ul de la **Nu** urmează coloana 6, așa că nu se scrie de mână: pentru un X la **Nu**, scrii 0 la **Da**. Modelul Caraș-Severin scrie cuvintele: DA la **Da** sau NU la **Nu**. În modelele Timiș și Bihor, **Da** e suma coloanelor 8–12, iar **Nu** e mereu 0, cum cer instrucțiunile celor două ITM-uri.
- **8–11. Evenimentele.** Din dosarele de accident ale clientului cu evenimentul produs în semestru și pe care clientul le înregistrează la el. Se numără dosarele, nu victimele:
  - **8. Accidente ușoare**: nicio victimă a clientului nu are urmări mai grave decât ușoare, iar cel puțin una are urmări ușoare (la celelalte, urmările pot să nu se știe încă);
  - **9. Accidente de muncă**: cel puțin o victimă are incapacitate temporară de muncă, invaliditate sau a decedat;
  - **10. Accidente de traseu sau de circulație**, oricare le-ar fi urmările;
  - **11. Incidente periculoase**.

  Un dosar încheiat cu „Nu este accident de muncă” sau „Declarație arhivată” nu se numără. O victimă înregistrată de alt angajator ține de evenimentele acelui angajator. Un accident fără victimă înregistrată, sau la care nu se știu încă urmările niciunei victime, nu intră în nicio coloană: îl găsești notat la **Observații**, iar dacă ITM-ul vrea să-l numeri, îl treci tu în coloana potrivită. Tot la **Observații** apare și o persoană dispărută, care nu are coloană.

- **12. Boli profesionale.** Le scrii tu (vezi [Ce completezi de mână](#ce-completezi-de-mână)).
- **13. Cauza producerii.** La un accident cu FIAM, cauzele alese în FIAM, cu textul lor. Altfel o scrii tu. Modelul Caraș-Severin cere codul cauzei, nu textul: aplicația scrie codurile cauzelor din FIAM, fiecare cu litera listei din care e aleasă (a–d), de exemplu „a.01; c.092”, pentru că același cod apare în mai multe liste. Modelul Bihor ia cauzele din FIAM doar când clientul a avut un singur eveniment în semestru. Pentru mai multe, ITM Bihor cere „conform P.V. cercetare avizat și înregistrat nr./data”, iar aplicația nu ține numărul proceselor-verbale de cercetare, așa că celula rămâne goală, cu „De completat”.
- **14. Persoana care a efectuat activitatea.** Membrii organizației care au lucrat la client în semestru: cei care au ținut instruirile (au semnat ca instructor sau sunt trecuți ca instructor cu același nume) și cei care au emis documentele, despărțiți prin virgulă. Instruirile ținute de oamenii clientului nu sunt munca serviciului, dar aplicația nu le poate deosebi mereu, așa că verifică numele.
- **15. Timp alocat.** Orele instruirilor SSM ținute la client în semestru, o dată pe instruire, nu pe participant, cu cel mult o zecimală. O instruire fără durată, de exemplu una de pe hârtie, se socotește 0 ore și sursa o spune. Timpul pentru celelalte activități îl adaugi tu.
- **16. Controale ITM.** Le scrii tu.
- **17. Observații.** Goală, în afara notelor din dosarele de accident.

**Rândul TOTAL** adună coloanele 8–12 și 15, iar la coloana 14 scrie câte persoane diferite apar pe rânduri. În modelul Timiș adună și coloanele 6 și 7. Modelul Bihor adună coloanele 4–12 și 15 și lasă coloana 14 goală, cum e în formularul lui. În fișierele Excel totalurile sunt formule, așa că se refac singure dacă modifici foaia de mână.

Activitățile din aplicație și punctul din art. 15 alin. (1) la care se socotesc:

| Ce vede aplicația în semestru                                              | Punctul |
| -------------------------------------------------------------------------- | ------- |
| Evaluarea riscurilor; decizia privind echipa de evaluare a riscurilor      | 1       |
| Planul de prevenire și protecție                                           | 2       |
| Instrucțiunile proprii                                                     | 3       |
| Atribuțiile SSM pentru fișele posturilor                                   | 4       |
| Fișa de atribuții semnată de un lucrător                                   | 5       |
| Materialul pentru instruirea introductiv-generală                          | 6       |
| Tematica și programul de instruire                                         | 7 și 8  |
| Decizia privind instruirea; o instruire ținută; un test dat                | 7       |
| Testul la angajare                                                         | 8       |
| Decizia privind pericolul grav și iminent                                  | 9       |
| Evidența zonelor cu risc ridicat și specific                               | 10      |
| Fișele de identificare a factorilor de risc profesional                    | 13      |
| Raportul de control; regulamentul de control intern                        | 17      |
| Lista internă a echipamentului individual de protecție                     | 20      |
| Un dosar de accident cu o etapă încheiată sau un document emis în semestru | 22      |
| Registrele de evidență a evenimentelor; un FIAM emis                       | 23      |
| Decizia privind reprezentanții lucrătorilor                                | 26      |
| Decizia privind primul ajutor; informarea angajatorului                    | 33      |

Anexa privind semnarea electronică și documentele de situații de urgență nu se socotesc la niciun punct. Raportul cere doar activitățile și evenimentele de securitate și sănătate în muncă.

## Ce completezi de mână

Aplicația nu ține evidența acestora, așa că le scrii tu:

- **12. Boli profesionale**: numărul lor, la clientul la care au fost semnalate.
- **13. Cauza producerii**, acolo unde accidentul nu are FIAM sau unde cauzele din FIAM nu sunt alese. Modelul standard și cel al ITM Brașov cer cauza producerii evenimentului; ITM Timiș cere cauza scrisă în FIAM. ITM Bihor cere cauza pentru un eveniment, iar pentru mai multe, „conform P.V. cercetare avizat și înregistrat” cu numărul și data fiecărui proces-verbal. ITM Caraș-Severin cere codul cauzei, cu litera listei.
- **16. Controale ITM**: în modelul standard și în cel al ITM Brașov, controalele ITM la client din semestru. ITM Timiș cere tipul controlului, iar fereastra ți-l oferă din lista lui: tematic, campanie, verificare măsuri, autorizări (L126, L319), determinări de noxe, sesizări, dosare de cercetare. ITM Bihor cere numărul și data procesului-verbal al ultimului control din ultimii 3 ani, cu numele inspectorului. ITM Caraș-Severin cere doar controalele din semestru, cu sancțiunile date.
- **15. Timp alocat**: aplicația numără doar orele instruirilor. Adaugă timpul pentru evaluări, documente, controale, cercetarea accidentelor și celelalte activități.

Verifică și coloanele calculate unde aplicația nu poate ști tot: **Total salariați**, **Activități desfășurate** la clienții cu celula goală și **Persoana care a efectuat activitatea**.

Fereastra fiecărei celule îți spune ce cere ITM-ul modelului ales în coloanele în care ITM-urile diferă.

## Cum schimbi o valoare

Apasă pe o celulă. Fereastra arată valoarea calculată de aplicație și de unde vine; la **Ce scrie în raport** pui valoarea ta și apeși **Salvează**. Celula rămâne marcată **Modificat de tine**, cu valoarea calculată sub ea, iar din aceeași fereastră revii la valoarea calculată, cu **Revino la …**. Valoarea ta rămâne până o schimbi sau revii la cea calculată, chiar dacă datele din aplicație se schimbă.

Numerele se scriu întregi. Orele se scriu cu cel mult o zecimală, cu virgulă sau cu punct, de exemplu 4,5.

Când apeși pe numele clientului, fereastra îți arată și valorile pe care le-ai modificat pe rândul lui; cu **Revino la valorile calculate** le readuci pe toate.

**Completează o coloană** scrie aceeași valoare pe toate rândurile unde coloana e goală: o frază pentru activități, un număr de ore, un tip de control. Te ajută mai ales la primul raport după ce începi să folosești aplicația, când semestrul are puține înregistrări în ea. Fiecare celulă completată așa e marcată **Modificat de tine** și o poți readuce la valoarea calculată.

## Semnarea și trimiterea

Raportul îl semnează doi oameni: titularul certificatului de abilitare, adică reprezentantul legal al organizației, și conducătorul serviciului extern. Îl semnezi în aplicație, electronic, sau pe hârtie, ca până acum. Se poate și amestecat: unul semnează în aplicație, celălalt pe hârtie.

### Semnarea în aplicație

1. Apasă **Pornește semnarea**. Fereastra îți arată cei doi semnatari, fiecare cu persoana propusă de aplicație:
   - pentru titularul certificatului, membrul echipei care poartă numele reprezentantului legal din **Date firmă**;
   - pentru conducătorul serviciului extern, membrul ales la **Conducătorul serviciului extern** în **Abilitări**.
2. La fiecare alegi **În aplicație** sau **Pe hârtie**. Un semnatar pentru care aplicația nu găsește un membru rămâne pe hârtie, iar fereastra îți spune de ce și unde repari: reprezentantul legal nu e completat în **Date firmă**, niciun membru nu îi poartă numele sau îl poartă mai mulți, ori conducătorul serviciului nu e ales dintre membri în **Abilitări**. Nimeni nu semnează în locul altcuiva.
3. Apasă **Pornește semnarea** din fereastră. Fiecare semnatar din aplicație primește o cerere pe email.

Se semnează raportul așa cum arată când pornești semnarea: cât timp e în semnare, valorile lui nu mai urmează datele din aplicație, iar modelul nu se poate schimba.

Semnatarul semnează din pagina **Semnături**, unde raportul apare pe un rând, „Raportul semestrial pentru ITM”, cu semestrul dedesubt (vezi [Semnături](/semnaturi/)). Îl bifează, cere un cod pe email și semnează cu el, odată cu instruirile pe care le mai are de semnat. Nu trebuie să deschidă raportul. Semnătura e cea electronică avansată a aplicației, aceeași ca pe fișele de instruire, și se pune în PDF-ul raportului.

În tabul **Raport ITM**, sub stare, vezi fiecare semnatar: **Semnat**, cu ziua și ora, **Așteaptă semnătura**, cu ziua cererii, sau **Pe hârtie**. Până semnează toți, **Descarcă PDF cu semnăturile date** îți dă PDF-ul cu semnăturile de până atunci.

Când au semnat amândoi în aplicație, starea devine **Semnat**. Apasă **Descarcă PDF semnat** și trimite PDF-ul la ITM.

Dacă unul dintre ei a rămas pe hârtie, după ce celălalt semnează în aplicație starea spune că mai lipsește semnătura de pe hârtie. Apasă **Descarcă PDF de tipărit**, tipărește-l și dă-l spre semnare celui rămas pe hârtie. Apoi scanează-l și trimite-l la ITM.

### Ce anulează semnăturile

Orice modificare a raportului cât timp e în semnare (o valoare dintr-o celulă, un client scos sau adăugat, numărul și data raportului) anulează semnarea: semnăturile deja date și cererile care încă așteaptă nu mai sunt valabile, iar raportul urmează din nou datele din aplicație. Tabul îți arată **Semnăturile au fost anulate**, cu ziua și ora modificării. Când raportul e gata, apasă **Pornește din nou semnarea**.

O cerere se anulează și când semnatarul pleacă din organizație sau când alegi alt conducător al serviciului în **Abilitări**: semnatarul acela trece pe hârtie. Dacă nimeni nu a semnat în aplicație și nimeni nu mai așteaptă, starea devine **De semnat pe hârtie**. Când nimeni nu mai așteaptă să semneze în aplicație, poți porni din nou semnarea, cu semnatarii de acum. Clienții și valorile rămân cele care se semnau, iar antetul, cu numele semnatarilor, se ia din **Date firmă** și **Abilitări** așa cum sunt acum. Semnarea pornește atunci de la capăt, iar semnăturile date înainte nu mai intră în PDF. După ce au semnat amândoi în aplicație, semnarea nu mai pornește din nou: dacă trebuie schimbat ceva, modifici raportul, iar semnăturile se anulează.

Marcarea ca trimis nu anulează semnăturile.

### Semnarea pe hârtie

1. Apasă **Descarcă PDF pentru hârtie**.
2. Tipărește-l și semnează-l. Semnează titularul certificatului de abilitare și conducătorul serviciului extern.
3. Ștampila nu e obligatorie (O.G. nr. 17/2015, art. V, cu modificările ulterioare). O pui doar dacă vrei.
4. Scanează-l și trimite PDF-ul la ITM pe email sau depune-l la registratură.

### Fișierul Word sau Excel

Cu **Descarcă Word** sau **Descarcă Excel** iei și fișierul în modelul ales. Fișierul nu se semnează. ITM Timiș vrea raportul în fișierul Excel pe care îl trimite el, fără să-i schimbi forma, și îl cere chiar și „pe 0”, fără clienți. ITM Bihor și ITM Iași cer și fișierul Excel pe email, pentru baza lor de date. Dacă ITM-ul tău vrea și fișierul Excel pe lângă PDF-ul semnat, trimite-le pe amândouă. Aplicația scrie fișiere .docx și .xlsx; dacă ITM-ul cere vechiul .xls, salvează fișierul în acel format din Excel.

Aplicația nu trimite raportul la ITM: îl trimiți tu.

## Marcat ca trimis

După ce ai trimis raportul, apasă **Marchează ca trimis**. Alegi **Ziua trimiterii**, între prima zi după încheierea semestrului și azi, după ora României, și, dacă îl ai, **Numărul de înregistrare de la ITM**.

Din acel moment:

- valorile raportului rămân cele din ziua în care l-ai marcat ca trimis sau, dacă era în semnare, cele care se semnează: ce se schimbă după aceea în aplicație nu mai intră în raport;
- raportul nu mai poate fi modificat, iar descărcările îți dau exact ce ai trimis;
- dispare de la **Ce ai de făcut**.

Dacă l-ai marcat din greșeală sau trebuie să-l refaci, apasă **Anulează „trimis”**. Raportul redevine ciornă, valorile urmează din nou datele din aplicație, iar ce ai modificat de mână rămâne. Un raport în semnare rămâne în semnare, cu valorile care se semnează.
