---
title: Căutarea, filtrele și ordinea
description: Cum găsești rapid clienți, oferte, lucrători, pagini și articole de ajutor, și regulile după care funcționează căutarea, filtrele și ordonarea în liste.
sidebar:
  label: Căutare și filtre
  order: 2
topics:
  - id: cautare.globala
    heading: Căutarea din bara de sus
  - id: cautare.potrivire
    heading: Cum se potrivește textul
  - id: cautare.filtre
    heading: Cum se combină filtrele
  - id: cautare.pastrare
    heading: Cât timp rămân căutarea și filtrele
  - id: cautare.ordine
    heading: Cum se ordonează listele
sources:
  - docs/architecture/adr-052-global-search.md
  - packages/contracts/src/list-paging.ts
  - packages/contracts/src/clients.ts
  - packages/contracts/src/search.ts
  - apps/api/src/lib/list-page.ts
  - apps/api/src/modules/search/handlers.ts
  - supabase/migrations/20261211090000_search_records.sql
  - apps/app/src/features/search/search-box.tsx
  - apps/app/src/features/search/search-trigger.tsx
  - apps/app/src/features/search/search-shortcut.ts
  - apps/app/src/features/search/pages-registry.ts
  - apps/app/src/features/search/help-search.ts
  - apps/app/src/features/search/match.ts
  - apps/app/src/features/search/recents.ts
  - apps/app/src/components/data-table/data-table.tsx
  - apps/app/src/components/list-filters/list-filters.tsx
  - apps/app/src/components/list-filters/use-list-search.ts
  - apps/app/src/components/list-filters/url.ts
  - apps/app/src/components/search-input.tsx
  - apps/app/src/features/client-files/client-file-list.ts
  - apps/app/src/features/evacuation-plan/plans-page.tsx
  - apps/app/src/features/legislation/watched-act-list.ts
  - apps/app/src/features/organization/team-list.ts
  - apps/app/src/features/risk-evaluations/factor-list.ts
  - apps/app/src/features/signatures/client-signature-requests.tsx
---

Aici sunt regulile după care funcționează căutarea din bara de sus, căutarea din liste, filtrele și ordonarea în toată aplicația.

## Căutarea din bara de sus

Deschide căutarea din **Caută clienți, lucrători, pagini…**, din butonul de căutare pe telefon sau cu **Cmd+K** ori **Ctrl+K**. În editorul de documente, scurtătura inserează un link.

Când nu ai scris nimic, vezi **Deschise recent**: ultimele 5 pagini sau înregistrări deschise din căutare în acest browser.

- Cu **1–2 caractere**, găsești doar **Pagini** și **Ajutor**.
- De la **3 caractere**, apar în ordine **Clienți**, **Oferte**, **Lucrători**, **Pagini** și **Ajutor**. **Clienți** și **Oferte** se caută după denumire, CUI sau localitate, iar **Lucrători** după nume, prenume sau marcă.

Specialiștii nu văd **Oferte**. Pe pagina unui client apar și secțiunile lui, iar pe pagina unui lucrător, taburile lui. Fiecare grup arată cel mult 5 rezultate. La **Clienți**, **Oferte** și **Lucrători**, când există mai multe, ultimul rând deschide lista cu textul completat.

Apar și clienții și ofertele arhivate, precum și foștii lucrători, cu etichetele lor. CNP-ul, emailul, telefonul și adresa poștală nu intră în căutare.

## Cum se potrivește textul

Diacriticele și majusculele nu contează. Fiecare cuvânt scris trebuie să apară în câmpurile căutate, în orice ordine, chiar și ca parte dintr-un cuvânt. La **Pagini** și **Ajutor**, 1–2 litere se potrivesc doar la începutul unui cuvânt.

În listele **Clienți**, **Oferte** și **Radar** și la **Clienți** și **Oferte** din bara de sus, aplicația ignoră forma juridică de la început sau de la sfârșit, de exemplu „S.C.” sau „S.R.L.”, și prefixul „RO” din fața CUI-ului. Un CUI valid scris singur se potrivește și cu spații sau puncte.

În bara de sus, la **Clienți**, **Oferte** și **Lucrători**, un cuvânt de cel puțin 3 litere, fără cifre, găsește și scrieri apropiate: „popesku” îl găsește pe „Popescu”. Numerele, cum sunt CUI-ul și marca, se potrivesc doar exact cum sunt scrise. Căutarea din liste nu folosește scrieri apropiate.

### Liste care caută altfel

- La **Alte documente**, în tabul **Documente** al lucrătorului și la **Planuri de evacuare**, textul trebuie să apară întocmai cum l-ai scris, cu cuvintele unul după altul. Pe **Planuri de evacuare**, punctul de lucru și localitatea intră în căutare doar după ce alegi un client din **Filtre**.
- La **Legislație**, cuvintele trebuie să apară tot unul după altul, dar spațiile, punctele, barele, „nr.” și „din” nu contează. Căutarea tratează „Ordin” sau „Ordinul” la fel ca „OMAI”.
- La **Instruiri ținute** și **Semnături**, toate cuvintele scrise trebuie să fie în numele aceluiași lucrător.

## Cum se combină filtrele

Dacă alegi mai multe opțiuni în același filtru, lista arată rândurile care se potrivesc cu cel puțin una dintre ele. Dacă combini filtre diferite, sau un filtru cu căutarea, lista arată doar rândurile care îndeplinesc toate condițiile.

Excepții:

- **Perioada**, pe **Instruiri ținute** și în taburile de instruire ale lucrătorului, primește o dată de început, o dată de sfârșit sau amândouă.
- **Distanță față de birou**, pe **Radar**, acceptă o singură distanță odată.

## Cât timp rămân căutarea și filtrele

În liste, căutarea, filtrele, ordinea și numărul paginii rămân în adresa paginii. Cu butonul Înapoi, la reîncărcare sau din linkul copiat regăsești aceeași listă. Când schimbi căutarea, un filtru sau ordinea, revii pe prima pagină.

Trecerea pe alt tab șterge căutarea, filtrele și ordinea pe **Clienți**, **Oferte**, **Instrucțiuni proprii**, **Evaluări de risc**, **Legislație** și **Radar**.

Excepții:

- Pe **Lucrători**, la un client și din meniu, trecerea între **Actuali** și **Foști** păstrează căutarea și filtrele de post, punct de lucru sau client.
- Pe **Instruiri ținute**, trecerea între **Toate**, **SSM** și **SU** păstrează căutarea, filtrele și ordinea.
- Pe **Semnături** și **Portal și semnături**, rândurile bifate rămân alese între pagini, dar se debifează când schimbi căutarea sau un filtru.
- **Semnături în așteptare**, pe **Portal și semnături**, păstrează ordinea doar până părăsești pagina.
- Căutarea din bara de sus nu pune textul în adresa paginii și se deschide goală.

## Cum se ordonează listele

Cele mai multe liste se ordonează după o singură coloană odată. De obicei, prima apăsare pe titlul unei coloane ordonează lista crescător: de la A la Z, de la cel mai mic număr, de la cea mai veche dată sau de la starea cea mai urgentă. În câteva coloane, cum sunt **Adăugat**, **Folosită la** și **Nivel global**, prima apăsare pune întâi valorile cele mai mari sau cele mai recente. Apasă din nou ca să inversezi ordinea.

## Liste care se ordonează altfel

- Fără ordonare pe coloane: **Radar**, care are [ordinea lui](/oferte/radar/#ordinea-din-listă), **Accidente de muncă**, **Puncte de lucru**, **Persoane responsabile**, tabul **Încheiate** din **Importuri AI** și **Documente de actualizat** din **Legislație**.
- **Planuri de evacuare** se ordonează doar după **Ultima modificare**. Inițial vezi cele mai recente primele.
- **Legislație** arată inițial actele **În analiză** primele, apoi pe celelalte după nume.
- **Factori de risc** dintr-o evaluare revine la ordinea pe componente la a treia apăsare pe aceeași coloană.
- **Echipă** ordonează doar membrii. Invitațiile rămân mereu sub ei.
