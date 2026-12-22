---
title: Consum, credite AI și SMS
description: Cum se numără lucrătorii, utilizatorii, codurile de semnare prin SMS și creditele AI, și cum funcționează Extra.
topics:
  - id: organizatie.consum
    heading: Cât folosești
  - id: organizatie.sms
    heading: Codurile de semnare prin SMS
  - id: organizatie.credite
    heading: Creditele AI
  - id: organizatie.extra
    heading: Extra
sources:
  - docs/architecture/adr-029-billing-plans-and-trials.md
  - docs/architecture/adr-030-import-from-documents.md
  - packages/contracts/src/billing.ts
  - packages/contracts/src/extras.ts
  - apps/api/src/modules/billing/rules.ts
  - apps/api/src/modules/billing/entitlements.ts
  - apps/api/src/modules/billing/employees-over-step.ts
  - apps/api/src/modules/billing/employees-over-step-notices.ts
  - apps/api/src/modules/sms-usage/policy.ts
  - apps/api/src/modules/sms-usage/sender.ts
  - apps/api/src/modules/sms-usage/usage.ts
  - apps/api/src/modules/sms-usage/notices.ts
  - apps/api/src/modules/billing/usage-notices.ts
  - apps/api/src/modules/credits/policy.ts
  - apps/api/src/modules/credits/store.ts
  - apps/api/src/modules/credits/usage.ts
  - apps/api/src/modules/extras/policy.ts
  - apps/api/src/modules/extras/handlers.ts
  - apps/api/src/modules/extras/notices.ts
  - apps/api/src/modules/portal/statement-id-read.ts
  - apps/api/src/modules/fire-safety/safety-sheet.ts
  - supabase/migrations/20261117120000_employees_over_step.sql
  - supabase/migrations/20261117200000_usage_extras.sql
  - supabase/migrations/20261116220000_welcome_gift_once.sql
  - supabase/migrations/20261209185000_work_accident_id_read_credits.sql
  - supabase/migrations/20261209186000_work_accident_id_read_limits.sql
  - apps/mail/src/emails/employees-over-step-notice.tsx
  - apps/mail/src/emails/sms-usage-notice.tsx
  - apps/mail/src/emails/extras-notice.tsx
  - apps/app/src/features/subscription/usage-card.tsx
  - apps/app/src/features/subscription/extras-card.tsx
  - apps/app/src/features/subscription/credits-copy.ts
  - apps/app/src/features/subscription/sms-copy.ts
  - apps/app/src/features/subscription/extras-copy.ts
---

Aici vezi ce numără aplicația în fiecare lună din [abonament](/organizatie/abonament/), câte coduri SMS și credite AI include planul și cum funcționează **Extra**. Luna de consum începe în ziua reînnoirii abonamentului, inclusiv pe un plan anual.

## Cât folosești

Pe pagina **Abonament**, la **Cât folosești**, aplicația numără:

- **Lucrători la clienți**: lucrătorii actuali ai clienților activi. Foștii lucrători, ofertele și clienții arhivați nu intră.
- **Utilizatori**: membrii organizației, cu tine cu tot, și invitațiile în așteptare (vezi [Locurile din plan](/organizatie/echipa/#locurile-din-plan)).
- **Coduri de semnare prin SMS** și **Credite AI**, explicate mai jos.

### Când treci de treapta de lucrători

Dacă treci de treapta ta, lucrezi mai departe cu tot ce ai. Mai poți adăuga lucrători o lună calendaristică, până în aceeași zi a lunii următoare. Adminul primește email când trece de treaptă și cu 3 zile înainte de termen.

Dacă după termen ești tot peste treaptă, nu mai poți:

- adăuga lucrători, din formular sau din importul din fișe, care completează atunci doar lucrătorii existenți;
- anula trecerea la foști a unui lucrător;
- reactiva un client arhivat cu lucrători activi;
- confirma importul unui client care aduce lucrători.

Blocarea dispare pe loc când treci pe o treaptă potrivită sau când numărul de lucrători nu mai depășește treapta ta. La o nouă depășire ai din nou o lună.

### Reactivarea, perioada de probă și Enterprise

Termenul nu curge cât abonamentul este încheiat sau contul este doar pentru citire. După reactivare, dacă ești tot peste treaptă, ai din nou o lună. În perioada de probă limita este de 5.000 de lucrători, iar pe **Enterprise** nu există treaptă.

## Codurile de semnare prin SMS

Fiecare treaptă include lunar **1 cod de semnare prin SMS la 5 lucrători**: 50 la 250 de lucrători, 100 la 500, 300 la 1.500. Codurile nefolosite nu trec în luna următoare. Pe **Enterprise** nu există limită.

Se numără doar **codurile de semnare trimise prin SMS**, adică cele pentru participanții fără email. Invitațiile în portal, codurile de conectare și notificările pleacă prin SMS fără să se numere.

SMS-urile pleacă doar la **numere din România (+40)**. Nu pleacă în perioada de probă, înainte de prima plată, și nici cât contul este doar pentru citire. Atunci folosește emailul.

Când se termină codurile incluse, iar **Extra** este oprit sau a ajuns la plafon, codurile nu mai pleacă prin SMS până la luna următoare. Cine nu are email nu poate semna până îi adaugi un email ori pornești **Extra** sau mărești plafonul. Adminul primește email la 80 % și la 100 %, o dată pe lună.

## Creditele AI

Fiecare citire AI consumă:

- **Importul unui client din documente**: 25 de credite pentru documentele cu text, oricât de lungi sunt, plus 1 credit pe fotografie și pe pagină scanată din PDF, inclusiv coperta și paginile fără date. O pagină citită și pentru evaluări se numără o singură dată.
- **Instrucțiunile proprii din import**: 25 de credite pentru IPSSM și 10 pentru IPSU, la fiecare citire.
- **Evaluările de risc din import**: 15 credite la fiecare citire.
- **Importul lucrătorilor din fișe**: 1 credit pe fotografie și pe pagină a unui PDF.
- **Citirea unei fișe cu date de securitate (FDS)**: 3 credite.
- **Citirea cărții de identitate în portal**, la declarația de accident: 1 credit pe citire reușită, cel mult 5 citiri reușite pe aceeași declarație. Folosește doar creditele pe care le ai deja, inclusiv cele rămase dintr-un pachet extra cumpărat, fără să cumpere pachete noi.

### Câte credite ai și ordinea consumului

- **În perioada de probă**: 300 de credite pentru toată perioada, fără reînnoire.
- **Pe un plan plătit**: lunar, **2 credite pe lucrător al treptei, plus 250** (750 la 250 de lucrători, 1.250 la 500, 3.250 la 1.500). Se reînnoiesc în ziua abonamentului, fără report. Pe **Enterprise** nu au limită.
- **Credite AI de bun venit**: o singură dată, la prima plată, **10 pe lucrător al treptei**, cel mult 10.000. Nu expiră și nu se schimbă dacă modifici ulterior treapta sau planul.

Ordinea consumului: creditele lunii, cele de bun venit, cele rămase din pachete extra cumpărate luna aceasta și apoi, dacă **Extra** este pornit, pachete extra noi.

### Pornirea unei citiri

Un import, o citire FDS sau o citire de buletin pornește doar dacă creditele disponibile acoperă costul cunoscut dinainte. Cu **Extra** pornit, la importuri și la citirea FDS se socotesc și pachetele extra pe care plafonul le mai poate cumpăra.

La importul lucrătorilor, dacă PDF-urile au mai puține pagini decât s-au numărat la încărcare, primești diferența înapoi. Dacă au mai multe și creditele nu ajung, importul se oprește și primești creditele înapoi.

### Soldul sub zero

Un import de client pornit nu se oprește pentru pagini scanate sau pentru citirea instrucțiunilor și a evaluărilor. Când creditele tale nu ajung și **Extra** este pornit, aplicația cumpără pachete extra cât permite plafonul. Ce rămâne neacoperit coboară soldul cel mult până la **−150** și se scade din luna următoare. Un sold deja sub zero nu se plătește cu pachete extra.

Cât soldul este sub zero, pornești un import nou doar dacă **Extra** este pornit și plafonul mai permite pachete.

### Credite returnate

Creditele se returnează dacă un import eșuează înainte de verificare sau dacă o citire de instrucțiuni, evaluări, FDS ori buletin eșuează sau este refuzată. Un import lăsat neconfirmat nu se returnează. Un pachet extra cumpărat rămâne de plătit, iar creditele returnate rămân disponibile luna aceasta.

## Extra

**Extra** este oprit implicit. Adminul îl pornește separat în **Abonament**, la **Extra**:

- **Coduri SMS extra**: 0,10 € + TVA pe cod de semnare după cele incluse.
- **Credite AI extra**: 1,50 € + TVA pe pachet de 100 de credite. Pachetul intră pe factură când folosești primul credit din el. Ce rămâne din pachet se folosește luna aceasta, fără report.

Alegi separat un **plafon lunar** între 1 € și 500 €, în euro întregi, fără TVA. Pentru credite, plafonul cumpără doar pachete întregi de 1,50 €: 10 € cumpără 6 pachete (600 de credite, 9 €), iar 1 € nu ajunge pentru un pachet.

Schimbi plafonul cu **Modifică** sau oprești Extra oricând, cu efect imediat. Ce s-a folosit rămâne de plătit.

### Facturare, suspendare și ce văd colegii

Extra apare pe factura următoare doar cât a fost folosit. Pe un plan anual se facturează lunar, separat de reînnoirea anuală. După anulare, Extra rămâne pornit până la sfârșitul perioadei plătite și se facturează în ultima zi, dacă a fost folosit.

Poți porni Extra după prima plată, nu în perioada de probă. Nu îl poți porni nici cât o trecere la plata anuală ori la un plan sau o treaptă mai mare pe abonament anual așteaptă confirmarea plății. Cât o plată este restantă, Extra se suspendă și revine după plată. Între timp poți micșora plafonul sau opri Extra. Când abonamentul se încheie, Extra se oprește.

Adminul primește email la 80 % și la 100 % din fiecare plafon, o dată pe lună. Colegii văd doar dacă Extra este pornit sau oprit, fără plafoane, sume sau cantități.
