---
title: Setările
description: Profilul tău, autentificarea în doi pași, confidențialitatea și marca SSM Ușor din documente.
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
  - apps/app/src/features/account/profile-card.tsx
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

Deschide **Setări** din meniul contului tău, din partea de jos a meniului lateral. Aici gestionezi profilul, parola, autentificarea în doi pași, confidențialitatea, marca SSM Ușor din documente și ghidul de configurare.

## Profil

**Titlu profesional** apare lângă numele tău pe documentele pe care le întocmești, de exemplu „Evaluator autorizat”. Nu este funcția ta din firmă.

Adresa de email cu care te autentifici nu se poate schimba deocamdată din aplicație.

## Autentificare în doi pași

În **Setări** › **Securitate**, pornește **Cod din aplicația de autentificare**. Poți folosi un manager de parole (1Password, Bitwarden, Apple Passwords) sau o aplicație de autentificare (Google Authenticator, Authy). Scanează codul QR sau copiază cheia manuală și scrie codul de 6 cifre.

- Primești 10 **coduri de recuperare**, fiecare valabil o singură dată. Salvează-le atunci, pentru că nu mai apar. Cu **Generează coduri noi** creezi alt set și le anulezi pe cele vechi.
- Codul de 6 cifre este cerut la fiecare autentificare, la schimbarea parolei și la oprirea autentificării în doi pași.
- Pentru alt telefon, apasă **Configurează altă aplicație**. Aplicația veche rămâne activă până confirmi codul celei noi.
- Fără aplicație, apasă **Folosește un cod de recuperare** la autentificare: autentificarea în doi pași se oprește și primești confirmare pe email. Fără aplicație și fără coduri, scrie-ne de pe adresa contului la contact@ssmusor.ro, ca să resetăm autentificarea în doi pași.

## Analiza utilizării și înregistrarea sesiunilor

În **Setări** › **Confidențialitate** alegi separat ce poate vedea echipa SSM Ușor ca să îmbunătățească aplicația. Datele sunt legate de contul tău, ca să putem repara mai repede o problemă.

- **Analiza utilizării**: paginile deschise, butoanele apăsate și erorile tehnice.
- **Înregistrarea sesiunilor**: ce se întâmplă pe ecran. Numele persoanelor și datele lor personale sunt ascunse. Rămân vizibile clienții, posturile, instrucțiunile și textul scris în ele, inclusiv un nume scris acolo. Înregistrările se păstrează 30 de zile. Le vede doar echipa SSM Ușor, care nu evaluează pe nimeni după ele.

Amândouă sunt oprite până le permiți și le poți opri oricând. Aplicația funcționează la fel, orice alegi. Înainte să vedem mai mult decât ai acceptat, îți cerem din nou acordul.

### Cine decide

Alegerea este doar a ta: adminul și colegii nu o văd și nu o pot schimba. În portal, lucrătorii și administratorii clienților au aceleași opțiuni în **Contul meu** › **Confidențialitate**. Nici tu, nici angajatorul lor nu vedeți ce au ales.

## Marca SSM Ușor din documente

Documentele generate poartă în subsol rândul „Document generat cu SSM Ușor · ssmusor.ro”. Pe **Profesional**, **Enterprise** și în probă, adminul îl poate scoate din **Setări** › **Documente**, oprind **Afișează rândul SSM Ușor în subsolul documentelor**.

Setarea este una pentru toată organizația și se aplică doar documentelor generate de atunci înainte. Privește documentația SSM și SU, contractul de prestări servicii și documentele dosarelor de accident. Privește și fișele de instruire, de test, pentru medicina muncii și de atribuții SSM.

Documentele deja generate rămân cum sunt. La o ciornă poți alege **Generează din nou**, dar pierzi ce ai modificat în ea.

Pe planul **Start** rândul apare mereu. Dacă treci pe Start, documentele generate după aceea îl poartă din nou. Când revii pe Profesional, se aplică iar alegerea ta.
