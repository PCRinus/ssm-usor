---
title: Cazuri și urmări speciale
description: Ce faci când cercetează ITM, când ai un accident ușor, când pornești de la un certificat medical sau când se schimbă urmările.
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
  - apps/api/src/modules/work-accidents/cases.ts
  - packages/contracts/src/work-accidents.ts
---

## Actele cerute de inspector

Dacă traseul este **ITM**, pregătești comunicarea, procesul-verbal al modificărilor la fața locului când este cazul și documentele solicitate pentru cercetare. Organul care cercetează poate cere acte și probe, iar angajatorul pune la dispoziție documentele (H.G. nr. 1425/2006, art. 118 alin. (1)). În **Actele cerute de inspector**, folosește **Încarcă un act** și înregistrează ce ai trimis.

**În caz de deces, trimite fișele individuale de instruire SSM în original.** Predă originalele pe hârtie pentru fișele întocmite pe hârtie și pe suport electronic pentru cele întocmite și semnate electronic (H.G. nr. 1425/2006, art. 122 alin. (1) lit. k)).

## Procesul-verbal de cercetare de la ITM

Când primești procesul-verbal întocmit de inspectorat, alege **Încarcă procesul-verbal ITM** și trece numărul și data primirii. Dacă angajatorul trebuie să completeze FIAM, termenul de trei zile lucrătoare curge de la primirea procesului-verbal (H.G. nr. 1425/2006, art. 140 alin. (2) lit. b)). Pentru un incident periculos, înregistrează incidentul în registrul din anexa nr. 16 (H.G. nr. 1425/2006, art. 135 alin. (1) și art. 141 alin. (1) lit. b)).

## Persoană dispărută

Păstrează cazul deschis. Când împrejurările îndreptățesc presupunerea decesului, dosarul de cercetare rămâne la ITM care a cercetat până la hotărârea judecătorească. După completare, ITM îl înaintează Inspecției Muncii pentru avizare (H.G. nr. 1425/2006, art. 126 alin. (2)).

După ce hotărârea care declară decesul rămâne definitivă, angajatorul persoanei dispărute comunică imediat ITM numărul și data hotărârii. Accidentul se înregistrează ca mortal, cu data decesului din hotărâre (H.G. nr. 1425/2006, art. 138 alin. (1)–(3)).

## Accident ușor

Un accident ușor înseamnă **leziuni superficiale care necesită numai primele îngrijiri medicale** și **incapacitate de muncă mai scurtă de trei zile** (Legea nr. 319/2006, art. 5 lit. q)). Comunică evenimentul și încheie traseul cu înregistrarea în registrul din anexa nr. 17 (H.G. nr. 1425/2006, art. 108 alin. (1) și art. 141 alin. (1) lit. c)). Aplicația afișează pasul **FIAM** pentru accidentele de muncă pe care le înregistrează clientul.

## Procesul-verbal al accidentului ușor

În **Procesul-verbal al accidentului ușor**, folosește **Încarcă procesul-verbal** dacă ai întocmit unul. Verifică practica inspectoratului competent. De exemplu, ITM Argeș cere cercetarea în comisie și depunerea dosarului pentru avizare. [Îndrumarea ITM Argeș](https://www.inspectiamuncii.ro/web/itm-arges/mass-media/-/asset_publisher/6RY3p6MRCQCs/content/respectarea-prevederilor-legale-privind-cercetarea-accidentelor-usoa-1)

În datele evenimentului, bifează **S-au luat declarațiile** dacă ai declarații și **ITM a cerut dosarul de cercetare** dacă ai primit această cerere. Fiecare bifă adaugă pasul corespunzător în dosar.

## Declarația lucrătorului

Dacă lucrătorul îți prezintă un certificat medical cu cod **accident de muncă**, alege **De la un certificat medical** în **Cum începe dosarul** și încarcă certificatul. Cere o declarație scrisă despre data, locul, modul și împrejurările evenimentului (H.G. nr. 1425/2006, art. 134 alin. (1)). Când vezi **În curând** la pasul **Declarația lucrătorului**, ia declarația pe hârtie și păstrează originalul. Cât timp pasul arată **În curând**, **Arhivează declarația** nu apare în dosar.

Pe baza declarației, urmează comunicarea și cercetarea, după caz. Dacă reiese că evenimentul a avut loc în afara procesului de muncă, a îndatoririlor de serviciu și a deplasării în timpul și pe traseul normal dintre domiciliu și locul de muncă, folosește **Arhivează declarația**. Păstrează declarația în original și o copie a certificatului medical în dosarul cu starea **Declarație arhivată** (H.G. nr. 1425/2006, art. 134 alin. (2)).

## Redeschiderea dosarului

Dacă după încheiere se schimbă urmările pentru o victimă, alege **Redeschide dosarul** și actualizează datele victimei. Actele deja emise rămân în istoric. Dacă după incapacitatea temporară survine invaliditatea confirmată sau decesul, ITM de la locul evenimentului completează dosarul și întocmește un nou proces-verbal de cercetare (H.G. nr. 1425/2006, art. 121 alin. (1)).

Folosește **Nu este accident de muncă** la încheiere când aceasta este concluzia cercetării consemnată în procesul-verbal. Acesta consemnează și măsurile de prevenire a unor cazuri asemănătoare (H.G. nr. 1425/2006, art. 130).
