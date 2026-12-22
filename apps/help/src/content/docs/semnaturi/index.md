---
title: Semnături
description: Ce ai de semnat electronic, ce rubrici semnezi, cum funcționează semnarea cu un cod de 6 cifre, limita de 30 de semnături, modificarea instruirilor și unde ajunge semnătura.
topics:
  - id: semnaturi.lista
    heading: Ce ai de semnat
  - id: semnaturi.rubrici
    heading: Ce rubrici semnezi
  - id: semnaturi.cod
    heading: Semnarea cu un cod
  - id: semnaturi.limita
    heading: Cel mult 30 de semnături cu un cod
  - id: semnaturi.cereri-reluate
    heading: Când instruirea se schimbă
  - id: semnaturi.fisa-semnata
    heading: Unde ajunge semnătura
sources:
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - docs/architecture/adr-024-knowledge-tests.md
  - supabase/migrations/20261118180000_signature_list.sql
  - packages/contracts/src/signatures.ts
  - apps/api/src/modules/signing/signature-list.ts
  - apps/app/src/features/signatures/signature-list-page.tsx
  - apps/app/src/features/signatures/signature-list-columns.tsx
  - apps/app/src/features/signatures/signing-dialog.tsx
  - docs/architecture/adr-051-itm-semi-annual-report.md
---

Pe pagina **Semnături** găsești tot ce ai tu de semnat electronic, la toți clienții: instruiri, fișe de test și raportul semestrial pentru ITM.

## Ce ai de semnat

Pagina arată doar semnăturile tale, nu și pe ale lucrătorilor ori colegilor, pe care le vezi pe pagina clientului și în fiecare instruire. Un rând apare aici după ce înregistrezi o instruire sau o fișă de test și ești ales semnatar într-o rubrică a ei.

Raportul semestrial pentru ITM apare pe un rând propriu când un admin pornește semnarea și te alege semnatar. Îl semnezi cu același cod ca instruirile (vezi [Raportul semestrial pentru ITM](/organizatie/raport-itm/#semnarea-și-trimiterea)).

Când un lucrător nu are actul adițional semnat, rândul arată un avertisment, cum ar fi **Act adițional nesemnat** sau **Act adițional așteaptă angajatorul**. Avertismentul nu blochează semnarea: discută cu clientul înainte să semnezi (vezi [Actul adițional privind semnarea electronică](/clienti/angajati/portal-si-act-aditional/)).

Caută după numele unui lucrător, nu după CNP. Filtrele, ordonarea și păstrarea selecției între pagini urmează [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/).

## Ce rubrici semnezi

Aplicația îți propune rubricile obișnuite pentru fiecare fișă:

- **Fișa SSM, introductiv-generală**: ești **Instructor** și **Verificator**.
- **Fișa SSM, la locul de muncă**: ești **Verificator**, iar conducătorul locului de muncă instruiește. Începerea efectivă a activității se face numai după verificarea cunoștințelor de către șeful ierarhic superior celui care a făcut instruirea (HG 1425/2006, art. 94). Dacă la un client verifică altcineva, alege-l pe el ca verificator.
- **Fișa SSM, periodică și periodică suplimentară**: ești **Verificator**, iar instruirea o ține cel numit în tematică (4.1).
- **Fișa SU**: semnezi ca **Instructor** acolo unde tu, cadrul tehnic PSI, ai ținut instruirea.
- **Fișa de test**: semnezi ca **Examinator**.

Lucrătorul își semnează rubrica **Instruit** în portal. Rubrica **Admite la lucru** revine de obicei conducătorului locului de muncă ori reprezentantului legal și apare aici doar dacă te-ai ales chiar pe tine.

## Semnarea cu un cod

1. Bifează rândurile pe care vrei să le semnezi. Într-un rând cu mai mulți lucrători, deschide rândul ca să debifezi un singur lucrător.
2. Apasă **Semnează (N)**, unde N numără semnăturile alese, nu rândurile, și verifică lista. Dacă nu recunoști un rând, închide fereastra și debifează-l.
3. Cere codul. Primești pe email un cod de 6 cifre, valabil 10 minute, cu cel mult 3 încercări. Poți cere un cod nou după un minut.
4. Scrie codul și verifică rezultatul. Ce nu s-a putut semna rămâne în listă, cu motivul.

Codul semnează exact lista afișată când l-ai cerut. Cererile apărute după aceea se semnează cu un cod nou.

Semnătura este o semnătură electronică avansată: este legată doar de tine, te identifică și o creezi cu un cod pe care îl primești doar tu. Orice modificare ulterioară a fișei poate fi detectată (Regulamentul (UE) 910/2014, art. 26). Angajatorul stabilește în regulamentul intern dacă fișele se semnează electronic (HG 1425/2006, art. 81 alin. (3¹)). În documentația SSM, semnarea electronică este stabilită prin [anexa 15 la regulamentul intern](/clienti/angajati/portal-si-act-aditional/#anexa-15-la-regulamentul-intern).

## Cel mult 30 de semnături cu un cod

Un cod semnează cel mult 30 de semnături. Dacă alegi mai multe, de exemplu o instruire cu 16 lucrători unde ești și instructor, și verificator, adică 32 de semnături, butonul **Semnează** se dezactivează. Deschide un rând, debifează câțiva lucrători ca să rămâi cel mult la 30, apoi semnează restul cu un cod nou.

## Când instruirea se schimbă

Dacă modifici o instruire care așteaptă semnături, cererile ei se anulează și se emit din nou, cu data noii cereri.

O cerere dispare de pe pagina ta când:

- alegi alt semnatar pentru rubrică sau o marchezi semnată pe hârtie;
- clientul este arhivat;
- nu mai faci parte din organizație.

## Unde ajunge semnătura

Semnătura unei instruiri ajunge pe fișa individuală a lucrătorului, în tabul **Instruire SSM** sau **Instruire SU**, la **Originalele** (vezi [Copia de citire și originalele](/clienti/angajati/instruire-si-teste/#copia-de-citire-și-originalele)). Semnătura de examinator ajunge pe fișa de test, sub rezultatul testului, în același tab.
