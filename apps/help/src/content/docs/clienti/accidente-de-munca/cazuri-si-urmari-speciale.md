---
title: Cazuri și urmări speciale
description: Ce faci când cercetează ITM, la un accident ușor, când pornești de la un certificat medical sau când se schimbă urmările.
sidebar:
  order: 5
topics:
  - id: accidente.actele-cerute-de-inspector
    heading: Actele cerute de inspector
  - id: accidente.proces-verbal-itm
    heading: Procesul-verbal de cercetare de la ITM
  - id: accidente.persoana-disparuta
    heading: Persoană dispărută
  - id: accidente.accident-usor
    heading: Accident ușor
  - id: accidente.proces-verbal-accident-usor
    heading: Procesul-verbal al accidentului ușor
  - id: accidente.certificat-medical
    heading: Declarația lucrătorului
  - id: accidente.redeschidere
    heading: Redeschiderea dosarului
sources:
  - docs/architecture/adr-050-work-accidents.md
  - apps/app/src/features/work-accidents/intake-dialog.tsx
  - apps/app/src/features/work-accidents/case-facts-dialog.tsx
  - apps/app/src/features/work-accidents/evidence-section.tsx
  - apps/app/src/features/work-accidents/steps/simple-steps.tsx
  - apps/app/src/features/work-accidents/steps/date-steps.tsx
  - apps/app/src/features/work-accidents/case-ending-actions.tsx
  - apps/app/src/features/work-accidents/statements/medical-declaration.tsx
  - apps/portal/src/features/work-accidents/statement-form.tsx
  - apps/api/src/modules/work-accidents/cases.ts
  - apps/api/src/modules/work-accidents/registers.ts
  - packages/contracts/src/work-accidents.ts
  - supabase/migrations/20261209200000_work_accident_routes_endings.sql
  - supabase/migrations/20261209210000_work_accident_registers.sql
---

## Actele cerute de inspector

Pe traseul **ITM**, pregătești comunicarea, procesul-verbal al modificărilor la fața locului când este cazul și actele cerute de inspector. Angajatorul este obligat să pună la dispoziție actele cerute, în condițiile legii (HG 1425/2006, art. 118 alin. (1)). În pasul **Actele cerute de inspector**, apasă **Încarcă un act** și consemnează trimiterile.

**În caz de deces, trimite fișele individuale de instruire SSM în original.** Predă originalele pe hârtie pentru fișele pe hârtie și pe suport electronic pentru cele semnate electronic (HG 1425/2006, art. 122 alin. (1) lit. k)).

## Procesul-verbal de cercetare de la ITM

Când primești procesul-verbal de la inspectorat, apasă **Încarcă procesul-verbal ITM** și scrie numărul și data primirii. Dacă întocmești FIAM, termenul de 3 zile lucrătoare curge din această dată (HG 1425/2006, art. 140 alin. (2) lit. b)). Pentru un incident periculos, înregistrează-l în registrul din anexa 16 (HG 1425/2006, art. 135 alin. (1) și art. 141 alin. (1) lit. b)).

## Persoană dispărută

Păstrează deschis dosarul accidentului din aplicație. Când împrejurările îndreptățesc presupunerea decesului, dosarul de cercetare rămâne la ITM care a cercetat până la hotărârea judecătorească. Apoi se completează și ajunge la Inspecția Muncii pentru avizare (HG 1425/2006, art. 126 alin. (2)).

După ce hotărârea de declarare a decesului rămâne definitivă, angajatorul comunică imediat la ITM numărul și data ei. Accidentul se înregistrează ca mortal, cu data decesului din hotărâre (HG 1425/2006, art. 138 alin. (1)–(3)).

În **Ce s-a întâmplat**, apasă **Modifică** și bifează **Hotărârea judecătorească de declarare a decesului este definitivă**. La **Persoanele implicate**, schimbă urmarea în **Deces**. Pentru o victimă înregistrată de client, continuă cu **FIAM** și **Registrele clientului**, folosind data decesului din hotărâre.

## Accident ușor

Un accident ușor înseamnă leziuni superficiale care necesită numai primele îngrijiri medicale și incapacitate de muncă mai scurtă de 3 zile (Legea 319/2006, art. 5 lit. q)). Comunică evenimentul și înregistrează-l în registrul din anexa 17 (HG 1425/2006, art. 108 alin. (1) și art. 141 alin. (1) lit. c)).

Pe traseul **Fără comisie (accident ușor)** nu se întocmește FIAM. Pe traseele **Comisia angajatorului** și **ITM**, FIAM se pregătește numai pentru victimele înregistrate de client care nu au urmarea **Accident ușor**.

## Procesul-verbal al accidentului ușor

Dacă ai întocmit un proces-verbal, apasă **Încarcă procesul-verbal** și alege un fișier PDF, JPEG, PNG sau Word .docx, ca să poată intra într-un eventual dosar pentru ITM. Verifică practica inspectoratului competent: de exemplu, ITM Argeș cere cercetare în comisie și dosar pentru avizare ([îndrumarea ITM Argeș](https://www.inspectiamuncii.ro/web/itm-arges/mass-media/-/asset_publisher/6RY3p6MRCQCs/content/respectarea-prevederilor-legale-privind-cercetarea-accidentelor-usoa-1)).

În **Ce s-a întâmplat**, poți bifa două opțiuni care adaugă pași în dosar:

- **S-au luat declarațiile**: adaugă pasul **Declarații** (vezi [Pune în dosar o declarație](/clienti/accidente-de-munca/dosarul-de-cercetare/#pune-în-dosar-o-declarație)).
- **ITM a cerut dosarul de cercetare**: adaugă pasul **Dosarul cerut de ITM**. Dosarul nu are semnături de comisie, iar procesul-verbal al accidentului ușor vine după opis.

Cât timp un accident ușor are declarații neanulate, **S-au luat declarațiile** rămâne bifat. Dacă un dosar cu declarații trece pe accident ușor, opțiunea se bifează singură.

## Declarația lucrătorului

Dacă un lucrător aduce un certificat medical cu cod „accident de muncă”, alege **De la un certificat medical** la **Cum începe dosarul** și încarcă-l. Cere o declarație scrisă despre data, locul, modul și împrejurările evenimentului (HG 1425/2006, art. 134 alin. (1)).

- **Cere declarația**: lucrătorul semnează în portal după ce [actul adițional](/clienti/angajati/portal-si-act-aditional/#actul-adițional-privind-semnarea-electronică) pentru declarații intră în vigoare.
- **Încarcă declarația pe hârtie**: păstrează originalul semnat. Doar această opțiune apare pentru persoane din afară, foști lucrători, lucrători fără email sau telefon ori care și-au retras acordul. În perioada de probă, ia declarația pe hârtie dacă codul ar pleca doar prin SMS.

Apasă **Arhivează declarația** dacă evenimentul nu a avut loc în niciuna dintre aceste situații:

- în timpul procesului de muncă;
- în îndeplinirea îndatoririlor de serviciu;
- în timpul și pe traseul normal al deplasării dintre domiciliu și locul de muncă.

Dosarul se închide ca **Declarație arhivată**. Păstrează originalul cu copia certificatului. Altfel, continuă cu [comunicarea evenimentului](/clienti/accidente-de-munca/#comunicarea-evenimentului) și cercetarea (HG 1425/2006, art. 134 alin. (2); vezi [Traseul de deplasare](/clienti/angajati/adaugare-si-editare/#traseul-de-deplasare)).

## Redeschiderea dosarului

Dacă urmările se schimbă după încheiere, apasă **Redeschide dosarul** și actualizează datele victimei. Actele emise anterior rămân în istoric.

Dacă după incapacitatea temporară sau invaliditatea evidentă survin invaliditatea confirmată ori decesul, ITM de la locul evenimentului completează dosarul de cercetare și întocmește un nou proces-verbal de cercetare (HG 1425/2006, art. 121 alin. (1) și (3)). În aplicație, dosarul accidentului trece pe traseul **ITM** și reia pașii acestuia. Pentru cum se actualizează rândul din registru, vezi [Actualizarea după redeschidere](/clienti/accidente-de-munca/cine-cerceteaza-si-cine-inregistreaza/#actualizarea-după-redeschidere).

Alege **Nu este accident de muncă** la încheiere când aceasta este concluzia din procesul-verbal, care consemnează și măsurile de prevenire a unor cazuri asemănătoare (HG 1425/2006, art. 130).
