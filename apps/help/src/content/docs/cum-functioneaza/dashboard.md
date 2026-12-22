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
  - supabase/migrations/20261118180000_signature_list.sql
  - supabase/migrations/20261121140000_documents_behind_revision_state.sql
  - supabase/migrations/20261209100000_half_yearly_evaluation_report.sql
---

Dashboardul adună ce este de rezolvat la toți clienții activi ai organizației. Toți colegii văd aceleași cifre, cu două excepții: [semnăturile de dat](/semnaturi/#ce-ai-de-semnat) sunt doar ale tale, iar contractele și raportul pentru ITM apar doar la admini.

## Ce ai de făcut

Pe lângă semnăturile de dat, aici se numără:

- **Clienți cu date lipsă**: clienții cărora le lipsesc [date de bază](#clienții-cu-date-lipsă).
- **Documente de emis**: documentele SSM și SU a căror ultimă versiune este o ciornă, chiar dacă o versiune mai veche este emisă.
- **Documente de actualizat**: [documentele rămase în urmă](/legislatie/#documentele-de-actualizat) după schimbarea șablonului sau a instrucțiunilor.
- **Raportul semestrial pentru ITM**: din prima zi după semestru (vezi [Termenul](/organizatie/raport-itm/#termenul)).
- [Dosarele de accident](#dosarele-de-accident) cu un termen azi sau depășit.

O ciornă rămasă în urmă se numără de două ori: la documente de emis și la documente de actualizat. Actualizează întâi documentele, apoi emite-le. După actualizare rămân ciorne până le emiți.

### Dosarele de accident

Un dosar neîncheiat apare când cel mai apropiat [termen](/clienti/accidente-de-munca/termenele/#termenele-angajatorului) al lui este azi sau a trecut. Termenele viitoare sunt pe pagina **Accidente de muncă** a clientului.

Cele mai vechi trei termene au câte un rând, cu pasul de făcut și clientul. Celelalte dosare sunt adunate la **alte dosare de accident**. Rândul acesta deschide lista clienților, fără să arate la care dintre ei sunt dosarele. Le găsești pe pagina **Accidente de muncă** a fiecărui client.

### Ce nu intră în total

Totalul de la **Ce ai de făcut** nu cuprinde instruirile depășite, semnăturile și testele lucrătorilor sau contractele. De aceea **Totul e la zi** poate apărea și când ai instruiri depășite la **Situația clienților**. Pentru ce înseamnă fiecare stare de acolo, vezi [Starea instruirii](/clienti/angajati/#starea-instruirii).

## Clienții cu date lipsă

Un client se numără aici dacă îi lipsește cel puțin una dintre datele de bază:

- numele sau funcția reprezentantului legal;
- persoana numită la una dintre [responsabilități](/clienti/instruire/#responsabilitățile-și-documentele-lor), în afară de **Reprezentantul lucrătorilor**;
- un post de lucru;
- la oricare dintre posturi, echipamentul de protecție, instrucțiunile SSM sau instrucțiunile SU, ori răspunsul că postul nu are nevoie de ele.

Rândul deschide lista tuturor clienților. Ca să îi vezi doar pe cei numărați, alege **Date de bază lipsă** la filtrul **Necesită atenție**.

Documentele pot cere și alte date, de exemplu evaluările de risc. Pe acestea le găsești pe pagina clientului, la [**Ce e de făcut**](/clienti/#pagina-unui-client).

## De ce nu apare un rând

- **Clienți arhivați, oferte și foști lucrători**: nu se numără. Excepție fac exemplarele semnate primite pentru contractele din oferte și [semnăturile foștilor lucrători](#cifre-care-diferă-de-alte-pagini).
- **Un document cu starea Date modificate**: nu se numără la documente de actualizat, unde contează doar șablonul și instrucțiunile. Îl vezi în [documentația clientului](/clienti/documente-ssm/#când-documentul-trebuie-actualizat).
- **Raportul 7.2 pe un semestru mai vechi**: nu se numără dacă există și raportul pe un semestru mai nou.
- **Verificarea depășită a unui stingător sau a unei instalații**: apare pe pagina clientului, la [**Ce e de făcut**](/clienti/#pagina-unui-client).
- **Un import de verificat**: apare pe pagina [Importuri AI](/clienti/import/).
- **Semnătura unui lucrător**: apare doar dacă i-a fost cerută în portal. Nu i se cere dacă nu avea [acces la portal](/clienti/angajati/portal/#accesul-la-portal) când ai salvat instruirea. După ce primește acces, apasă **Modifică** la instruire și salveaz-o din nou. Dacă instruirea are deja semnături electronice, vezi [ce faci înainte s-o modifici](/clienti/angajati/instruire/#modificarea-și-ștergerea-unei-instruiri).
- **Un contract care expiră**: apare cu cel mult 60 de zile înainte, dacă nu se prelungește automat. Dispare a doua zi după ce a expirat.

## Cifre care diferă de alte pagini

- **Instruiri depășite**: un lucrător cu instruirea depășită și la SSM, și la SU se numără la fiecare, deci de două ori în fraza de sub titlu. Pe **Clienți**, coloana [**Instruire**](/clienti/#lista-clienților) îl numără o singură dată și îi adaugă pe cei neinstruiți.
- **Semnături de dat**: se numără semnăturile. Pe pagina **Semnături**, un rând poate avea mai multe, câte una pentru fiecare lucrător instruit sau rubrică.
- **Documente de emis**: un client cu documentația **Emisă** poate avea o ciornă nouă, pentru că acolo contează [versiunea emisă](/clienti/#documentația-ssm-și-su).
- **Semnăturile de la Așteptăm de la lucrători**: se numără și cele ale foștilor lucrători, dar lista deschisă arată doar lucrătorii actuali. Pentru ceilalți, alege pe **Clienți** opțiunea **Semnături în așteptare** la filtrul **Necesită atenție**, apoi deschide **Portal și semnături** la client.
- **Teste de susținut**: se numără lucrătorii cu testul la angajare de dat. Pentru testul anual SU, alege **Anual scadent** la filtrul **Testare** de pe **Lucrători**.
- **Exemplare semnate de confirmat**: rândul deschide **Clienți**, dar exemplarul poate fi al unei oferte. Pe **Oferte**, alege **Primit** la filtrul **Contract**.

## Graficul din Portofoliu

Graficul arată câți lucrători aveau, la sfârșitul fiecărei luni, clienții care sunt activi azi. Se calculează din data angajării și data încetării, nu din ziua în care ai adăugat lucrătorii. De aceea un client nou apare cu tot istoricul lui, iar unul arhivat dispare din toate lunile.

## Ghidul de configurare

**Ghid de configurare** te conduce prin primii pași, de la datele firmei la prima semnătură electronică.

Un pas se bifează când faci tu ce cere, din formular sau printr-un import. Datele firmei și abilitările se bifează pentru toți colegii, după ce le completează un admin. O instruire transcrisă de pe fișa pe hârtie nu bifează pasul de instruire.

Dacă un coleg a făcut pasul în locul tău, apasă **Știu deja** când pasul ajunge la rând.

Dacă ai ascuns ghidul, îl redeschizi cu butonul **Ghid de configurare** din partea de sus a paginii. După ce l-ai terminat, deschide **Setări** › **Ghiduri** și apasă **Arată ghidul**.
