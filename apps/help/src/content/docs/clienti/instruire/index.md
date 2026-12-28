---
title: Program de instruire și responsabili
description: Programele de instruire periodică SSM și SU, regulile privind fumatul și deșeurile și persoanele responsabile numite prin decizii.
topics:
  - id: instruire.program-ssm
    heading: Instruire SSM
  - id: instruire.program-su
    heading: Instruire SU
  - id: instruire.fumat-si-deseuri
    heading: Fumat și deșeuri
  - id: instruire.persoane-responsabile
    heading: Persoane responsabile
  - id: instruire.responsabilitati
    heading: Responsabilitățile și documentele lor
sources:
  - docs/architecture/adr-005-document-generation.md
  - docs/architecture/adr-010-conditional-documents.md
  - docs/architecture/adr-018-fire-safety-means.md
  - docs/architecture/adr-019-fire-safety-stage-three.md
  - docs/architecture/adr-022-participants-and-the-portal.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - packages/contracts/src/document-data.ts
  - packages/contracts/src/fire-safety.ts
  - packages/contracts/src/training-categories.ts
  - apps/app/src/routes/_authenticated/clienti/$clientId/instruire.tsx
  - apps/app/src/features/training/training-program-card.tsx
  - apps/app/src/features/training/fire-safety-card.tsx
  - apps/app/src/features/training/fire-safety-schema.ts
  - apps/app/src/features/training/schedule-fields.tsx
  - apps/app/src/features/training/schedule-rules.ts
  - apps/app/src/features/training/responsible-persons-card.tsx
  - apps/app/src/features/training/responsible-person-columns.tsx
  - apps/app/src/features/training/responsible-person-dialog.tsx
  - apps/app/src/features/training/responsible-person-schema.ts
---

Pagina **Program de instruire și responsabili** stabilește programele de instruire periodică SSM și SU, regulile privind fumatul și deșeurile și persoanele pe care clientul le numește prin decizii.

## Instruire SSM

Alegi intervalul instruirii periodice pentru fiecare categorie de personal în care clientul are posturi de lucru: **Personal de execuție** și **Tehnico-administrativ și conducători de locuri de muncă**. O categorie fără posturi nu cere interval.

Intervalul maxim este de 6 luni pentru personalul de execuție și de 12 luni pentru personalul tehnico-administrativ (HG 1425/2006, art. 96 alin. (2¹) și alin. (3)). Poți alege mai des. Un post cu interval propriu stabilit în **Posturi și riscuri** apare sub **Posturi cu alt interval**.

La **Calendarul instruirii**, alegi **Prima lună**, **Zilele lunii** între 1 și 31 și **Durata unei instruiri, în minute**: 60, 90 sau 120, cel puțin o oră (HG 1425/2006, art. 80¹). Pentru o singură zi, scrie aceeași zi în ambele câmpuri. Programul intră în decizia **1.1** și în tematica **4.1** și stabilește [termenul următoarei instruiri](/clienti/angajati/instruire/#termenul-următoarei-instruiri).

## Instruire SU

Programul SU este separat de cel SSM. Cât timp nu este salvat, formularul pornește cu durata minimă de 2 ore (OMAI 712/2005, art. 21), cu intervale de 3 luni la execuție și 6 luni la personalul tehnico-administrativ, și cu calendarul de la **Instruire SSM**. Nimic nu se salvează până apeși **Salvează programul**.

Pentru fiecare categorie cu posturi alegi un [interval între 1 și 6 luni](#intervalul-instruirii-su). Durata se alege între 2 și 8 ore. Programul intră în decizia **1.2**, în tematica **3.1** și în [graficul anual de instruire (3.2)](/clienti/documente-su/#graficele-32-și-54).

### Intervalul instruirii SU

Legea stabilește intervalele după felul muncii (OMAI 712/2005, art. 26):

- cel mult o lună, adică 30 de zile, pentru personalul de execuție sau operativ care sprijină serviciile de urgență;
- 1–3 luni, pentru cel care lucrează nemijlocit cu aparate, mașini, utilaje și instalații tehnologice și pentru analiști, cercetători și personalul din laboratoare;
- 3–6 luni, pentru personalul auxiliar din producție, control tehnic, cercetare, proiectare, întreținere și reparații, investiții și transporturi și pentru cel din instituțiile publice;
- 1–6 luni, pentru personalul auxiliar cu atribuții de organizare, conducere și control, pentru conducerea firmei sau a instituției și pentru personalul autorităților publice și al instituțiilor statului.

## Fumat și deșeuri

Secțiunea ține datele cerute de deciziile SU privind fumatul, deșeurile și controlul propriu.

- La **Fumatul**, alege **Interzis în toată unitatea** ori **Permis numai în locuri amenajate**. Documentele SU cer această alegere. Pentru a doua variantă, câmpul opțional **Locul pentru fumat** apare în decizia **1.4**, în instrucțiunile afișate și în fișa **5.2**. Dacă îl lași gol, se scrie doar că locurile sunt marcate „LOC PENTRU FUMAT”.
- **Deșeuri colectate** cere cel puțin un tip de deșeu, cel mult 12, pentru decizia **1.7**. **Firma care preia deșeurile** și **Cine colectează deșeurile** sunt opționale. Dacă **Cine colectează deșeurile** rămâne gol, decizia numește „lucrătorii aflați la program din cadrul unității”.
- **În spațiile clientului lucrează și alte firme (chiriași, prestatori)** apare de la 10 lucrători sau dacă este deja bifată și adaugă controlul trimestrial al acestora în decizia **1.9** și în fișa obiectivului (7.1).

## Persoane responsabile

Aceeași persoană poate avea mai multe responsabilități. Alege un lucrător sau administratorul din **Lucrător**, ori scrie numele și funcția pentru cineva care nu este lucrător. Un lucrător apare o singură dată în listă. Dacă alegi la adăugare pe cineva deja trecut, rolurile bifate se adaugă la cele pe care le are.

La **Punct de lucru**, alege punctul de care răspunde persoana sau lasă **Toate punctele de lucru**. Documentele SU o trec pe fișa acelui loc. Sediul social fără activitate nu poate fi ales.

**Funcția** se copiază din fișa lucrătorului când îl alegi și nu se mai actualizează singură, pentru că o decizie este un act al clientului. Dacă funcția din contract s-a schimbat, în rând apare **În contract: …**. Apasă **Folosește această funcție** ca să o actualizezi.

**Fără persoană numită** arată responsabilitățile cerute de documente care nu au încă pe nimeni. **Scoate din listă** scoate persoana din documentele viitoare, fără să schimbe documentele emise sau lista lucrătorilor.

### Responsabilitățile și documentele lor

- **Conducător al locului de muncă**: face instruirea la locul de muncă și instruirea periodică (HG 1425/2006, art. 91 alin. (1) și art. 96 alin. (1)). Apare în decizia **1.1** și tematica **4.1** SSM și în documentele SU.
- **Echipa de evaluare a riscurilor**: apare în decizia **1.2** SSM.
- **Prim ajutor**: apare în decizia **1.3** SSM, pentru lucrătorii desemnați de angajator (Legea 319/2006, art. 10 alin. (2)).
- **Pericol grav și iminent**: apare în decizia **1.4** SSM, privind oprirea lucrului, evacuarea și anunțarea (Legea 319/2006, art. 11; HG 1425/2006, art. 102–103).
- **Reprezentantul lucrătorilor**: apare în decizia **1.5** SSM, ales de lucrători dintre ei (Legea 319/2006, art. 5 lit. d); HG 1425/2006, art. 52). Este cerut de la 10 lucrători actuali (vezi pragurile în [Documentele care nu se aplică](/clienti/documente-ssm/#documentele-care-nu-se-aplică)). Trebuie să fie lucrător actual și nu poate fi reprezentantul legal, altfel generarea se blochează. Un fost lucrător apare **Nu mai e lucrător** și nu se mai numără.
- **Coordonator privind apărarea împotriva incendiilor** și **Șef echipă de primă intervenție**: apar în decizia **1.1** SU, prin care administratorul stabilește în scris responsabilitățile și organizarea apărării împotriva incendiilor (Legea 307/2006, art. 19 alin. (1) lit. a)).
