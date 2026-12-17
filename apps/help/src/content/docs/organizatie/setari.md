---
title: Setările
description: Ce găsești în Setări și cum scoți marca SSM Ușor din subsolul documentelor generate.
topics:
  - id: organizatie.marca-documente
    heading: Marca SSM Ușor din documente
sources:
  - docs/architecture/adr-057-settings-window.md
  - docs/document-branding.md
  - apps/app/src/features/setup-guide/setup-guide-section.tsx
  - apps/app/src/features/settings/settings-sections.ts
  - apps/app/src/features/settings/document-branding-section.tsx
  - apps/api/src/lib/branding.ts
---

Setările se deschid din meniul contului tău, aflat în partea de jos a meniului lateral, cu **Setări**. Pe calculator apar într-o fereastră peste pagina pe care ești, iar pe telefon sunt o pagină cu taburi. Au trei secțiuni:

- **Profil**: numele tău, titlul profesional și parola;
- **Documente**: marca SSM Ușor din documentele generate, pentru toată organizația;
- **Ghiduri**: ghidul de configurare, pe care îl poți arăta din nou dacă l-ai închis. Dacă alegi fișiere pentru un import, ieși mai întâi de pe pagina de încărcare.

Dacă închizi setările cu un nume schimbat sau cu o parolă nouă scrisă și nesalvată, aplicația te întreabă înainte să le piardă.

## Marca SSM Ușor din documente

Documentele generate au în subsol, cu litere mici, rândul „Document generat cu SSM Ușor · ssmusor.ro”. Pe planul **Profesional** și în perioada de probă îl poți scoate: în **Setări**, la **Documente**, oprește **Afișează rândul SSM Ușor în subsolul documentelor**. Setarea se salvează pe loc, iar sub ea vezi cum arată subsolul.

- Setarea e una pentru toată organizația și o schimbă doar adminul organizației. Ceilalți membri văd dacă rândul se afișează.
- Se aplică documentelor generate de atunci înainte: documentația SSM și SU, contractul de prestări servicii, fișele de instruire și de test, fișa pentru medicina muncii, fișa de luare la cunoștință a atribuțiilor, documentele dosarelor de accident.
- Documentele deja generate rămân cum sunt. La o ciornă poți folosi **Generează din nou** din meniul ei, dar atunci pierzi ce ai modificat în ea.

Pe planul **Start** rândul se afișează mereu. Dacă treci de la Profesional la Start, documentele generate după aceea îl au din nou, iar când revii pe Profesional se aplică iar alegerea ta.
