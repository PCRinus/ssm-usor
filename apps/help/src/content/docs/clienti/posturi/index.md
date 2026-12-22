---
title: Posturi și riscuri
description: Ce îi trebuie unui post de lucru ca să poți genera documentația, când faci un post separat, ce decide categoria de personal și ce se întâmplă când modifici sau ștergi un post.
topics:
  - id: posturi.documentatie
    heading: Ce îi trebuie unui post
  - id: posturi.de-stabilit
    heading: Posturile de stabilit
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
  - apps/api/src/modules/documents/trainer.ts
---

Un post de lucru descrie o muncă de la client și riscurile ei. De la post ajung în documentele SSM și SU riscurile, echipamentul de protecție, instrucțiunile și intervalul instruirii.

Tot pe această pagină evaluezi [grupurile sensibile și alte persoane expuse](/evaluari-de-risc/#fișele-în-afara-posturilor-și-grupurile-sensibile) și stabilești [zonele cu risc ridicat și specific](/evaluari-de-risc/#zonele-cu-risc-ridicat-și-specific).

## Ce îi trebuie unui post

Completează cele cinci secțiuni de pe pagina postului, inclusiv la un post fără lucrători, pentru că și el intră în documente.

| Secțiunea                         | Este completă când                                                        | Documentele în care ajunge             |
| --------------------------------- | ------------------------------------------------------------------------- | -------------------------------------- |
| **Echipament de protecție**       | are cel puțin un articol sau ai ales **Postul nu necesită echipament**    | 6, 13 și 14 SSM                        |
| **Instrucțiuni specifice SSM**    | are cel puțin o instrucțiune                                              | 3.1, 4.1 și 13 SSM                     |
| **Instrucțiuni specifice SU**     | are cel puțin o instrucțiune                                              | 2.1 și 3.1 SU                          |
| **Fișa de evaluare a riscurilor** | are cel puțin un factor și toate măsurile, termenele și persoanele cerute | 9.1 și 10 SSM, iar prin zone 9.2 și 13 |
| **Fișa pentru medicina muncii**   | ai răspuns la toate întrebările postului                                  | 14 SSM                                 |

Un singur post incomplet oprește generarea:

- documentația SU, dacă îi lipsesc instrucțiunile SU;
- documentația SSM, dacă îi lipsesc echipamentul, instrucțiunile SSM sau evaluarea;
- doar documentul **14**, dacă îi lipsesc răspunsuri din fișa pentru medicina muncii.

### Posturile de stabilit

**De stabilit** arată câte posturi au cel puțin o secțiune neîncepută sau întrebări fără răspuns în **Fișa pentru medicina muncii**. O fișă de evaluare fără factori se numără și ea.

Un post nu se mai numără chiar dacă în fișa lui de evaluare lipsesc măsuri, termene sau persoane care răspund. Documentația SSM le cere totuși (vezi [Ce cer documentele 9.1, 9.2 și 10](/evaluari-de-risc/#ce-cer-documentele-91-92-și-10)).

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
2. Pe pagina lui, apasă **Copiază de la alt post** la echipament, la instrucțiuni și la fișa pentru medicina muncii.
3. În fișa de evaluare, apasă **Copiază de la altă fișă**, apoi adaptează tot ce ai copiat.
4. Pe pagina fiecărui lucrător mutat, apasă [**Schimbă postul…**](/clienti/angajati/adaugare-si-editare/#schimbarea-postului).
5. Dacă postul vechi nu mai este folosit, [șterge-l](#ștergerea-unui-post).
6. [Generează din nou](/clienti/documente-ssm/#actualizare-și-emitere-în-bloc) documentele SSM și SU, apoi emite-le.

## Categoria de personal

Categoria decide la ce interval și de către cine este instruit lucrătorul:

- **Intervalul SSM** este cel al categoriei, dacă postul nu are unul propriu. **Intervalul SU** este întotdeauna cel al categoriei. Le stabilești în [programul de instruire](/clienti/instruire/).
- **Cine face instruirea SSM**, în tematica 4.1: conducătorul locului de muncă la **Personal de execuție** și specialistul care generează documentul la **Tehnico-administrativ și conducători de locuri de muncă**.
- **În documentele SU**, posturile apar grupate pe categorii în tematica 3.1 și în graficul 3.2.

Un conducător al locului de muncă nu se instruiește singur. Dacă este singurul lucrător de pe un post de execuție, în 4.1 apare alt conducător, reprezentantul legal sau specialistul, în această ordine.

Dacă nu ești sigur ce categorie se potrivește, alege **Personal de execuție**, care are intervalul maxim mai scurt.

### Intervalul propriu al postului

Intervalul ales la **Interval de instruire** este valabil doar pentru SSM. Apare în documentele 3.1, 4.1 și 13. În decizia 1.1 rămân doar intervalele categoriilor.

## Zona de lucru și activitățile

**Zona de lucru** apare ca loc de muncă în documentele SSM, de exemplu în tematica 4.1, și pe [fișele de instruire](/clienti/angajati/adaugare-si-editare/#punctul-de-lucru). Scrie-o la fel la toate posturile din același loc: factorii inacceptabili ai acestor posturi intră atunci în aceeași sugestie de zonă cu risc.

**Activități desfășurate** este opțional, dar textul devine „Sarcina de muncă” în evaluarea riscurilor (9.1) și apare în lista de dotare (6). Dacă îl lași gol, în ambele documente se tipărește „—”.

## Modificarea unui post

Modificările ajung doar în documentele generate după ele. Ciornele afectate primesc starea **Date modificate**, dar documentele emise nu o primesc. Generează din nou documentele emise, apoi emite ciornele noi (vezi [Când documentul trebuie actualizat](/clienti/documente-ssm/#când-documentul-trebuie-actualizat)).

Dacă schimbi categoria sau intervalul, [termenul următoarei instruiri](/clienti/angajati/instruire/#termenul-următoarei-instruiri) se recalculează imediat pentru lucrătorii de pe post. Verifică dacă vreunul are acum termenul depășit.

Instruirile înregistrate păstrează numele vechi al postului.

## Ștergerea unui post

Poți șterge doar un post fără lucrători actuali. Ce se păstrează depinde de foștii lucrători:

- **Niciun fost lucrător nu avea postul la plecare**: postul se șterge definitiv, împreună cu fișa de evaluare, echipamentul, instrucțiunile aplicate și răspunsurile pentru medicina muncii.
- **Cel puțin unul îl avea la plecare**: postul se arhivează. Dispare din listă și din documentele viitoare, dar rămâne în evidența acelui lucrător. Nu îl poți reactiva.

Documentele emise și instruirile înregistrate rămân neschimbate în ambele cazuri. Instrucțiunile rămân și ele în bibliotecă.

Dacă mai ai nevoie de evaluare, deschide fișa ei și apasă **Salvează în bibliotecă…** înainte să ștergi postul.
