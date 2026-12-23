---
title: Oferte
description: Cum ții evidența firmelor cu care discuți, stările contractului de prestări servicii, transformarea în client și ce se schimbă pe planul Start.
sidebar:
  order: 1
sources:
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - docs/architecture/adr-029-billing-plans-and-trials.md
  - packages/contracts/src/clients.ts
  - apps/app/src/routes/_authenticated/oferte/index.tsx
  - apps/app/src/routes/_authenticated/oferte/nou.tsx
  - apps/app/src/routes/_authenticated/oferte/$leadId/index.tsx
  - apps/app/src/features/clients/leads-page.tsx
  - apps/app/src/features/clients/lead-columns.tsx
  - apps/app/src/features/clients/lead-contract-cell.tsx
  - apps/app/src/features/clients/lead-contract-states.ts
  - apps/app/src/features/clients/promote-lead-dialog.tsx
  - apps/app/src/features/clients/offers-plan.ts
  - apps/app/src/features/clients/offers-plan-notice.tsx
  - apps/app/src/features/clients/client-archive-dialog.tsx
  - apps/app/src/features/clients/client-form.tsx
  - supabase/migrations/20261116200000_offers_on_profesional.sql
---

O ofertă este o firmă cu care discuți și care nu este încă client. Pagina **Oferte** o văd doar adminii organizației.

Pe pagina unei oferte ții datele firmei, persoana de contact, [contractul de prestări servicii](/clienti/contract/), fișierele din **Alte documente** și notițele. Ofertele le adaugi manual sau din [Radar](/oferte/radar/#adăugarea-la-oferte-și-ignorarea).

## Adăugarea și modificarea unei oferte

Apasă **Adaugă ofertă** pentru a deschide formularul. Câmpurile firmei și căutarea la ANAF funcționează ca la [Adăugarea și modificarea unui client](/clienti/adaugare-si-modificare/).

Câmpul **Număr de lucrători** reține câți lucrători declară firma. După transformarea în client, numărul de lucrători vine din lista de lucrători.

La **Persoană de contact**, adresa de email este cea la care vei putea trimite contractul. Fișierele încărcate la o ofertă sunt doar pentru admini. După transformare, un admin le poate deschide echipei (vezi [Alte documente](/clienti/fisiere/#alte-documente)).

## Stările contractului

Coloana și filtrul **Contract** arată unde a ajuns contractul de prestări servicii: **Fără contract**, **Ciornă**, **Emis**, **Trimis**, **Primit** sau **Semnat**.

Două situații cer acțiunea ta:

- **Primit**: firma a încărcat exemplarul semnat prin linkul din email. Deschide oferta, verifică exemplarul și confirmă-l (vezi [Exemplarul semnat](/clienti/contract/#exemplarul-semnat)).
- **link expirat**, lângă data unui contract **Trimis**: firma nu mai poate încărca exemplarul semnat. Trimite contractul din nou (vezi [Cât timp funcționează linkul](/clienti/contract/#cât-timp-funcționează-linkul)).

Pentru regulile de căutare, filtrare și ordonare din listă, vezi [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/). Nu poți căuta după numele persoanei de contact, iar pe tabul **Arhivate** poți căuta, dar nu și filtra.

## Transformarea în client

Când firma devine client, apasă **Transformă în client…** din pagina ofertei sau din meniul rândului din listă.

Firma trece în **Clienți**, unde o vede toată echipa, cu datele firmei și persoana de contact. Contractul și notițele rămân vizibile doar adminilor. Și fișierele rămân doar pentru admini, până când un admin debifează **Doar pentru admini** în meniul fișierului. Transformarea nu poate fi anulată.

Poți transforma oferta în client și înainte să atașezi sau să confirmi exemplarul semnat al contractului. Contractul trece în secțiunea **Contract** a clientului, unde îl poți continua. O ofertă arhivată nu poate fi transformată până nu o reactivezi.

## Arhivarea și planul Start

Dacă discuția nu mai continuă, arhivează oferta cu **Arhivează…**. Ea trece în **Arhivate**, își păstrează CUI-ul și o poți reactiva oricând cu **Reactivează…**.

Ofertele fac parte din planul **Profesional** și din perioada de probă (vezi [Planuri și trepte de lucrători](/organizatie/abonament/#planuri-și-trepte-de-lucrători)). Pe planul **Start**:

- citești și descarci ofertele de până acum, cu contractele și fișierele lor;
- poți arhiva, reactiva și transforma în clienți ofertele existente;
- nu poți adăuga oferte noi și nu le poți modifica datele, fișierele, notițele ori contractul.

După ce transformi o ofertă în client, lucrezi la contractul ei în **Contract** pe orice plan.
