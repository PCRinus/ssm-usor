---
title: Planuri de evacuare
description: Când sunt obligatorii planurile de evacuare, cum creezi și verifici o schiță, punctele de afișare, descărcarea PDF și transferul din editorul gratuit.
sources:
  - docs/architecture/adr-054-evacuation-plans.md
  - apps/app/src/routes/_authenticated/planuri-de-evacuare/index.tsx
  - apps/app/src/routes/_authenticated/planuri-de-evacuare/$planId.tsx
  - apps/app/src/routes/_authenticated/clienti/$clientId/documente-su/index.tsx
  - apps/app/src/features/evacuation-plan/plans-page.tsx
  - apps/app/src/features/evacuation-plan/plan-wizard.tsx
  - apps/app/src/features/evacuation-plan/client-plan-page.tsx
  - apps/app/src/features/evacuation-plan/plan-data.ts
  - apps/app/src/features/evacuation-plan/public-evacuation-plan-page.tsx
  - apps/api/src/modules/documents/archive.ts
  - packages/evacuation-plan/src/checks.ts
  - packages/evacuation-plan/src/editor/InspectorPlanPanel.tsx
  - packages/evacuation-plan/src/editor/PrintPreview.tsx
---

Pagina **Planuri de evacuare**, din **Clienții tăi**, adună planurile de evacuare ale tuturor clienților. Din **Documentație SU** a unui client ajungi la planurile lui cu **Vezi planurile** sau, dacă nu are încă niciunul, cu **Adaugă plan**. Poți genera documentația SU și fără planuri desenate în aplicație.

## Când sunt obligatorii

Planurile de evacuare în caz de incendiu sunt obligatorii indiferent de numărul de lucrători (OMAI 163/2007, art. 29 alin. (1)):

- pe nivel, dacă se pot afla simultan mai mult de 30 de persoane;
- pe încăperi, dacă în ele se pot afla simultan cel puțin 50 de persoane;
- pentru fiecare cameră de cazare, indiferent de numărul de locuri.

Numără lucrătorii, clienții și vizitatorii împreună. Pe **Documentație SU** vezi o recomandare când un spațiu fix fără plan are peste 30 de lucrători. Dacă clientul are CAEN de cazare, adică 5510, 5520 sau 5590, o vezi pentru orice spațiu fix fără plan. Aplicația nu știe câți clienți sau vizitatori intră, așa că verifici tu pragurile.

Planurile de evacuare în caz de incendiu se afișează pe fiecare nivel, pe căile de acces și în locuri vizibile, iar în încăperi pe partea interioară a ușilor (OMAI 163/2007, art. 29 alin. (2)).

Separat, angajatorul trebuie să întocmească și să afișeze la loc vizibil planul de evacuare a lucrătorilor pentru pericol grav și iminent, fără prag de persoane (HG 1425/2006, art. 103 alin. (2)).

## Crearea unui plan

Poți crea planuri doar pentru punctele de lucru active de tip **Spațiu fix**, cu activitate. Șantierele temporare sau mobile și sediul social fără activitate nu apar în listă.

1. Apasă **Adaugă plan** și alege clientul.
2. Alege punctul de lucru și scrie nivelul sau încăperea, de exemplu „Parter” sau „Camera 104”.
3. Alege cum începi: **Plan gol**, **Dintr-un model** sau **După un plan**. Ultima opțiune copiază schița unui plan existent al aceluiași punct de lucru, fără a modifica originalul.
4. Apasă **Deschide editorul**.

Editorul preia de la client firma, adresa, punctul de adunare, **Aprobat** și reglementarea fumatului. Câmpul **Întocmit (opțional)** rămâne gol într-un plan nou: scrie numele celui care a întocmit planul. Dacă modifici ulterior datele clientului, planurile deja salvate nu se actualizează automat.

## Desenarea și verificările din editor

- **Mijloace de apărare (punct de lucru)**: în **Elemente** apar stingătoarele și instalațiile punctului de lucru, cu mențiunea pe ce alte planuri sunt deja plasate. Așază-le pe cele de pe nivelul desenat.
- **Schiță de fundal (releveu)**: poți încărca o fotografie peste care să trasezi planul. Imaginea nu apare în PDF și rămâne doar în sesiunea curentă de desenare.
- **Verificări automate**, orientative: editorul caută ieșirile de urgență, traseele verzi, punctul **Vă aflați aici**, punctul de adunare și mijloacele de apărare. Dacă planul are lift, caută și interdicția de a-l folosi. Legea cere traseele, mijloacele de apărare și interdicția liftului (OMAI 163/2007, art. 29 alin. (3) și (4)). Observațiile nu blochează salvarea sau exportul.
- **Model afiș**: alegi între **Cadru românesc, 3 coloane**, **SR ISO 23601** și **Doar schița (PVC)**, pentru panourile pretipărite cu buzunar. Legenda se completează singură după ce este pe schiță. **Doar schița (PVC)** nu are legendă.

## Puncte de afișare, salvare și PDF

Dintr-o singură schiță poți tipări mai multe afișe. Pune câte un **Punct „Vă aflați aici”** în fiecare loc de afișare și alege direcția în care privește cititorul cu fața la perete. La export, schița se rotește automat după acel perete, iar textele și simbolurile rămân drepte. Verifică orientarea fiecărui afiș în **Previzualizare tipar**.

Planul se salvează automat, împreună cu PDF-ul care conține câte o pagină pentru fiecare punct de afișare. **Descarcă PDF** descarcă toate afișele planului. Arhiva PDF a documentației SU cuprinde automat și planurile salvate, chiar dacă nu ai emis încă alte documente SU. Arhiva Word cuprinde doar documentele Word.

Planurile unui client arhivat sau ale unui punct de lucru arhivat rămân descărcabile ca PDF, dar nu se mai pot modifica sau șterge. Ștergerea unui plan se face din editor și este definitivă.

## Transferul din editorul gratuit

Editorul gratuit descarcă un singur afiș odată, cu mențiunea „Realizat cu ssmusor.ro”. Ca să salvezi schița la un client și să descarci toate afișele fără marcaj:

1. Autentifică-te în aplicație în același browser în care ai desenat.
2. Redeschide editorul gratuit și apasă **Salvează la un client**.
3. Alege clientul și punctul de lucru.

Schița originală rămâne în browser, dar fotografia de fundal nu se transferă.
