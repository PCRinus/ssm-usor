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
  - apps/app/src/features/work-accidents/statements/medical-declaration.tsx
  - apps/portal/src/features/work-accidents/statement-form.tsx
  - apps/api/src/modules/work-accidents/cases.ts
  - apps/api/src/modules/work-accidents/registers.ts
  - packages/contracts/src/work-accidents.ts
  - supabase/migrations/20261209200000_work_accident_routes_endings.sql
  - supabase/migrations/20261209210000_work_accident_registers.sql
---

## Actele cerute de inspector

Dacă traseul este **ITM**, pregătești comunicarea, procesul-verbal al modificărilor la fața locului când este cazul și documentele solicitate pentru cercetare. Organul care cercetează poate cere acte și probe, iar angajatorul pune la dispoziție documentele (H.G. nr. 1425/2006, art. 118 alin. (1)). În **Actele cerute de inspector**, folosește **Încarcă un act** și înregistrează ce ai trimis.

**În caz de deces, trimite fișele individuale de instruire SSM în original.** Predă originalele pe hârtie pentru fișele întocmite pe hârtie și pe suport electronic pentru cele întocmite și semnate electronic (H.G. nr. 1425/2006, art. 122 alin. (1) lit. k)).

## Procesul-verbal de cercetare de la ITM

Când primești procesul-verbal întocmit de inspectorat, alege **Încarcă procesul-verbal ITM** și trece numărul și data primirii. Dacă angajatorul trebuie să completeze FIAM, termenul de trei zile lucrătoare curge de la primirea procesului-verbal (H.G. nr. 1425/2006, art. 140 alin. (2) lit. b)). Pentru un incident periculos, înregistrează incidentul în registrul din anexa nr. 16 (H.G. nr. 1425/2006, art. 135 alin. (1) și art. 141 alin. (1) lit. b)).

## Persoană dispărută

Păstrează cazul deschis. Când împrejurările îndreptățesc presupunerea decesului, dosarul de cercetare rămâne la ITM care a cercetat până la hotărârea judecătorească. După completare, ITM îl înaintează Inspecției Muncii pentru avizare (H.G. nr. 1425/2006, art. 126 alin. (2)).

După ce hotărârea care declară decesul rămâne definitivă, angajatorul persoanei dispărute comunică imediat ITM numărul și data hotărârii. Accidentul se înregistrează ca mortal, cu data decesului din hotărâre (H.G. nr. 1425/2006, art. 138 alin. (1)–(3)).

În **Ce s-a întâmplat**, alege **Modifică**, bifează **Hotărârea judecătorească de declarare a decesului este definitivă** și salvează. La **Persoanele implicate**, actualizează urmarea la **Deces**. Pentru victima pe care o înregistrează clientul, continuă cu **FIAM** și **Registrele clientului** pe traseul **ITM**. Verifică data decesului din hotărâre când pregătești FIAM și registrele.

## Accident ușor

Un accident ușor înseamnă **leziuni superficiale care necesită numai primele îngrijiri medicale** și **incapacitate de muncă mai scurtă de trei zile** (Legea nr. 319/2006, art. 5 lit. q)). Comunică evenimentul și încheie traseul cu înregistrarea în registrul din anexa nr. 17 (H.G. nr. 1425/2006, art. 108 alin. (1) și art. 141 alin. (1) lit. c)).

Pe traseul **Fără comisie (accident ușor)** nu există pasul **FIAM**. Într-un dosar pe traseul **Comisia angajatorului** sau **ITM**, FIAM se pregătește doar pentru victimele înregistrate de client care nu au urmarea **Accident ușor**.

## Procesul-verbal al accidentului ușor

În **Procesul-verbal al accidentului ușor**, folosește **Încarcă procesul-verbal** dacă ai întocmit unul. Încarcă-l ca PDF, imagine JPEG sau PNG ori document Word .docx, ca să poată intra în dosarul pentru ITM. Verifică practica inspectoratului competent. De exemplu, ITM Argeș cere cercetarea în comisie și depunerea dosarului pentru avizare. [Îndrumarea ITM Argeș](https://www.inspectiamuncii.ro/web/itm-arges/mass-media/-/asset_publisher/6RY3p6MRCQCs/content/respectarea-prevederilor-legale-privind-cercetarea-accidentelor-usoa-1)

În datele evenimentului, bifează **S-au luat declarațiile** dacă ai declarații și **ITM a cerut dosarul de cercetare** dacă ai primit această cerere. Fiecare bifă adaugă pasul corespunzător în dosar. Când **ITM a cerut dosarul de cercetare** este bifat, în **Dosarul cerut de ITM** poți genera, emite și descărca dosarul numerotat cu procesul-verbal al accidentului ușor, comunicarea, declarațiile, probele și fișele de instruire, fără semnături de comisie pe pagini.

Bifează **S-au luat declarațiile** ca să apară pasul **Declarații**, de unde ceri sau încarci declarațiile. Pe traseul **Fără comisie (accident ușor)**, declarația poate fi pusă în dosar și poza actului de identitate poate fi deschisă doar de specialistul care a cerut declarația; odată pusă în dosar, intră în dosarul cerut de ITM și devine disponibilă lucrătorului în portal. Când un dosar care are deja declarații trece pe traseul **Fără comisie (accident ușor)**, bifa se pune singură; o declarație semnată anterior pe formularul comisiei (sau pe cel de accident ușor, dacă dosarul trece ulterior în cercetarea comisiei) trebuie anulată și cerută din nou pe formularul traseului curent. Cât timp dosarul are declarații neanulate, bifa nu se poate scoate: anulează mai întâi declarațiile.

## Declarația lucrătorului

Dacă lucrătorul îți prezintă un certificat medical cu cod **accident de muncă**, alege **De la un certificat medical** în **Cum începe dosarul** și încarcă certificatul. Cere lucrătorului o declarație scrisă despre data, locul, modul și împrejurările evenimentului (H.G. nr. 1425/2006, art. 134 alin. (1)).

În pasul **Declarația lucrătorului**, ai două opțiuni.

- **Cere declarația**. Lucrătorul primește cererea pe email sau prin SMS. Dacă încă nu are acces la portal, primește întâi invitația. În portal descrie evenimentul, confirmă datele afișate și semnează cu un cod, după ce [acordul de semnare electronică](/clienti/angajati/portal-si-act-aditional/#actul-adițional-privind-semnarea-electronică) care acoperă declarațiile a intrat în vigoare.
- **Încarcă declarația pe hârtie**. Încarcă scanarea declarației scrise și semnate de mână și păstrează originalul. Aplicația oferă doar încărcarea pe hârtie dacă persoana lucrează la altă firmă, nu mai este lucrător activ al clientului, nu are email sau telefon ori și-a retras acordul de semnare electronică. În perioada de probă, ia declarația pe hârtie și de la lucrătorul care poate primi codul doar prin SMS.

După ce primești declarația, verifică împrejurările. Dacă evenimentul s-a produs în afara procesului de muncă, a îndatoririlor de serviciu și a deplasării în timpul și pe traseul normal dintre domiciliu și locul de muncă, alege **Arhivează declarația**. Păstrează declarația originală împreună cu o copie a certificatului medical. Dosarul se închide cu starea **Declarație arhivată**. În celelalte situații, continuă cu [comunicarea evenimentului](/clienti/accidente-de-munca/#comunicarea-evenimentului) și cu cercetarea, după caz (H.G. nr. 1425/2006, art. 134 alin. (2)).

## Redeschiderea dosarului

Dacă după încheiere se schimbă urmările pentru o victimă, alege **Redeschide dosarul** și actualizează datele victimei. Actele deja emise rămân în istoric. Dacă după incapacitatea temporară survine invaliditatea confirmată sau decesul, ITM de la locul evenimentului completează dosarul și întocmește un nou proces-verbal de cercetare (H.G. nr. 1425/2006, art. 121 alin. (1)).

Când actualizezi urmarea de la **Incapacitate temporară de muncă** sau **Invaliditate evidentă** la **Invaliditate confirmată** ori **Deces**, dosarul trece pe traseul **ITM**. Se reiau **Actele cerute de inspector**, **Procesul-verbal de cercetare de la ITM**, **FIAM**, **Anexa FIAM**, după caz, și **Registrele clientului**. Rândul bazat pe FIAM anterior rămâne în registru până la avizarea noului FIAM, trimis după ce ai înregistrat noul proces-verbal. Data primirii procesului-verbal trebuie să fie cel târziu data trimiterii FIAM. La alte redeschideri, rândul reflectă datele curente la următoarea generare a registrelor.

Folosește **Nu este accident de muncă** la încheiere când aceasta este concluzia cercetării consemnată în procesul-verbal. Acesta consemnează și măsurile de prevenire a unor cazuri asemănătoare (H.G. nr. 1425/2006, art. 130).
