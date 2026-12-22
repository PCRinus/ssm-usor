---
title: Importuri AI
description: Unde găsești toate importurile echipei, de unde pornești un import, cât timp se păstrează fișierele și cum raportezi o problemă.
sidebar:
  order: 1
topics:
  - id: importuri.pagina
    heading: Pagina Importuri AI
  - id: importuri.import-nou
    heading: De unde pornești un import
  - id: importuri.deschise
    heading: Importurile deschise
  - id: importuri.incheiate
    heading: Importurile încheiate
  - id: import.salvare
    heading: Păstrarea fișierelor și a propunerii
  - id: import.problema
    heading: O problemă cu importul
sources:
  - docs/architecture/adr-030-import-from-documents.md
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - docs/architecture/adr-037-import-quality-and-alerts.md
  - packages/contracts/src/imports.ts
  - apps/api/src/modules/imports/cleanup.ts
  - apps/api/src/modules/imports/copies.ts
  - apps/api/src/modules/imports/report-handlers.ts
  - apps/app/src/features/imports/open-imports.ts
  - apps/app/src/features/imports/list/imports-layout.tsx
  - apps/app/src/features/imports/list/imports-tab.tsx
  - apps/app/src/features/imports/list/open-imports-list.tsx
  - apps/app/src/features/imports/list/closed-imports-table.tsx
  - apps/app/src/features/imports/list/new-import-button.tsx
  - apps/app/src/features/imports/report-import-button.tsx
  - apps/app/src/features/imports/abandon-import-dialog.tsx
---

Importurile AI citesc dosarele preluate ale unui client și îți propun datele gata de verificat. Nimic nu se salvează la client sau la lucrători până confirmi.

Sunt două importuri, în această ordine: întâi [importul clientului din documente](/clienti/import/client/), apoi [importul lucrătorilor din fișe](/clienti/import/angajati/). Instrucțiunile proprii și evaluările de risc din documente se confirmă separat (vezi [Instrucțiuni proprii și evaluări de risc](/clienti/import/instructiuni-si-evaluari/)).

## Pagina Importuri AI

Pe **Importuri AI**, sub **Clienții tăi** în meniul lateral, vezi toate importurile echipei, inclusiv pe cele pornite de colegi. Tabul **Clienți** arată importurile din documentație, iar tabul **Lucrători** pe cele din fișe.

Numărul de lângă fiecare tab și de lângă **Importuri AI** arată câte importuri așteaptă verificarea. Sub titlu vezi câte credite AI îți rămân. Pentru costul fiecărui import, soldul sub zero și returnări, vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai).

## De unde pornești un import

Pe **Deschise**, apasă **Import nou**:

- pe tabul **Clienți**, alege **Client nou din documente** sau **Client existent din documente**;
- pe tabul **Lucrători**, alege clientul și încarcă fotografiile fișelor lui.

Poți porni un import și din **Clienți**, cu **Adaugă cu AI**, ori de pe pagina clientului, cu **Importă cu AI**. Pentru lucrători, deschide pagina **Lucrători** a clientului (vezi [De unde pornești și ce fotografiezi](/clienti/import/angajati/#de-unde-pornești-și-ce-fotografiezi)).

După încărcarea fișierelor poți închide pagina. Citirea continuă în fundal. Dacă ai pornit tu importul și lucrezi pe altă pagină din aplicație, primești o notificare când este gata sau când s-a oprit. Un client nou apare în lista **Clienți** abia după confirmare.

## Importurile deschise

Pe fiecare tab, **Deschise** grupează importurile la care mai ai ceva de făcut:

- **De verificat**: propuneri gata de verificat și clienți confirmați cu instrucțiuni proprii ori evaluări de risc deschise. Rândul arată termenul de păstrare și butonul de verificare: **Verifică propunerea**, **Verifică persoanele** sau **Verifică părțile**.
- **Se citesc**: importuri în curs de încărcare sau citire. Aici sunt și clienții confirmați la care încă se citesc instrucțiunile proprii sau evaluările de risc, numite „părți”.
- **S-au oprit**: citiri oprite cu motiv, încărcări neterminate, a căror citire nu a pornit, și instrucțiuni sau evaluări care nu s-au putut citi. Deschide-le cu **Vezi importul**.

După confirmarea unui client, instrucțiunile și evaluările neconfirmate îl țin în **Deschise** cel mult 14 zile.

## Importurile încheiate

Tabul **Încheiate** arată importurile confirmate și pe cele la care s-a renunțat, cel mai recent primul. Lista nu se ordonează pe coloane (vezi [Liste care se ordonează altfel](/cum-functioneaza/cautare/#liste-care-se-ordonează-altfel)).

Un import confirmat se deschide cu un clic pe rând. Un import la care ai renunțat apare ca **Renunțat**, nu se mai poate redeschide și iese din listă după 14 zile.

## Păstrarea fișierelor și a propunerii

Alegerile din verificare se salvează imediat în propunere, fără să modifice clientul sau lucrătorii.

- Un import deschis la care nu lucrezi se păstrează **14 zile** de la ultima modificare, apoi se oprește.
- După **Renunță la import** sau după oprire, fișierele încărcate se șterg după **14 zile**.
- La un import confirmat, propunerea temporară se șterge după **30 de zile**. Documentele rămân în **Alte documente**, iar fotografiile fișelor rămân în **Documente** la fiecare lucrător.
- Separat, păstrăm o copie a fiecărui import **12 luni** de la încheierea lui. Pentru instrucțiuni și evaluări, cele 12 luni curg de la încheierea lor. Folosim copia ca să îmbunătățim citirea, conform acordului de prelucrare a datelor. Are acces doar echipa noastră.

## O problemă cu importul

Dacă o citire a greșit o valoare, a omis un document sau s-a oprit, apasă **Raportează o problemă cu importul**. Butonul apare pe paginile de verificare, pe importurile oprite, pe instrucțiunile și evaluările din import și după confirmare.

Semnalarea trimite automat identificatorul importului, ca să verificăm documentele și citirea fără să le trimiți din nou. Se deschide fereastra de suport unde descrii greșeala. Dacă fereastra nu se poate deschide, primești adresa contact@ssmusor.ro, cu **Copiază adresa** și **Deschide aplicația de e-mail**.

Semnalarea nu consumă credite și nu schimbă importul.
