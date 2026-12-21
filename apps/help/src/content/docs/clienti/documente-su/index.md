---
title: Documentația SU
description: Dosarele documentației SU a unui client, numerele documentelor, documentele cerute de la 10 lucrători, registrul instalațiilor, graficele, formularele pe care le primește orice client și raportul de evaluare pe semestre.
sources:
  - apps/app/src/features/documents/generate-documents-dialog.tsx
  - apps/app/src/features/missing-data/document-missing-action.tsx
  - docs/architecture/adr-054-evacuation-plans.md
  - apps/app/src/features/evacuation-plan/plans-page.tsx
  - apps/app/src/features/evacuation-plan/plan-wizard.tsx
  - apps/app/src/features/evacuation-plan/client-plan-page.tsx
  - apps/api/src/modules/documents/archive.ts
  - apps/app/src/routes/_authenticated/clienti/$clientId/documente-su/index.tsx
  - docs/architecture/adr-016-fire-safety-documents.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - packages/contracts/src/documents.ts
  - packages/contracts/src/fire-safety.ts
  - apps/api/src/modules/documents/annual-report.ts
  - packages/document-engine/templates/fire/1.6_fire_decision_instructions.docx
  - packages/document-engine/templates/fire/5.1_fire_means_list.docx
  - packages/document-engine/templates/fire/5.3_fire_substances_list.docx
  - packages/document-engine/templates/fire/5.4_fire_maintenance_schedules.docx
  - packages/document-engine/templates/fire/3.2_fire_training_schedule.docx
  - packages/document-engine/templates/fire/4.1_fire_test_hiring.docx
  - packages/document-engine/templates/fire/4.2_fire_test_annual.docx
  - apps/app/src/features/documents/document-sections.ts
  - apps/app/src/features/documents/document-labels.ts
  - apps/app/src/features/documents/documents-card.tsx
  - apps/app/src/features/documents/pack-status.ts
  - apps/app/src/features/documents/pack-layout.tsx
  - apps/app/src/features/documents/pack-folders.tsx
  - apps/app/src/features/documents/pack-folder.tsx
  - apps/app/src/features/documents/bulk-pack.ts
  - apps/app/src/features/documents/pack-bulk-steps.tsx
  - apps/app/src/features/documents/bulk-confirm-dialog.tsx
  - apps/app/src/features/documents/bulk-result-notice.tsx
  - apps/app/src/features/documents/use-client-document-job.ts
---

Pagina **Documentație SU** ține documentele de situații de urgență ale clientului: deciziile, instrucțiunile proprii, tematica, testele, lista mijloacelor de apărare, registrele și documentele pentru inspectorat. Se folosește ca **Documentație SSM**: aceleași dosare, aceleași stări ale documentelor, aceeași generare și descărcare, descrise în [Documentația SSM](/clienti/documente-ssm/). Aici sunt doar diferențele.

## Planuri de evacuare

În **Clienții tăi**, deschide **Planuri de evacuare**. Caută după numele clientului sau al planului. Din pagina **Documentație SU** a unui client, **Vezi planurile** deschide lista filtrată pentru el.

În **Filtre**, alege mai întâi unul sau mai mulți clienți. Apoi poți căuta și după punctul de lucru sau localitate. Vezi doar punctele de lucru cu planuri ale clienților aleși. Dacă există unul singur, lista e deja restrânsă la el și nu mai apare filtrul **Punct de lucru**. Poți filtra oricând după formatul A3 sau A4.

Dacă un punct de lucru nu are încă un plan și are peste 30 de lucrători sau clientul are activitate de cazare, pe pagina **Documentație SU** vezi o recomandare. Verifică numărul de persoane care pot fi prezente în același timp, inclusiv clienții și vizitatorii. Ordinul MAI nr. 163/2007, art. 29 alin. (1), prevede un plan pe nivel pentru mai mult de 30 de persoane, un plan pe încăpere de la 50 de persoane și un plan pentru fiecare cameră de cazare, indiferent de capacitate.

1. Apasă **Adaugă plan** și alege clientul. Dacă ai pornit din documentația lui, clientul e deja ales.
2. Alege punctul de lucru și scrie nivelul sau încăperea, de exemplu „Etaj 2” sau „Camera 104”. Poți desena planuri pentru spațiile fixe în care se desfășoară activitate.
3. Pornește de la un plan gol, de la un model sau de la un plan al aceluiași punct de lucru. Cu **După un plan** poți refolosi schița pentru alt nivel sau altă cameră. Originalul rămâne la fel.
4. Apasă **Deschide editorul**. Verifică datele preluate de la client și completează numele persoanei care a întocmit planul. În **Elemente** găsești și mijloacele de apărare înregistrate la punctul de lucru. Așază-le pe cele de pe nivelul pe care îl desenezi.

Pentru aceeași schiță poți tipări mai multe afișe. Pune câte un punct **Vă aflați aici** în fiecare loc de afișare. Selectează punctul și alege direcția în care privește persoana care citește afișul cu fața la perete. În **Previzualizare tipar** poți trece de la un punct la altul ca să verifici orientarea.

Planul se salvează automat. **Descarcă PDF** îți dă câte o pagină pentru fiecare punct de afișare. Arhiva PDF a documentației SU cuprinde și planurile salvate, chiar dacă încă nu ai emis alte documente. Arhiva Word rămâne doar pentru documentele Word. Poți genera documentația SU și fără să desenezi un plan în aplicație.

Dacă ai început schița în editorul gratuit, deschide-l în același browser după ce te-ai autentificat. Apasă **Salvează la un client** și alege clientul și punctul de lucru. Fotografia folosită ca fundal rămâne în sesiunea de desenare.

## Secțiunile și numerele

Când generezi primele decizii, alegi **Numărul primei decizii SU** între 1 și 9991. Fiecare decizie primește numărul care îi revine după locul din dosar. Dacă generezi ulterior deciziile 1.8 și 1.9, vezi numărul de pornire și aplicația păstrează numerotarea. Dacă generezi doar raportul pentru alt semestru, câmpul nu apare.

Din lista datelor lipsă poți completa numele sau funcția reprezentantului legal. Dacă regula clientului interzice fumatul peste tot, alege **Interzis în toată unitatea**. Dacă firma nu folosește substanțe periculoase, poți declara acest lucru direct în listă. Când există substanțe cu date lipsă, deschide rândul și completează datele fiecăreia.

Fiecare secțiune este un dosar, iar fiecare document are numărul lui din dosarul tipărit, scris înaintea titlului. Coperta unei secțiuni are numărul **X.0**.

| Secțiune                                                   | Documente                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Decizii interne                                         | 1.0 coperta, 1.1–1.9 deciziile                                                                                                                                                                                                                                                                   |
| 2. Instrucțiuni proprii în domeniul situațiilor de urgență | 2.0 coperta, 2.1 instrucțiunile proprii, cu anexele                                                                                                                                                                                                                                              |
| 3. Tematica și graficul de instruire                       | 3.0 coperta, 3.1 tematica, 3.2 graficul anual de instruire                                                                                                                                                                                                                                       |
| 4. Teste de verificare a cunoștințelor                     | 4.0 coperta, 4.1 testul la angajare, 4.2 testul anual                                                                                                                                                                                                                                            |
| 5. Mijloace de apărare și organizarea la locul de muncă    | 5.1 lista mijloacelor, 5.2 organizarea la locul de muncă, 5.3 lista substanțelor periculoase, 5.4 graficele de întreținere și verificare                                                                                                                                                         |
| 6. Registre și formulare SU                                | 6.0 coperta, 6.1 evidența exercițiilor, controalelor și permiselor, 6.2 permisul de lucru cu foc, 6.3 registrul instalațiilor, 6.4 registrul stingătoarelor, 6.5 graficul și raportul exercițiilor, 6.6 raportul de control propriu, 6.7 procesul-verbal de instructaj al personalului din afară |
| 7. Documente pentru inspectorat                            | 7.1 fișa obiectivului, 7.2 raportul de evaluare                                                                                                                                                                                                                                                  |

Secțiunile 5 și 7 nu au copertă, așa că încep de la 5.1 și 7.1.

În deciziile 1.5 și 1.6, cele două rânduri de completat din procesul-verbal de luare la cunoștință rămân lângă ultimul nume din listă, dacă există unul. La fiecare loc de muncă, semnăturile și datele din anexa deciziei 1.6 rămân pe aceeași pagină cu finalul instrucțiunilor. Rubrica **Întocmit** păstrează locul pentru semnătură. Dacă locul de muncă nu are un conducător desemnat, linia pentru numele lui rămâne liberă, de completat de mână.

Lista mijloacelor de apărare (5.1) și graficele de întreținere și verificare (5.4) repetă denumirea locului de muncă atunci când un tabel continuă pe altă pagină. Ultimele două rânduri din grafic rămân cu data și semnăturile când încap împreună. Lista accesoriilor pentru hidranții exteriori privește întreaga unitate. Lista substanțelor periculoase (5.3) repetă denumirea substanței când rubricile ei continuă pe altă pagină.

La testele SU (4.1 și 4.2), exemplarul examinatorului are mențiunea **Specimen cu răspunsurile corecte** în antetul fiecărei pagini.

## Documentele cerute de la 10 lucrători

Ordinul MAI nr. 163/2007, art. 20, dă unui operator cu mai puțin de 10 salariați o listă mai scurtă de acte și evidențe. Trei documente ale setului sunt cerute doar de art. 17 și art. 18, așa că un client cu mai puțin de 10 lucrători în listă nu le primește:

- 1.8 decizia privind perioadele caniculare și sezonul rece;
- 1.9 decizia privind controlul propriu;
- 7.1 fișa obiectivului.

**6.3, registrul de control pentru instalațiile de apărare împotriva incendiilor**, urmează instalațiile clientului (Ordinul MAI nr. 163/2007, art. 142). Clientul îl primește de la 10 lucrători și, sub 10, când are pe pagina **Mijloace de apărare** cel puțin o instalație de detectare, semnalizare și avertizare la incendiu, hidranți interiori sau exteriori, sprinklere, o instalație de evacuare a fumului sau una de detectare a gazelor. Iluminatul de siguranță, instalația de paratrăsnet și celelalte instalații nu îl aduc singure. Se iau în seamă doar instalațiile punctelor de lucru care apar în documentație.

Registrul are câte o fișă pentru fiecare dintre aceste instalații. Pagina de evenimente arată numărul fișei, instalația și locul ei. Iluminatul de siguranță, paratrăsnetul și celelalte instalații nu primesc fișă. Un client care primește registrul fără nicio astfel de instalație are în el mențiunea că nu are niciuna și o fișă goală, de completat când pune una în funcțiune.

**5.4, graficele de întreținere și verificare**, le primește orice client, oricâți lucrători are: cadrul tehnic întocmește graficele de verificare a mijloacelor de apărare la fiecare client (Legea nr. 307/2006, art. 27 alin. (1) lit. e)). Verificările pe care le adaugi la **Alte verificări periodice**, pe pagina **Mijloace de apărare**, apar în grafice. Pentru fiecare stingător la care ai completat **Anul fabricației**, graficul arată anul în care iese din uz: la 20 de ani de la fabricare, dacă producătorul nu dă un termen mai scurt (Ordinul MAI nr. 135/2023, art. 19).

**3.2, graficul anual de instruire**, îl primește orice client. Instructajul periodic se face pe baza tematicii anuale și a graficului de instruire, iar graficul arată periodicitatea și zilele în care se face, pe locuri de muncă și categorii de salariați (Ordinul MAI nr. 712/2005, art. 22 și art. 25). Graficul are câte un rând pentru fiecare categorie de salariați, cu posturile ei, periodicitatea, zilele din fiecare lună de instruire și cine face instruirea. Lunile și zilele sunt cele din decizia privind instruirea (1.2), iar locurile de muncă sunt scrise o dată, deasupra tabelului. Anul îl treci de mână.

Tot pentru orice client sunt cele trei formulare de la sfârșitul dosarului 6:

- **6.5, graficul și raportul exercițiilor de intervenție și evacuare**: exercițiile se fac planificat, pe bază de grafic, și fiecare se încheie cu un raport (Ordinul MAI nr. 163/2007, art. 145 lit. a) și art. 147). Graficul prevede câte un exercițiu pe semestru la fiecare loc de muncă, sediul social primul; data, conducătorul exercițiului și data efectuării le completezi de mână. Pe o pagină separată, după grafic, este raportul unui exercițiu, cu cele șapte puncte cerute de art. 147.
- **6.6, raportul de control propriu**: controlul se încheie cu un document scris, cu construcțiile și instalațiile cuprinse în control, constatările și măsurile propuse (Ordinul MAI nr. 163/2007, art. 149 alin. (2)). Locurile de muncă apar deja în raport, cu adresa și instalațiile lor; constatările și măsurile le completezi la control.
- **6.7, procesul-verbal de instructaj pentru personalul din afara operatorului economic**: pentru oamenii altor firme care lucrează la client și pentru grupurile de cel puțin 5 vizitatori (Ordinul MAI nr. 712/2005, art. 40–44). Este un formular de completat de mână, cu categoriile de persoane și problematica de bifat și cu tabelul în care semnează cei instruiți. Tabelul repetă denumirea procesului-verbal și unitatea pe paginile următoare. Locurile de muncă ale clientului și cei care pot face instructajul (cadrul tehnic și conducătorii locurilor de muncă, art. 42) sunt deja trecuți: îl marchezi cu X pe cel potrivit sau scrii altul pe rândul liber de sub ei.

Un document care nu i se aplică clientului nu apare în dosare și nici în numărători. Unul care a fost generat rămâne în documentație, chiar dacă numărul de lucrători scade sub 10 sau instalațiile sunt șterse. Fereastra de generare spune ce înseamnă numărul de lucrători și instalațiile clientului.

## Raportul de evaluare pe semestre

Cadrul tehnic prezintă conducerii „semestrial sau ori de câte ori situația impune, raportul de evaluare a capacității de apărare împotriva incendiilor” (Legea nr. 307/2006, art. 27 alin. (1) lit. j), în forma modificată prin OUG nr. 17/2026). De aceea raportul 7.2 îl primește orice client, oricâți lucrători are, câte unul pe semestru: semestrul I (ianuarie – iunie) și semestrul II (iulie – decembrie).

La generare alegi semestrul de referință și anul; e propus semestrul în curs. Alt semestru face un document nou, alături de cele de dinainte, nu o revizie a lor. În dosarul 7 apare raportul celui mai nou semestru, iar sub el **Semestrele anterioare** deschide rapoartele de dinainte, fiecare cu meniul lui. Când toate celelalte documente există, butonul de generare devine **Generează pentru alt semestru**. Raportul pe un semestru se întocmește după ce semestrul s-a încheiat, așa că documentația are raportul cât timp există unul pe semestrul încheiat cel mai recent sau pe unul mai nou: din 1 iulie, pe semestrul I al anului sau mai nou; din 1 ianuarie, pe semestrul II al anului trecut sau mai nou. Altfel raportul apare în dosarul 7 ca negenerat, cu rapoartele de dinainte sub el, iar în lista clienților documentația SU trece din nou **În lucru** până îl generezi și îl emiți.

Raportul cuprinde semestrul lui: deciziile emise, instruirile ținute și testele promovate în acel semestru. Deciziile sunt cele în vigoare la sfârșitul perioadei, cu data reviziei emise până atunci; o decizie întocmită după perioadă apare separat, sub „Decizii întocmite după perioada analizată”, iar dacă e decizia privind instruirea sau cea privind controlul propriu, raportul spune că planul ei vine după perioadă în loc să-l prezinte. Instruirile și controalele planificate apar doar cu lunile din perioada analizată. Persoanele cu atribuții, numărul angajaților, mijloacele tehnice și starea documentelor sunt cele de la data raportului, și raportul o spune. La un client cu cel puțin 10 lucrători, raportul pe semestrul II ține loc și de raportul anual de evaluare cerut de Ordinul MAI nr. 163/2007, art. 18 lit. c), așa că el cuprinde întregul an, propune măsurile pentru anul următor, iar titlul și antetul lui adaugă „(raport anual)” după semestru; raportul pe semestrul I cuprinde doar semestrul lui. Temeiul tipărit este Legea nr. 307/2006, art. 27 alin. (1) lit. j), și Ordinul MAI nr. 163/2007, art. 151 și art. 152, care spun cum se analizează activitatea și ce cuprinde raportul de analiză; la raportul care ține loc de raport anual se adaugă art. 18 lit. c).

În tabelul documentelor setului, starea fiecăruia se scrie „emis”, „în curs de întocmire” (doar ciornă), „în curs de actualizare” (o ciornă după o revizie emisă) sau „neîntocmit”. Fraza de sub tabel le numără la fel, de exemplu „Din cele 23 de documente cerute operatorului, 2 sunt emise, 1 este în curs de întocmire și 20 nu sunt întocmite încă.” Dacă tabelul se întinde pe mai multe pagini, fraza rămâne cu ultimele rânduri.

Rapoartele anuale făcute înainte de această schimbare au devenit rapoartele pe semestrul II al anului lor, cu reviziile și fișierele lor, fiindcă acela este raportul care ține loc de raport anual.

## Actualizare și emitere în bloc

Sub bara de progres și în dreapta titlului fiecărei secțiuni deschise apar aceleași acțiuni în bloc ca la documentația SSM: **Actualizează documentele** reface în fundal documentele cu date modificate, șablon actualizat sau instrucțiuni actualizate (lăsând neatinse ciornele editate de mână și actualizând odată cu instrucțiunile proprii și ciorna needitată a tematicii), iar **Emite ciornele** emite în fundal ciornele la zi. Ciornele care mai conțin text „DE COMPLETAT” (de exemplu fișa obiectivului 7.1 sau raportul de evaluare 7.2) sunt sărite automat la emiterea în bloc și apar în rezultat cu legătură directă spre editor, ca să le completezi înainte de emitere. Raportul 7.2 rămâne pentru la final cât timp mai există alte ciorne SU de emis.
