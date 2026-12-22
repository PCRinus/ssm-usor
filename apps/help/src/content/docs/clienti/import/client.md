---
title: Importul unui client din documente
description: Ce fișiere încarci pentru un client, ce decizii cere propunerea, ce scrie confirmarea și ce rămâne de completat manual.
sidebar:
  order: 2
topics:
  - id: import.client
    heading: Ce încarci și cât intră
sources:
  - docs/architecture/adr-030-import-from-documents.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - docs/architecture/adr-041-su-import-questions-and-suggestions.md
  - packages/contracts/src/imports.ts
  - packages/contracts/src/client-import-rules.ts
  - packages/contracts/src/import-workplace.ts
  - packages/import/src/means-count.ts
  - packages/import/src/inference.ts
  - apps/api/src/modules/imports/client-steps.ts
  - apps/api/src/modules/imports/handlers.ts
  - apps/api/src/modules/imports/payload.ts
  - apps/api/src/modules/imports/review-handlers.ts
  - apps/api/src/modules/imports/source-handler.ts
  - apps/api/src/modules/imports/upload-handlers.ts
  - apps/app/src/features/imports/import-upload-page.tsx
  - apps/app/src/features/imports/upload-page.tsx
  - apps/app/src/features/imports/upload-parts.tsx
  - apps/app/src/features/imports/upload-selection.ts
  - apps/app/src/features/imports/import-processing-page.tsx
  - apps/app/src/features/imports/review-hub.tsx
  - apps/app/src/features/imports/review-section-page.tsx
  - apps/app/src/features/imports/review-fields.tsx
  - apps/app/src/features/imports/review-items.tsx
  - apps/app/src/features/imports/review-suggestions.tsx
  - apps/app/src/features/imports/training-import-card.tsx
  - apps/app/src/features/imports/confirm-import-dialog.tsx
  - supabase/migrations/20261111140000_import_substances.sql
  - supabase/migrations/20261111160000_import_office_activity.sql
---

Importul unui client citește dosarul SSM și SU al unei singure firme și îți face o propunere. Alegerile tale se salvează doar în propunere, iar datele se scriu la client abia când confirmi.

## Ce încarci și cât intră

Pornește din **Clienți**, cu **Adaugă cu AI**, de pe pagina unui client, cu **Importă cu AI**, ori din **Importuri AI**, cu **Import nou**.

- Formate acceptate: **PDF**, **DOC**, **DOCX**, **JPG**, **PNG** și **HEIC**, ca fișiere, folder sau arhivă **ZIP**. Dezarhivează întâi arhivele 7z ori RAR și încarcă folderul.
- Limite pe import: cel mult **150 de fișiere**, **100 MB** în total, **20 MB** un fișier și **150 de pagini scanate**. Pentru un dosar mai mare, împarte documentele în mai multe importuri ale aceleiași firme.
- Un fișier ales de două ori, chiar sub alt nume, se încarcă și se numără o singură dată.

Dacă apar documente ale altei firme, folosește **Importă separat**. În **Fișierele importului**, poți adăuga fișiere lăsate deoparte cu **Include în citirea clientului**. Pentru costul în credite și blocarea peste treapta de lucrători, vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai) și [Cât folosești](/organizatie/credite-si-sms/#cât-folosești).

## Verificarea și ce scrie confirmarea

Propunerea împarte datele pe 7 secțiuni. Lângă fiecare valoare, **Vezi în document** deschide pasajul din fișierul sursă. Compară propunerea cu originalele, mai ales pentru paginile scanate.

Datele lipsă obligatorii și alegerile nerezolvate blochează confirmarea. Avertismentele **De verificat** nu o blochează.

La un client existent, valorile din aplicație rămân neschimbate dacă nu alegi **În documente**. La punctele de lucru, verifică **Destinație la client** sau alege **Adaugă un punct de lucru nou**. Un client poate avea un singur sediu social. Un punct de lucru oprit nu cere alegeri și nu preia mijloacele lui.

Confirmarea scrie datele firmei, punctele de lucru, posturile, responsabilii, programul de instruire, datele SU și echipamentul de protecție. Documentele încărcate ajung în **Alte documente**, în „Dosar importat pe …” (vezi [Dosarele importate](/clienti/fisiere/#dosarele-importate)). Fotografiile fișelor de instruire găsite în dosar rămân pregătite pentru [importul lucrătorilor](/clienti/import/angajati/#fișele-găsite-în-documentație).

## Ce hotărăști tu în propunere

### Denumirea la ANAF, variantele și elementele oprite

Când textul din documente este scris cu majuscule sau fără diacritice, aplicația propune **Scrierea corectată** și păstrează **Ca în document** ca opțiune. Numele, codurile și adresele rămân ca în documente.

Dacă ANAF are altă denumire pentru CUI-ul găsit, este aleasă denumirea de la ANAF. Dacă alegi **În documente** pentru denumirea altei firme, **Identitatea clientului** rămâne **De verificat**. Verifică întâi CUI-ul.

Când documentele dau valori diferite pentru același câmp, nume sau telefon, alege o variantă sau scrie alta la **Altă valoare**.

Unele elemente sunt propuse oprite: **Posturi menționate doar în instrucțiuni**, reprezentantul legal ca lucrător, posturile doar de conducere, pasajele copiate de la altă firmă și echipamentul posturilor oprite. Pornește-le doar dacă există la client.

### Mijloacele de stingere și instalațiile

Același stingător apare des în mai multe documente, așa că aplicația nu adună numerele. Când documentele dau numere diferite pentru același tip de mijloc, alege numărul actual în **Câte mijloace de stingere sunt**. Confirmarea rămâne blocată până alegi.

Un mijloc fără loc de muncă intră la singurul punct de lucru cu activitate. Dacă schimbi sediul la **Cu activitate**, mută-l manual dacă aparține sediului. La mai multe puncte de lucru, alegi numărul și apoi locul fiecărui mijloc. Un mijloc fără cantitate se preia ca o bucată.

Dacă la același punct de lucru ajung mijloace de același fel din documente diferite, oprește dublurile. Când același total apare la două puncte de lucru fără loc clar, alege **Confirmă punctul de lucru** sau oprește rândul în plus.

### Punctul de adunare, fumatul și substanțele periculoase

Punctul de adunare și locul pentru fumat nu se preiau automat, pentru că dosarele le copiază des de la alți clienți. Păstrează valoarea citită, scrie **Altă valoare** sau alege **Lasă necompletat**. Confirmarea cere o alegere. Locul pentru fumat se cere doar când fumatul este permis în locuri amenajate.

La **Substanțe periculoase**, aplicația propune doar substanțe numite ca folosite sau păstrate, nu deșeuri ori combustibili de instalații. Dacă documentele nu spun nimic, răspunsul rămâne **Nedecis**. Poți confirma importul, dar documentele SU nu se generează până răspunzi pe pagina clientului.

Dacă documentele se contrazic despre existența substanțelor, confirmarea cere alegerea ta. Substanțele preluate intră doar cu denumirea, marcate **Incompletă**, fără a dubla substanțe deja existente. Completează clasificarea și cantitatea în [Mijloace de apărare](/clienti/mijloace-de-aparare/#substanțele-periculoase).

### Sugestiile din activitate și sediul fără activitate

Pentru punctele de lucru fără date SU în documente, **Sugestii din activitate** propune textele lipsă din activitatea firmei. Aplicația nu propune suprafețe, numere, date, nume, adrese sau norma unui șantier mobil. Poți modifica ori goli orice valoare, apoi alegi **Păstrează valorile de mai sus** sau **Lasă-le necompletate**. Confirmarea cere alegerea.

Dacă documentele numesc alt punct de lucru și nu pun nimic la sediul social, aplicația propune sediu fără activitate. Sugestia nu apare la un client cu un singur punct de lucru și nici la un sediu existent. Păstrează sugestia sau alege **Cu activitate**.

Păstrată, sugestia preia sediul fără date SU, punct de adunare ori mijloace de stingere. Mijloacele trecute la sediu nu se preiau. Pentru efectele în documente, vezi [La sediul social se desfășoară activitate](/clienti/detalii/puncte-de-lucru/#la-sediul-social-se-desfășoară-activitate).

### Programul de instruire

Secțiunea **Instruire** arată doar categoriile de personal cu cel puțin un post inclus. Când documentele nu dau intervalul, aplicația propune valorile din [Instruire SSM](/clienti/instruire/#instruire-ssm) și [Instruire SU](/clienti/instruire/#instruire-su): 6 și 12 luni la SSM, respectiv 3 și 6 luni la SU. Pentru un program SU nou propune și durata de 2 ore și calendarul SSM.

Confirmarea cere să aprobi fiecare interval propus sau să alegi **Alt interval**. O durată care nu este în listă apare ca **Nu e în listă** și trebuie aleasă din opțiunile acceptate. Un interval SSM propriu unui post rămâne la acel post. La un client existent, diferența față de programul din aplicație nu blochează confirmarea.

## Ce nu face importul și ce urmează

Dacă pachetul are instrucțiuni proprii sau evaluări de risc, le confirmi separat, în cel mult **14 zile** de la crearea sau completarea clientului (vezi [Instrucțiuni proprii și evaluări de risc](/clienti/import/instructiuni-si-evaluari/)).

Importul de client nu aduce lucrătorii, nu completează clasificarea și cantitatea substanțelor periculoase, nu leagă automat **Risc acoperit** din echipament de factorii de risc și nu generează documentele. După confirmare, importă lucrătorii din [fișele lor de instruire](/clienti/import/angajati/) și completează datele rămase pe pagina clientului.
