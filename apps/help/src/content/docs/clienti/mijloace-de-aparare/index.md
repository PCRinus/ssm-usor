---
title: Mijloace de apărare
description: Stingătoarele, instalațiile, alte verificări periodice, datele clădirii și lista substanțelor periculoase ale unui client.
topics:
  - id: mijloace.stingatoare
    heading: Stingătoare și echipamente
  - id: mijloace.instalatii
    heading: Instalații
  - id: mijloace.verificari
    heading: Alte verificări periodice
  - id: mijloace.cladire
    heading: Clădirea
  - id: mijloace.substante
    heading: Substanțele periculoase
  - id: mijloace.fds
    heading: Completarea din fișa cu date de securitate
sources:
  - docs/architecture/adr-018-fire-safety-means.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - docs/architecture/adr-041-su-import-questions-and-suggestions.md
  - packages/contracts/src/fire-safety.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/api/src/modules/fire-safety/safety-sheet.ts
  - apps/app/src/routes/_authenticated/clienti/$clientId/mijloace-de-aparare.tsx
  - apps/app/src/features/fire-safety-means/fire-safety-means-page.tsx
  - apps/app/src/features/fire-safety-means/workplace-means-card.tsx
  - apps/app/src/features/fire-safety-means/equipment-dialog.tsx
  - apps/app/src/features/fire-safety-means/installation-dialog.tsx
  - apps/app/src/features/fire-safety-means/maintenance-item-dialog.tsx
  - apps/app/src/features/fire-safety-means/building-dialog.tsx
  - apps/app/src/features/fire-safety-means/substances-card.tsx
  - apps/app/src/features/fire-safety-means/substance-dialog.tsx
  - apps/app/src/features/fire-safety-means/safety-sheet-reader.tsx
  - apps/app/src/features/fire-safety-means/fire-means-schema.ts
  - apps/app/src/features/fire-safety-means/substances-schema.ts
---

Pagina **Mijloace de apărare** ține stingătoarele, instalațiile, verificările periodice și datele clădirii pentru fiecare punct de lucru activ cu activitate, plus substanțele periculoase ale clientului.

Sediul social la care nu se desfășoară activitate nu apare aici (vezi [La sediul social se desfășoară activitate](/clienti/detalii/puncte-de-lucru/#la-sediul-social-se-desfășoară-activitate)).

## Stingătoare și echipamente

Trece fiecare stingător pe un rând separat, cu datele lui de service. Aplicația stabilește codul din agent și capacitate, de exemplu „P6” sau „G3”, iar documentele SU le numără pe tipuri în lista mijloacelor (5.1) și în registrul stingătoarelor (6.4).

Documentele SU cer cel puțin un stingător la fiecare punct de lucru activ cu activitate. Dacă ștergi ultimul stingător al unui loc de muncă, setul SU nu se mai poate genera. Sub tabel apare minimul orientativ din anexa 6, care este doar o indicație (vezi [Norma de dotare cu stingătoare](/clienti/detalii/puncte-de-lucru/#norma-de-dotare-cu-stingătoare)).

- **Anul fabricației** calculează anul scoaterii din uz în graficele **5.4** (vezi [Graficele (3.2 și 5.4)](/clienti/documente-su/#graficele-32-și-54)).
- **Următorul service** urmărește scadența. Un termen trecut apare **depășit** aici și în **Ce e de făcut** pe pagina clientului.

Tot aici adaugi alte mijloace: **Ladă cu nisip**, **Pichet de incendiu**, **Pătură antifoc** sau **Alt mijloc**.

## Instalații

Adaugă instalațiile de semnalizare, limitare și stingere de la fiecare punct de lucru. Secțiunea este opțională: un spațiu mic poate să nu aibă nicio instalație.

Câmpul **Descrierea** este obligatoriu doar la **Altă instalație**. Data de la **Următoarea verificare** apare în graficele **5.4** și semnalează termenele depășite pe pagina clientului.

Anumite instalații fac obligatoriu registrul de control pentru instalații (6.3) chiar și sub 10 lucrători (vezi [Registrul instalațiilor (6.3)](/clienti/documente-su/#registrul-instalațiilor-63)).

## Alte verificări periodice

Adaugă aici verificările care nu reies din stingătoare și instalații, de exemplu verificarea anuală a instalației de gaze sau a coșului de fum.

Secțiunea este opțională și nu blochează generarea. Rândurile apar în graficele de întreținere și verificare (5.4), sub stingătoare și instalații.

## Clădirea

Secțiunea **Clădirea** apare doar la punctele de lucru de tip **Spațiu fix**, de la 10 lucrători sau dacă ai completat deja date. Un șantier temporar sau mobil nu are clădire.

Toate câmpurile sunt opționale și intră în fișa obiectivului (7.1), cerută de la 10 lucrători (OMAI 163/2007, art. 18 lit. b); OMAI 89/2013, anexa 4). Ce lași gol apare în fișă ca loc de completat. Instalațiile și stingătoarele nu se trec aici, pentru că fișa le preia din inventar. Dacă golești toate câmpurile și salvezi, datele clădirii se șterg.

## Substanțele periculoase

Lista substanțelor periculoase (5.3) se cere fiecărui client, indiferent de numărul de lucrători (OMAI 163/2007, art. 18 lit. p) și art. 20 alin. (3) lit. g)). Alege una dintre cele două variante:

- **Nu se utilizează substanțe periculoase**: lista **5.3** tipărește declarația semnată de reprezentantul legal. Dacă ai substanțe în listă, șterge-le întâi ca să poți alege această variantă.
- **Se utilizează substanțe periculoase**: adaugă cel puțin o substanță, cu **Denumirea**, **Clasificarea (CLP)** și **Cantitatea deținută**.

Cât timp starea rămâne **Nedecis**, sau o substanță din listă este marcată **Incompletă** pentru că îi lipsește clasificarea ori cantitatea, documentele SU nu se pot genera. Cele opt texte opționale cerute pentru listă se copiază din fișa cu date de securitate și apar în **5.3** ca locuri de completat dacă le lași goale (Legea 307/2006, art. 19 alin. (1) lit. f)).

Furnizorul unui produs periculos trebuie să dea gratuit fișa cu date de securitate cu 16 secțiuni, într-o limbă oficială a statului în care se vinde produsul, cel târziu la prima livrare (Regulamentul (CE) 1907/2006 (REACH), art. 31 alin. (1), (5), (8) și anexa II). Clasificarea din secțiunea 2 urmează Regulamentul (CE) 1272/2008 (CLP).

### Completarea din fișa cu date de securitate

În fereastra unei substanțe, apasă **Alege fișa (PDF)** ca să citești PDF-ul de la furnizor. O fișă corespunde unei substanțe și consumă 3 credite AI (vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai)).

Aplicația citește doar PDF-uri cu text, de cel mult 10 MB și 40 de pagini. Nu citește fișe scanate, protejate cu parolă, deteriorate ori documente fără cele 16 secțiuni ale unei FDS. Fereastra rămâne deschisă cât durează citirea.

- Câmpurile goale se completează în română și primesc eticheta **Din fișă** până le modifici.
- Câmpurile deja completate își păstrează textul, cu opțiunea **Folosește textul din fișă** dacă fișa diferă.
- Cu **Citește altă fișă**, se completează doar câmpurile goale și cele încă marcate **Din fișă**.
- **Cantitatea deținută** și **Locul de depozitare** nu se preiau din fișă.

Aplicația elimină codurile H, EUH, CAS, CE și ONU care nu apar în PDF și îți spune câte a eliminat. Nimic nu se salvează până apeși **Salvează**. PDF-ul nu se păstrează. Încarcă-l în [Alte documente](/clienti/fisiere/) dacă vrei să-l arhivezi.
