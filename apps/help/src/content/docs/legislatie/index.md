---
title: Legislație
description: Cum urmărește aplicația actele normative pe Portalul Legislativ, ce înseamnă preluări, trimiteri și modificări „În analiză” și cum regenerezi documentele rămase în urmă.
topics:
  - id: legislatie.pagina
    heading: Ce urmărește pagina Legislație
  - id: legislatie.verificare
    heading: Verificarea zilnică
  - id: legislatie.acte
    heading: Actele urmărite
  - id: legislatie.citat-in
    heading: Preluări și trimiteri
  - id: legislatie.in-analiza
    heading: O modificare în analiză
  - id: legislatie.incheiere
    heading: Cum se încheie o modificare
  - id: legislatie.documente
    heading: Documentele de actualizat
sources:
  - docs/architecture/adr-017-legislation-monitoring.md
  - packages/contracts/src/legislation.ts
  - apps/api/src/modules/legislation/handlers.ts
  - apps/api/src/modules/legislation/act-citations.ts
  - apps/app/src/features/legislation/legislation-labels.ts
  - apps/app/src/features/legislation/last-check.tsx
  - apps/app/src/features/legislation/watched-acts.tsx
  - apps/app/src/features/legislation/watched-act-columns.tsx
  - apps/app/src/features/legislation/watched-act-cells.tsx
  - apps/app/src/features/legislation/watched-act-list.ts
  - apps/app/src/features/legislation/legal-changes.tsx
  - apps/app/src/features/legislation/legal-change-copy.ts
  - apps/app/src/features/legislation/legal-change-page.tsx
  - apps/app/src/features/legislation/legal-change-details.tsx
  - apps/app/src/features/legislation/documents-behind.tsx
  - apps/app/src/features/legislation/behind-cells.tsx
  - apps/app/src/features/legislation/regeneration-copy.ts
  - apps/app/src/features/legislation/regenerations.tsx
  - apps/api/src/modules/documents/regeneration.ts
---

**Legislație** arată ce acte normative citează documentele aplicației și ce forme consolidate noi au apărut pe Portalul Legislativ. Tot aici vezi ce documente ale clienților trebuie regenerate după schimbarea unui șablon sau a unor instrucțiuni proprii.

## Ce urmărește pagina Legislație

Actele urmărite sunt aceleași pentru toate organizațiile, pentru că documentele pornesc din aceleași șabloane. Instrucțiunile proprii din biblioteca ta sunt scrise de tine și nu intră în această verificare.

Nu trebuie să urmărești Portalul Legislativ, să compari texte de lege, să actualizezi șabloane sau să închizi modificări. Aplicația verifică zilnic actele, iar echipa SSM Ușor actualizează șabloanele când legea afectează documentele. Singura ta acțiune este regenerarea documentelor rămase în urmă.

Pagina nu trimite emailuri. Vezi ce s-a schimbat când o deschizi, iar numărul de documente de actualizat apare în meniu și pe Dashboard.

## Verificarea zilnică

Textele vin de pe **Portalul Legislativ** al Ministerului Justiției, unde formele consolidate au caracter informativ. Aplicația citește fiecare act urmărit o dată pe zi, dimineața devreme, și adaugă fiecare formă consolidată nouă în tabul **Modificări**.

Stările la care merită să fii atent, sub titlul paginii:

- **Verificarea de azi nu a reușit**: unele acte nu au putut fi citite. Apasă **Detalii** ca să vezi actele necitite și motivul. Modificările lor apar după o verificare reușită.
- **Ultima verificare: …, acum … zile**: verificarea nu a mai rulat de peste două zile, deci pagina poate fi în urmă față de portal.
- **Verificarea nu a rulat încă**: apare doar înainte de prima verificare.

## Actele urmărite

În **Acte urmărite**, coloana **Domeniu** urmează documentele care citează actul. Contractul de prestări servicii acoperă ambele domenii, deci nu schimbă domeniul unui act.

**Forma de bază** înseamnă că actul nu a fost consolidat niciodată și portalul are doar textul inițial. Semnul „—” la **Domeniu** și **Citat în** înseamnă că niciun document nu mai citează actul. Același semn la **Ultima formă consolidată** arată că actul nu a fost citit încă.

Căutarea după număr, nume sau titlu, filtrele și ordonarea urmează [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/).

## Preluări și trimiteri

O **preluare** copiază textul unui articol de lege într-un document, de exemplu în materialul de instruire introductiv-generală (2.1). O **trimitere** doar numește actul sau articolul, fără să-i copieze textul.

Când legea se schimbă, o preluare poate rămâne cu textul vechi în document. O trimitere rămâne corectă cât timp articolul spune același lucru. **Doar trimiteri** înseamnă că documentele numesc actul fără să preia text din el.

## O modificare în analiză

O formă consolidată nouă rămâne **În analiză** până se încheie. Verificarea compară articolele citate din forma urmărită de documente cu forma nouă:

- **Modifică un text citat în documente**: textul unui articol preluat s-a schimbat. Pe pagina modificării vezi textul **Înainte** și **Acum** și documentele atinse.
- **Modifică un articol la care trimit documentele**: s-a schimbat un articol la care documentele trimit, ori este nevoie de verificare manuală, de exemplu după o abrogare sau republicare.

Până la prima comparație apare „Nu a fost încă analizată”, cu **Poate atinge** pentru documentele care citează actul. După comparație, **Atinge** arată documentele care folosesc articolele schimbate. Cât timp modificarea este **În analiză**, nu ai nimic de pornit.

### Cum se încheie o modificare

O modificare se încheie în două feluri:

- **Fără impact asupra documentelor**: articolele citate nu s-au schimbat ori nu ating documentele. Verificarea zilnică o închide singură când articolele citate sunt identice, iar pe celelalte le închide echipa SSM Ușor. Aceste modificări nu apar pe **Modificări**.
- **Șablon actualizat**: echipa SSM Ușor actualizează șabloanele atinse într-o actualizare a aplicației, iar modificarea trece la **Aplicate în documente**.

## Documentele de actualizat

**Documente SSM de actualizat** și **Documente SU de actualizat** arată documentele generate din versiuni vechi ale șablonului, cu **Modificare legislativă** ori **Corectură**. **Corectură** înseamnă că textul șablonului a fost îmbunătățit fără să se schimbe legea. Aici intră și instrucțiunile proprii (3.1 în SSM, 2.1 în SU) și tematicile (4.1 în SSM, 3.1 în SU) cu **Instrucțiuni schimbate**. Schimbările care mută doar aranjarea în pagină nu apar aici.

La regenerare, cu **Regenerează**, **Regenerează toate** ori de pe pagina unei modificări aplicate:

- un document **emis** rămâne în vigoare și primește o ciornă nouă, pe care o emiți de pe pagina clientului;
- o **ciornă** se înlocuiește cu una nouă;
- o **ciornă editată de mână** rămâne neatinsă și se regenerează manual de pe pagina clientului.

Pe pagina unei modificări, fereastra de confirmare poate arăta alt număr de documente decât pagina. Diferența apare pentru că regenerarea folosește cea mai nouă versiune a șablonului și nu atinge ciornele editate de mână. Regenerarea continuă dacă părăsești pagina.
