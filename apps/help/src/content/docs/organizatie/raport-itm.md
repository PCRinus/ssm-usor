---
title: Raportul semestrial pentru ITM
description: Cine depune raportul semestrial de activitate la ITM, termenul, modelele pe județe, clienții incluși, semnarea și trimiterea.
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
  - apps/api/src/modules/itm-reports/signing.ts
  - apps/app/src/features/dashboard/dashboard-page.tsx
  - apps/app/src/routes/_authenticated/organizatie/raport-itm.tsx
  - apps/app/src/features/itm-report/itm-report-page.tsx
  - apps/app/src/features/itm-report/report-header-section.tsx
  - apps/app/src/features/itm-report/report-number-dialog.tsx
  - apps/app/src/features/itm-report/add-client-dialog.tsx
  - apps/app/src/features/itm-report/mark-sent-dialog.tsx
  - apps/app/src/features/itm-report/start-signing-dialog.tsx
  - apps/app/src/features/itm-report/signing-section.tsx
  - apps/app/src/features/itm-report/labels.ts
---

Raportul semestrial îl pregătești în **Organizație**, la tabul **Raport ITM**. Tabul îl văd doar adminii. Raportul este inclus în orice plan. Pentru detalii despre coloane, vezi [Coloanele raportului pentru ITM](/organizatie/raport-itm-coloane/).

## Ce este raportul

Un serviciu extern de prevenire și protecție întocmește semestrial un raport de activitate după modelul din anexa 10 (HG 1425/2006, art. 34 alin. (1)). Raportul este unul pe semestru pentru toată organizația. Semestrul I este între 1 ianuarie și 30 iunie, iar semestrul al II-lea între 1 iulie și 31 decembrie, după ora României.

Aplicația calculează valorile din datele înregistrate. Tu le verifici, completezi ce lipsește, semnezi raportul și îl trimiți.

## Termenul

Trimite raportul la ITM-ul județului în care serviciul are sediul social, în 15 zile de la încheierea semestrului (HG 1425/2006, art. 34 alin. (2)):

- semestrul I, până pe **15 iulie**;
- semestrul al II-lea, până pe **15 ianuarie** al anului următor.

Neprezentarea raportului se sancționează cu amendă de la 5.000 la 10.000 de lei (Legea 319/2006, art. 40). La două rapoarte consecutive nedepuse la termen, Comisia de abilitare și avizare retrage certificatul de abilitare (HG 1425/2006, art. 41 alin. (1)).

Din prima zi după semestru, adminii văd raportul pe **Dashboard**, la **Ce ai de făcut**, până când îl marchează ca trimis sau până se încheie semestrul următor. Nu primești email. Dacă ai creat organizația în aplicație după încheierea semestrului, raportul nu apare pe **Dashboard**, dar îl poți pregăti din tab.

Lista **Semestrul** arată ultimul semestru încheiat și semestrele cu raport început. Un semestru în curs nu are raport.

## Modelul raportului

Toate modelele păstrează cele 18 coloane ale anexei 10, dar diferă prin antet, prin tipul fișierului și prin felul în care se completează unele coloane. Aplicația alege modelul după județul din **Date firmă**:

- **ITM Timiș (Excel)**, pentru Timiș;
- **ITM Bihor, Iași, Neamț (Excel)**, pentru Bihor, Iași și Neamț;
- **ITM Caraș-Severin (Word)**, pentru Caraș-Severin;
- **ITM Brașov, Covasna (Word)**, pentru Brașov și Covasna: fără fax și fără data înregistrării la registrul comerțului. Coloanele sunt numerotate de la 0 la 16, iar cea de observații nu are număr;
- **Standard, anexa nr. 10 (Word)**, pentru celelalte județe sau când lipsește județul: anexa 10 cu coloana controalelor numerotată 16, perioada sub titlu și nota \*2) actualizată (HG 955/2010).

Poți alege modelul standard cât timp raportul este **Ciornă**.

## Antetul

Antetul ia din **Date firmă** denumirea, sediul, **Cod poștal**, **Telefon**, **Email**, CUI-ul, numărul și **Data înregistrării** la registrul comerțului și reprezentantul legal cu funcția lui. Din **Abilitări** ia certificatul de abilitare și **Conducătorul serviciului extern**.

Raportul folosește adresa de email din **Date firmă**, nu pe cea de facturare. Rândul de fax rămâne gol.

**Numărul și data raportului** sunt cele de ieșire din registrul firmei tale (HG 1425/2006, anexa 10, nota \*1)). Le scrii pe raport.

## Clienții din raport

Fiecare client servit în semestru are un rând:

- **Cu contract de prestări**: de la data de început. Un contract fără reînnoire automată se încheie la data de început plus durata, minus o zi. Arhivarea încheie serviciul.
- **Fără contract**: de la prima activitate SSM (o instruire, un test, un document emis sau un dosar de accident) până la arhivare. Un client fără contract și fără activitate nu intră în raport.

Data adăugării clientului în aplicație nu contează. Intră și clienții cu care colaborarea s-a încheiat în semestru. Un client din raport fără activitate în semestru apare cu zerouri. Un semestru fără niciun client are tot un raport, „pe 0”, cu antetul completat și TOTAL 0.

Apasă pe numele clientului ca să vezi de ce este în raport sau ca să-l scoți cu **Scoate din raport**. Îl readuci cu **Pune înapoi**, iar alți clienți îi adaugi cu **Adaugă un client**.

## Semnarea și trimiterea

Raportul este semnat de **Titularul certificatului**, adică reprezentantul legal al organizației, și de **Conducătorul serviciului extern** (HG 1425/2006, anexa 10, notele \*3) și \*4)). Fiecare poate semna în aplicație sau pe hârtie.

Aplicația nu trimite raportul la ITM. După semnare, trimite PDF-ul pe email sau depune-l la registratură.

### Semnarea în aplicație

Apasă **Pornește semnarea** și alege **În aplicație** sau **Pe hârtie** pentru fiecare semnatar. Aplicația propune membrul cu numele reprezentantului legal din **Date firmă** și membrul ales în **Abilitări** pentru conducătorul serviciului.

Nimeni nu semnează în locul altcuiva. Un semnatar rămâne **Pe hârtie** în aceste cazuri:

- reprezentantul legal nu este completat în **Date firmă**;
- niciun membru nu îi poartă numele sau îl poartă mai mulți membri;
- conducătorul serviciului nu este ales dintre membri în **Abilitări**.

În timpul semnării, valorile nu mai urmează datele din aplicație, iar modelul nu se poate schimba. Semnatarii primesc un email și semnează din [Semnături](/semnaturi/), cu semnătura electronică avansată, fără să deschidă raportul.

Dacă ambii semnează în aplicație, apasă la sfârșit **Descarcă PDF semnat**. Până atunci poți lua PDF-ul cu **Descarcă PDF cu semnăturile date**. Dacă unul semnează pe hârtie, așteaptă semnătura celuilalt din aplicație, apoi apasă **Descarcă PDF de tipărit**. Tipărește-l, dă-l la semnat și scanează-l.

### Ce anulează semnăturile

Dacă modifici raportul în timpul semnării, semnăturile date și cererile în așteptare se anulează. Contează orice celulă schimbată, un client scos sau adăugat și schimbarea numărului sau a datei raportului. Raportul urmează din nou datele din aplicație. Când este gata, apasă **Pornește din nou semnarea**.

O cerere în așteptare se anulează și dacă semnatarul pleacă din organizație sau dacă alegi alt conducător în **Abilitări**. Semnatarul acela trece pe hârtie. Fără nicio semnătură și nicio cerere rămasă, starea devine **De semnat pe hârtie**.

Când nu mai este nicio cerere în așteptare și nu au semnat amândoi, poți porni din nou semnarea fără să modifici raportul. Valorile rămân aceleași. Antetul și semnatarii sunt cei de acum, iar semnăturile anterioare se anulează. După ce au semnat amândoi în aplicație, semnarea nu mai pornește din nou. Dacă trebuie schimbat ceva, modifică raportul, iar semnăturile se anulează.

Marcarea ca trimis nu anulează semnăturile.

### Semnarea pe hârtie

Apasă **Descarcă PDF pentru hârtie**, tipărește-l, semnează-l și scanează-l. Ștampila nu este obligatorie (OG 17/2015, art. V alin. (1)).

### Fișierul Word sau Excel

Cu **Descarcă Word** sau **Descarcă Excel** iei fișierul nesemnat, în modelul ales.

ITM Timiș cere raportul în modelul său Excel, fără să-i schimbi forma, chiar și „pe 0”. ITM Bihor și ITM Iași cer și fișierul Excel pe email. Dacă ITM-ul cere ambele fișiere, trimite și PDF-ul semnat, și Excelul.

Aplicația scrie fișiere `.docx` și `.xlsx`. Dacă ITM-ul cere vechiul `.xls`, salvează fișierul din Excel în acel format.

## Marcat ca trimis

După trimitere, apasă **Marchează ca trimis** și alege **Ziua trimiterii**, între prima zi după semestru și azi. Dacă ai **Numărul de înregistrare de la ITM**, scrie-l.

De atunci:

- valorile rămân cele din ziua în care l-ai marcat ca trimis sau, dacă era în semnare, cele care se semnau;
- raportul nu se mai modifică, iar descărcările dau exact varianta trimisă;
- raportul dispare de la **Ce ai de făcut**.

Cu **Anulează „trimis”**, raportul redevine ciornă și urmează din nou datele din aplicație, păstrând modificările tale. Un raport în semnare rămâne în semnare, cu aceleași valori.
