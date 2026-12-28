---
title: Posturi și riscuri
description: Ce îi trebuie unui post de lucru ca să poți genera documentația, când faci un post separat, ce decide categoria de personal și ce se întâmplă când modifici sau ștergi un post.
topics:
  - id: posturi.documentatie
    heading: Ce îi trebuie unui post
  - id: posturi.de-stabilit
    heading: Posturile de completat
  - id: posturi.post-separat
    heading: Când faci un post separat
  - id: posturi.impartire
    heading: Cum împarți sau unești posturi
  - id: posturi.categorie
    heading: Categoria de personal
  - id: posturi.interval
    heading: Intervalul propriu al postului
  - id: posturi.zona-si-activitati
    heading: Zona de lucru și activitățile
  - id: posturi.modificare
    heading: Modificarea unui post
  - id: posturi.stergere
    heading: Ștergerea unui post
sources:
  - docs/architecture/adr-006-job-positions.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - apps/app/src/routes/_authenticated/clienti/$clientId/posturi/*.tsx
  - apps/app/src/features/job-positions/*.tsx
  - apps/app/src/features/job-positions/*.ts
  - apps/app/src/features/protective-equipment/*.tsx
  - apps/api/src/modules/job-positions/handlers.ts
  - apps/api/src/modules/documents/context.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/trainer.ts
---

Un post de lucru descrie o muncă de la client și riscurile ei. De la post ajung în documentele SSM riscurile, echipamentul de protecție, instrucțiunile și intervalul instruirii. În documentele SU ajung instrucțiunile SU și categoria de personal.

Tot pe această pagină evaluezi [grupurile sensibile și alte persoane expuse](/evaluari-de-risc/#fișele-în-afara-posturilor-și-grupurile-sensibile) și stabilești [zonele cu risc ridicat și specific](/evaluari-de-risc/#zonele-cu-risc-ridicat-și-specific).

## Ce îi trebuie unui post

Completează cele cinci secțiuni. Și un post fără lucrători intră în documente.

| Secțiunea                         | Este completă când                                                         | Documentele în care ajunge                        |
| --------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------- |
| **Echipament de protecție**       | are cel puțin un articol sau ai ales **Postul nu necesită echipament**     | 6, 13 și 14 SSM                                   |
| **Instrucțiuni specifice SSM**    | are cel puțin o instrucțiune                                               | 3.1, 4.1 și 13 SSM                                |
| **Instrucțiuni specifice SU**     | are cel puțin o instrucțiune                                               | 2.1 și 3.1 SU                                     |
| **Fișa de evaluare a riscurilor** | are cel puțin un factor și toate măsurile, termenele și persoanele cerute  | 9.1, 2.1, 9.2 și 10 SSM, iar zonele cu risc în 13 |
| **Fișa pentru medicina muncii**   | ai răspuns la întrebările postului și ale punctelor de lucru potrivite lui | 14 SSM                                            |

Un singur post incomplet oprește:

- documentația SU, dacă îi lipsesc instrucțiunile SU;
- documentația SSM, dacă îi lipsesc instrucțiunile SSM, evaluarea sau răspunsul despre echipament;
- doar documentul **14**, dacă îi lipsesc răspunsuri din fișa pentru medicina muncii.

### Posturile de completat

Deasupra listei, **posturi de completat** numără posturile cărora le lipsește cel puțin una dintre acestea:

- răspunsul despre echipament;
- o instrucțiune SSM sau una SU;
- un factor în fișa de evaluare;
- un răspuns la întrebările postului din **Fișa pentru medicina muncii**.

Apasă pe număr ca să vezi doar aceste posturi.

Două lipsuri nu se numără aici, dar opresc documentele:

- măsurile, termenele și persoanele care răspund, cerute de documentația SSM (vezi [Ce cer documentele 9.1, 9.2 și 10](/evaluari-de-risc/#ce-cer-documentele-91-92-și-10));
- răspunsurile despre punctele de lucru, cerute de documentul 14.

### Mai multe posturi deodată

Bifează posturile din listă, apoi alege din bara de deasupra:

- **Nu necesită EIP**: un post care are deja articole de echipament rămâne cum este.
- **Instrucțiuni SSM** sau **Instrucțiuni SU**: instrucțiunile alese se adaugă la cele pe care postul le are deja.
- **Aplică evaluarea**: factorii din [bibliotecă](/evaluari-de-risc/#aplicarea-la-o-fișă) se adaugă în fișa fiecărui post ales. Ajustează apoi clasele.

## Când faci un post separat

Fă un post separat când munca diferă prin cel puțin unul dintre acestea:

- riscurile;
- echipamentul de protecție;
- instrucțiunile proprii;
- categoria de personal sau intervalul instruirii SSM;
- răspunsurile din fișa pentru medicina muncii.

O altă funcție în contract sau o altă adresă nu cere singură un post nou (vezi [Postul de lucru](/clienti/angajati/adaugare-si-editare/#postul-de-lucru)).

### Cum împarți sau unești posturi

1. Dacă postul potrivit nu există, apasă **Adaugă un post**.
2. Pe pagina lui, apasă **Copiază de la alt post** la echipament, la instrucțiuni și la fișa pentru medicina muncii. Dacă postul vechi nu necesită echipament, nu ai ce copia: apasă **Postul nu necesită echipament**. Dacă postul nou este marcat așa, dar are nevoie de echipament, apasă întâi **Reia decizia**. Dacă fișa pentru medicina muncii este începută, butonul este **Completează din nou…**.
3. Apasă **Începe evaluarea** sau **Deschide fișa**, apoi **Copiază de la altă fișă**. Factorii copiați se adaugă la cei existenți. Adaptează tot ce ai copiat.
4. Pe pagina fiecărui lucrător mutat, apasă [**Schimbă postul…**](/clienti/angajati/adaugare-si-editare/#schimbarea-postului).
5. Dacă postul vechi nu mai este folosit, [șterge-l](#ștergerea-unui-post).
6. Generează din nou documentele SSM și SU, apoi [emite ciornele](/clienti/documente-ssm/#actualizare-și-emitere-în-bloc).

## Categoria de personal

Categoria decide intervalul instruirii și cine apare ca instructor în documente:

- **Intervalul** vine din programul de instruire al clientului (vezi [Intervalul de instruire](/clienti/angajati/instruire/#intervalul-de-instruire)).
- **În tematica SSM (4.1)**, la **Personal de execuție** instruiesc conducătorii locurilor de muncă. La **Tehnico-administrativ și conducători de locuri de muncă** instruiește specialistul care generează documentul.
- **În documentele SU**, posturile apar grupate pe categorii în 1.2, 3.1, 3.2 și 7.2. În tematica 3.1, instruirea periodică pentru **Tehnico-administrativ și conducători de locuri de muncă** o face cadrul tehnic PSI. La **Personal de execuție** apar și conducătorii locurilor de muncă.

Un conducător al locului de muncă nu se instruiește singur. Dacă este singurul lucrător de pe un post de execuție, în 4.1 apar ceilalți conducători. Dacă nu există alții, apare reprezentantul legal, apoi specialistul.

Când schimbi categoria, verifică și **Interval de instruire**. Dacă noua categorie nu permite intervalul propriu al postului, postul îl preia pe cel al categoriei.

### Intervalul propriu al postului

Intervalul ales la **Interval de instruire** este valabil doar pentru SSM. Apare în documentele 3.1, 4.1 și 13. În decizia 1.1 rămân doar intervalele categoriilor.

## Zona de lucru și activitățile

**Zona de lucru** apare ca loc de muncă în documentele SSM, de exemplu în tematica 4.1, și pe [fișele de instruire](/clienti/angajati/adaugare-si-editare/#punctul-de-lucru). Scrie-o la fel la toate posturile din același loc. După ea grupează aplicația factorii inacceptabili în [sugestiile de zone cu risc](/evaluari-de-risc/#zonele-cu-risc-ridicat-și-specific).

**Activități desfășurate** este opțional, dar textul devine „Sarcina de muncă” în evaluarea riscurilor (9.1) și apare în lista de dotare (6). Dacă îl lași gol, în ambele documente se tipărește „—”.

## Modificarea unui post

Modificările ajung doar în documentele generate după ele. Ciornele afectate primesc starea **Date modificate**, dar documentele emise nu o primesc. După o modificare a posturilor, instrucțiunile proprii și tematica emise primesc **Instrucțiuni actualizate** numai dacă se schimbă lista instrucțiunilor din toate posturile. Dacă doar muți instrucțiuni între posturi, aplicația nu marchează documentele emise. Generează din nou tematica (4.1 SSM, 3.1 SU) și documentul 13 SSM.

Generează din nou documentele emise afectate, apoi emite ciornele noi (vezi [Când documentul trebuie actualizat](/clienti/documente-ssm/#când-documentul-trebuie-actualizat)).

Dacă schimbi categoria sau intervalul, [termenul următoarei instruiri](/clienti/angajati/instruire/#termenul-următoarei-instruiri) se recalculează imediat pentru lucrătorii de pe post. Verifică dacă vreunul are acum termenul depășit.

Dacă se schimbă riscurile sau instrucțiunile postului, lucrătorii fac o instruire periodică suplimentară (HG 1425/2006, art. 98 lit. b)). Aplicația nu o cere singură (vezi [cum o înregistrezi](/clienti/angajati/instruire/#instruirea-periodică-suplimentară)).

Instruirile înregistrate păstrează numele vechi al postului.

## Ștergerea unui post

Poți șterge doar un post fără lucrători actuali. Ce se păstrează depinde de foștii lucrători:

- **Niciun fost lucrător nu are postul în evidență**: postul se șterge definitiv, împreună cu fișa de evaluare, echipamentul și răspunsurile pentru medicina muncii.
- **Cel puțin un fost lucrător îl are**: postul se arhivează. Dispare din listă și din documentele viitoare, dar numele lui rămâne în evidența acelui lucrător. Nu îl mai poți deschide sau reactiva.

În ambele cazuri, documentele emise și instruirile înregistrate rămân neschimbate, iar instrucțiunile rămân în bibliotecă.

Dacă mai ai nevoie de factorii din evaluare, deschide fișa și apasă **Salvează în bibliotecă…** înainte să ștergi postul. După ștergere, verifică [zonele cu risc](/evaluari-de-risc/#zonele-cu-risc-ridicat-și-specific): o zonă rămasă fără măsuri oprește documentul 9.2.
