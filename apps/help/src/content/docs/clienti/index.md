---
title: Clienți
description: Lista clienților, starea documentației SSM și SU, pagina clientului, arhivarea și reactivarea.
topics:
  - id: clienti.lista
    heading: Lista clienților
  - id: clienti.documentatie
    heading: Documentația SSM și SU
  - id: clienti.pagina-clientului
    heading: Pagina unui client
  - id: clienti.arhivare
    heading: Arhivarea unui client
  - id: clienti.client-arhivat
    heading: Un client arhivat
  - id: clienti.reactivare
    heading: Reactivarea unui client
sources:
  - docs/architecture/adr-005-document-generation.md
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - docs/architecture/adr-010-conditional-documents.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - packages/contracts/src/clients.ts
  - apps/api/src/modules/clients/handlers.ts
  - apps/api/src/modules/documents/context.ts
  - apps/app/src/routes/_authenticated/clienti/index.tsx
  - apps/app/src/features/clients/clients-page.tsx
  - apps/app/src/features/clients/client-columns.tsx
  - apps/app/src/features/clients/training-cell.tsx
  - apps/app/src/features/clients/client-home.tsx
  - apps/app/src/features/clients/client-home-model.ts
  - apps/app/src/features/clients/client-sections.ts
  - apps/app/src/features/clients/documentation-badge.tsx
  - apps/app/src/features/clients/client-layout.tsx
  - apps/app/src/features/clients/client-archive-dialog.tsx
  - supabase/migrations/20260921110000_archived_client_freeze.sql
  - supabase/migrations/20261010150000_client_list_fire_safety.sql
  - supabase/migrations/20261118100000_client_list_filters.sql
---

Un client este o firmă pentru care lucrezi. Adaugă un client cu **Adaugă cu AI**, dacă ai deja dosarul lui SSM și SU (vezi [Importul unui client](/clienti/import/client/)), sau cu **Adaugă manual** (vezi [Adăugarea și modificarea unui client](/clienti/adaugare-si-modificare/)).

Firmele cu care discuți și care nu sunt încă clienți au lista lor, [Oferte](/oferte/).

## Lista clienților

Coloana **Lucrători** numără doar lucrătorii actuali. **Următorul termen** arată cea mai apropiată dată de instruire de azi înainte, la SSM sau la SU, ori „—” dacă nu există. **Adăugat** arată ziua adăugării sau, pentru o ofertă transformată, ziua transformării.

Coloana **Instruire** adună [starea instruirii](/clienti/angajati/#starea-instruirii) lucrătorilor actuali la SSM și la SU:

- **de instruit**: câți lucrători sunt neinstruiți sau au instruirea depășită în cel puțin un domeniu;
- **scadente**: câți au instruirea scadentă în următoarele 30 de zile, când niciunul nu este de instruit;
- **La zi**: toți lucrătorii actuali sunt la zi în ambele domenii;
- **—**: clientul nu are lucrători actuali sau este arhivat.

Apasă pe această valoare ca să deschizi lista lucrătorilor filtrată pe cei numărați.

### Filtrele listei

Pentru regulile de căutare, filtrare și ordonare, vezi [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/). Pe tabul **Arhivați** poți căuta, dar nu și filtra.

- **Necesită atenție**: **Documente de actualizat**, când s-a schimbat șablonul ori instrucțiunile proprii, **Date de bază lipsă** (vezi [ce date se verifică](/cum-functioneaza/dashboard/#clienții-cu-date-lipsă)), **Semnături în așteptare** și **Teste în așteptare**.
- **Contract**, doar pentru admini: **Se încheie în 60 de zile**, pentru contractele care nu se prelungesc automat (vezi [Sfârșitul contractului](/clienti/contract/#sfârșitul-contractului)).

## Documentația SSM și SU

Coloanele **Documentație SSM** și **Documentație SU** arată unde a ajuns fiecare set:

- **Negenerată**: niciun document nu a fost generat încă;
- **În lucru**: o parte din set este generată, cu numărul celor emise din cele aplicabile, de exemplu „3/12”;
- **Emisă**: toate documentele aplicabile clientului sunt emise.

Un document se numără ca emis din momentul în care are o revizie emisă, chiar dacă între timp i-ai creat o ciornă nouă.

Numărul documentelor aplicabile se schimbă odată cu clientul. De la 10 lucrători actuali, ambele seturi adaugă documente (vezi [De ce contează numărul de lucrători](/clienti/angajati/#de-ce-contează-numărul-de-lucrători)). Sub 10 lucrători, registrul instalațiilor se numără când există instalații care îl cer (vezi [Registrul instalațiilor (6.3)](/clienti/documente-su/#registrul-instalațiilor-63)). Un set **Emisă** trece înapoi **În lucru** când apar documente noi. La fel se întâmplă când lipsește [raportul de evaluare 7.2](/clienti/documente-su/#raportul-de-evaluare-pe-semestre) pe ultimul semestru încheiat.

## Pagina unui client

**Ce e de făcut** adună ce așteaptă la client, cu urgențele primele:

- un import cu părți de verificat, mereu primul, pentru că are termen;
- verificări depășite la mijloacele de apărare și lucrători de instruit ori scadenți în 30 de zile;
- date lipsă pentru documentații, inclusiv pentru documentele **9.2** și **14** care așteaptă date, documente de actualizat și zone de risc sugerate;
- contractul care se încheie în 60 de zile, pentru admini, și semnături în așteptare în portal.

Un client nou fără date afișează **Primii pași**, în ordinea în care se completează secțiunile.

Documentele se generează din datele completate în secțiunile clientului. Când lipsește ceva la generare, lista datelor lipsă te duce direct la câmpul de completat.

## Arhivarea unui client

Arhivezi un client cu care nu mai lucrezi. Doar adminii pot arhiva și reactiva un client.

Apasă **Arhivează…** pe pagina clientului sau în meniul rândului din listă, apoi confirmă. Arhivarea nu șterge nimic: clientul trece în **Arhivați**, cu lucrătorii, posturile și documentele lui.

Dacă există documente rămase ciorne, fereastra de confirmare îți spune câte, pentru că nu le vei mai putea emite cât timp clientul este arhivat. Un client arhivat își păstrează CUI-ul (vezi [CUI folosit deja](/clienti/adaugare-si-modificare/#cui-folosit-deja)).

## Un client arhivat

Datele și documentele unui client arhivat pot fi consultate și descărcate, dar nu modificate. Nu poți modifica firma, lucrătorii, posturile sau punctele de lucru, genera ori emite documente, înregistra instruiri sau trimite invitații în portal.

Lucrătorii unui client arhivat nu mai apar în lista **Lucrători** din meniul lateral.

## Reactivarea unui client

Un admin reactivează un client cu **Reactivează…**, de pe pagina clientului arhivat sau din meniul rândului din **Arhivați**. Clientul revine în **Activi**, cu lucrătorii, posturile și documentele lui.

Dacă organizația depășește treapta de lucrători după termenul de o lună, nu poți reactiva un client cu lucrători activi (vezi [Când treci de treapta de lucrători](/organizatie/credite-si-sms/#când-treci-de-treapta-de-lucrători)).
