---
title: Abonamentul
description: Perioada de probă, planurile și treptele de lucrători, schimbarea planului, plata, facturile, anularea și contul doar pentru citire.
topics:
  - id: organizatie.perioada-de-proba
    heading: Perioada de probă
  - id: organizatie.trepte
    heading: Planuri și trepte de lucrători
  - id: organizatie.alegerea-planului
    heading: Alegerea planului
  - id: organizatie.schimbarea-planului
    heading: Schimbarea planului
  - id: organizatie.plata-si-facturi
    heading: Plata și facturile
  - id: organizatie.plata-nereusita
    heading: Când plata nu reușește
  - id: organizatie.anulare
    heading: Anularea abonamentului
  - id: organizatie.doar-citire
    heading: Contul doar pentru citire
  - id: organizatie.colegii
    heading: Ce văd colegii
sources:
  - docs/architecture/adr-029-billing-plans-and-trials.md
  - packages/contracts/src/billing.ts
  - packages/contracts/src/plan-copy.ts
  - packages/contracts/src/plan-features.ts
  - packages/contracts/src/subscriptions.ts
  - apps/api/src/modules/billing/service.ts
  - apps/api/src/modules/billing/confirmation.ts
  - apps/api/src/modules/billing/rules.ts
  - apps/api/src/modules/billing/entitlements.ts
  - apps/api/src/modules/billing/payment-notices.ts
  - apps/api/src/modules/billing/access-notices.ts
  - apps/api/src/modules/billing/card-expiry-notices.ts
  - apps/mail/src/emails/billing-payment-notice.tsx
  - apps/mail/src/emails/access-notice.tsx
  - apps/mail/src/emails/card-expiring.tsx
  - apps/app/src/features/subscription/*.tsx
  - apps/app/src/features/subscription/checkout/*.tsx
  - apps/app/src/features/subscription/invoice-list.ts
---

Abonamentul aparține organizației și este gestionat din **Organizație** › **Abonament** de adminul organizației. Prețurile planurilor sunt fără TVA. Se adaugă TVA de 21 %.

Pentru regulile de consum, coduri SMS, credite AI și Extra, vezi [Consum, credite AI și SMS](/organizatie/credite-si-sms/).

## Perioada de probă

Un cont nou are 14 zile de probă, fără card. Primești funcțiile planului **Profesional**: până la 5.000 de lucrători la clienți, 10 utilizatori și 300 de credite AI pentru toată perioada. În perioada de probă nu se trimit SMS-uri, iar codurile pleacă pe email (vezi [Codurile de semnare prin SMS](/organizatie/credite-si-sms/#codurile-de-semnare-prin-sms)).

Adminul primește un email cu 7 zile și unul cu o zi înainte de sfârșitul probei. Poți alege un plan oricând: plătești atunci, iar zilele de probă rămase nu se păstrează. Dacă plata este refuzată sau neconfirmată, proba continuă până la data ei de sfârșit.

Dacă proba se încheie fără un plan, contul rămâne 30 de zile [doar pentru citire](#contul-doar-pentru-citire).

## Planuri și trepte de lucrători

Prețul depinde de treapta de lucrători: numărul maxim de lucrători actuali la clienții activi. Prețuri lunare fără TVA:

- **Start** (3 utilizatori): 250 de lucrători (39 €), 500 (59 €), 750 (79 €).
- **Profesional** (10 utilizatori): 500 de lucrători (89 €), 1.000 (119 €), 1.500 (149 €), 2.000 (179 €), 3.000 (239 €), 4.000 (299 €), 5.000 (359 €). Include în plus oferte și contracte, [Radar](/oferte/radar/), [scoaterea mărcii SSM Ușor din documente](/organizatie/setari/#marca-ssm-ușor-din-documente) și suport prioritar.

La plata **Anual**, o lună costă 10/12 din prețul lunar, rotunjit în jos la euro întreg (două luni gratuite). Un plan lunar se reînnoiește în ziua din lună în care l-ai plătit. În lunile fără această zi, se reînnoiește în ultima zi a lunii.

Nu poți alege o treaptă sub numărul actual de lucrători. **Start** nu este disponibil peste 750 de lucrători sau 3 utilizatori. Pentru peste 5.000 de lucrători ori 10 utilizatori (**Enterprise**), scrie la contact@ssmusor.ro.

### Alegerea planului

Apasă **Alege un plan** și plătește cu cardul, Apple Pay, Google Pay ori **Revolut Pay**. Factura necesită denumirea și CUI-ul organizației, completate în **Organizație** › **Date firmă**.

Cu **Revolut Pay**, reînnoirile următoare și **Extra** se încasează automat din contul Revolut. Doar schimbările care se plătesc pe loc cer o nouă confirmare în aplicația Revolut. Acestea sunt trecerea la plata anuală și trecerea la un plan sau o treaptă mai mare pe abonament anual.

Uneori abonamentul apare abia după un minut. Nu plăti din nou. Dacă o faci totuși, aplicația găsește abonamentul deja plătit și nu plătești a doua oară.

## Schimbarea planului

Din **Abonament**, apasă **Schimbă planul sau treapta**, **Treci la plata anuală** sau **Treci la plata lunară**.

- **Treaptă mai mare sau Start spre Profesional**: se aplică pe loc, iar partea nefolosită se scade. Pe plan lunar diferența intră pe factura următoare, iar pe plan anual o plătești pe loc. Codurile SMS și creditele AI ale treptei noi sunt disponibile de azi.
- **Lunar spre anual**: se aplică pe loc. Plătești anul atunci, minus partea nefolosită din luna curentă.
- **Treaptă mai mică, Profesional spre Start sau anual spre lunar**: se aplică la următoarea reînnoire, fără returnare de bani. Treapta nu poate fi sub numărul actual de lucrători. Retrage o schimbare programată cu **Renunță la schimbare**.

Dacă schimbi mai multe deodată, o treaptă sau un plan mai mic ori plata lunară amână toată schimbarea până la reînnoire.

### Plată neconfirmată și trecerea pe Start

Pe un plan anual, cât banca nu a confirmat plata unei schimbări, nu poți programa alta pentru reînnoire.

La trecerea pe **Start** pierzi accesul la Radar și nu mai adaugi sau modifici oferte. Ofertele existente se pot citi, descărca și transforma în clienți, iar documentele noi poartă iar marca SSM Ușor.

## Plata și facturile

Apasă **Schimbă metoda de plată** ca să salvezi alt card sau Revolut Pay pe pagina procesatorului de plăți. Datele cardului nu ajung la SSM Ușor.

Pentru plata cu cardul, adminul primește un email cu 30 de zile și unul cu 7 zile înainte de expirare, dacă abonamentul nu este anulat.

**Email pentru facturi** este opțional. Dacă îl completezi, facturile pleacă acolo în locul adresei tale.

Fiecare factură vine pe email după plată și apare în **Facturi** ca PDF. Dacă ai bifat **Plătitor de TVA** în **Date firmă**, apare și suma fără TVA. O stornare are suma cu minus și indică factura anulată. **Se emite** și **PDF în curând** apar câteva minute până se generează documentul.

## Când plata nu reușește

Dacă o reînnoire este refuzată, reîncercăm plata automat. Ai acces complet 14 zile de la prima plată nereușită.

Adminul și adresa de la **Email pentru facturi** primesc un email la prima plată nereușită. Mai primesc un memento cu 3 zile înainte de termen și un email dacă abonamentul se anulează.

Apasă **Schimbă metoda de plată** ca să reîncerci plata restantă pe loc. Dacă banca sau Revolut cere confirmare, apasă **Confirmă plata**. Dacă refuzi plata în Revolut, abonamentul se încheie pe loc. Păstrezi accesul complet până la data afișată și poți alege din nou un plan cu **Reactivează abonamentul**.

După 14 zile fără plată, contul devine doar pentru citire.

## Anularea abonamentului

Apasă **Anulează abonamentul**. Lucrezi ca acum până la sfârșitul perioadei plătite sau, dacă plata este restantă, până la sfârșitul termenului de reîncercare. Apoi contul rămâne 30 de zile doar pentru citire, după care datele se șterg definitiv. Descarcă datele înainte din [Export date](/organizatie/export-date/).

Ce ai plătit nu se returnează. Te poți răzgândi până la sfârșitul perioadei plătite cu **Reactivează**. O schimbare programată pentru reînnoire se anulează odată cu abonamentul.

**Extra** rămâne pornit până la sfârșitul perioadei plătite și, dacă îl folosești, vine pe o ultimă factură în ultima zi.

## Contul doar pentru citire

Contul devine doar pentru citire când proba se încheie fără plan, când se încheie un abonament anulat sau după 14 zile de plată nereușită.

Tu, colegii și clienții vedeți și descărcați tot, inclusiv [Export date](/organizatie/export-date/). Nimeni nu mai poate modifica date, nu se mai trimit SMS-uri și nu mai pornesc importuri AI. Adminul primește un email cu data ștergerii datelor. Acest email nu ajunge la adresa de la **Email pentru facturi**.

Accesul complet revine pe loc cu **Alege un plan** ori **Reactivează abonamentul**, sau după rezolvarea plății restante cu **Confirmă plata** ori **Schimbă metoda de plată**.

## Ce văd colegii

Colegii care nu sunt admini văd planul, starea lui, consumul, prețurile de listă ale planurilor și dacă **Extra** este pornit sau oprit. Când organizația a trecut de treapta de lucrători, văd și până când se mai pot adăuga lucrători sau că nu se mai pot adăuga. Nu văd sumele organizației, plafoanele Extra, metoda de plată sau facturile și nu pot modifica abonamentul.
