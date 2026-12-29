---
title: Documentația SU
description: Secțiunile documentației SU, documentele cerute de la 10 lucrători, registrul instalațiilor, graficele, formularele și raportul de evaluare pe semestre.
sources:
  - docs/architecture/adr-016-fire-safety-documents.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - packages/contracts/src/documents.ts
  - packages/contracts/src/fire-safety.ts
  - apps/api/src/modules/documents/context.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/annual-report.ts
  - apps/api/src/modules/documents/archive.ts
  - apps/app/src/routes/_authenticated/clienti/$clientId/documente-su/index.tsx
  - apps/app/src/features/documents/document-sections.ts
  - apps/app/src/features/documents/document-labels.ts
  - apps/app/src/features/documents/documents-card.tsx
  - apps/app/src/features/documents/pack-status.ts
  - apps/app/src/features/documents/bulk-pack.ts
  - apps/app/src/features/documents/pack-bulk-steps.tsx
  - apps/app/src/features/documents/bulk-confirm-dialog.tsx
  - apps/app/src/features/documents/bulk-result-notice.tsx
  - apps/app/src/features/documents/use-client-document-job.ts
---

Pagina **Documentație SU** ține documentele de situații de urgență ale clientului. Stările documentelor, generarea, actualizarea și emiterea în bloc și descărcarea funcționează ca la [Documentația SSM](/clienti/documente-ssm/). Aici sunt doar diferențele. Pentru planurile desenate, vezi [Planuri de evacuare](/clienti/planuri-de-evacuare/).

## Secțiunile și numerele

Fiecare document are un număr fix în dosar. Copertele au numărul **X.0**, iar secțiunile **5** și **7** nu au copertă.

| Secțiune                                                   | Documente                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Decizii interne                                         | 1.0 coperta, 1.1–1.9 deciziile                                                                                                                                                                                                                                                                   |
| 2. Instrucțiuni proprii în domeniul situațiilor de urgență | 2.0 coperta, 2.1 instrucțiunile proprii, cu anexele                                                                                                                                                                                                                                              |
| 3. Tematica și graficul de instruire                       | 3.0 coperta, 3.1 tematica, 3.2 graficul anual de instruire                                                                                                                                                                                                                                       |
| 4. Teste de verificare a cunoștințelor                     | 4.0 coperta, 4.1 testul la angajare, 4.2 testul anual                                                                                                                                                                                                                                            |
| 5. Mijloace de apărare și organizarea la locul de muncă    | 5.1 lista mijloacelor, 5.2 organizarea la locul de muncă, 5.3 lista substanțelor periculoase, 5.4 graficele de întreținere și verificare                                                                                                                                                         |
| 6. Registre și formulare SU                                | 6.0 coperta, 6.1 evidența exercițiilor, controalelor și permiselor, 6.2 permisul de lucru cu foc, 6.3 registrul instalațiilor, 6.4 registrul stingătoarelor, 6.5 graficul și raportul exercițiilor, 6.6 raportul de control propriu, 6.7 procesul-verbal de instructaj al personalului din afară |
| 7. Documente pentru inspectorat                            | 7.1 fișa obiectivului, 7.2 raportul de evaluare                                                                                                                                                                                                                                                  |

Deciziile **1.1–1.9** își primesc numărul după locul în dosar, pornind de la **Numărul primei decizii SU**, cerut la prima generare. Dacă ai greșit numărul și nu ai emis încă nicio decizie, șterge ciornele tuturor deciziilor și generează din nou. Deciziile **1.8** și **1.9** sunt ultimele, așa că continuă numerele deciziilor **1.1–1.7** când clientul ajunge la 10 lucrători. Celelalte documente numesc o decizie după titlu, nu după număr.

## Documentele cerute de la 10 lucrători

Sub 10 salariați, legea cere o listă mai scurtă de acte și evidențe (OMAI 163/2007, art. 20). Trei documente cerute doar de art. 17 și 18 nu se generează sub 10 lucrători actuali:

- **1.8**, decizia privind perioadele caniculare și sezonul rece;
- **1.9**, decizia privind controlul propriu;
- **7.1**, fișa obiectivului.

Ca la [documentele SSM care nu se aplică](/clienti/documente-ssm/#documentele-care-nu-se-aplică), un document neaplicabil nu apare în set. Unul deja generat rămâne în set chiar dacă numărul de lucrători scade sub 10 sau instalațiile sunt șterse.

### Registrul instalațiilor (6.3)

**6.3** este registrul de control al instalațiilor de apărare împotriva incendiilor (OMAI 163/2007, art. 142). Se generează de la 10 lucrători, pentru că art. 18 lit. g) îl cuprinde între documentele obligatorii. Sub 10 lucrători, se generează când clientul are în **Mijloace de apărare**, la un punct de lucru cu activitate, cel puțin o instalație de:

- detectare, semnalizare și avertizare la incendiu;
- hidranți interiori sau exteriori;
- sprinklere;
- evacuare a fumului;
- detectare a gazelor.

Iluminatul de siguranță, paratrăsnetul și celelalte instalații nu aduc registrul și nu primesc fișă. Registrul are câte o fișă pentru fiecare dintre instalațiile de mai sus. Un client de la 10 lucrători fără nicio astfel de instalație primește o fișă goală.

## Graficele și formularele pentru orice client

### Graficele (3.2 și 5.4)

- **5.4, graficele de întreținere și verificare**: le primește orice client. Cadrul tehnic întocmește graficele de verificare și urmărește respectarea lor. Graficele privesc instalațiile cu risc de incendiu sau explozie și instalațiile, sistemele și echipamentele cu rol în securitatea la incendiu (Legea 307/2006, art. 27 alin. (1) lit. e)). Verificările din **Alte verificări periodice**, pe pagina **Mijloace de apărare**, apar în grafice. Pentru stingătoarele cu **Anul fabricației** completat, graficul arată anul scoaterii din uz. Stingătoarele ies din uz la 20 de ani de la fabricare, dacă producătorul nu dă un termen mai scurt (OMAI 135/2023, art. 19).
- **3.2, graficul anual de instruire**: îl primește orice client. Instruirea periodică se face după tematica anuală și graficul de instruire (OMAI 712/2005, art. 22). Graficul arată periodicitatea și zilele, pe locuri de muncă și categorii de salariați (OMAI 712/2005, art. 25). Lunile și zilele vin din decizia **1.2**. Anul îl scrii de mână.

### Formularele (6.5–6.7)

Orice client primește cele trei formulare de la sfârșitul secțiunii 6:

- **6.5, graficul și raportul exercițiilor de intervenție și evacuare**. Exercițiile se fac planificat, pe bază de grafic (OMAI 163/2007, art. 145 lit. a)). Fiecare se încheie cu un raport cu cel puțin cele șapte puncte cerute de lege (OMAI 163/2007, art. 147). Graficul prevede un exercițiu pe semestru la fiecare punct de lucru. Data, conducătorul exercițiului și data efectuării le completezi de mână.
- **6.6, raportul de control propriu**. Controlul făcut de structurile cu atribuții de apărare împotriva incendiilor se încheie cu un document scris, cu construcțiile și instalațiile verificate, constatările și măsurile propuse (OMAI 163/2007, art. 149 alin. (2)). Punctele de lucru, adresele și instalațiile apar deja. Constatările și măsurile le completezi la control.
- **6.7, procesul-verbal de instructaj pentru personalul din afara operatorului economic**. Acoperă personalul altor firme care lucrează temporar în incintă și grupurile de cel puțin 5 vizitatori (OMAI 712/2005, art. 40–44). Punctele de lucru sunt deja trecute în formular. La fel sunt și cei care pot face instructajul: cadrul tehnic și conducătorii locurilor de muncă (OMAI 712/2005, art. 42).

## Raportul de evaluare pe semestre

Cadrul tehnic prezintă conducerii, semestrial sau ori de câte ori situația impune, raportul de evaluare a capacității de apărare împotriva incendiilor (Legea 307/2006, art. 27 alin. (1) lit. j), modificată prin OUG 17/2026). Orice client primește raportul **7.2**, câte unul pe semestru: **Semestrul I (ianuarie – iunie)** și **Semestrul II (iulie – decembrie)**.

Fiecare semestru face un document nou, nu o revizie. Rapoartele anterioare stau sub **Semestrele anterioare**. Când celelalte documente există, generezi alt semestru cu **Generează pentru alt semestru**.

Raportul **7.2** este la zi dacă există unul pentru ultimul semestru încheiat sau pentru unul mai nou. Din 1 iulie este nevoie de semestrul I al anului, iar din 1 ianuarie de semestrul II al anului trecut. Altfel, **7.2** apare negenerat, iar în lista clienților documentația SU trece **În lucru** până îl emiți.

La un client cu cel puțin 10 lucrători, raportul pe semestrul II ține loc și de raport anual (OMAI 163/2007, art. 18 lit. c)). Cuprinde întregul an, propune măsuri pentru anul următor și are în titlu „(raport anual)”. Toate rapoartele urmează structura din OMAI 163/2007, art. 151 și 152.

### Ce cuprinde raportul 7.2

Deciziile în vigoare la sfârșitul perioadei apar cu data reviziei emise până atunci. O decizie întocmită după perioadă apare separat, sub „Decizii întocmite după perioada analizată”. Dacă decizia privind instruirea sau cea privind controlul propriu este întocmită după perioadă, raportul menționează acest lucru în locul planului.

Instruirile și controalele planificate arată doar lunile perioadei analizate. Persoanele cu atribuții, numărul lucrătorilor, mijloacele de apărare și starea documentelor sunt cele de la data raportului.

### Instruirile și testele din raportul 7.2

Rândul „Instruirile efectuate și rezultatele testării” se completează din evidență dacă există cel puțin o instruire SU înregistrată în perioada raportului. Perioada este semestrul raportului, sau întregul an pentru semestrul II la un client cu cel puțin 10 lucrători.

Raportul arată, pe fiecare tip de instruire, numărul de instruiri, numărul de participanți și lunile instruirilor periodice. Separat, arată câți lucrători au promovat fiecare test SU. O instruire fără participanți nu se numără, iar testele picate nu se consemnează. Fără nicio instruire SU înregistrată în perioadă, rândul rămâne de completat, ca să nu arate mai puțin decât s-a făcut pe hârtie. După ce înregistrezi instruiri, generează din nou raportul.

## Actualizare, emitere și descărcare

Actualizarea în bloc, emiterea în bloc și descărcarea funcționează ca la [Documentația SSM](/clienti/documente-ssm/#actualizare-și-emitere-în-bloc), cu trei diferențe pentru SU:

- la **Emite ciornele**, ciornele **7.1** și **7.2** au de obicei text „DE COMPLETAT” și sunt sărite. Rezultatul are un link spre editor;
- raportul **7.2** rămâne pentru final cât timp mai există alte ciorne SU de emis, pentru că afișează starea celorlalte documente;
- **Arhivă cu PDF-urile** cuprinde și planurile de evacuare salvate, chiar dacă nu ai emis încă alte documente SU. **Arhivă cu fișierele Word** cuprinde doar documentele Word (vezi [Descărcarea documentației](/clienti/documente-ssm/#descărcarea-documentației)).
