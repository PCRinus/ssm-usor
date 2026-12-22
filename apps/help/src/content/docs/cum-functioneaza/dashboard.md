---
title: Dashboard
description: Ce se numără pe Dashboard, de ce lipsește un rând și de ce o cifră diferă de pagina pe care o deschide.
sidebar:
  order: 0
topics:
  - id: dashboard.ce-ai-de-facut
    heading: Ce ai de făcut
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
  - apps/api/src/modules/setup/handlers.ts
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
  - supabase/migrations/20261121140000_documents_behind_revision_state.sql
---

Dashboardul adună ce este de rezolvat la toți clienții activi ai organizației. Toți colegii văd aceleași cifre, cu două excepții: semnăturile de dat sunt doar ale tale, iar contractele și raportul pentru ITM apar doar la admini.

## Ce ai de făcut

Secțiunea numără ce poți rezolva tu sau echipa ta:

- **Semnături de dat**: ce te așteaptă pe tine pe pagina [Semnături](/semnaturi/#ce-ai-de-semnat).
- **Clienți cu date lipsă**: clienții cărora le lipsesc [date de bază](#clienții-cu-date-lipsă).
- **Documente de emis**: documentele SSM și SU a căror ultimă versiune este o ciornă, chiar dacă o versiune mai veche este emisă.
- **Documente de actualizat**: [documentele rămase în urmă](/legislatie/#documentele-de-actualizat) după schimbarea șablonului sau a instrucțiunilor.
- **Dosare de accident**: câte un rând pentru fiecare dosar neîncheiat, cu cel mai apropiat [termen](/clienti/accidente-de-munca/termenele/#termenele-angajatorului), dacă este azi sau a trecut.
- **Raportul semestrial pentru ITM**: din prima zi după semestru (vezi [Termenul](/organizatie/raport-itm/#termenul)).

O ciornă rămasă în urmă se numără de două ori: la documente de emis și la documente de actualizat. Actualizează întâi documentele, apoi emite-le. După actualizare rămân ciorne, care se numără la documente de emis până le emiți.

Totalul nu cuprinde instruirile depășite, semnăturile și testele lucrătorilor sau contractele. De aceea **Totul e la zi** poate apărea și când ai instruiri depășite la **Situația clienților**.

## Clienții cu date lipsă

Un client se numără aici dacă îi lipsește cel puțin una dintre datele de bază:

- numele sau funcția reprezentantului legal;
- persoana numită la **Conducător al locului de muncă**, **Prim ajutor**, **Echipa de evaluare a riscurilor**, **Pericol grav și iminent**, **Coordonator privind apărarea împotriva incendiilor** sau **Șef echipă de primă intervenție**;
- un post de lucru;
- la oricare dintre posturi, echipamentul de protecție, instrucțiunile SSM sau instrucțiunile SU, ori răspunsul că postul nu are nevoie de ele.

Rândul deschide lista tuturor clienților. Ca să îi vezi doar pe cei numărați, alege **Date de bază lipsă** la filtrul **Necesită atenție**.

Documentele pot cere și alte date, de exemplu evaluările de risc. Pe acestea le găsești pe pagina clientului, la [Ce e de făcut](/clienti/#pagina-unui-client).

## De ce nu apare un rând

- **Clienți arhivați, oferte și foști lucrători**: nu se numără. Excepție fac contractele ofertelor și [semnăturile foștilor lucrători](#cifre-care-diferă-de-alte-pagini).
- **Un document cu starea Date modificate**: nu se numără la documente de actualizat, unde contează doar șablonul și instrucțiunile. Îl vezi în [documentația clientului](/clienti/documente-ssm/#când-documentul-trebuie-actualizat).
- **Raportul 7.2 pe un semestru mai vechi**: nu se numără dacă există și raportul pe un semestru mai nou.
- **Un termen de accident**: apare abia în ziua în care se împlinește. Până atunci îl vezi pe pagina **Accidente de muncă** a clientului.
- **Verificarea depășită a unui stingător sau a unei instalații**: apare pe pagina clientului, la [Ce e de făcut](/clienti/#pagina-unui-client).
- **Un import de verificat**: apare pe pagina [Importuri AI](/clienti/import/).
- **Semnătura unui lucrător**: apare doar dacă i-a fost cerută în portal. Nu i se cere dacă nu avea [acces la portal](/clienti/angajati/portal/#accesul-la-portal) când ai salvat instruirea.
- **Un contract care expiră**: apare cu cel mult 60 de zile înainte, dacă nu se prelungește automat.

## Cifre care diferă de alte pagini

- **Instruiri depășite**: un lucrător cu instruirea depășită și la SSM, și la SU se numără la fiecare, deci de două ori în fraza de sub titlu. Pe **Clienți**, coloana [Instruire](/clienti/#lista-clienților) îl numără o singură dată și îi adaugă pe cei neinstruiți.
- **Documente de emis**: un client cu documentația **Emisă** poate avea o ciornă nouă, pentru că acolo contează [versiunea emisă](/clienti/#documentația-ssm-și-su).
- **Semnături de la lucrători**: se numără semnăturile, iar lista deschisă arată lucrătorii actuali. Pentru un fost lucrător, caută pe **Clienți** cu filtrul **Semnături în așteptare**, apoi deschide **Portal și semnături** la client.
- **Teste de susținut**: se numără lucrătorii cu testul la angajare de dat. Pentru testul anual SU, alege **Anual scadent** la filtrul **Testare** de pe **Lucrători**.
- **Exemplare semnate de confirmat**: rândul deschide **Clienți**, dar exemplarul poate fi al unei oferte. Pe **Oferte**, alege **Primit** la filtrul **Contract**.

## Graficul din Portofoliu

Graficul arată câți lucrători aveau, la sfârșitul fiecărei luni, clienții care sunt activi azi. Se calculează din data angajării și data încetării, nu din ziua în care ai adăugat lucrătorii. De aceea un client nou apare cu tot istoricul lui, iar unul arhivat dispare din toate lunile.

## Ghidul de configurare

**Ghid de configurare** te conduce prin primii pași, de la datele firmei la prima semnătură electronică.

Un pas se bifează când faci tu ce cere, din formular sau printr-un import. Datele firmei și abilitările se bifează pentru toți colegii, după ce le completează un admin. O instruire transcrisă de pe fișa pe hârtie nu bifează pasul de instruire.

Dacă un coleg a făcut pasul în locul tău, apasă **Știu deja** când pasul ajunge la rând.

Dacă ai ascuns ghidul, îl redeschizi cu butonul **Ghid de configurare** din partea de sus a paginii. După ce l-ai terminat, deschide **Setări** › **Ghiduri** și apasă **Arată ghidul**.
