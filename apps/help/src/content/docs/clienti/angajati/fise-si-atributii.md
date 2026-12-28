---
title: Fișele de instruire și atribuțiile SSM
description: Fișa individuală de instruire SSM și SU, datele obligatorii, copia de citire și originalele semnate, și fișa de luare la cunoștință a atribuțiilor SSM.
topics:
  - id: angajati.fisa-individuala
    heading: Fișa individuală de instruire
  - id: angajati.fisa-date-lipsa
    heading: Ce lipsește pentru fișă
  - id: angajati.fisa-originale
    heading: Copia de citire și originalele
  - id: angajati.atributii-ssm
    heading: Fișa de luare la cunoștință a atribuțiilor SSM
sources:
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - docs/architecture/adr-042-paper-history-as-written.md
  - docs/architecture/adr-046-ssm-duties-for-job-descriptions.md
  - packages/contracts/src/duties-acknowledgements.ts
  - apps/api/src/modules/trainings/sheet.ts
  - apps/api/src/modules/trainings/employee-sheets.ts
  - apps/api/src/modules/duties-acknowledgements/handlers.ts
  - apps/app/src/features/training-sheets/training-sheet-readiness.tsx
  - apps/app/src/features/training-sheets/training-sheet-download.tsx
  - apps/app/src/features/missing-data/missing-rows.ts
  - apps/app/src/features/duties-acknowledgements/duties-acknowledgement-card.tsx
  - apps/app/src/features/duties-acknowledgements/duties-format.ts
---

Fiecare lucrător are două fișe individuale de instruire, de SSM și de SU. Pe tabul **Instruire SSM** se află și fișa de luare la cunoștință a atribuțiilor SSM.

## Fișa individuală de instruire

Fișa de instruire individuală SSM urmează modelul anexei 11 (HG 1425/2006, art. 81 alin. (1)), iar fișa individuală de instructaj în domeniul situațiilor de urgență urmează anexa dispozițiilor generale (OMAI 712/2005, art. 46).

Fișa nu face parte din setul de documente al clientului, nu are versiuni și nu se editează. Până la prima semnătură electronică, se întocmește ca PDF la fiecare descărcare sau previzualizare, din datele și instruirile actuale. Cuprinde datele lucrătorului, instruirile la angajare, blocul **Admis la lucru**, instruirile periodice și rânduri goale până la capătul paginii.

Instruirile transcrise apar pe fișă cu mențiunea „transcris; semnat pe hârtie”. Cât timp fișa are cel puțin un astfel de rând, sub titlu apare nota că originalul semnat pe hârtie se păstrează la angajator. Fișa din aplicație nu înlocuiește fișa pe hârtie.

### Ce lipsește pentru fișă

Câmpurile opționale rămân goale pe fișă. Doar două lipsuri opresc întocmirea ei:

- **Traseul de deplasare**, pentru fișa SSM;
- **Punctul de lucru**, pentru ambele fișe, când clientul are mai multe puncte de lucru active.

Când lipsește un singur câmp, apasă **Completează traseul** sau **Alege punctul de lucru** ca să ajungi direct la el. Când lipsesc amândouă, apasă **Vezi ce lipsește**. Vezi [Datele pentru fișa de instruire](/clienti/angajati/adaugare-si-editare/#datele-pentru-fișa-de-instruire).

### Copia de citire și originalele

După prima semnătură electronică, fișa se păstrează semnată, rând cu rând. Cât timp încape pe o singură fișă, **Descarcă fișa SSM** sau **Descarcă fișa SU** îți dă originalul cu semnăturile verificabile.

Când fișa se umple și continuă pe o fișă nouă, apar două opțiuni:

- **Descarcă fișa SSM (copie de citire)**, la fel pentru SU, unește toate fișele lucrătorului într-un singur PDF de citit sau tipărit. Copia nu are semnături valabile.
- **Originalele** îți dă fiecare fișă semnată separat, numerotată „Fișa 1”, „Fișa 2 (continuare)” și așa mai departe, cu semnăturile ei verificabile. Pe acestea le prezinți la control.

## Fișa de luare la cunoștință a atribuțiilor SSM

Fișa de luare la cunoștință este exemplarul lucrătorului din [documentul 13](/clienti/documente-ssm/#atribuțiile-ssm-ale-posturilor). Cuprinde anexa postului și atribuțiile rolurilor lucrătorului: conducător al locului de muncă, prim ajutor, pericol grav și iminent ori reprezentant al lucrătorilor. Lucrătorul semnează că le-a primit și le-a înțeles.

Fișa se întocmește ca PDF la descărcare, din ultimul document 13 emis. O ciornă nu contează. Dacă textul atribuțiilor din documentul 13 se schimbă după emitere, nu mai poți descărca fișa până nu generezi și emiți din nou documentul 13.

### Fișa semnată pe hârtie

Fișa atribuțiilor se semnează pe hârtie, chiar și de lucrătorii care semnează electronic instruirile, pentru că [actul adițional](/clienti/angajati/act-aditional/) nu acoperă această fișă.

1. Apasă **Descarcă fișa pentru semnare pe hârtie** și dă-o lucrătorului la semnat.
2. Apasă **Înregistrează fișa semnată pe hârtie…**.
3. Alege **Data semnării**. Nu poate fi în viitor și nici înainte de ziua în care a fost emis documentul 13.
4. Opțional, atașează scanul fișei. Un scan nou se salvează în **Documente**, la lucrător. Nu poți alege fișierul altui lucrător sau o pagină dintr-un import.

Dacă între timp documentul 13 a fost emis din nou ori lucrătorul a schimbat postul, aplicația refuză înregistrarea: descarcă fișa nouă. O înregistrare greșită o ștergi cu **Șterge înregistrarea…**. Scanul rămâne în **Documente**.

### De semnat din nou

Fișa semnată trece în starea **De semnat din nou** când:

- lucrătorul trece pe un post cu alte atribuții, imediat;
- un document 13 emis ulterior schimbă anexa postului;
- lucrătorul primește sau pierde un rol, după ce generezi și emiți din nou documentul 13.

Dacă emiți din nou documentul 13 fără să schimbi atribuțiile anexei, fișa rămâne valabilă. Fișa anterioară și scanul ei rămân la **Semnată anterior**.

În lista lucrătorilor, la filtrul **Atribuții SSM**, **Noi, nesemnate** îi arată pe cei cu fișa **De semnat din nou**, iar **Postul lipsește din doc. 13**, pe cei al căror post nu are anexă. Fără documentul 13 emis, filtrul nu găsește pe nimeni.

### Când nu există fișă

- Documentul 13 nu este emis: generează-l și emite-l din **Documentație SSM**.
- Postul este arhivat: apasă **Schimbă postul** ca să muți lucrătorul pe un post activ.
- Postul este creat după ultima emitere: generează și emite din nou documentul 13.

La un client arhivat și la un fost lucrător, nu mai poți descărca fișa pentru semnare și nu mai poți înregistra una nouă. O fișă deja semnată rămâne descărcabilă.
