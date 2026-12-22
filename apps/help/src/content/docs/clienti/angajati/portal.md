---
title: Portalul lucrătorilor
description: Accesul lucrătorilor în portal, invitațiile individuale și în bloc, revocarea accesului, administratorul clientului și pagina Portal și semnături.
topics:
  - id: angajati.portal
    heading: Accesul la portal
  - id: angajati.invitatie
    heading: Invitația
  - id: angajati.invitatie-fara-adresa
    heading: Lucrător fără email sau telefon
  - id: angajati.invitatie-din-fise
    heading: Invitarea lucrătorilor din fișe
  - id: angajati.revocare-acces
    heading: Revocarea accesului
  - id: portal.administrator
    heading: Administratorul clientului
  - id: portal.lucratori
    heading: Lucrătorii și accesul la portal
  - id: portal.invitarea-mai-multor
    heading: Invitarea mai multor lucrători
sources:
  - docs/architecture/adr-022-participants-and-the-portal.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - docs/architecture/adr-032-employees-imported-from-training-sheets.md
  - packages/contracts/src/participants.ts
  - apps/api/src/modules/participants/invitations.ts
  - apps/app/src/features/participants/employee-portal-card.tsx
  - apps/app/src/features/participants/invite-employee-dialog.tsx
  - apps/app/src/features/participants/bulk-invite-dialog.tsx
  - apps/app/src/features/participants/bulk-invite-format.ts
  - apps/app/src/features/participants/participant-actions.ts
  - apps/app/src/features/participants/employee-access.ts
  - apps/app/src/features/participants/participant-errors.ts
  - apps/app/src/features/participants/sms-rules.ts
  - apps/app/src/features/participants/invite-administrator-dialog.tsx
  - apps/app/src/features/participants/client-portal-page.tsx
  - apps/app/src/features/participants/client-administrator-panel.tsx
  - apps/app/src/features/participants/portal-getting-started.tsx
  - apps/app/src/features/participants/portal-roster.tsx
  - apps/app/src/features/participants/portal-roster-columns.tsx
  - apps/app/src/features/participants/portal-access.tsx
  - apps/app/src/features/participants/portal-access-format.ts
  - apps/app/src/features/participants/use-portal-roster.ts
  - apps/app/src/features/signatures/client-signature-requests.tsx
  - supabase/migrations/20261120100000_employee_list_portal.sql
---

Lucrătorii intră în portal ca să își vadă instruirile, să semneze fișele și să dea testele. Pentru acordul de semnare electronică, vezi [Actul adițional privind semnarea electronică](/clienti/angajati/act-aditional/).

## Accesul la portal

În portal, lucrătorul își vede instruirile, fișele individuale și datele tipărite pe fișe, își semnează rubricile și susține testele. Nu vede CNP-ul și nici observațiile tale. Pentru ce poate descărca după un accident, vezi [Documentele lucrătorului după un accident](/clienti/accidente-de-munca/dosarul-de-cercetare/#documentele-lucrătorului-după-un-accident).

Lucrătorul intră fără parolă, cu un cod trimis pe email sau prin SMS. Uneori, pagina de conectare îi cere lucrătorului să confirme că nu este un program automat.

Portalul nu înlocuiește dreptul de acces la datele personale: lucrătorul îl exercită printr-o cerere către angajator (Regulamentul (UE) 2016/679, art. 15). Pentru opțiunile de confidențialitate din portal, vezi [Analiza utilizării și înregistrarea sesiunilor](/organizatie/setari/#analiza-utilizării-și-înregistrarea-sesiunilor).

## Invitația

Apasă **Invită în portal** pe tabul **Portal** al lucrătorului. Dacă are atât email, cât și telefon, alegi canalul, iar emailul este ales implicit. Lucrătorul primește codurile de conectare la adresa la care l-ai invitat.

Pentru restricțiile SMS, numerele din România și perioada de probă, vezi [Codurile de semnare prin SMS](/organizatie/credite-si-sms/#codurile-de-semnare-prin-sms).

Invitația este valabilă 30 de zile. O poți reînnoi cu **Retrimite**, cel mult o dată la 10 minute.

- Fiecare participant al clientului are nevoie de propria adresă de email sau de telefon.
- Dacă lucrătorul are deja o invitație deschisă pe celălalt canal, revoc-o înainte să îl inviți la adresa nouă.
- Dacă invitația a fost salvată, dar mesajul nu a putut pleca, apasă **Retrimite** după 10 minute.

### Lucrător fără email sau telefon

Fără email și fără telefon nu poți trimite invitația. Apasă **Adaugă emailul sau telefonul** sau **Modifică datele** ca să completezi un contact, apoi revino pe tabul **Portal** și trimite invitația.

### Invitarea lucrătorilor din fișe

După un import din fișe, pe pagina **Lucrători** apare butonul **Invită în portal lucrătorii din fișe**, cât timp mai există lucrători importați neinvitați. Cu **Ascunde** nu îl mai vezi pentru acel import, în browserul în care lucrezi.

Când trimiți invitațiile, lucrătorii cu email sau telefon o primesc pe a lor, pe email dacă le au pe amândouă. Pentru cei fără contact, scrie un email sau un telefon din România. Adresele trimise se salvează în datele lucrătorilor, iar o adresă refuzată nu se salvează. Un rând lăsat gol rămâne neinvitat fără să îi oprească pe ceilalți. Foștii lucrători și cei deja invitați sau în portal nu primesc invitație nouă.

La prima intrare, lucrătorii citesc informarea despre evidența instruirilor, care este o obligație legală a angajatorului. Apoi aleg opțiunile de confidențialitate și găsesc actul adițional și instruirile de acum înainte. Instruirile transcrise rămân semnate pe hârtie, doar de citit.

## Revocarea accesului

**Revocă invitația** anulează o invitație neacceptată. **Revocă accesul** îl oprește pe lucrător să mai intre în portal. Instruirile, fișele și celelalte date rămân la client, iar lucrătorul poate fi invitat din nou oricând.

Un lucrător care pleacă își păstrează accesul la portal, ca să își poată vedea evidența. Revocă accesul doar dacă angajatorul cere. Pe tabul **Portal** al unui fost lucrător nu mai poți trimite sau retrimite invitații. Rămân doar **Revocă accesul** și, pentru o invitație încă deschisă, **Revocă invitația**.

## Administratorul clientului

Pe pagina **Portal și semnături** a clientului, **Administratorul clientului** este persoana care urmărește evidența SSM la client. În portal, vede lucrătorii și fișele lor și contrasemnează actele adiționale pentru angajator. Nu are acces la dosarele de accidente de muncă.

Un client are un singur administrator. **Invită administratorul** propune numele reprezentantului legal și datele persoanei de contact, dar poți alege în locul lor un lucrător al clientului. Ca să schimbi administratorul, revocă-l întâi pe cel curent, apoi invită-l pe cel nou.

## Lucrătorii și accesul la portal

Lista de pe **Portal și semnături** arată lucrătorii actuali și starea fiecăruia: **Are acces**, **Invitat**, **Invitație expirată**, **Fără invitație** sau **Acces revocat**. Starea **Acces revocat** apare atât după revocarea accesului, cât și după revocarea unei invitații. Foștii lucrători nu apar în această listă.

Pentru căutare, filtre, ordonare și păstrarea selecției între pagini, vezi [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/).

La un client arhivat, pagina este doar pentru citire: nu mai inviți și nu mai retrimiți invitații, iar invitațiile expirate nu mai apar ca avertisment. Poți revoca în continuare un acces sau o invitație.

### Invitarea mai multor lucrători

Bifează lucrătorii de pe una sau mai multe pagini și apasă **Invită selectați**, care deschide aceeași fereastră ca [invitarea lucrătorilor din fișe](#invitarea-lucrătorilor-din-fișe). Fără nimic bifat, **Invită lucrători** filtrează lista la **Fără invitație** și alege automat până la 1.000 de lucrători de pe toate paginile.

**Invită lucrători** nu îi alege pe cei cu **Invitație expirată** sau **Acces revocat**: trimite-le din nou invitația din rândul fiecăruia sau bifează-i manual. Un lucrător ales care primește între timp acces sau o invitație iese automat din selecție.
