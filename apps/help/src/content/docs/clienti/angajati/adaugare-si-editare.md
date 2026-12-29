---
title: Adăugarea și modificarea unui lucrător
description: Ce scrii în câmpurile formularului și unde ajunge fiecare răspuns.
topics:
  - id: angajati.cnp
    heading: CNP-ul
  - id: angajati.cnp-invalid
    heading: CNP invalid
  - id: angajati.duplicat
    heading: CNP sau marcă folosite deja
  - id: angajati.marca
    heading: Marca
  - id: angajati.post-de-lucru
    heading: Postul de lucru
  - id: angajati.functia-din-contract
    heading: Funcția din contract
  - id: angajati.numar-contract
    heading: Numărul contractului
  - id: angajati.data-angajarii
    heading: Data angajării
  - id: angajati.contact
    heading: Datele de contact
  - id: angajati.date-fisa
    heading: Datele pentru fișa de instruire
  - id: angajati.punct-de-lucru
    heading: Punctul de lucru
  - id: angajati.data-nasterii
    heading: Data nașterii
  - id: angajati.domiciliu
    heading: Domiciliul și adresa unde locuiește
  - id: angajati.traseu
    heading: Traseul de deplasare
  - id: angajati.mijloace-de-transport
    heading: Mijloacele de transport
  - id: angajati.durata-deplasarii
    heading: Durata deplasării
  - id: angajati.observatii
    heading: Observațiile
  - id: angajati.modificare
    heading: Modificarea datelor
  - id: angajati.schimbare-post
    heading: Schimbarea postului
sources:
  - docs/architecture/adr-006-job-positions.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-022-participants-and-the-portal.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - packages/contracts/src/employees.ts
  - packages/contracts/src/cnp.ts
  - apps/api/src/modules/employees/handlers.ts
  - apps/api/src/modules/trainings/sheet.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/api/src/modules/risk-sheet-copies/copies.ts
  - apps/app/src/features/employees/employee-form.tsx
  - apps/app/src/features/employees/employee-page.tsx
  - apps/app/src/features/employees/employee-form-schema.ts
  - apps/app/src/features/employees/use-employee-form.ts
  - apps/app/src/features/employees/employee-job-position-dialog.tsx
  - apps/app/src/features/employees/employee-workplace-combobox.tsx
  - supabase/migrations/20260918100000_employees.sql
  - supabase/migrations/20261016200000_employee_sheet_fields.sql
  - supabase/migrations/20261018160000_employee_contract_number.sql
  - supabase/migrations/20261101191000_employee_identifiers_per_employment.sql
  - supabase/migrations/20261115100000_employee_residence_address.sql
  - supabase/migrations/20261115110000_employee_commute_means.sql
  - packages/contracts/src/commute-means.ts
  - apps/app/src/features/employees/commute-means-combobox.tsx
---

Deschide **Lucrători** de pe pagina clientului și apasă **Adaugă manual**. Angajatorul este clientul de pe pagina căruia adaugi lucrătorul și nu se mai poate schimba după aceea.

Pentru salvare ajung numele, postul de lucru, funcția din contract și data angajării. Scrie restul când îl afli, dar înainte de prima instruire verifică [ce cere fișa de instruire](#datele-pentru-fișa-de-instruire).

## Identificare

### CNP-ul

Poți salva lucrătorul fără CNP. Ai nevoie de CNP ca să descarci [fișa pentru medicina muncii](/clienti/posturi/fisa-medicina-muncii/#cnp-ul-lucrătorului). CNP-ul nu se tipărește pe fișele de instruire și nici pe actul adițional.

Dacă **Data nașterii** este goală, aplicația o completează din CNP.

### CNP invalid

Cel mai des, o cifră este greșită sau două cifre sunt inversate. Verifică CNP-ul pe actul de identitate. Dacă nu îl ai la îndemână, lasă câmpul gol și scrie-l mai târziu.

### CNP sau marcă folosite deja

Un lucrător actual al clientului are deja acest CNP sau această marcă. De obicei, persoana este deja în listă: caut-o după nume înainte s-o adaugi din nou.

CNP-ul și marca unui fost lucrător pot fi folosite din nou. Dacă cineva revine după o pauză, adaugă-l ca lucrător nou, cu aceleași date (vezi [Reangajarea](/clienti/angajati/plecare/#reangajarea)).

### Marca

Dacă lucrătorul are un număr intern în evidența de personal a clientului, scrie-l aici. Marca se tipărește pe fișele de instruire și o poți folosi la căutare.

## Angajare

### Postul de lucru

Alege postul după munca pe care o face lucrătorul, de exemplu „Activități de birou”, „Vânzător” sau „Șofer”. De post depind riscurile, echipamentul de protecție, categoria de personal și intervalul instruirii periodice.

Lucrătorii care fac aceeași muncă, cu aceleași riscuri, au același post, chiar dacă funcțiile din contract diferă. Contabilul și secretara pot avea amândoi postul „Activități de birou”. Adresa la care lucrează fiecare o alegi separat, la [punctul de lucru](#punctul-de-lucru).

Un lucrător are un singur post. Dacă face două feluri de muncă, adaugă un post care le cuprinde pe amândouă, de exemplu „Administrator – vânzător”.

Fiecare categorie de personal are un interval SSM și unul SU în programul de instruire al clientului. Dacă lipsește intervalul pentru categoria postului, aplicația ți-l cere când generezi documentele.

### Funcția din contract

Scrie funcția din contractul individual de muncă. Aplicația propune numele postului: schimbă-l dacă în contract scrie altfel.

În documentele despre lucrător, cum este actul adițional, apare funcția din contract. În cele despre muncă, cum este evaluarea riscurilor, apare postul.

### Punctul de lucru

Alege adresa la care lucrează lucrătorul. Pe fișe, la „Locul de muncă”, se tipăresc punctul de lucru și zona de lucru a postului, de exemplu „Str. Fabricii 3 – Atelier”.

Fișa obiectivului (7.1) din setul SU arată numărul de lucrători din fiecare clădire doar dacă toți lucrătorii actuali au ca punct de lucru o clădire. Dacă un lucrător nu are punct de lucru sau lucrează pe un șantier ori la un sediu fără activitate, în fișă apare doar totalul. Scrie atunci tu numărul pentru fiecare clădire.

### Numărul contractului

Scrie numărul contractului individual de muncă. Se tipărește pe actul adițional privind semnarea electronică, lângă data angajării.

### Data angajării

Scrie data din contract. [Termenul următoarei instruiri](/clienti/angajati/instruire/#termenul-următoarei-instruiri) se calculează de la data angajării cât timp nu este înregistrată nicio instruire la locul de muncă sau periodică.

La un fost lucrător, data angajării nu poate fi după data încetării. Dacă data încetării este greșită, corecteaz-o întâi (vezi [Anularea trecerii la foști](/clienti/angajati/plecare/#anularea-trecerii-la-foști)).

## Deplasarea la locul de muncă

### Traseul de deplasare

Scrie drumul obișnuit de acasă la locul de muncă și înapoi, de exemplu „Str. Florilor 5 – Str. Fabricii 3”. Scrie traseul înainte de prima instruire: fișa SSM nu se întocmește fără el, iar lucrătorul semnează pagina pe care este tipărit traseul.

Un accident petrecut în timpul și pe traseul normal dintre domiciliu și locul de muncă, fără abateri nejustificate, poate fi accident de muncă. Este accident de muncă doar dacă duce la cel puțin 3 zile calendaristice de incapacitate temporară de muncă, la invaliditate sau la deces. Transportul trebuie să respecte regulile de securitate și sănătate în muncă sau de circulație (Legea 319/2006, art. 5 lit. g) și art. 30 alin. (1) lit. g) și alin. (2)). La cercetare, drumul făcut se compară cu traseul declarat.

### Mijloacele de transport

Alege unul sau mai multe mijloace cu care lucrătorul ajunge la locul de muncă. Pe fișa SSM, ele apar după traseu: „Str. Florilor 5 – Str. Fabricii 3, pe jos și cu transportul public (25 de minute)”. Un mijloc scris deja în traseu nu se mai repetă.

Dacă mijlocul nu este în listă, scrie-l în câmpul de căutare și alege **Adaugă**. Scrie-l în forma care se potrivește după „cu”, de exemplu „motocicleta”. Poți adăuga un singur mijloc care nu este în listă.

De opțiunea **Transport asigurat de angajator** depinde cine cercetează un accident petrecut pe drum. Angajatorul care a organizat transportul răspunde de cercetarea accidentului de circulație produs pe drumurile publice, urmat de incapacitate temporară de muncă. Dacă victimele au angajatori diferiți, din comisia de cercetare fac parte reprezentanți ai tuturor acestor angajatori (HG 1425/2006, art. 116 alin. (6) și (7)).

### Durata deplasării

Scrie câte minute durează drumul într-un singur sens. Se tipărește pe fișa SSM, lângă traseu.

Dacă lucrătorul nu face navetă, scrie 0. Pe fișa SSM nu apare atunci nicio durată, iar pe fișa pentru medicina muncii se bifează „nu” la navetă. Cât timp câmpul este gol, nu poți descărca această fișă: scrie durata aici sau în fereastra de descărcare.

## Datele de contact

Lucrătorul primește pe email sau pe telefon invitația în portal și codurile de semnare. Fără email și fără telefon, nu-l poți invita și nici nu-i poți descărca actul adițional.

SMS-urile pleacă doar la numere din România (+40), iar în perioada de probă nu pleacă deloc (vezi [SMS](/organizatie/credite-si-sms/#codurile-de-semnare-prin-sms)). În aceste cazuri, scrie adresa de email.

## Datele pentru fișa de instruire

Poți salva lucrătorul și fără aceste câmpuri. Dacă lași un câmp gol, rubrica lui rămâne goală pe fișă. Două câmpuri sunt însă obligatorii pentru întocmirea fișei:

- **Traseul de deplasare**, pentru fișa SSM;
- **Punct de lucru**, pentru ambele fișe, când clientul are mai multe puncte de lucru active unde se desfășoară activitate.

Grupa sanguină și autorizațiile se tipăresc doar pe fișa SSM, iar studiile doar pe fișa SU. Calificarea, locul nașterii și domiciliul se tipăresc pe amândouă.

### Data nașterii

Data nașterii trebuie să fie înaintea datei angajării și să corespundă cu CNP-ul. Dacă nu se potrivesc, una dintre ele este greșită: verifică actul de identitate.

CNP-urile care încep cu 7, 8 sau 9, atribuite străinilor, nu arată secolul nașterii. Pentru ele, aplicația nu completează data nașterii și nici nu o compară cu CNP-ul.

### Domiciliul și adresa unde locuiește

Scrie la **Domiciliu** adresa completă din actul de identitate. Adresa se tipărește pe fișe.

Scrie la **Adresa unde locuiește** doar când lucrătorul locuiește în altă parte, de exemplu cu chirie în orașul unde lucrează. Nu se tipărește pe fișe, pentru că modelul fișei SSM are doar rubrica „Domiciliul” (HG 1425/2006, anexa 11). Lucrătorul vede această adresă în portal, în **Contul meu**, la **Date personale**.

### Observațiile

Observațiile sunt notițe pentru tine și colegii tăi. Nu se tipăresc pe fișe și nu apar în portal.

## Modificarea datelor

Instruirile înregistrate nu se schimbă când modifici datele lucrătorului: fiecare păstrează postul pe care lucrătorul îl avea în ziua instruirii. Cât timp fișa nu este semnată electronic, aplicația o întocmește din nou, cu datele actuale, de fiecare dată când o deschizi.

## Schimbarea postului

Când lucrătorul trece pe alt post, apasă **Schimbă postul…** pe pagina lui. Noul post aduce alte riscuri, alt echipament și, poate, alt interval de instruire. Dacă are și alte atribuții SSM, lucrătorul [semnează din nou fișa atribuțiilor](/clienti/angajati/fise-si-atributii/#de-semnat-din-nou).

Dacă i se schimbă și locul de muncă din firmă, lucrătorul face din nou instruirea SSM la locul de muncă (HG 1425/2006, art. 90 alin. (2)). Aplicația nu o cere singură, așa că [înregistreaz-o tu](/clienti/angajati/instruire/#înregistrarea-unei-instruiri).

Funcția din contract se schimbă odată cu postul doar dacă avea același nume cu el. Dacă s-a schimbat și contractul, scrie noua funcție în fereastra în care schimbi postul.
