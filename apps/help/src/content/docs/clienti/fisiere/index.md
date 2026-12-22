---
title: Alte documente
description: Fișierele unui client și ale fiecărui lucrător, vizibilitatea Doar pentru admini, ștergerea definitivă și dosarele importate.
topics:
  - id: fisiere.alte-documente
    heading: Alte documente
  - id: fisiere.dosare-importate
    heading: Dosarele importate
  - id: fisiere.documentele-lucratorului
    heading: Documentele lucrătorului
sources:
  - docs/architecture/adr-013-client-files.md
  - docs/architecture/adr-030-import-from-documents.md
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - packages/contracts/src/client-files.ts
  - apps/app/src/features/client-files/client-files-card.tsx
  - apps/app/src/features/client-files/client-file-list.ts
  - apps/app/src/features/client-files/client-file-row.tsx
  - apps/app/src/features/client-files/client-file-columns.tsx
  - apps/app/src/features/client-files/client-file-upload-dialog.tsx
  - apps/app/src/features/client-files/import-folder.tsx
  - apps/app/src/features/client-files/employee-files-card.tsx
---

Aici păstrezi fișierele pe care aplicația nu le generează, dar de care ai nevoie la client: certificatul de înregistrare, procesele-verbale ITM, fișele de aptitudine, ofertele sau fotografiile de la locurile de muncă.

Documentele generate de aplicație sunt în **Documentație SSM** și **Documentație SU**, iar fișierele unui lucrător sunt pe pagina lui.

## Alte documente

Poți încărca PDF, imagini JPEG și PNG, Word și Excel, de cel mult 25 MB fiecare, cu **Încarcă fișiere** sau trăgându-le peste listă. PDF-urile și imaginile se deschid într-un tab nou, iar fișierele Word și Excel se descarcă.

Un admin poate marca un fișier **Doar pentru admini**, la încărcare sau din meniul fișierului. Specialiștii nu văd fișierul și nici numele lui. Fișierele unei oferte sunt doar pentru admini până când firma devine client. După transformare, un admin le poate deschide echipei.

Cel care a încărcat un fișier și orice admin îi pot schimba numele și nota sau îl pot șterge definitiv din meniul fișierului.

Pentru căutare și filtrare, vezi [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/#liste-care-caută-altfel). Cât timp cauți sau filtrezi, lista arată direct și fișierele din dosarele importate, cu traseul folderului sub nume.

## Dosarele importate

Un import din documente lasă aici un rând „Dosar importat pe …”, cu folderele încărcate. Un import de lucrători din fișe lasă un rând „Fișe importate pe …”, cu fișele scanate întregi.

Butonul de descărcare al unui dosar face o arhivă ZIP cu toate fișierele lui, în folderele lor. Din meniul dosarului, **Vezi importul** deschide pagina importului.

Un fișier pe care importul nu l-a putut citi poartă mențiunea **Necitit la import** și motivul. Fișierul rămâne în dosar și se deschide ca oricare altul.

## Documentele lucrătorului

Tabul **Documente** de pe pagina unui lucrător ține fișele lui de instruire pe hârtie, actul adițional semnat pe hârtie, cererea scrisă de revenire la semnarea de mână și orice alt fișier despre el.

Fișierele lucrătorului apar doar aici, nu și în **Alte documente** ale clientului. Un lucrător adus din importul din fișe are aici rândul „Fișe importate pe …”, deschis inițial, cu fotografiile lui și, dintr-un PDF cu mai multe persoane, doar paginile lui.
