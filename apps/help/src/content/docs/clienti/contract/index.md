---
title: Contractul de prestări servicii
description: Ce completezi înainte de generare, ce verifici în ciornă, cum se întoarce exemplarul semnat, cum schimbi un contract emis și cum îl prelungești.
topics:
  - id: contract.date-necesare
    heading: Datele cerute la generare
  - id: contract.durata
    heading: Durata și prelungirea
  - id: contract.ciorna
    heading: Ce verifici în ciornă
  - id: contract.clauze
    heading: Clauzele și anexele
  - id: contract.exemplar-semnat
    heading: Exemplarul semnat
  - id: contract.link
    heading: Cât timp funcționează linkul
  - id: contract.modificare
    heading: Schimbarea unui contract emis
  - id: contract.deja-semnat
    heading: Dacă este deja semnat
  - id: contract.sfarsit
    heading: Sfârșitul contractului
  - id: contract.in-afara-aplicatiei
    heading: Un contract făcut în afara aplicației
sources:
  - docs/architecture/adr-007-leads-and-service-contracts.md
  - docs/architecture/adr-051-itm-semi-annual-report.md
  - packages/contracts/src/service-contracts.ts
  - packages/document-engine/templates/other/service_contract.docx
  - apps/api/src/modules/service-contracts/context.ts
  - apps/api/src/modules/service-contracts/facts.ts
  - apps/api/src/modules/service-contracts/handlers.ts
  - apps/api/src/modules/contract-returns/handlers.ts
  - apps/api/src/modules/documents/generate.ts
  - apps/api/src/modules/documents/revisions.ts
  - apps/api/src/modules/itm-reports/compute.ts
  - apps/app/src/routes/_authenticated/clienti/$clientId/contract/index.tsx
  - apps/app/src/routes/_authenticated/oferte/$leadId/index.tsx
  - apps/app/src/routes/_authenticated/oferte/$leadId/contract.tsx
  - apps/app/src/routes/contract.tsx
  - apps/app/src/features/service-contracts/service-contract-card.tsx
  - apps/app/src/features/service-contracts/contract-details-section.tsx
  - apps/app/src/features/service-contracts/contract-file-section.tsx
  - apps/app/src/features/service-contracts/send-contract-dialog.tsx
  - apps/app/src/features/service-contracts/contract-return-page.tsx
  - apps/mail/src/emails/service-contract.tsx
  - apps/app/src/features/documents/document-editor-page.tsx
  - apps/app/src/features/missing-data/missing-rows.ts
  - supabase/migrations/20260921140000_service_contracts.sql
  - supabase/migrations/20261024120000_dashboard.sql
  - supabase/migrations/20261118100000_client_list_filters.sql
---

Aici pregătești contractul prin care prestezi servicii SSM și SU unei firme, îl trimiți la semnat și păstrezi exemplarul semnat. Îl văd doar [adminii organizației](/organizatie/echipa/#rolurile).

Contractul unui client este pe pagina **Contract**, iar al unei oferte chiar pe pagina ofertei. Când [transformi oferta în client](/oferte/#transformarea-în-client), contractul rămâne al firmei.

## Datele cerute la generare

Salvează întâi **Detaliile contractului**, chiar dacă păstrezi valorile propuse. Contractul se generează doar după ce sunt completate și datele pe care le tipărește. Pe ale organizației tale le completezi o singură dată, pentru toate contractele:

- în **Organizație** › **Date firmă**: denumirea juridică, CUI-ul, numărul din Registrul Comerțului, adresa sediului, telefonul, reprezentantul legal cu funcția lui și contul bancar cu banca;
- în **Organizație** › **Abilitări**: certificatul de abilitare SSM, cu număr, dată și emitent, și cadrul tehnic PSI, cu certificatul lui.

Cadrul tehnic PSI este cerut la orice contract, pentru că șablonul cuprinde și servicii SU.

Datele cerute la client sunt în [Când documentele cer date de aici](/clienti/detalii/#când-documentele-cer-date-de-aici). La o ofertă sunt aceleași și le completezi pe pagina ei.

## Durata și prelungirea

Opțiunea **Se prelungește automat, pe aceeași durată** decide ce scrie în contract și dacă aplicația îți arată când se încheie:

- **Bifată**: contractul se prelungește pe perioade egale. Oricare dintre părți poate opri prelungirea în scris, cu cel puțin 30 de zile înainte de expirare. Aplicația nu îți amintește de acest termen.
- **Debifată**: la expirare, contractul poate fi prelungit numai prin act adițional semnat de ambele părți. Aplicația îți arată când [se apropie sfârșitul](#sfârșitul-contractului).

Aplicația ține cont de datele din **Detaliile contractului**, nu de textul lui. Dacă schimbi în editor numărul, data sau durata, schimbă-le și acolo.

## Ce verifici în ciornă

Scrie prețurile în cele trei locuri marcate „DE COMPLETAT”:

- întocmirea documentației inițiale, plătită la semnarea contractului;
- serviciile curente, pe lună;
- fiecare dosar de cercetare a unui eveniment.

Șterge rândul unui preț pe care nu îl percepi.

Dacă în **Organizație** › **Date firmă** este bifat **Plătitor de TVA**, în contract scrie că prețurile nu includ TVA, deci scrie-le fără TVA. Altfel, în contract scrie că prestatorul nu este plătitor de TVA.

### Clauzele și anexele

Schimbă clauzele care nu se potrivesc cu ce ai negociat. Șablonul prevede:

- plata în 7 zile calendaristice de la data emiterii facturii;
- o penalitate de 0,1% din suma neachitată pentru fiecare zi de întârziere, cel mult cât suma datorată;
- denunțarea de către oricare dintre părți, cu un preaviz scris de 30 de zile;
- interdicția ca firma să încheie cu alt prestator un contract cu același obiect.

Când schimbi textul, păstrează activitățile de prevenire și protecție și clauza privind soluționarea litigiilor, cerute de lege. Verifică și două lucruri pe care șablonul nu le acoperă:

- **colaborarea**: dacă firma are lucrători desemnați, serviciu intern sau alt serviciu extern, scrie cum colaborați și ce activități face fiecare serviciu extern (HG 1425/2006, art. 33 alin. (1));
- **accidentele de muncă**: în contractele de servicii dintre angajatori se scrie cine răspunde de comunicarea, cercetarea și înregistrarea lor (HG 1425/2006, art. 175). Șablonul nu spune cine le înregistrează.

În contract sunt menționate ca anexe o copie a certificatului de abilitare și una a certificatului cadrului tehnic PSI. Trimite-le separat, pentru că aplicația atașează la email doar contractul.

## Exemplarul semnat

Semnarea se face în afara aplicației, după ce ai emis contractul. Exemplarul semnat ajunge în aplicație în două feluri:

- **Prin linkul din email.** Clientul încarcă PDF-ul semnat, fără să aibă cont, iar adminul care a trimis contractul primește un email. Deschide exemplarul și apasă **Confirmă exemplarul**. Până atunci contractul nu este considerat semnat.
- **Pe altă cale**, de exemplu pe hârtie sau ca răspuns la email. Apasă **Atașează exemplarul semnat** și alege PDF-ul. Dacă a venit deja unul prin link, butonul este **Înlocuiește**. Contractul trece direct la **Semnat**, chiar dacă nu l-ai trimis din aplicație.

Aplicația nu verifică semnătura și nici dacă fișierul este contractul trimis de tine. Verifică-le înainte să confirmi.

Dacă firma ta este autorizată de ISU să îndeplinească atribuții de cadru tehnic PSI și contractul le cuprinde, înregistrează clientul pe platforma IGSU în cel mult 10 zile de la încheierea contractului (Legea 307/2006, art. 27¹ alin. (1)). Aplicația nu face această înregistrare.

### Cât timp funcționează linkul

Fiecare link este valabil 60 de zile de la trimiterea emailului. Dacă trimiți din nou aceeași revizie, funcționează și linkul vechi, și cel nou. Până când confirmi exemplarul, clientul îl poate înlocui prin link.

Linkul nu mai primește fișiere mai devreme dacă:

- există un exemplar confirmat sau atașat de un admin;
- ai emis o revizie nouă a contractului;
- clientul sau oferta este în arhivă;
- clientul a încercat de 20 de ori să încarce un fișier.

Dacă linkul a expirat sau s-au terminat încercările, apasă **Trimite din nou…**. Clientul primește un link nou.

## Schimbarea unui contract emis

Pornește o ciornă nouă, care înlocuiește contractul când o emiți:

- Ca să păstrezi textul și prețurile, apasă **Deschide**, apoi **Modifică**.
- Ca să pornești din nou de la șablon, cu datele de acum, alege **Generează din nou** din meniul contractului emis. Scrii din nou prețurile și celelalte modificări.

Dacă ai deja o ciornă, lucrează în ea, cu **Deschide și modifică**.

Ce schimbi în **Detaliile contractului** nu ajunge singur într-un contract generat. Corectează și textul, pentru că emailul către client folosește numărul și data din detalii.

După emitere, contractul revine la starea **Emis**. Trimite-l din nou, pentru că linkul vechi nu mai primește fișiere.

### Dacă este deja semnat

Șablonul prevede că un contract semnat se modifică numai prin act adițional semnat de ambele părți. Aplicația nu generează actul: scrie-l separat și păstrează-l în [Alte documente](/clienti/fisiere/#alte-documente). La un client, bifează **Doar pentru admini**, altfel îl vede toată echipa.

Dacă închei un contract nou, el îl înlocuiește în aplicație pe cel vechi, pentru că o firmă are un singur contract. Înainte să emiți contractul nou, salvează exemplarul semnat vechi și încarcă-l în **Alte documente**, tot **Doar pentru admini**. După emitere nu îl mai poți deschide din pagina contractului.

## Sfârșitul contractului

Un contract fără prelungire automată îți este semnalat când mai sunt cel mult 60 de zile până la sfârșit. Îl vezi pe **Dashboard**, pe pagina clientului și în **Clienți**, la filtrul **Se încheie în 60 de zile**. Contractele ofertelor nu sunt semnalate. După data de sfârșit, semnalarea dispare, iar clientul rămâne activ.

Dacă părțile vor să continue:

1. Semnează cu clientul un act adițional, făcut în afara aplicației.
2. Încarcă-l în **Alte documente**, marcat **Doar pentru admini**.
3. În **Detaliile contractului**, păstrează data de la **Începe la** și scrie la **Durata, în luni** durata totală. De exemplu, un contract de 12 luni prelungit cu 6 are 18.
4. Verifică dacă data de sfârșit este cea din actul adițional.

Raportul ITM ține cont de aceleași date (vezi [Clienții din raport](/organizatie/raport-itm/#clienții-din-raport)).

Dacă nu mai lucrați împreună, [arhivează clientul](/clienti/#arhivarea-unui-client).

## Un contract făcut în afara aplicației

Dacă ai deja un contract semnat cu firma, nu îl genera din nou:

1. Completează și salvează **Detaliile contractului**. **Se prelungește automat, pe aceeași durată** este bifată de la început: debifeaz-o dacă nu se potrivește.
2. Încarcă contractul în **Alte documente**, marcat **Doar pentru admini**.

Datele salvate contează pentru [sfârșitul contractului](#sfârșitul-contractului) și pentru raportul ITM. Starea nu devine **Semnat**, pentru că ea arată doar contractul generat în aplicație.
