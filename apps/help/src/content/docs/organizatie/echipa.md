---
title: Echipa
description: Locurile din plan, rolurile de admin și specialist, invitațiile și ultima activitate a colegilor.
topics:
  - id: organizatie.echipa
    heading: Locurile din plan
  - id: organizatie.roluri
    heading: Rolurile
sources:
  - docs/architecture/adr-003-organization-invitations.md
  - apps/api/src/modules/invitations/handlers.ts
  - apps/api/src/modules/organization/handlers.ts
  - supabase/migrations/20261119140000_member_last_activity.sql
  - apps/app/src/features/subscription/member-seats.ts
  - apps/app/src/features/organization/team-card.tsx
  - apps/app/src/features/organization/team-columns.tsx
  - apps/app/src/features/organization/team-list.ts
  - apps/app/src/features/organization/invite-member-dialog.tsx
---

În **Organizație** › **Echipă** gestionezi membrii organizației și invitațiile trimise. Colegii care nu sunt admini văd doar membrii, rolul și starea lor, fără invitații, fără ultima activitate și fără acțiuni.

## Locurile din plan

Numărul de utilizatori cuprinde membrii organizației, cu tine cu tot, și invitațiile în așteptare. Fiecare invitație neacceptată ține un loc până este acceptată, revocată sau expiră.

O invitație expirată nu mai ține un loc. Dacă o retrimiți, ocupă din nou un loc, așa că nu o poți retrimite când planul este plin.

**Start** are 3 utilizatori, **Profesional** și perioada de probă au 10, iar **Enterprise** nu are limită. Când toate locurile sunt ocupate, poți revoca o invitație în așteptare, elimina un membru sau, de pe un abonament **Start** plătit, apăsa **Treci pe Profesional** (vezi [Schimbarea planului](/organizatie/abonament/#schimbarea-planului)). Pentru peste 10 utilizatori, scrie la contact@ssmusor.ro.

## Rolurile

- **Specialist**: lucrează cu clienții și cu lucrătorii lor.
- **Admin**: poate tot ce poate un specialist și, în plus, invită membri, le schimbă rolul, îi elimină din organizație și gestionează datele firmei, abilitările, abonamentul, raportul ITM și exportul de date.

Adminul schimbă oricând rolul unui coleg din meniul rândului, cu **Schimbă rolul în admin** sau **Schimbă rolul în specialist**. **Elimină din organizație** îi retrage colegului accesul la organizație, dar contul lui și datele introduse rămân.

Propriul rol nu ți-l poți schimba și nu te poți elimina singur: o face alt admin.

## Invitațiile

Apasă **Invită un membru** ca să trimiți pe email un link valabil 7 zile. Persoana își creează cont din link sau intră cu contul pe care îl are deja și se alătură organizației.

- Organizația poate avea cel mult 20 de invitații în așteptare. O invitație expirată rămâne în listă până o retrimiți sau o revoci.
- **Retrimite** trimite un link nou valabil 7 zile și îl anulează pe cel anterior, cel mult o dată la 10 minute pentru aceeași adresă.
- **Revocă invitația** anulează linkul și scoate rândul din listă.
- Ca să schimbi rolul unei invitații în așteptare, trimite din nou o invitație la aceeași adresă, cu rolul nou. Dacă planul este plin, revocă întâi invitația.

## Ultima activitate

Coloana este vizibilă doar pentru admini și te ajută să vezi locurile nefolosite.

Arată ziua ultimei conectări sau, dacă persoana a rămas conectată, ultima zi în care a avut aplicația deschisă. După ce se deconectează, coloana arată ziua ultimei conectări, chiar dacă a lucrat și după aceea. Pentru cine nu s-a conectat niciodată apare o liniuță.
