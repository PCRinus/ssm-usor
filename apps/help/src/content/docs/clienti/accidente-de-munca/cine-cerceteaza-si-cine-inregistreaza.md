---
title: Cine cercetează și cine înregistrează
description: Cine cercetează evenimentul, cum numești comisia, ce angajator înregistrează fiecare victimă și când intră dosarul în registre.
sidebar:
  order: 1
topics:
  - id: accidente.cine-cerceteaza
    heading: Cum alegi cine cercetează
  - id: accidente.comisie
    heading: Decizia de numire a comisiei
  - id: accidente.cine-inregistreaza
    heading: Cine înregistrează fiecare victimă
  - id: accidente.registre
    heading: Registrele clientului
sources:
  - docs/architecture/adr-050-work-accidents.md
  - apps/app/src/features/work-accidents/intake-dialog.tsx
  - apps/app/src/features/work-accidents/case-facts-dialog.tsx
  - apps/app/src/features/work-accidents/victim-dialog.tsx
  - apps/app/src/features/work-accidents/commission-block.tsx
  - apps/app/src/features/work-accidents/steps/simple-steps.tsx
  - apps/app/src/features/work-accidents/work-accident-labels.ts
  - apps/api/src/modules/work-accidents/cases.ts
  - apps/api/src/modules/work-accidents/registers.ts
  - packages/contracts/src/work-accidents.ts
  - packages/document-engine/src/event-registers.ts
  - supabase/migrations/20261209200000_work_accident_routes_endings.sql
  - supabase/migrations/20261209210000_work_accident_registers.sql
---

## Cum alegi cine cercetează

Aplicația propune **ITM** pentru invaliditate evidentă sau confirmată, deces, incident periculos, persoană dispărută ori când adaugi cel puțin 3 victime. Verifică dacă este accident colectiv: cel puțin 3 persoane accidentate în același timp și din aceeași cauză (Legea 319/2006, art. 29 alin. (1) lit. b) și art. 31 lit. d)).

Dacă toate victimele au urmarea **Accident ușor**, propune **Fără comisie (accident ușor)**. În celelalte cazuri propune **Comisia angajatorului**.

Bifează **Cercetează ITM** și în următoarele situații:

- incapacitate temporară de muncă a unui lucrător al unui angajator persoană fizică (Legea 319/2006, art. 29 alin. (1) lit. b));
- printre victime sunt cetățeni străini aflați în îndeplinirea sarcinilor de serviciu, lucrători ai unor angajatori străini (HG 1425/2006, art. 116 alin. (1¹) lit. b)–c) și alin. (1²)).

Un accident colectiv produs de un eveniment deosebit, cum ar fi o avarie sau o explozie, îl cercetează **Inspecția Muncii** (Legea 319/2006, art. 29 alin. (1) lit. c)). Traseul din aplicație rămâne **ITM**. Urmează indicațiile autorității care cercetează.

## Decizia de numire a comisiei

Incapacitatea temporară de muncă de cel puțin 3 zile calendaristice consecutive, confirmată prin documente medicale, o cercetează de regulă angajatorul victimei (HG 1425/2006, art. 2 pct. 5 și art. 116 alin. (1)–(1²)).

Angajatorul numește de îndată, prin decizie scrisă, o comisie de cel puțin 3 persoane. Din ea face parte lucrătorul desemnat sau un reprezentant al serviciului intern ori extern de prevenire și protecție cu pregătirea cerută. Membrii trebuie să aibă pregătire tehnică corespunzătoare. Ei nu pot fi persoane care au organizat ori au condus locul de muncă unde s-a produs evenimentul sau au avut răspundere în producerea evenimentului (HG 1425/2006, art. 116 alin. (2)–(4)).

Dacă victimele au angajatori diferiți, angajatorul pe teritoriul căruia s-a produs evenimentul numește comisia, cu reprezentanți ai tuturor angajatorilor victimelor (HG 1425/2006, art. 116 alin. (6)). Pentru accidentele de circulație cu transport asigurat de angajator, vezi [Mijloacele de transport](/clienti/angajati/adaugare-si-editare/#mijloacele-de-transport).

Completează comisia în pasul **Decizia de numire a comisiei**, verifică documentul și dă-l angajatorului la semnat.

## Cine înregistrează fiecare victimă

Verifică câmpul **Înregistrează accidentul** pentru fiecare victimă. Aplicația propune **Clientul** pentru lucrătorii lui și **Angajatorul persoanei** pentru persoanele din afară. Dacă alegi **Alt angajator**, scrie-i denumirea. FIAM și rândurile din registrele clientului se pregătesc numai pentru victimele înregistrate de client.

Regula este că accidentul îl înregistrează angajatorul victimei, pe baza procesului-verbal de cercetare (HG 1425/2006, art. 135 alin. (1)–(2)). Pentru servicii prestate în baza unui contract, a unei comenzi sau a altui document legal în unitatea altui angajator, accidentul se înregistrează potrivit clauzelor despre înregistrare din document. Dacă acestea lipsesc, sunt insuficiente ori contravin normelor, înregistrează angajatorul găsit răspunzător prin cercetare. Pentru un accident în timpul stagiului de practică profesională, înregistrează angajatorul la care se face practica (HG 1425/2006, art. 136 alin. (1), (2) și (5)).

## Registrele clientului

Cu **Deschide documentul 7.1** ajungi la registrele din **Documentație SSM**. Dacă pasul **Registrele clientului** arată că documentul are date anterioare, generează-l din nou.

Legea prevede patru registre (HG 1425/2006, art. 141 alin. (1)–(2)). Aplicația adaugă rândurile astfel:

- **Anexa 15**: un rând pentru fiecare persoană accidentată înregistrată de client, după ce consemnezi avizarea FIAM de către ITM.
- **Anexa 18**: dintre persoanele din anexa 15, cele cu cel puțin 4 zile lucrătoare de incapacitate temporară. Zilele se numără din perioadele consemnate, fără ziua accidentului. O perioadă deschisă se numără până azi.
- **Anexele 16 și 17**: incidentul periculos sau accidentul ușor intră după ce închizi dosarul ca **Înregistrat**, inclusiv accidentele ușoare din dosarele comisiei sau ale ITM.

Rubricile fără date rămân goale, ca să le completezi de mână. După rândurile din aplicație urmează rânduri libere pentru evidența pe hârtie.

### Actualizarea după redeschidere

După redeschidere, rândul din registru preia datele actuale la următoarea generare.

Dacă schimbi urmarea din **Incapacitate temporară de muncă** sau **Invaliditate evidentă** în **Invaliditate confirmată** ori **Deces**, registrul păstrează rândul bazat pe FIAM anterior până la avizarea noului FIAM. Pentru actualizare, noul proces-verbal de la ITM trebuie înregistrat înainte de trimiterea FIAM, cu data primirii cel târziu data trimiterii FIAM. Vezi [Redeschiderea dosarului](/clienti/accidente-de-munca/cazuri-si-urmari-speciale/#redeschiderea-dosarului).
