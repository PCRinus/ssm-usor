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

Din prima zi după semestru, adminii văd raportul pe **Dashboard**, la **Ce ai de făcut**, până când îl marchează ca trimis. Nu primești email. Dacă organizația a fost creată după încheierea semestrului, raportul nu apare pe **Dashboard**, dar îl poți pregăti din tab.

Lista **Semestrul** arată ultimul semestru încheiat și semestrele cu raport început. Un semestru în curs nu are raport.

## Modelul raportului

Toate modelele păstrează cele 18 coloane ale anexei 10, dar diferă prin antet, fișier și regulile unor coloane. Aplicația alege modelul după județul din **Date firmă**:

- **ITM Timiș (Excel)**, pentru Timiș;
- **ITM Bihor, Iași, Neamț (Excel)**, pentru Bihor, Iași și Neamț;
- **ITM Caraș-Severin (Word)**, pentru Caraș-Severin;
- **ITM Brașov, Covasna (Word)**, pentru Brașov și Covasna: fără fax și data registrului comerțului, cu coloanele 0–16 și observațiile fără număr;
- **Standard, anexa nr. 10 (Word)**, pentru celelalte județe sau când lipsește județul: anexa 10 cu coloana controalelor numerotată 16, perioada sub titlu și nota \*2) actualizată (HG 955/2010).

Poți alege oricând modelul standard, cu excepția perioadei în care raportul este în semnare sau marcat ca trimis.

## Antetul

Antetul ia din **Date firmă** denumirea, sediul, **Cod poștal**, **Telefon**, **Email**, CUI-ul, numărul și **Data înregistrării** la registrul comerțului și reprezentantul legal cu funcția lui. Din **Abilitări** ia certificatul de abilitare și **Conducătorul serviciului extern**.

Raportul folosește adresa de email din **Date firmă**, nu pe cea de facturare. Rândul de fax rămâne gol.

**Numărul și data raportului** sunt numărul de ieșire din registrul firmei (HG 1425/2006, anexa 10, nota \*1)). Le scrii pe raport.

## Clienții din raport

Fiecare client servit în semestru are un rând:

- **Cu contract de prestări**: de la data de început. Un contract fără reînnoire automată se încheie la data de început plus durata, minus o zi. Arhivarea încheie serviciul.
- **Fără contract**: de la prima activitate SSM (o instruire, un test, un document emis sau un dosar de accident) până la arhivare. Fără contract și fără activitate nu intră.

Data adăugării clientului în aplicație nu contează. Intră și clienții cu care colaborarea s-a încheiat în semestru, iar cei fără activitate apar cu zerouri. Fără clienți, raportul rămâne valabil „pe 0”, cu antetul completat și TOTAL 0.

Apasă pe numele clientului ca să vezi motivul sau să îl scoți cu **Scoate din raport**. Îl readuci cu **Pune înapoi**, iar alți clienți îi adaugi cu **Adaugă un client**.

## Semnarea și trimiterea

Raportul este semnat de **Titularul certificatului**, adică reprezentantul legal al organizației, și de **Conducătorul serviciului extern** (HG 1425/2006, anexa 10, notele \*3) și \*4)). Fiecare poate semna în aplicație sau pe hârtie.

Aplicația nu trimite raportul la ITM. După semnare, trimite PDF-ul pe email sau depune-l la registratură.

### Semnarea în aplicație

Apasă **Pornește semnarea** și alege **În aplicație** sau **Pe hârtie** pentru fiecare semnatar. Aplicația propune membrul cu numele reprezentantului legal din **Date firmă** și membrul ales în **Abilitări** pentru conducătorul serviciului.

Nimeni nu semnează în locul altcuiva. O rubrică rămâne **Pe hârtie** dacă numele reprezentantului lipsește, se potrivește cu zero sau mai mulți membri ori conducătorul nu este ales dintre membri.

În timpul semnării, valorile rămân înghețate și modelul nu se schimbă. Semnatarii primesc email și semnează din [Semnături](/semnaturi/), cu semnătura electronică avansată, fără să deschidă raportul.

Până semnează toți, apasă **Descarcă PDF cu semnăturile date**. După ambele semnături, apasă **Descarcă PDF semnat**. Dacă unul semnează pe hârtie, așteaptă semnătura celuilalt din aplicație, apoi apasă **Descarcă PDF de tipărit**. Tipărește-l, dă-l la semnat și scanează-l.

### Ce anulează semnăturile

Orice modificare în timpul semnării anulează semnăturile date și cererile în așteptare: o celulă, un client scos sau adăugat, numărul sau data raportului. Raportul urmărește din nou datele din aplicație. Când este gata, apasă **Pornește din nou semnarea**.

O cerere în așteptare se anulează și dacă semnatarul pleacă din organizație sau schimbi conducătorul în **Abilitări**. Rubrica trece pe hârtie. Fără nicio semnătură și nicio cerere rămasă, starea devine **De semnat pe hârtie**.

Când nimeni nu mai așteaptă și nu au semnat amândoi, poți porni din nou semnarea fără să modifici raportul. Valorile rămân cele înghețate, antetul și semnatarii se preiau la zi, iar semnăturile anterioare se anulează. După ce au semnat amândoi în aplicație, semnarea nu mai pornește din nou. Dacă trebuie schimbat ceva, modifică raportul, iar semnăturile se anulează.

Marcarea ca trimis nu anulează semnăturile.

### Semnarea pe hârtie

Apasă **Descarcă PDF pentru hârtie**, tipărește-l, semnează-l și scanează-l. Ștampila nu este obligatorie (OG 17/2015, art. V alin. (1)).

### Fișierul Word sau Excel

**Descarcă Word** sau **Descarcă Excel** dă fișierul nesemnat în modelul ales.

ITM Timiș cere raportul în modelul său Excel, nemodificat ca formă, chiar și „pe 0”. ITM Bihor și ITM Iași cer și Excel pe email. Dacă ITM-ul cere ambele fișiere, trimite și PDF-ul semnat, și Excelul.

Aplicația scrie fișiere `.docx` și `.xlsx`. Pentru `.xls`, salvează fișierul din Excel în acel format.

## Marcat ca trimis

După trimitere, apasă **Marchează ca trimis**, alege **Ziua trimiterii**, între prima zi după semestru și azi, după ora României, și scrie opțional **Numărul de înregistrare de la ITM**.

De atunci:

- valorile rămân cele din ziua trimiterii sau cele care se semnau și nu se mai actualizează;
- raportul nu se mai modifică, iar descărcările dau exact varianta trimisă;
- raportul dispare de la **Ce ai de făcut**.

Cu **Anulează „trimis”**, raportul redevine ciornă și urmărește din nou datele din aplicație, păstrând modificările tale. Un raport în semnare rămâne în semnare, cu valorile înghețate.
