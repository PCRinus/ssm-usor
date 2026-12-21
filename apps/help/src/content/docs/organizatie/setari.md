---
title: Setările
description: Ce găsești în Setări, cum activezi autentificarea în doi pași, cum permiți sau oprești analiza utilizării și înregistrarea sesiunilor și cum scoți marca SSM Ușor din documente.
topics:
  - id: organizatie.autentificare-doi-pasi
    heading: Autentificare în doi pași
  - id: organizatie.confidentialitate
    heading: Analiza utilizării și înregistrarea sesiunilor
  - id: organizatie.marca-documente
    heading: Marca SSM Ușor din documente
sources:
  - docs/architecture/adr-056-analytics-and-session-replay.md
  - docs/architecture/adr-057-settings-window.md
  - docs/document-branding.md
  - apps/app/src/features/setup-guide/setup-guide-section.tsx
  - apps/app/src/features/settings/settings-sections.ts
  - apps/app/src/features/settings/two-factor-section.tsx
  - apps/app/src/features/auth/second-factor-page.tsx
  - apps/app/src/features/settings/analytics-choices-section.tsx
  - apps/app/src/features/analytics-consent/analytics-consent-page.tsx
  - apps/app/src/features/settings/document-branding-section.tsx
  - apps/portal/src/features/account/analytics-choices-section.tsx
  - apps/api/src/lib/branding.ts
---

Setările se deschid din meniul contului tău, aflat în partea de jos a meniului lateral, cu **Setări**. Pe calculator apar într-o fereastră peste pagina pe care ești, iar pe telefon sunt o pagină cu taburi. Au cinci secțiuni:

- **Profil**: numele tău, titlul profesional și adresa de email;
- **Securitate**: autentificarea în doi pași și schimbarea parolei;
- **Confidențialitate**: ce poate vedea echipa SSM Ușor când folosești aplicația;
- **Documente**: marca SSM Ușor din documentele generate, pentru toată organizația;
- **Ghiduri**: ghidul de configurare, pe care îl poți arăta din nou dacă l-ai închis. Dacă alegi fișiere pentru un import, ieși mai întâi de pe pagina de încărcare.

Dacă închizi setările cu un nume schimbat, o parolă nouă scrisă, o configurare în doi pași nefinalizată sau coduri de recuperare neconfirmate, aplicația te întreabă înainte să le piardă.

## Autentificare în doi pași

În **Setări**, la **Securitate**, poți porni autentificarea în doi pași cu orice manager de parole (1Password, Bitwarden, Apple Passwords) sau aplicație de autentificare (Google Authenticator, Authy).

- Pentru a o activa, pornește comutatorul **Cod din aplicația de autentificare**, scanează codul QR sau copiază cheia manuală în aplicația aleasă și introdu codul de 6 cifre afișat pentru SSM Ușor.
- Imediat după activare primești 10 **coduri de recuperare**, fiecare valabil o singură dată. Le vezi doar atunci: le poți copia sau descărca și salva într-un manager de parole sau într-un loc sigur. Oricând poți crea un set nou cu **Generează coduri noi**, iar codurile vechi nu vor mai merge.
- După activare, la fiecare autentificare și la schimbarea parolei vei introduce și codul de 6 cifre din aplicație.
- Dacă schimbi telefonul sau managerul de parole, folosește **Configurează altă aplicație**: confirmi întâi cu un cod curent din aplicația existentă, apoi scanezi codul nou, iar aplicația veche rămâne activă până confirmi codul noii aplicații.
- Pentru a opri autentificarea în doi pași, oprește comutatorul și confirmă cu un cod curent din aplicație.
- Dacă rămâi fără aplicația de autentificare, apasă **Folosește un cod de recuperare** pe ecranul unde ți se cere codul și introdu unul dintre codurile salvate. Autentificarea în doi pași se oprește, primești un email de confirmare și ajungi în **Securitate** ca să configurezi o aplicație nouă.
- Dacă nu mai ai nici aplicația, nici codurile de recuperare, scrie-ne de pe adresa contului tău la **contact@ssmusor.ro** și îți resetăm autentificarea în doi pași după ce verificăm că ești titularul contului.

## Analiza utilizării și înregistrarea sesiunilor

În **Setări**, la **Confidențialitate**, alegi ce poate vedea echipa SSM Ușor ca să îmbunătățească aplicația. Ce vedem este legat de contul tău, ca să putem găsi și repara mai repede o problemă pe care o întâmpini. Sunt două alegeri separate:

- **Analiza utilizării**: ce pagini deschizi, ce butoane apeși și ce erori tehnice apar;
- **Înregistrarea sesiunilor**: ce s-a întâmplat pe ecranul tău, ca să aflăm unde se blochează oamenii. Ascundem numele persoanelor și datele lor personale. Rămân vizibile datele de lucru ale organizației, de exemplu firmele client, posturile și instrucțiunile, cu tot textul pe care îl scrii în ele, inclusiv un nume trecut acolo. Înregistrările le vede doar echipa SSM Ușor și se păstrează 30 de zile. Nu evaluăm pe nimeni după ele și nu le arătăm organizației tale sau clienților ei.

Te întrebăm o singură dată, înainte să intri în aplicație: după configurare, dacă organizația e nouă, sau la următoarea intrare, dacă ai deja cont. Răspunde la fiecare întrebare cu **Nu permit** sau **Permit**, apoi apasă **Intră în aplicație**. Aplicația merge la fel, orice răspunzi. Dacă un răspuns nu se poate salva, poți intra oricum: ce nu s-a salvat rămâne oprit și te întrebăm din nou data viitoare. Te mai întrebăm și dacă începem să vedem mai mult decât ai acceptat.

În **Setări** poți schimba oricând fiecare răspuns, iar alegerea se salvează pe loc. Poți folosi în continuare și **Raportează o problemă**.

Alegerea e doar a ta: adminul organizației și colegii nu o văd și nu o pot schimba. Lucrătorii și reprezentanții firmelor client au aceleași două alegeri în portal, în **Contul meu**, la **Confidențialitate**, unde amândouă sunt oprite până le pornesc. Nici tu, nici angajatorul lor nu le vedeți și nu le puteți schimba.

## Marca SSM Ușor din documente

Documentele generate au în subsol, cu litere mici, rândul „Document generat cu SSM Ușor · ssmusor.ro”. Pe planul **Profesional** și în perioada de probă îl poți scoate: în **Setări**, la **Documente**, oprește **Afișează rândul SSM Ușor în subsolul documentelor**. Setarea se salvează pe loc, iar sub ea vezi cum arată subsolul.

- Setarea e una pentru toată organizația și o schimbă doar adminul organizației. Ceilalți membri văd dacă rândul se afișează.
- Se aplică documentelor generate de atunci înainte: documentația SSM și SU, contractul de prestări servicii, fișele de instruire și de test, fișa pentru medicina muncii, fișa de luare la cunoștință a atribuțiilor, documentele dosarelor de accident.
- Documentele deja generate rămân cum sunt. La o ciornă poți folosi **Generează din nou** din meniul ei, dar atunci pierzi ce ai modificat în ea.

Pe planul **Start** rândul se afișează mereu. Dacă treci de la Profesional la Start, documentele generate după aceea îl au din nou, iar când revii pe Profesional se aplică iar alegerea ta.
