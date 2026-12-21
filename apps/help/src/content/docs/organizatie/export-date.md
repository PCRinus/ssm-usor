---
title: Exportul de date
description: Cum descarci datele organizației într-o singură arhivă .zip, ce intră și ce rămâne afară, cât durează pregătirea și cât timp rămâne disponibilă.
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
---

Din **Organizație**, la tabul **Export date** (după **Raport ITM**), poți descărca datele organizației într-un singur fișier `.zip`, ca să le păstrezi la tine sau la încetarea abonamentului.

Tabul îl văd și îl folosesc doar adminii organizației. Exportul funcționează în orice plan, în perioada de probă și în cele 30 de zile în care contul este doar pentru citire (vezi [Contul doar pentru citire](/organizatie/abonament/#contul-doar-pentru-citire)).

## Arhiva organizației

Alegi ce intră în arhivă bifând tipurile de date de care ai nevoie. Implicit sunt bifate toate, în afară de **Ofertele**:

- **Documentația clienților**: pentru fiecare client, documentele SSM și SU: PDF-ul de la emitere, fișierul Word cu anexe și exemplarul semnat, dacă ai încărcat unul. Intră doar **versiunea în vigoare** a fiecărui document (ultima revizie emisă); reviziile mai vechi rămân afară. Un document care nu a fost emis niciodată intră ca fișier Word marcat „ciornă”, ca să nu pierzi munca începută.
- **Lucrătorii**: pentru fiecare client, registrul lucrătorilor și istoricul instruirilor, ca fișiere CSV. Pentru fiecare lucrător: cea mai recentă versiune a fișelor SSM și SU semnate electronic, ca PDF semnat, împreună cu dovada semnăturilor în format CSV (inclusiv semnăturile anulate); cea mai recentă versiune a fișelor de test, cu dovada semnării atunci când au fost semnate electronic; actul adițional privind semnarea electronică, cu dovada semnării electronice sau cu scanarea lui, dacă a fost semnat pe hârtie; fișa de luare la cunoștință a atribuțiilor SSM, ca scanare încărcată. Fișele semnate doar pe hârtie nu se generează în arhivă: istoricul instruirilor intră în CSV, iar originalul semnat pe hârtie rămâne la angajator. O scanare care se află și la fișierele clientului intră aici, fără să se dubleze; dacă debifezi **Lucrătorii**, intră la **Fișierele încărcate**.
- **Fișierele încărcate**: pentru fiecare client, fișierele încărcate la el, așa cum au fost încărcate, și contractul de prestări servicii (varianta emisă și exemplarul semnat, dacă a venit înapoi).
- **Accidentele de muncă**: pentru fiecare client, câte un folder pentru fiecare eveniment înregistrat, cu documentele și probele lui. Fotografiile de buletin nu intră în arhivă.
- **Rapoartele ITM**: fiecare raport semestrial de activitate pregătit în aplicație, împreună cu fișierul lui (inclusiv pentru rapoartele semnate de mână).
- **Biblioteca ta**: instrucțiunile proprii ale organizației, ca fișiere Word, și biblioteca de evaluări de risc și de teste, în format CSV.
- **Planurile de evacuare**: pentru fiecare client, planurile de evacuare salvate, ca fișiere PDF.
- **Facturile**: facturile abonamentului, ca fișiere PDF, la fel ca în tabul **Abonament**. Dacă o factură nu are încă PDF-ul pregătit, lipsește din arhivă și e trecută în cuprinsul ei.
- **Ofertele** _(nebifată implicit)_: pentru fiecare ofertă, datele firmei, persoanele de contact și notițele în format CSV, fișierele încărcate și contractul ei. Pe planul Start, ofertele existente se exportă la fel.

Arhiva cuprinde și un fișier text de cuprins cu organizația, data, cine a cerut arhiva, ce ai bifat, câte fișiere conține și ce a lipsit, dacă e cazul.

### Ce rămâne mereu afară

Nu intră în arhivă jurnalul de activitate (audit), Radar, importurile AI și copiile lor, contoarele de consum și conturile sau setările membrilor. Acestea țin de funcționarea aplicației, nu de documentația organizației.

### Clienții arhivați și lucrătorii plecați

Implicit intră doar clienții activi și lucrătorii actuali (și, dacă ai bifat **Ofertele**, doar ofertele active).

Dacă bifezi **Adaugă și clienții arhivați și lucrătorii plecați**, în arhivă intră și clienții arhivați (într-un folder separat), lucrătorii plecați și ofertele arhivate.

## Pregătirea și descărcarea

Apasă **Pregătește arhiva**. Pregătirea durează câteva minute, în funcție de câte documente și fișiere ai. Nu trebuie să rămâi pe pagină: o poți închide, iar când arhiva e gata primești un email.

Emailul pleacă doar la adminul care a cerut arhiva (dacă are în continuare rolul de admin). Linkul din email deschide pagina **Export date**, nu fișierul direct: descărcarea cere autentificarea unui admin, deoarece arhiva conține date personale și de sănătate ale lucrătorilor (de exemplu grupa sanguină). Astfel, un email redirecționat nu permite altcuiva să descarce datele.

Dacă pregătirea nu reușește, primești un email care te anunță. Dacă nu aveai o arhivă gata, pagina îți permite să încerci din nou cu aceeași selecție sau să o schimbi. Dacă aveai una, pagina o arată din nou, cu un mesaj că cea nouă nu a reușit, iar din **Pregătește o arhivă nouă** poți încerca din nou.

## Valabilitate și o singură arhivă odată

Arhiva rămâne disponibilă **7 zile** de când e gata. După cele 7 zile se șterge automat, iar pe pagină poți pregăti una nouă.

Dacă organizația se află în perioada doar pentru citire și datele urmează să se șteargă mai devreme de 7 zile, arhiva expiră odată cu ștergerea datelor contului. Dacă reactivezi abonamentul înainte de ștergere, arhiva păstrează cele 7 zile întregi.

Organizația are **o singură arhivă odată**. Cât timp se pregătește una nouă, cea veche nu mai apare pe pagină. Când arhiva nouă e gata, o înlocuiește pe cea veche. Dacă pregătirea nu reușește, pagina îți arată din nou arhiva veche, până la data la care expiră. Nu există o listă de arhive vechi.

## Fișierele CSV în Excel

Tabelele din arhivă — registrul lucrătorilor, istoricul instruirilor, dovezile de semnătură, biblioteca de riscuri și teste și datele ofertelor — sunt salvate în format CSV, pregătite pentru Excel configurat în limba română: se deschid direct pe coloane, cu toate diacriticele păstrate.
