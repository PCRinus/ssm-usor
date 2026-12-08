---
title: Cine cercetează și cine înregistrează
description: Verifică propunerea aplicației, cine numește comisia și ce angajator înregistrează accidentul pentru fiecare victimă.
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

La **Anunță un eveniment**, verifică propunerea de la **Cercetează**. Aplicația propune **ITM** pentru invaliditate evidentă sau confirmată, deces, incident periculos, persoană dispărută ori când adaugi cel puțin trei victime. Verifică dacă sunt îndeplinite condițiile pentru accident colectiv. Cel puțin trei persoane trebuie să fi fost accidentate în același timp și din aceeași cauză (Legea nr. 319/2006, art. 29 alin. (1) lit. b) și art. 31 lit. d)).

Dacă toate victimele au urmarea **Accident ușor**, aplicația propune **Fără comisie (accident ușor)**. În celelalte situații propune **Comisia angajatorului**. Propunerea urmează datele cunoscute în acel moment. Pentru o excepție, bifează **Cercetează ITM** la deschidere sau când modifici datele evenimentului.

Folosește **Cercetează ITM** și când incapacitatea temporară de muncă privește lucrători ai unui angajator persoană fizică (Legea nr. 319/2006, art. 29 alin. (1) lit. b)) ori când printre victime sunt cetățeni străini care își îndeplineau sarcinile de serviciu și lucrează pentru angajatori străini (H.G. nr. 1425/2006, art. 116 alin. (1¹) lit. b)–c) și alin. (1²)). Pentru un accident colectiv generat de un eveniment deosebit, cum ar fi o avarie sau o explozie, cercetarea revine **Inspecției Muncii**. Alege același traseu în aplicație și urmează indicațiile autorității competente (Legea nr. 319/2006, art. 29 alin. (1) lit. c)).

## Decizia de numire a comisiei

Pentru incapacitate temporară de muncă de cel puțin **trei zile calendaristice consecutive**, confirmată prin documente medicale, cercetarea revine, de regulă, angajatorului victimei (H.G. nr. 1425/2006, art. 2 pct. 5 și art. 116 alin. (1)–(1²)).

Angajatorul numește de îndată, prin decizie scrisă, o comisie de cel puțin trei persoane. Include, după caz, lucrătorul desemnat sau un reprezentant al serviciului intern ori extern de prevenire și protecție, cu pregătirea cerută. Verifică pregătirea tehnică a membrilor și că aceștia nu au organizat ori condus locul de muncă al evenimentului și nu au avut răspundere în producerea lui. Dacă victimele au angajatori diferiți, angajatorul pe teritoriul căruia s-a produs evenimentul numește comisia, cu reprezentanți ai tuturor angajatorilor victimelor (H.G. nr. 1425/2006, art. 116 alin. (2)–(4) și (6)).

Completează comisia în pasul **Decizia de numire a comisiei**, verifică documentul și dă-l angajatorului la semnat.

## Cine înregistrează fiecare victimă

Verifică rubrica **Înregistrează accidentul** pentru fiecare victimă. Aplicația propune **Clientul** pentru lucrătorii lui și **Angajatorul persoanei** pentru persoanele din afară. Dacă alegi **Alt angajator**, trece-i denumirea. Pe pagina clientului păstrezi cazul și actele lui. FIAM și rândul din registrele clientului se pregătesc numai pentru victimele pe care le înregistrează clientul.

Regula este că accidentul îl înregistrează angajatorul victimei, pe baza procesului-verbal de cercetare (H.G. nr. 1425/2006, art. 135 alin. (1)–(2)). Pentru servicii prestate în baza unui contract, a unei comenzi sau a altui document legal în unitatea altui angajator, verifică ce prevăd clauzele despre înregistrare. Dacă lipsesc, sunt insuficiente ori contravin normelor, înregistrează angajatorul găsit răspunzător prin cercetare. Pentru un accident în timpul stagiului de practică profesională, înregistrează angajatorul la care se face practica (H.G. nr. 1425/2006, art. 136 alin. (1), (2) și (5)).

## Registrele clientului

În pasul **Registrele clientului**, vezi dacă rândurile dosarului sunt deja incluse sau vor intra la următoarea generare. **Deschide documentul 7.1** te duce la registrele din **Documentație SSM**. Dacă pasul îți spune că documentul are date anterioare, generează-l din nou.

H.G. nr. 1425/2006, art. 141 alin. (1)–(2), prevede patru registre. Aplicația adaugă rândurile astfel.

- **Anexele nr. 15 și 18.** După ce înregistrezi avizarea FIAM de către ITM, anexa nr. 15 cuprinde câte un rând pentru fiecare persoană accidentată pe care o înregistrează clientul. În anexa nr. 18 intră și persoanele cu cel puțin patru zile lucrătoare de incapacitate temporară. Aplicația numără zilele lucrătoare din perioadele de incapacitate consemnate în dosar și lasă deoparte ziua accidentului. Pentru o perioadă încă deschisă, numără până în ziua curentă.
- **Anexele nr. 16 și 17.** Rândul pentru incidentul periculos sau pentru accidentul ușor apare după ce închizi dosarul cu starea **Înregistrat**. Aceeași stare este necesară pentru rândurile din anexa nr. 17 din dosarele cercetate de comisie sau de ITM.

După redeschidere, rândul din registru reflectă datele curente la următoarea generare. Dacă schimbi urmarea din **Incapacitate temporară de muncă** sau **Invaliditate evidentă** în **Invaliditate confirmată** ori **Deces**, registrul păstrează rândul bazat pe FIAM anterior. Îl actualizează când consemnezi avizarea noului FIAM, dacă ai înregistrat noul proces-verbal de cercetare de la ITM înainte de trimitere și data primirii lui este cel târziu data trimiterii FIAM. Vezi [Redeschiderea dosarului](/clienti/accidente-de-munca/cazuri-si-urmari-speciale/#redeschiderea-dosarului).

Registrele preiau datele disponibile despre eveniment, loc, persoana accidentată, trimiterea comunicării către ITM și, după caz, leziunile și cauzele consemnate în FIAM. Rubricile pentru care lipsesc date rămân goale, ca să le completezi de mână. După rândurile din aplicație găsești rânduri libere pentru evidența ținută pe hârtie. La un client fără cazuri înregistrate, toate rândurile rămân libere.
