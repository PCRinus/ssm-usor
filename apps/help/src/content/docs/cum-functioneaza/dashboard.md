---
title: Dashboard
description: Ce se numără pe Dashboard, de ce lipsește un rând și de ce o cifră diferă de pagina pe care o deschide.
sidebar:
  order: 0
topics:
  - id: dashboard.ce-ai-de-facut
    heading: Ce ai de făcut
  - id: dashboard.dosare-de-accident
    heading: Dosarele de accident
  - id: dashboard.total
    heading: Ce nu intră în total
  - id: dashboard.date-lipsa
    heading: Clienții cu date lipsă
  - id: dashboard.ce-nu-apare
    heading: De ce nu apare un rând
  - id: dashboard.cifre
    heading: Cifre care diferă de alte pagini
  - id: dashboard.portofoliu
    heading: Graficul din Portofoliu
  - id: dashboard.ghid-de-configurare
    heading: Ghidul de configurare
sources:
  - docs/architecture/adr-027-dashboard.md
  - docs/architecture/adr-031-setup-guide.md
  - packages/contracts/src/dashboard.ts
  - packages/contracts/src/work-accident-deadlines.ts
  - apps/api/src/modules/dashboard/handlers.ts
  - apps/api/src/modules/itm-reports/reminder.ts
  - apps/api/src/modules/employees/handlers.ts
  - apps/api/src/modules/setup/handlers.ts
  - apps/api/src/modules/signing/requests.ts
  - apps/api/src/modules/work-accidents/cases.ts
  - apps/app/src/features/dashboard/dashboard-page.tsx
  - apps/app/src/features/dashboard/dashboard-format.ts
  - apps/app/src/features/dashboard/dashboard-links.ts
  - apps/app/src/features/dashboard/training-row.tsx
  - apps/app/src/features/dashboard/portfolio-card.tsx
  - apps/app/src/features/setup-guide/setup-guide-provider.tsx
  - apps/app/src/features/setup-guide/setup-guide-section.tsx
  - apps/app/src/features/setup-guide/setup-guide-steps.tsx
  - apps/app/src/features/setup-guide/steps.ts
  - supabase/migrations/20261024120000_dashboard.sql
  - supabase/migrations/20261028130000_setup_guide.sql
  - supabase/migrations/20261102150000_domain_su.sql
  - supabase/migrations/20261113100000_positions_always_apply_instructions.sql
  - supabase/migrations/20261118180000_signature_list.sql
  - supabase/migrations/20261121140000_documents_behind_revision_state.sql
  - supabase/migrations/20261209100000_half_yearly_evaluation_report.sql
  - supabase/migrations/20261210210000_itm_report_signing.sql
---

Dashboardul adună ce este de rezolvat la toți clienții activi ai organizației. Toți colegii văd aceleași cifre, cu două excepții:

- [semnăturile de dat](/semnaturi/#ce-ai-de-semnat) sunt doar ale tale;
- contractele și atenționarea pentru raportul ITM apar doar la admini.

## Ce ai de făcut

- **Clienți cu date lipsă**: vezi [ce date contează](#clienții-cu-date-lipsă).
- **Documente de emis**: documentele SSM și SU a căror ultimă versiune este o ciornă, chiar dacă o versiune mai veche este emisă.
- **Documente de actualizat**: [documentele rămase în urmă](/legislatie/#documentele-de-actualizat) după schimbarea șablonului sau a instrucțiunilor.
- **Raportul pentru ITM**: ultimul semestru încheiat (vezi [Termenul](/organizatie/raport-itm/#termenul)).
- [Dosarele de accident](#dosarele-de-accident) cu un termen azi sau depășit.

O ciornă rămasă în urmă se numără de două ori: la documente de emis și la documente de actualizat. Actualizează întâi documentele, apoi emite-le.

La documentele făcute pe perioade, cum este raportul SU 7.2, contează doar perioada cea mai nouă.

### Dosarele de accident

Un dosar neîncheiat apare când cel mai apropiat [termen](/clienti/accidente-de-munca/termenele/#termenele-angajatorului) al lui este azi sau a trecut.

Cele mai vechi trei termene au câte un rând, cu pasul de făcut și clientul. Celelalte dosare sunt adunate la **alte dosare de accident**. Rândul acesta deschide lista clienților, fără să arate la care dintre ei sunt dosarele. Le găsești pe pagina **Accidente de muncă** a fiecărui client.

### Ce nu intră în total

Totalul de la **Ce ai de făcut** nu cuprinde instruirile depășite, semnăturile și testele lucrătorilor sau contractele. De aceea **Totul e la zi** poate apărea și când ai instruiri depășite la **Situația clienților**. Pentru ce înseamnă fiecare stare de acolo, vezi [Starea instruirii](/clienti/angajati/#starea-instruirii).

## Clienții cu date lipsă

Un client se numără aici dacă îi lipsește cel puțin una dintre datele de bază:

- numele sau funcția reprezentantului legal;
- persoana numită la una dintre [responsabilități](/clienti/instruire/#responsabilitățile-și-documentele-lor), în afară de **Reprezentantul lucrătorilor**;
- un post de lucru;
- la oricare dintre posturi, echipamentul de protecție sau răspunsul că nu este nevoie de el;
- la oricare dintre posturi, cel puțin o instrucțiune specifică SSM și una SU.

Documentele pot cere și alte date, de exemplu evaluările de risc. Le vezi când generezi documentația.

## De ce nu apare un rând

- **Clienți arhivați și oferte**: nu se numără. Excepție fac exemplarele semnate primite pentru contractele din oferte.
- **Un document cu starea Date modificate**: starea nu îl aduce la documente de actualizat, unde contează doar șablonul și instrucțiunile. Îl vezi în [documentația clientului](/clienti/documente-ssm/#când-documentul-trebuie-actualizat).
- **Verificarea depășită a unui stingător sau un import de verificat**: apar pe pagina clientului, la [**Ce e de făcut**](/clienti/#pagina-unui-client).
- **Semnătura unui lucrător**: apare doar dacă i-a fost cerută în portal. Nu i se cere dacă nu avea [acces la portal](/clienti/angajati/portal/#accesul-la-portal) când ai salvat instruirea. După ce primește acces, apasă **Modifică** la instruire și salveaz-o din nou. Dacă instruirea are deja semnături electronice, vezi întâi [ce se întâmplă cu ele](/clienti/angajati/instruire/#modificarea-și-ștergerea-unei-instruiri).
- **Un contract care expiră**: apare cu cel mult 60 de zile înainte, dacă nu se prelungește automat. Dispare a doua zi după ce a expirat.

## Cifre care diferă de alte pagini

- **Instruiri depășite**: un lucrător cu instruirea depășită și la SSM, și la SU se numără de două ori în fraza de sub titlu. Pe **Clienți**, coloana [**Instruire**](/clienti/#lista-clienților) îl numără o singură dată și îi adaugă pe cei neinstruiți.
- **Documente de emis**: rândul deschide toți clienții. Un client cu documentația **Emisă** poate avea și o ciornă nouă, pentru că acolo contează [versiunea emisă](/clienti/#documentația-ssm-și-su).
- **Documente de actualizat**: cifra adună documentele SSM și SU. Dacă sunt din ambele, rândul deschide lista SSM. Pe celelalte le găsești în **Legislație**, la **SU de actualizat**.
- **Așteptăm de la lucrători**: se numără fiecare semnătură, pe instruiri și pe teste, iar lista deschisă arată lucrătorii. Se numără și semnăturile foștilor lucrători: în **Lucrători**, deschide **Foști**, apoi alege **Necesită atenție** › **Semnături în așteptare**.
- **Teste de susținut**: se numără lucrătorii cu testul la angajare de dat. Pentru testul anual SU, filtrează **Lucrători** după **Testare** › **Anual scadent**.
- **Exemplare semnate de confirmat**: rândul deschide **Clienți**, dar exemplarul poate fi al unei oferte. Pe **Oferte**, alege **Primit** la filtrul **Contract**.

## Graficul din Portofoliu

Graficul numără, la sfârșitul fiecărei luni, lucrătorii pe care îi aveau atunci clienții activi azi, inclusiv pe cei plecați între timp. Contează data angajării și data încetării, nu ziua în care ai adăugat lucrătorii. De aceea un client nou apare cu tot istoricul lui, iar unul arhivat dispare din toate lunile.

## Ghidul de configurare

Un pas se bifează când adaugi tu ce cere, din formular sau printr-un import. Dacă modifici doar ce a adăugat un coleg, pasul poate rămâne nebifat. Două lucruri diferă:

- **Datele firmei și abilitările** se bifează pentru toți colegii, după ce le completează un admin.
- **Prima semnătură electronică** se bifează când cineva semnează la cererea ta.

O instruire transcrisă de pe fișa pe hârtie nu bifează pasul de instruire.

Dacă un coleg a făcut pasul în locul tău, apasă **Știu deja** când pasul ajunge la rând.

Dacă ai ascuns ghidul, îl redeschizi cu butonul **Ghid de configurare** din partea de sus a paginii. După ce l-ai terminat, deschide **Setări** › **Ghiduri** și apasă **Arată ghidul**.
