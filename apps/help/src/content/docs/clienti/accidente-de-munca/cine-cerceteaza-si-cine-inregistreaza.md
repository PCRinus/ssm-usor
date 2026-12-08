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
  - packages/contracts/src/work-accidents.ts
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

În **Registrele clientului** urmărești înregistrarea. H.G. nr. 1425/2006, art. 141 alin. (1)–(2), prevede patru registre:

- anexa nr. 15, pentru accidentații în muncă;
- anexa nr. 16, pentru incidentele periculoase;
- anexa nr. 17, pentru accidentele ușoare;
- anexa nr. 18, pentru accidentații cu minimum patru zile de lucru de incapacitate temporară, fără ziua accidentului.

Când vezi **în curând** la acest pas, ține înregistrarea în registrul aplicabil. Pentru accidentele ușoare și incidentele periculoase, marchează pasul după ce ai făcut înregistrarea.
