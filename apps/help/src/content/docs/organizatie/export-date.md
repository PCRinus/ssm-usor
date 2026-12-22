---
title: Exportul de date
description: Ce intră în arhiva .zip a organizației, ce rămâne afară, cât durează pregătirea și cât timp o poți descărca.
topics:
  - id: organizatie.export-date
    heading: Arhiva organizației
sources:
  - docs/architecture/adr-029-billing-plans-and-trials.md
  - packages/contracts/src/organization-exports.ts
  - apps/app/src/routes/_authenticated/organizatie/export-date.tsx
  - apps/app/src/features/organization-exports/organization-export-page.tsx
  - apps/app/src/features/organization-exports/format.ts
  - apps/app/src/features/organization-exports/api.ts
  - apps/app/src/features/organization/organization-sections.ts
  - apps/api/src/modules/organization-exports/collect/*.ts
  - apps/api/src/modules/organization-exports/notifications.ts
  - apps/api/src/modules/organization-exports/expiry.ts
---

Din **Organizație** › **Export date** descarci datele organizației într-o singură arhivă `.zip`, ca să le păstrezi la tine sau la încetarea abonamentului.

Tabul este vizibil doar pentru adminii organizației. Exportul funcționează în orice plan, în perioada de probă și în perioada [doar pentru citire](/organizatie/abonament/#contul-doar-pentru-citire).

## Arhiva organizației

Bifează tipurile de date pe care le incluzi. Implicit sunt bifate toate, în afară de **Ofertele**. Arhiva cuprinde și un fișier text de cuprins cu selecția făcută, numărul de fișiere și ce a lipsit.

### Clienți și lucrători

- **Documentația clienților**: documentele SSM și SU (PDF-ul emis, fișierul Word cu anexe și exemplarul semnat, dacă există). Intră doar ultima revizie emisă, fără reviziile mai vechi. Un document care nu a fost emis intră ca fișier Word marcat „ciornă”.
- **Lucrătorii**: registrul lucrătorilor și istoricul instruirilor (CSV). Pentru fiecare lucrător intră:
  - fișele SSM și SU semnate electronic, inclusiv cele anulate, cu dovada semnăturilor;
  - fișele de test, iar pentru cele semnate electronic și dovada semnării;
  - actul adițional, cu dovada semnării electronice sau cu scanarea lui, și retragerea, dacă există;
  - ultima fișă de atribuții SSM scanată.

  Fișele semnate doar pe hârtie nu se generează. Istoricul lor intră în CSV, iar originalul rămâne la angajator. O scanare care este și în fișierele clientului intră o singură dată, aici. Dacă debifezi **Lucrătorii**, intră la **Fișierele încărcate**.

- **Fișierele încărcate**: fișierele clientului și contractul de prestări servicii.

### Accidente, rapoarte, bibliotecă, facturi și oferte

- **Accidentele de muncă**: centralizatorul și câte un folder pentru fiecare eveniment, cu documentele, declarațiile (fără cele anulate), probele și trimiterile. Fotografiile de buletin nu intră.
- **Rapoartele ITM**: centralizatorul și fiecare raport semestrial pregătit, cu fișierul lui (Word sau Excel) și PDF-ul semnat cu dovada semnăturilor, ori PDF-ul nesemnat.
- **Biblioteca ta**: ultima versiune a instrucțiunilor proprii (Word), biblioteca de evaluări de risc (CSV) și banca de întrebări (CSV).
- **Planurile de evacuare**: planurile salvate, ca fișiere PDF.
- **Facturile**: facturile abonamentului (PDF). O factură fără PDF pregătit lipsește și este trecută în cuprins.
- **Ofertele** _(nebifată implicit)_: datele firmei, contactele și notițele (CSV), fișierele încărcate și contractul. Pe **Start**, ofertele existente se exportă la fel.

### Ce rămâne afară și clienții arhivați

Nu intră în arhivă jurnalul de audit, Radar, importurile AI și copiile lor, contoarele de consum și conturile ori setările membrilor.

Implicit intră doar clienții activi, lucrătorii actuali și ofertele active. Bifează **Adaugă și clienții arhivați și lucrătorii plecați** ca să incluzi clienții arhivați (într-un folder separat), lucrătorii plecați și ofertele arhivate.

## Pregătirea și descărcarea

Apasă **Pregătește arhiva**. Pregătirea durează câteva minute și poți închide pagina. Când arhiva este gata, primești un email.

Emailul pleacă doar la adminul care a cerut arhiva, dacă are în continuare rolul de admin. Linkul din email deschide pagina **Export date**, nu fișierul direct. Descărcarea cere autentificarea unui admin, pentru că arhiva conține date personale și de sănătate ale lucrătorilor, de exemplu grupa sanguină.

Dacă pregătirea eșuează, primești un email. Dacă aveai deja o arhivă gata, aceasta reapare pe pagină până expiră și poți încerca din nou cu **Pregătește o arhivă nouă**.

## Valabilitate și fișierele CSV

Arhiva rămâne disponibilă **7 zile** de când este gata, apoi se șterge automat. Dacă ești în perioada doar pentru citire și datele contului se șterg mai devreme de 7 zile, arhiva expiră la acea dată. Dacă reactivezi abonamentul înainte de ștergere, arhiva păstrează cele 7 zile întregi.

Organizația are **o singură arhivă odată**. Cât timp se pregătește una nouă, cea veche nu mai apare pe pagină, iar când cea nouă este gata o înlocuiește.

Fișierele CSV sunt pregătite pentru Excel configurat în limba română: se deschid direct pe coloane, cu diacriticele păstrate.
