---
title: Actul adițional privind semnarea electronică
description: Temeiul legal al actului adițional, stările lui, semnarea în portal sau pe hârtie, clauza în contract, revenirea la semnarea de mână și anexa 15.
topics:
  - id: angajati.act-aditional
    heading: Actul adițional privind semnarea electronică
  - id: angajati.act-aditional-stari
    heading: Stările actului adițional
  - id: angajati.act-aditional-cerinte
    heading: Ce trebuie completat înainte
  - id: angajati.act-aditional-hartie
    heading: Semnat pe hârtie
  - id: angajati.act-aditional-clauza
    heading: Clauza în contract
  - id: angajati.act-aditional-revenire
    heading: Revenirea la semnarea de mână
  - id: angajati.anexa-15
    heading: Anexa 15 la regulamentul intern
sources:
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - docs/architecture/adr-050-work-accidents.md
  - packages/document-engine/tools/import/signing.ro.json
  - apps/api/src/modules/signing/agreement-state.ts
  - apps/app/src/features/employees/employee-layout.tsx
  - apps/app/src/features/signatures/signing-agreement-card.tsx
  - apps/app/src/features/signatures/agreement-scan-field.tsx
  - apps/app/src/features/signatures/agreement-warning.tsx
  - apps/app/src/features/signatures/signature-format.ts
---

Pe tabul **Portal** al lucrătorului, secțiunea **Actul adițional privind semnarea electronică** ține evidența acordului de semnare electronică. Prin acest act, lucrătorul acceptă să semneze electronic fișele de instruire și declarațiile date în cercetarea unui eveniment.

## Actul adițional privind semnarea electronică

Procedura semnării electronice a fișei de instruire trebuie cuprinsă în contractul individual de muncă (HG 1425/2006, art. 81 alin. (3²)). Contractul se modifică doar prin acordul părților (Codul muncii, art. 41 alin. (1)), iar angajatorul nu îl poate obliga pe lucrător să semneze actul adițional cu semnătură electronică avansată sau calificată (Codul muncii, art. 16 alin. (1⁶)).

În portal, lucrătorul semnează actul adițional de la prima autentificare, înaintea instruirilor. Apoi administratorul clientului îl contrasemnează în portal pentru angajator, pentru că la modificarea contractului părțile trebuie să folosească același tip de semnătură (Codul muncii, art. 16 alin. (1⁷)).

### Fără act semnat și declarațiile de accident

Fără actul adițional semnat, lucrătorul poate semna în continuare instruirile. Lipsa apare ca avertisment, **Act adițional nesemnat** sau **Act adițional așteaptă angajatorul**, pe pagina lucrătorului, pe tabul **Portal** și în listele de semnături. Avertismentul din capul paginii nu apare la un lucrător fără acces și fără invitație în portal. Nu apare nici după revenirea la semnarea de mână, la un fost lucrător sau la un client arhivat.

Pentru declarațiile din cercetarea unui eveniment, lucrătorul poate semna electronic numai după ce intră în vigoare versiunea 2, care le acoperă. Dacă un act vechi acoperă doar instruirile, portalul îi oferă versiunea nouă doar când are o declarație cerută. După ce lucrătorul o semnează, apare rândul **Versiunea nouă**. Până când o contrasemnează administratorul clientului, actul vechi rămâne în vigoare. Dacă lucrătorul și-a retras acordul, ia-i declarația pe hârtie.

## Stările actului adițional

- **Nesemnat**: actul nu a fost descărcat și nici semnat încă.
- **Descărcat**: l-ai descărcat pentru semnare pe hârtie.
- **Semnat de lucrător**: lucrătorul a semnat în portal și urmează administratorul clientului.
- **Semnat electronic**: ambele părți au semnat în portal.
- **Semnat pe hârtie**: ai înregistrat actul semnat de mână de ambele părți.
- **Clauză în contract**: contractul de muncă cuprinde deja clauza.
- **Semnează de mână**: lucrătorul a cerut în scris să revină la semnarea pe hârtie.

La un fost lucrător actul nu se mai semnează și nu se mai înregistrează, dar **Descarcă actul semnat** și **Vezi clauza…** rămân disponibile. Actele înlocuite de o versiune nouă rămân la **Versiuni anterioare**, cu exemplarul semnat sau scanul lor.

## Ce trebuie completat înainte

Poți descărca actul, iar lucrătorul îl poate semna în portal, numai după ce completezi:

- emailul sau telefonul lucrătorului, unde primește codurile de semnare;
- numele și funcția reprezentantului legal, în datele clientului.

Numărul contractului de muncă este opțional. Când este completat, se tipărește lângă data angajării.

## Semnat pe hârtie

1. Apasă **Descarcă actul pentru semnare pe hârtie** și dă-l spre semnare lucrătorului și angajatorului.
2. Apasă **Înregistrează actul semnat pe hârtie…**.
3. Alege **Data semnării**, care nu poate fi în viitor. Poate fi înaintea datei angajării, dacă actul s-a semnat odată cu contractul.
4. Păstrează bifată opțiunea **Actul acoperă și declarațiile date în cercetarea unui eveniment (versiunea 2)**, cu excepția unui act vechi care acoperă doar instruirile.
5. Opțional, atașează scanul PDF sau imagine, care se salvează în tabul **Documente** al lucrătorului. Nu poți alege fișierul altui lucrător sau o pagină dintr-un import.

## Clauza în contract

Pentru un lucrător nou, clauza poate intra direct în contractul individual de muncă, în locul actului adițional. Apasă **Folosește clauza în contractul de muncă…**, apoi **Copiază clauza** ca să o pui în contract. După semnarea contractului, confirmă în aceeași fereastră cu **Clauza e în contract**. Textul rămâne accesibil cu **Vezi clauza…**.

## Revenirea la semnarea de mână

Când lucrătorul cere în scris să semneze din nou pe hârtie, apasă **Înregistrează revenirea la semnarea de mână…**. Scrie **Data cererii**, care nu poate fi în viitor și nici înaintea zilei în care actul a fost semnat sau, dacă era nesemnat, descărcat. Opțional, atașează scanul cererii scrise, care se salvează în **Documente**.

Revenirea produce efecte din momentul în care o înregistrezi, nu din data cererii. Cererile de semnare electronică în așteptare se anulează, iar instruirile următoare se semnează pe hârtie. Actul și semnăturile de până atunci rămân la dosar. Revenirea se înregistrează o singură dată.

## Anexa 15 la regulamentul intern

Angajatorul stabilește în regulamentul intern cum se semnează fișele de instruire (HG 1425/2006, art. 81 alin. (3¹)). Pentru semnarea electronică, [Documentația SSM](/clienti/documente-ssm/#documentele-care-nu-se-aplică) are documentul **15**, la orice client cu participanți activi în portal sau cu o invitație neexpirată.

Anexa acoperă și declarațiile din cercetarea unui eveniment, pe care le semnează cel care dă declarația. Rubrica **Dată în fața mea/noastră** și copia certificată le semnează un membru al comisiei ori, fără comisie la un accident ușor, cine a luat declarația.

Până când emiți documentul **15**, secțiunea actului adițional afișează un avertisment. Emite anexa odată cu actele adiționale.
