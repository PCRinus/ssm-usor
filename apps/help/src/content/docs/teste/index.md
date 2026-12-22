---
title: Teste
description: Cele trei teste de verificare a cunoștințelor, cum se extrag întrebările în portal și în testul tipărit, întrebările predefinite și proprii, minimul de zece întrebări și temeiul legal.
topics:
  - id: teste.cele-trei-teste
    heading: Cele trei teste
  - id: teste.extragere
    heading: Cum se alcătuiește un test
  - id: teste.predefinite-si-proprii
    heading: Întrebări predefinite și proprii
  - id: teste.minimum
    heading: Minimum zece întrebări active
  - id: teste.temei
    heading: Temeiul unei întrebări
sources:
  - docs/architecture/adr-024-knowledge-tests.md
  - packages/contracts/src/tests.ts
  - packages/contracts/src/legal-citations.ts
  - apps/app/src/features/knowledge-tests/test-bank-layout.tsx
  - apps/app/src/features/knowledge-tests/test-bank-sections.ts
  - apps/app/src/features/knowledge-tests/test-bank.tsx
  - apps/app/src/features/knowledge-tests/question-item.tsx
  - apps/app/src/features/knowledge-tests/question-citation.tsx
  - apps/app/src/features/knowledge-tests/question-dialog.tsx
  - apps/app/src/features/knowledge-tests/question-preview-dialog.tsx
  - apps/app/src/features/knowledge-tests/test-format.ts
---

**Teste** ține banca de întrebări pentru cele trei teste de verificare a cunoștințelor susținute de lucrători. Întrebările sunt ale organizației tale și se aplică la toți clienții.

## Cele trei teste

Testele nu se trimit manual: îl așteaptă pe lucrător în portal de îndată ce este îndeplinită condiția legală.

- **SSM la angajare**: încheie instruirea introductiv-generală, care se finalizează cu verificarea însușirii cunoștințelor pe bază de teste (HG 1425/2006, art. 89 alin. (1)).
- **SU la angajare**: dispozițiile generale cer câte o verificare pe bază de teste la sfârșitul instructajului introductiv-general și înainte de admiterea definitivă la lucru, după instructajul la locul de muncă (OMAI 712/2005, art. 14 și 20). Aplicația le acoperă deocamdată printr-un singur test, după instruirea la locul de muncă.
- **SU anual**: verificare anuală de fond pe bază de teste tip chestionar asupra problematicii instructajului periodic, cu rezultatele consemnate în fișa individuală de instructaj (OMAI 712/2005, art. 30). Îl așteaptă pe lucrător la 12 luni de la ultimul test SU promovat. Se numește **anual**, nu periodic, pentru că periodic este instructajul, iar verificarea este anuală.

Legea nu cere un test la instruirea periodică SSM. Periodicitatea verificării se stabilește prin programul de instruire-testare (HG 1425/2006, art. 96 alin. (2)), iar verificarea o fac șeful ierarhic al instructorului și, prin sondaj, angajatorul, lucrătorul desemnat sau serviciul de prevenire și protecție, prin semnătura din rubrica **Verificator** (HG 1425/2006, art. 96 alin. (4)).

Când așteaptă un test un lucrător și cum înregistrezi rezultatele de pe hârtie vezi în [Testarea](/clienti/angajati/instruire-si-teste/#testarea).

## Cum se alcătuiește un test

În portal, lucrătorul primește 10 întrebări extrase la întâmplare dintre întrebările active ale testului, cu variantele amestecate. Promovează cu 70 %, adică 7 din 10 întrebări răspunse complet corect: o întrebare se numără doar dacă a bifat exact variantele corecte. Lucrătorul poate relua testul imediat, de câte ori este nevoie, iar la fiecare încercare întrebările se extrag din nou.

Cu cât testul are mai multe întrebări active, cu atât reluările seamănă mai puțin între ele. Numărul de întrebări și pragul de promovare sunt aceleași pentru toate organizațiile și nu se schimbă.

Testul tipărit din documentația clientului (5.1 în SSM, 4.1 și 4.2 în SU) cuprinde toate întrebările active ale testului, nu doar 10.

## Întrebări predefinite și proprii

Fiecare test pornește cu **întrebări predefinite**, comune tuturor organizațiilor, cu explicație și temei. Nu le poți modifica sau șterge. Dacă una nu ți se potrivește, apasă **Ascunde din test** ca să nu mai intre nici în portal, nici în testul tipărit. **Repune în test** o readuce.

Cu **Adaugă o întrebare** scrii **întrebări proprii**: textul, între două și patru variante de răspuns, din care cel puțin una corectă, și opțional explicația și temeiul. Pe acestea le poți modifica sau șterge oricând.

Explicația apare pe cardul de studiu dinaintea testului și după un răspuns greșit. Fără explicație, lucrătorul vede doar că a greșit. Aplicația nu verifică dacă o întrebare proprie sau răspunsurile ei respectă legea: conținutul este răspunderea ta.

## Minimum zece întrebări active

Fiecare test păstrează cel puțin 10 întrebări active, ca să poată extrage o susținere în portal. Decizia privind instruirea în domeniul situațiilor de urgență (1.2) din setul SU prevede tot un test grilă de minimum 10 întrebări.

Când testul ajunge la 10 întrebări active, nu mai poți ascunde o întrebare predefinită și nici șterge una proprie. Adaugă întâi o întrebare proprie, apoi o poți scoate pe cealaltă.

## Temeiul unei întrebări

Scrie temeiul în forma obișnuită, de exemplu „Legea 319/2006, art. 23 alin. (1) lit. e)”. Aplicația recunoaște singură actele urmărite în [Legislație](/legislatie/) și le transformă în linkuri spre articolul sau anexa citată pe Portalul Legislativ, în forma consolidată actuală. Dacă locul articolului nu este cunoscut, linkul deschide pagina actului.

Trimiterile la acte neurmărite sau la instrucțiunile proprii (IPSSM 3.1, IPSU 2.1) rămân text simplu.
