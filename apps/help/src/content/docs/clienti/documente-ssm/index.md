---
title: Documentația SSM
description: Numerele documentelor SSM, documentele generate doar din date, stările, actualizarea și emiterea în bloc și documentele condiționate.
sources:
  - docs/architecture/adr-005-document-generation.md
  - docs/architecture/adr-010-conditional-documents.md
  - docs/architecture/adr-012-own-instructions.md
  - docs/architecture/adr-017-legislation-monitoring.md
  - docs/architecture/adr-045-risk-zones-record.md
  - docs/architecture/adr-046-ssm-duties-for-job-descriptions.md
  - docs/architecture/adr-048-risk-factor-sheets.md
  - packages/document-engine/tools/import/ssm-duties.ro.json
  - packages/document-engine/tools/import/risk-factor-sheets.ro.json
  - packages/contracts/src/documents.ts
  - apps/api/src/modules/documents/context.ts
  - apps/api/src/modules/documents/ssm-duties.ts
  - apps/api/src/modules/documents/risk-factor-sheets.ts
  - apps/api/src/modules/documents/archive.ts
  - apps/app/src/features/documents/documents-card.tsx
  - apps/app/src/features/documents/document-readiness-strip.tsx
  - apps/app/src/features/documents/use-pack-readiness.ts
  - apps/app/src/features/documents/waiting-document.tsx
  - apps/app/src/features/documents/pack-rows.tsx
  - apps/app/src/features/documents/document-sections.ts
  - apps/app/src/features/documents/document-labels.ts
  - apps/app/src/features/documents/pack-status.ts
  - apps/app/src/features/documents/document-row.tsx
  - apps/app/src/features/documents/annex-row.tsx
  - apps/app/src/features/documents/document-confirm-dialog.tsx
  - apps/app/src/features/documents/missing-row-action.tsx
  - apps/app/src/features/documents/generate-documents-dialog.tsx
  - apps/app/src/features/missing-data/way-back-bar.tsx
  - apps/app/src/features/documents/bulk-pack.ts
  - apps/app/src/features/documents/pack-bulk-steps.tsx
  - apps/app/src/features/documents/bulk-confirm-dialog.tsx
  - apps/app/src/features/documents/bulk-result-notice.tsx
  - apps/app/src/features/documents/use-client-document-job.ts
---

Pagina **Documentație SSM** ține documentele de securitate și sănătate în muncă ale clientului, pe secțiuni ca în dosarul tipărit. Pagina **Documentație SU** funcționează la fel. Diferențele sunt în [Documentația SU](/clienti/documente-su/).

## Numerele documentelor

Fiecare document are un număr fix în dosar și în fișierele descărcate. Copertele au numărul **X.0**, iar documentele secțiunii încep de la **X.1**.

| Secțiune                                                                   | Documente                                           |
| -------------------------------------------------------------------------- | --------------------------------------------------- |
| 1. Decizii interne                                                         | 1.0 coperta, 1.1–1.5 deciziile                      |
| 2. Material de instruire introductiv-generală                              | 2.0 coperta, 2.1 materialul                         |
| 3. Instrucțiuni proprii                                                    | 3.0 coperta, 3.1 instrucțiunile proprii, cu anexele |
| 4. Tematica de instruire                                                   | 4.0 coperta, 4.1 tematica și programul de instruire |
| 5. Test de verificare a cunoștințelor                                      | 5.0 coperta, 5.1 testul la angajare                 |
| 6. Lista internă de dotare cu EIP                                          | 6                                                   |
| 7. Registrele de evidență a evenimentelor                                  | 7.0 coperta, 7.1 registrele                         |
| 8. Referat de control                                                      | 8                                                   |
| 9. Evaluarea riscurilor                                                    | 9.1 evaluarea riscurilor, 9.2 evidența zonelor      |
| 10. Planul de prevenire și protecție                                       | 10                                                  |
| 11. Material de informare a angajatorului                                  | 11.0 coperta, 11.1 materialul                       |
| 12. Regulament intern privind controlul propriu                            | 12                                                  |
| 13. Atribuții și răspunderi SSM – anexe la fișele posturilor               | 13, o anexă pentru fiecare post                     |
| 14. Locurile de muncă cu riscuri profesionale și fișele factorilor de risc | 14, o fișă pentru fiecare post                      |
| 15. Anexă la Regulamentul intern privind semnarea electronică              | 15                                                  |

Numărul documentului diferă de numărul deciziei. O decizie poartă sub titlu numărul primit la generare, de exemplu „Decizia nr. 5 SSM”.

## Atribuțiile SSM ale posturilor

Orice client primește documentul **13**, cu câte o anexă pentru fiecare post din **Posturi și riscuri**, inclusiv posturile fără lucrători. Angajatorul stabilește prin fișa postului atribuțiile și răspunderile SSM ale lucrătorilor (Legea 319/2006, art. 13 lit. d)). Serviciul de prevenire și protecție le propune, iar angajatorul le aprobă (HG 1425/2006, art. 15 alin. (1) pct. 4). Fișa postului rămâne documentul angajatorului. Documentul **13** îi dă anexa SSM. Fiecare anexă se aprobă separat: păstreaz-o lângă fișele de post ale acelui post.

Fiecare anexă cuprinde:

- obligațiile oricărui lucrător (Legea 319/2006, art. 22 și art. 23 alin. (1));
- instrucțiunile proprii din **3.1**, echipamentul de protecție din **6**, zonele cu risc din **9.2** legate de riscurile postului și intervalul instruirii periodice;
- rolurile deținute de lucrătorii postului, cu numele lor: conducător al locului de muncă, prim ajutor, pericol grav și iminent (1.4) și reprezentant al lucrătorilor (1.5). Reprezentantul apare doar cât timp setul cuprinde decizia **1.5**. Cine are două roluri apare la amândouă.
- răspunderea pentru neîndeplinirea lor.

O regulă proprie unui post o pui într-o instrucțiune proprie aplicată postului, nu în documentul **13**. Documentul **13** nu se modifică în editor și nu are **Modifică documentul emis**. Schimbă datele, alege **Generează din nou**, apoi **Emite**. [Fișa de luare la cunoștință a atribuțiilor SSM](/clienti/angajati/fise-si-atributii/#fișa-de-luare-la-cunoștință-a-atribuțiilor-ssm) se face din ultimul document **13** emis.

## Fișele factorilor de risc profesional

Orice client primește documentul **14**, cu lista locurilor de muncă cu riscuri profesionale și câte o fișă pentru fiecare post, inclusiv cele fără lucrători. Angajatorul păstrează lista (HG 355/2007, art. 38). Fișa stă la baza oricărui examen medical profilactic. Urmează anexa 3, se completează la toate rubricile și o semnează angajatorul (HG 355/2007, art. 8 alin. (5)).

Fiecare fișă preia răspunsurile din **Fișa pentru medicina muncii**, echipamentul de protecție din **6** și datele punctelor de lucru ale lucrătorilor postului. Pentru un lucrător fără punct de lucru sau un post fără lucrători, fișa folosește datele sediului social. Dacă sediul nu are activitate, folosește celelalte puncte de lucru active.

Documentul **14** nu se generează fără adresa completă a sediului și telefonul persoanei de contact din **Firmă și puncte de lucru**. Numele, CNP-ul și naveta se completează la trimiterea la examen. La radiații ionizante, rubricile speciale se tipăresc goale și le completezi de mână, din evidența dozimetrică individuală.

Documentul **14** nu se modifică în editor. Schimbă răspunsurile și alege **Generează din nou**.

## Stările unui document

Un document poate avea mai multe stări în același timp.

- **Emis**: versiunea definitivă, cu PDF făcut la emitere, care nu se mai modifică. Pentru o corectură, alege **Modifică documentul emis** ca să creezi o ciornă nouă. Revizia emisă rămâne în vigoare și descărcabilă până emiți ciorna. Documentele **13** și **14** nu au această opțiune și se generează din nou.
- **Ciornă**: versiunea pe care o poți modifica, regenera sau șterge, apoi emite cu **Emite**. Dacă a rămas text „DE COMPLETAT”, aplicația te avertizează înainte de emitere, iar în editor butonul **locuri de completat** te duce la fiecare.
- **Modificat**: ciorna a fost modificată de mână. Dacă alegi **Generează din nou**, modificările se pierd.
- **Negenerat**: documentul i se aplică clientului, dar nu a fost generat încă. Generează-l cu **Generează documentele lipsă**.

### Când documentul trebuie actualizat

Trei stări arată că documentul trebuie refăcut cu **Generează din nou**:

- **Date modificate**: dacă ai genera acum ciorna, unele date ale clientului sau ale firmei tale ar fi altele. Starea apare și când ciorna poartă numele colegului care a generat-o.
- **Șablon actualizat**: șablonul are o versiune nouă cu o modificare legislativă sau o corectură. Pune cursorul pe stare ca să vezi ce s-a schimbat. Apare atât la ciorne, cât și la documente emise.
- **Instrucțiuni actualizate**: apare la instrucțiunile proprii și la tematică când o instrucțiune are o versiune nouă în bibliotecă sau posturile aplică alte instrucțiuni. Generează din nou întâi instrucțiunile proprii, apoi tematica, pentru că tematica citează instrucțiunile proprii generate.

O anexă cu **Versiune nouă în bibliotecă** intră în document abia după ce generezi din nou instrucțiunile proprii. Când le generezi din nou, modificările făcute de mână în document se pierd.

## Actualizare și emitere în bloc

Acțiunile în bloc apar pentru toată documentația și pentru fiecare secțiune deschisă.

- **Actualizează documentele** reface în fundal ciornele cu date modificate sau pe șabloane ori instrucțiuni vechi. Pentru documentele emise rămase în urmă creează ciorne noi, iar reviziile emise rămân în vigoare până emiți ciornele. Ciornele modificate de mână rămân neatinse, ca să nu pierzi ce ai scris. Când actualizezi instrucțiunile proprii, se actualizează și ciorna nemodificată a tematicii de instruire.
- **Emite ciornele** emite în fundal ciornele la zi și le face PDF-urile, inclusiv pentru coperte. Documentele de actualizat nu se emit înainte să fie actualizate. Ciornele cu text „DE COMPLETAT” sunt sărite și apar în rezultat.

Poți părăsi pagina cât timp rulează operațiunea. Dacă vreun document nu a putut fi actualizat sau emis, mesajul final îl numește și te duce la ce lipsește.

## Generarea

Dacă lipsesc date pentru setul de bază, apasă **Începe completarea** deasupra secțiunilor. Completează primul câmp, apoi apasă **Următorul pas** sau revino din bara de jos.

Apasă **Vezi lista**. Dacă nu ești admin, apasă **Copiază ce lipsește** pentru datele organizației.

În listă poți declara că nu există grupuri sensibile sau substanțe periculoase. **Nu există zone** apare dacă nu ai nici zone, nici sugestii.

Apasă **Generează documentația**. Scrie data documentelor, de obicei data de început a contractului de prestări servicii, și, la prima generare, numărul primei decizii. Dacă ai greșit numărul și nu ai emis încă nicio decizie, șterge ciornele tuturor deciziilor și generează din nou.

### Documente care așteaptă date

Deschide secțiunea documentului. Sub tabel vezi ce lipsește pentru fiecare document marcat **Așteaptă date**.

Poți genera restul setului fără:

- **9.2**, până adaugi [zonele cu risc](/evaluari-de-risc/#ce-cer-documentele-91-92-și-10) sau declari că nu există;
- **14**, dacă lipsesc răspunsuri pentru posturi sau puncte de lucru, adresa sediului ori telefonul de contact.

După completare, apasă **Generează documentele lipsă**.

## Descărcarea documentației

Apasă **Descarcă documentația** pentru a obține o arhivă cu toată documentația clientului:

- **Arhivă cu fișierele Word**: cuprinde documentele emise și, pentru cele neemise încă, ciornele.
- **Arhivă cu PDF-urile**: cuprinde doar documentele emise, cu PDF-ul făcut la emitere. Opțiunea nu se poate alege cât timp nu este emis niciun document.

## Documentele care nu se aplică

Un document care nu i se aplică clientului nu apare în set și nici în numărători. Dacă a fost deja generat și situația se schimbă ulterior, documentul rămâne în set.

- **Decizia 1.5**, privind reprezentanții lucrătorilor, se generează de la 10 lucrători actuali în lista clientului. Legea cere cel puțin un reprezentant pentru 10–49 de lucrători și 2 pentru 50–100 (HG 1425/2006, art. 53 alin. (2)). Peste 100 de lucrători, numărul minim este 3 pentru 101–500 și 4 pentru 501–1.000. Crește apoi la 5 până la 2.000, 6 până la 3.000, 7 până la 4.000 și 8 peste 4.000 (HG 1425/2006, art. 60 alin. (3)). Decizia enumeră pragurile până la 500 de lucrători, iar peste 500 trimite la art. 60 alin. (3).
- **Documentul 15**, anexa la Regulamentul intern privind semnarea electronică, apare doar la un client care are participanți activi în portal sau o invitație neexpirată.

## De la 50 de lucrători

De la 50 de lucrători, angajatorul trebuie să constituie un comitet de securitate și sănătate în muncă (HG 1425/2006, art. 57).

Tot de la 50 de lucrători, angajatorul trebuie să aibă personal propriu de prevenire și protecție:

- între 50 și 249 de lucrători, unul sau mai mulți lucrători desemnați ori un serviciu intern (HG 1425/2006, art. 18 alin. (1)). Serviciul intern este obligatoriu pentru activitățile din anexa 5 a normelor (HG 1425/2006, art. 18 alin. (2));
- peste 250 de lucrători, un serviciu intern (HG 1425/2006, art. 19 alin. (1)).

În ambele situații, pentru activitățile pe care personalul propriu nu le poate face, angajatorul trebuie să apeleze la un serviciu extern (HG 1425/2006, art. 18 alin. (3) și art. 19 alin. (2)).

Aplicația nu generează documentele pentru comitet și nici pentru serviciul intern sau lucrătorul desemnat. Fereastra de generare te avertizează de la 50 de lucrători, iar restul documentației se generează normal.
