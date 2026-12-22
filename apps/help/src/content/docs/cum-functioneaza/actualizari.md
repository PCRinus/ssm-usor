---
title: Actualizări și versiuni noi ale aplicației
description: Când apare fereastra cu noutățile și ce se păstrează când aplicația cere să reîncarci pagina.
sidebar:
  label: Actualizări
  order: 1
topics:
  - id: actualizari.reincarcare
    heading: Când aplicația cere să reîncarci pagina
sources:
  - docs/architecture/adr-026-updates-and-release-review.md
  - docs/architecture/adr-040-client-contract-and-reload-prompts.md
  - apps/app/src/features/updates/use-update-dialog-open.ts
  - apps/app/src/features/updates/update-dialog.tsx
  - apps/app/src/features/updates/updates-page.tsx
  - apps/app/src/features/updates/release-page.tsx
  - apps/app/src/features/updates/use-releases.ts
  - apps/app/src/features/reload-prompts/reload-dialog.tsx
  - apps/app/src/features/reload-prompts/new-version-toast.ts
  - apps/app/src/features/reload-prompts/kept-text.ts
  - packages/spa-runtime/src/version-watch.ts
  - packages/spa-runtime/src/countdown.ts
---

Noutățile, îmbunătățirile și remedierile fiecărei versiuni sunt în **Actualizări**, în partea de jos a meniului. Ce ai citit se păstrează în contul tău pe toate dispozitivele, iar un cont nou nu vede ferestre despre versiunile anterioare creării lui.

## Fereastra cu noutățile

Când apare o versiune necitită, aplicația arată o dată pe sesiune o fereastră cu cea mai nouă dintre ele. Fereastra apare doar dacă tabul deschis rulează deja acea versiune sau una mai nouă. De obicei, un tab rămas pe o versiune mai veche îți arată întâi mesajul despre versiunea nouă.

- **Am înțeles**, **Vezi detaliile** sau deschiderea oricărei versiuni necitite marchează ca citite toate versiunile apărute. La fel face **Marchează toate ca citite**, din pagina **Actualizări**.
- Butonul de închidere ascunde fereastra doar în sesiunea curentă și lasă versiunea necitită.

## Când aplicația cere să reîncarci pagina

Un tab rulează versiunea cu care a fost deschis până când reîncarci pagina.

- Mesajul „A apărut o versiune nouă a aplicației.” nu dispare singur. Reîncarcă pagina după ce salvezi ce lucrezi. Dacă îl închizi, nu mai apare până la următoarea versiune.
- Când versiunea veche nu mai poate comunica cu serverul sau nu poate deschide o secțiune, apare fereastra „Aplicația a fost actualizată”, care nu se poate închide. Pagina nu se reîncarcă singură. Dacă fereastra a apărut când salvai sau ștergeai ceva, ultima modificare nu a fost salvată.

Textele lungi scrise direct în pagină, de exemplu articolele unei instrucțiuni, rămân completate dacă reîncărcarea te aduce pe aceeași pagină în cel mult 15 minute. Fereastra te anunță când a păstrat ceva: verifică textul și salvează din nou. Câmpurile scurte, cum sunt numele și CNP-ul, alegerile din liste și textul scris într-o fereastră deschisă peste pagină nu se păstrează.
