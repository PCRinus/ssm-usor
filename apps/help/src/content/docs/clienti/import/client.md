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

## Verificarea propunerii

Propunerea împarte datele pe 7 secțiuni. Lângă fiecare valoare, **Vezi în document** deschide pasajul din fișierul sursă. Compară propunerea cu originalele, inclusiv valorile fără avertisment, mai ales la paginile scanate.

Datele lipsă obligatorii și alegerile nerezolvate blochează confirmarea. Avertismentele **De verificat** nu o blochează.

Punctele de lucru, posturile, persoanele cu atribuții, mijloacele de stingere, instalațiile, substanțele și articolele de echipament au un comutator. Cât timp este oprit, elementul nu se preia. Dacă oprești un punct de lucru, nu mai ai nimic de ales la el și nu se preiau nici mijloacele lui de stingere.

La un client existent, valorile din aplicație rămân, dacă nu alegi **În documente**. La punctele de lucru, verifică **Destinație la client** sau alege **Adaugă un punct de lucru nou**. Un client poate avea un singur sediu social.

### Ce scrie confirmarea

Confirmarea scrie datele firmei, punctele de lucru, posturile, responsabilii și programul de instruire. Scrie și datele SU, mijloacele de stingere, instalațiile, substanțele periculoase, echipamentul de protecție și lucrătorii ceruți de un rol, de exemplu reprezentantul legal.

Documentele încărcate ajung în **Alte documente**, în „Dosar importat pe …” (vezi [Dosarele importate](/clienti/fisiere/#dosarele-importate)). Fotografiile fișelor de instruire găsite în dosar rămân pregătite pentru [importul lucrătorilor](/clienti/import/angajati/#fișele-găsite-în-documentație).

## Ce hotărăști tu în propunere

### Denumirea la ANAF, variantele și elementele oprite

Când textul din documente este scris cu majuscule sau fără diacritice, aplicația propune **Scrierea corectată** și păstrează **Ca în document** ca opțiune. Numele, codurile și adresele rămân ca în documente.

Dacă ANAF are altă denumire pentru CUI-ul găsit, este aleasă denumirea de la ANAF. Poți alege **În documente**. Dacă documentele numesc altă firmă decât ANAF, verifică întâi CUI-ul. Cât timp alegi denumirea altei firme, secțiunea **Identitatea clientului** rămâne **De verificat**.

Când documentele dau valori diferite pentru același câmp, nume sau telefon, alege o variantă sau scrie alta la **Altă valoare**.

Unele elemente au comutatorul oprit din start:

- **Posturi menționate doar în instrucțiuni**;
- reprezentantul legal ca lucrător și posturile doar de conducere;
- ce apare doar în pasaje copiate de la altă firmă;
- echipamentul posturilor pe care nu le preiei.

Pornește-le doar dacă există la client.

### Mijloacele de stingere și instalațiile

Același stingător apare des în mai multe documente, așa că aplicația nu adună numerele. Când documentele dau numere diferite pentru același tip de mijloc, alege numărul actual în **Câte mijloace de stingere sunt**. Confirmarea rămâne blocată până alegi.

Un mijloc pentru care documentele nu dau locul ajunge la punctul de lucru cu activitate, dacă este unul singur. Dacă alegi apoi **Cu activitate** la sediu, mijlocul rămâne la punctul de lucru. Mută-l tu la sediu, dacă este cazul. Când sunt mai multe puncte de lucru, alegi pentru aceste mijloace numărul, apoi locul fiecăruia. Un mijloc fără cantitate se preia ca o bucată.

Dacă la un punct de lucru ajung mijloace de același fel din documente diferite, păstrează rândurile dintr-un singur document. Dacă același total apare la două puncte de lucru și locul nu este clar, alege **Confirmă punctul de lucru** când sunt mijloace diferite. Când sunt aceleași, oprește rândul în plus.

### Punctul de adunare și fumatul

Punctul de adunare și locul pentru fumat nu se preiau automat, pentru că dosarele le copiază des de la alți clienți. Păstrează valoarea citită, scrie **Altă valoare** sau alege **Lasă necompletat**. Confirmarea cere o alegere. Locul pentru fumat se cere doar când fumatul este permis în locuri amenajate.

### Substanțele periculoase

La **Substanțe periculoase**, aplicația propune doar substanțele pe care documentele le numesc ca folosite sau păstrate la client. Nu propune deșeurile și nici combustibilul unei instalații, pomenit în treacăt. Dacă documentele nu spun nimic, răspunsul rămâne **Nedecis**. Poți confirma importul, dar documentele SU nu se generează până răspunzi pe pagina clientului.

Dacă documentele se contrazic despre existența substanțelor, confirmarea cere alegerea ta. Substanțele preluate intră doar cu denumirea, marcate **Incompletă**. Cele pe care clientul le are deja nu se adaugă a doua oară. Completează clasificarea și cantitatea în [Mijloace de apărare](/clienti/mijloace-de-aparare/#substanțele-periculoase).

### Sugestiile din activitate

Când documentele nu scriu o valoare SU a unui punct de lucru, de exemplu sursele de aprindere, aplicația o poate propune din activitatea firmei, la **Sugestii din activitate**. Nu propune suprafețe, numere, date, nume, adrese, locuri sau norma unui șantier mobil. Poți modifica ori goli orice valoare, apoi alegi **Păstrează valorile de mai sus** sau **Lasă-le necompletate**. Confirmarea cere alegerea.

### Sediul social fără activitate

Dacă documentele numesc alt punct de lucru și nu pun nimic la sediul social, aplicația propune un sediu fără activitate. Sugestia nu apare dacă sediul este singurul punct de lucru sau dacă există deja în aplicație. Păstrează sugestia sau alege **Cu activitate**.

Dacă păstrezi sugestia, sediul se preia fără date SU și fără punct de adunare. Nu se preiau nici mijloacele de stingere și instalațiile pe care documentele le trec la sediu. Pentru efectele în documente, vezi [La sediul social se desfășoară activitate](/clienti/detalii/puncte-de-lucru/#la-sediul-social-se-desfășoară-activitate).

### Programul de instruire

Secțiunea **Instruire** arată doar categoriile de personal cu cel puțin un post inclus. Când documentele nu dau intervalul, aplicația îl propune:

- la [Instruire SSM](/clienti/instruire/#instruire-ssm), 6 luni pentru execuție și 12 luni pentru tehnico-administrativ;
- la [Instruire SU](/clienti/instruire/#instruire-su), intervalul SSM din documente, dacă este permis și la SU. Altfel propune 3 luni pentru execuție și 6 luni pentru tehnico-administrativ.

Pentru un program SU nou propune și durata de 2 ore, iar prima lună și zilele le ia de la SSM.

Confirmarea cere să aprobi fiecare interval de 3, 6 sau 12 luni propus de aplicație ori să alegi **Alt interval**. Intervalul preluat de la SSM nu cere aprobare, dar îl poți schimba. O durată din documente care nu este printre cele acceptate apare ca **Nu e în listă**. Alege una dintre cele din listă. Un interval SSM propriu unui post rămâne la acel post. La un client existent, diferența față de programul din aplicație nu blochează confirmarea.

## Ce nu face importul și ce urmează

Dacă pachetul are instrucțiuni proprii sau evaluări de risc, le confirmi separat, în cel mult **14 zile** de la crearea sau completarea clientului (vezi [Instrucțiuni proprii și evaluări de risc](/clienti/import/instructiuni-si-evaluari/)).

Importul de client nu citește fișele de instruire și nu generează documentele. Devin lucrători doar persoanele pe care un rol le cere lucrători, dacă le pornești. Importul nu completează clasificarea ori cantitatea substanțelor periculoase și nu leagă automat **Risc acoperit** de factorii de risc. După confirmare, importă lucrătorii din [fișele lor de instruire](/clienti/import/angajati/) și completează datele rămase pe pagina clientului.
