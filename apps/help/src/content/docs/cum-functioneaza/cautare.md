---
title: Căutarea în aplicație
description: Cum găsești rapid clienți, oferte, lucrători, pagini și articole de ajutor din bara de sus.
sidebar:
  label: Căutarea
  order: 2
sources:
  - docs/architecture/adr-052-global-search.md
  - apps/app/src/features/search/search-box.tsx
  - apps/app/src/features/search/search-trigger.tsx
  - apps/app/src/features/search/search-shortcut.ts
  - apps/app/src/features/search/pages-registry.ts
  - apps/app/src/features/search/help-search.ts
  - apps/app/src/features/search/match.ts
  - apps/app/src/features/search/recents.ts
---

Caseta de căutare din bara de sus te duce direct la un client, la o ofertă, la un lucrător, la o pagină a aplicației sau la un articol de ajutor, fără să mai treci prin meniu și prin liste.

## Cum o deschizi

- Pe calculator: apasă câmpul **Caută clienți, lucrători, pagini…** din bara de sus sau folosește scurtătura **Cmd+K** (pe Mac) ori **Ctrl+K** (pe Windows și Linux).
- Pe telefon: apasă lupa din bara de sus. Caseta se deschide de jos, iar **Închide** o închide.
- În editorul de documente, **Cmd+K** și **Ctrl+K** rămân pentru inserarea unui link; poți deschide în continuare căutarea din butonul din bara de sus.

În fereastra de pe calculator te muți între rezultate cu săgețile sus și jos, deschizi cu **Enter** și închizi cu **Esc**.

## Ce găsește

Când caseta este goală, vezi **Deschise recent**: ultimele cinci pagini sau înregistrări pe care le-ai deschis din căutare în acest browser.

- Cu **1–2 caractere**, căutarea arată doar paginile aplicației și articolele de ajutor.
- De la **3 caractere** în sus, rezultatele apar grupate în această ordine, fiecare grup doar când are potriviri:
  1. **Clienți** — după denumire, CUI sau localitate. Deschide pagina principală a clientului.
  2. **Oferte** — doar pentru admin, după denumire, CUI sau localitate. Specialiștii nu văd oferte.
  3. **Lucrători** — după nume, prenume sau marcă. Deschide pagina lucrătorului, fără să știi dinainte la ce client lucrează.
  4. **Pagini** — paginile din meniu, secțiunile organizației, **Setări** și secțiunile din ele, **Profil**, **Securitate**, **Confidențialitate**, **Documente** și **Ghiduri**. Când ești pe pagina unui client, apar și secțiunile acelui client; când ești pe pagina unui lucrător, apar și taburile lui.
  5. **Ajutor** — articolele și secțiunile din ajutor, care se deschid în fila de ajutor.

CNP-ul, adresele de email, numerele de telefon și adresele poștale nu intră în căutare.

## Cum potrivește cuvintele

- Fiecare cuvânt pe care îl scrii trebuie să se potrivească. Diacriticele și majusculele nu contează, iar pentru clienți și oferte forma juridică și prefixul „RO” din fața CUI-ului sunt ignorate.
- Cuvintele din litere de cel puțin trei caractere găsesc și scrieri apropiate: dacă scrii „popesku”, căutarea îl găsește pe „Popescu”.
- Numerele — cum sunt CUI-ul și marca — se potrivesc doar exact cum le scrii, ca să nu ajungi la o altă firmă sau la alt lucrător.

## Clienți arhivați și foști lucrători

Căutarea găsește și înregistrările arhivate sau lucrătorii plecați, cu o etichetă lângă nume:

- **Arhivat** pentru un client arhivat și **Arhivată** pentru o ofertă arhivată.
- **Fost lucrător** pentru un lucrător trecut la foști.
- **Client arhivat** pentru un lucrător al unui client arhivat.

## Mai multe rezultate

Fiecare grup de clienți, oferte sau lucrători arată cel mult cinci potriviri. Când există mai multe, ultimul rând al grupului te duce direct în lista respectivă cu căutarea deja completată, de exemplu **Caută „…” în lista de clienți**. Căutarea din liste găsește doar textul scris întocmai, fără scrieri apropiate.
