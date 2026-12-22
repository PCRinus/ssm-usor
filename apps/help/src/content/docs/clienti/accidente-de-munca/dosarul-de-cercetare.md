---
title: Dosarul de cercetare
description: Adună declarațiile și probele, pune declarațiile în dosar, verifică opisul și pregătește exemplarele dosarului și ale procesului-verbal.
sidebar:
  order: 3
topics:
  - id: accidente.nota-de-constatare
    heading: Nota de constatare la fața locului
  - id: accidente.modificari-la-locul-evenimentului
    heading: Procesul-verbal al modificărilor la locul evenimentului
  - id: accidente.declaratii
    heading: Declarații
  - id: accidente.pune-in-dosar
    heading: Pune în dosar o declarație
  - id: accidente.probe
    heading: Probe și ordinea documentelor
  - id: accidente.cercetarea-comisiei
    heading: Cercetarea comisiei
  - id: accidente.dosarul-trimis-la-itm
    heading: Dosarul trimis la ITM pentru avizare
  - id: accidente.exemplare
    heading: Pe cine mai anunți și cui trimiți o copie
sources:
  - docs/architecture/adr-050-work-accidents.md
  - apps/app/src/features/work-accidents/case-sections.tsx
  - apps/app/src/features/work-accidents/evidence-section.tsx
  - apps/app/src/features/work-accidents/steps/simple-steps.tsx
  - apps/app/src/features/work-accidents/steps/date-steps.tsx
  - apps/app/src/features/work-accidents/steps/dossier-panel.tsx
  - apps/app/src/features/work-accidents/work-accident-labels.ts
  - apps/app/src/features/work-accidents/sending-dialog.tsx
  - apps/app/src/features/work-accidents/statements/request-statements-dialog.tsx
  - apps/app/src/features/work-accidents/statements/file-statement-dialog.tsx
  - apps/app/src/features/work-accidents/statements/statements-step.tsx
  - apps/portal/src/features/work-accidents/statement-form.tsx
  - apps/portal/src/features/work-accidents/statement-id-photo.tsx
  - apps/portal/src/features/work-accidents/accident-documents.tsx
  - apps/api/src/modules/portal/statement-id-read.ts
  - apps/api/src/modules/portal/accident-documents.ts
  - apps/api/src/modules/work-accidents/statement-signing.ts
  - apps/api/src/modules/work-accidents/dossier.ts
  - apps/api/src/modules/work-accidents/evidence.ts
  - packages/document-engine/src/work-accidents.ts
---

## Nota de constatare la fața locului

Pregătește **Nota de constatare la fața locului** imediat după eveniment și dă-o angajatorului la semnat. Consemnează poziția victimei, echipamentul individual de protecție, starea echipamentului de muncă și alte indicii. Dacă fișa individuală de instruire este pe hârtie, consemnează în notă închiderea ei prin barare și semnătură (HG 1425/2006, art. 122 alin. (1) lit. c)).

## Procesul-verbal al modificărilor la locul evenimentului

Păstrează locul în starea rezultată din eveniment până la acordul celor care cercetează. Poți interveni doar dacă menținerea stării ar provoca alte evenimente, ar agrava starea accidentaților sau ar pune vieți în pericol (HG 1425/2006, art. 111 alin. (1)).

Dacă modifici locul, fă schițe sau fotografii după posibilități, ridică obiectele cu urme și predă-le celor care cercetează (HG 1425/2006, art. 111 alin. (2)). Consemnează modificările în **Procesul-verbal al modificărilor la locul evenimentului**, semnat de angajator sau de reprezentantul său legal (HG 1425/2006, art. 111 alin. (3)).

## Declarații

Apasă **Cere declarații** pentru lucrătorii clientului. Pentru persoane din afară sau declarații pe hârtie, apasă **Încarcă o declarație pe hârtie** și păstrează originalul semnat. Pentru a corecta o declarație semnată, apasă **Anulează declarația** și cere una nouă. Declarația anulată rămâne în istoric.

În portal, lucrătorul poate semna o declarație doar după ce actul adițional care acoperă declarațiile este semnat și de administratorul clientului. Dacă lucrătorul are un act vechi sau nu are niciunul, portalul îi oferă versiunea nouă. Altfel, ia declarația pe hârtie. În formular, lucrătorul poate bifa **nu e cazul** la rubricile care au această opțiune.

### Datele cărții de identitate

La **Carte de identitate (buletin)**, lucrătorul scrie **Seria**, **Numărul**, **Eliberat de** și **Eliberat la**, ori apasă **Fotografiază buletinul** sau **Încarcă un PDF** (primele două pagini) și verifică valorile. Dacă buletinul a expirat, portalul avertizează fără să oprească semnarea.

O citire reușită consumă 1 credit AI și se permit cel mult 5 citiri reușite pe declarație. Dacă citirea eșuează, creditul revine. Când limita sau creditele se termină, lucrătorul scrie datele de mână (vezi [Creditele AI](/organizatie/abonament/#creditele-ai)).

## Pune în dosar o declarație

Declarația urmează anexa 14 și intră în dosar cu forma tehnoredactată, certificată conform cu originalul și semnată de inspector sau de un membru al comisiei (HG 1425/2006, art. 123 lit. g)–h)).

O pot pune în dosar și pot deschide poza actului de identitate numai membrii comisiei sau, la un accident ușor fără comisie, specialistul care a cerut declarația.

- **Declarație în portal**: verifică originalul și rubrica **Dată în fața mea/noastră**, apoi apasă **Pune în dosar**. Aplicația scrie data de azi, adaugă semnătura ta (ca membru al comisiei sau **Persoana care a luat declarația**, la accident ușor) și certifică copia cu același cod.
- **Declarație pe hârtie**: verifică rubrica pe originalul semnat, încarcă-l și apasă **Pune în dosar** ca să certifici copia.

Tu răspunzi pentru ce atestă rubrica și pentru conformitatea copiei. O declarație semnată pe un formular mai vechi nu se mai poate pune în dosar, și nici una semnată înainte ca traseul să se schimbe între accident ușor și comisie. Anuleaz-o și cere una nouă.

## Probe și ordinea documentelor

Apasă **Încarcă un fișier** în secțiunea **Probe** și alege rubrica fiecărei probe la **Unde intră probele în dosar (art. 122)**. Aplicația ordonează piesele după HG 1425/2006, art. 122:

- **a)–f)** opisul, procesul-verbal de cercetare, nota de constatare, schițele și fotografiile, declarațiile accidentaților, ale martorilor și ale altor persoane;
- **g)–k)** actele privind împrejurările și cauzele, certificatul constatator și autorizațiile angajatorului, fișa factorilor de risc și fișa de aptitudine, contractul individual de muncă, fișa individuală de instruire;
- **l)–q)** după caz, concluziile medico-legale, hotărârea de declarare a decesului, certificatele de concediu medical, decizia de invaliditate, actele unităților sanitare, procesul-verbal al poliției rutiere;
- **Alte acte (alin. 2)** expertizele, corespondența, adresa de prelungire și procesul-verbal al modificărilor la locul evenimentului.

Adaugă explicații la schițe și la fotografii și verifică claritatea fotografiilor (HG 1425/2006, art. 123 lit. e)–f)). O probă inclusă într-o trimitere apare ca **Trimis** și nu se mai șterge. Pentru o corectură, alege **Încarcă o versiune nouă** din meniul fișierului.

## Cercetarea comisiei

Verifică **Procesul-verbal de cercetare** și **Opisul dosarului**. Confruntă descrierea, urmările, cauzele, încadrarea, angajatorul care înregistrează, măsurile de prevenire, responsabilii și termenele cu probele (HG 1425/2006, art. 128 lit. i)–n) și q)–t) și art. 129 alin. (8¹)). Apasă **Cercetarea s-a încheiat** când poți consemna data finalizării.

## Dosarul trimis la ITM pentru avizare

Completează ce apare la **Lipsesc încă din dosar** și apasă **Generează dosarul**. Verifică ordinea și numărul de file din opis, apoi apasă **Emite dosarul**. Documentele în afara procesului-verbal sunt identificate ca anexe, paginile și spațiile albe se barează, iar filele dosarului comisiei sunt numerotate și semnate de membrii comisiei (HG 1425/2006, art. 123 lit. a)–d)).

**Ștampila nu este obligatorie.** Normele menționează ștampila angajatorului, iar formularele păstrează „semnătura și ștampila” sau „L.S.”. Persoanele fizice, persoanele juridice de drept privat și entitățile fără personalitate juridică nu au însă obligația de a ștampila documentele depuse la autorități publice. Solicitarea ștampilei de către un funcționar constituie abatere disciplinară (OG 17/2015, art. V alin. (1)–(3)).

Trimite dosarul la ITM pe raza căruia s-a produs evenimentul (HG 1425/2006, art. 125 alin. (1)), apoi apasă **Înregistrează trimiterea**. Dacă ITM returnează dosarul, vezi [Dosarul refăcut după returnare](/clienti/accidente-de-munca/termenele/#dosarul-refăcut-după-returnare).

Pentru un accident ușor cu dosar cerut de ITM, pasul **Dosarul cerut de ITM** are aceleași acțiuni. Dosarul nu are blocul de semnături al comisiei, iar procesul-verbal al accidentului ușor intră după opis.

## Pe cine mai anunți și cui trimiți o copie

Dacă sunt victime ale altor angajatori, angajatorul pe teritoriul căruia s-a produs evenimentul îi anunță și pe angajatorii lor (HG 1425/2006, art. 108 alin. (2)).

### Exemplarele procesului-verbal

Destinatarii exemplarelor procesului-verbal de cercetare (HG 1425/2006, art. 132 alin. (1)):

| Urmarea                                   | Cui îi revine un exemplar                                                                                                                                        |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incapacitate temporară de muncă           | Angajatorului care înregistrează, ITM care a avizat dosarul, asigurătorului și victimelor. La angajatori diferiți, câte un exemplar și pentru fiecare angajator. |
| Invaliditate                              | Angajatorului care înregistrează, organului de urmărire penală, ITM care a cercetat, Inspecției Muncii, asigurătorului și victimelor.                            |
| Accident mortal, inclusiv în afara muncii | Angajatorului care înregistrează, organului de urmărire penală, ITM care a cercetat, Inspecției Muncii, asigurătorului și familiilor victimelor.                 |
| Incident periculos                        | Angajatorului care înregistrează incidentul, organelor de urmărire penală, ITM care a cercetat, Inspecției Muncii și asigurătorului.                             |

Trimite un exemplar și angajatorului la care s-a produs accidentul, dacă diferă de cel care îl înregistrează. Dacă sediul, domiciliul ori reședința angajatorului care înregistrează este în alt județ decât locul accidentului, trimite un exemplar și la ITM de acolo (HG 1425/2006, art. 133).

### Păstrarea dosarului de cercetare

Unde se păstrează dosarul de cercetare (HG 1425/2006, art. 124 alin. (1)):

| Situația                                             | Unde ajunge dosarul                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incapacitate temporară de muncă                      | Un exemplar la angajatorul care înregistrează. La angajatori diferiți, originalul rămâne în această arhivă și ceilalți angajatori păstrează câte un exemplar. |
| Incident periculos                                   | Un exemplar la ITM care a cercetat.                                                                                                                           |
| Invaliditate confirmată, deces sau accident colectiv | Originalul la organul de urmărire penală, un exemplar la ITM care a cercetat.                                                                                 |
| Invaliditate evidentă                                | Originalul la ITM care a cercetat, un exemplar la angajatorul care înregistrează.                                                                             |
| Cercetare de Inspecția Muncii                        | Originalul la organul de urmărire penală, câte un exemplar la Inspecția Muncii și la ITM de la locul evenimentului.                                           |

Dacă faptele pot constitui infracțiuni într-un caz de incapacitate temporară sau de incident periculos, se întocmesc două exemplare, iar originalul merge la organul de urmărire penală (HG 1425/2006, art. 124 alin. (2)).

## Documentele lucrătorului după un accident

În secțiunea **Accidente de muncă** din portal, lucrătorul își poate descărca doar documentele proprii:

- **Declarația ta**: apare după punerea în dosar (originalul semnat în portal sau copia tehnoredactată certificată). Martorul vede doar declarația lui.
- **Formularul de înregistrare (FIAM)**: apare pentru persoana accidentată înregistrată de client, după consemnarea avizării FIAM de către ITM (HG 1425/2006, art. 140 alin. (4)).
- **Procesul-verbal de cercetare**: apare doar dacă lucrătorul este singura victimă, după avizarea dosarului comisiei sau după încărcarea procesului-verbal de la ITM (HG 1425/2006, art. 132 alin. (1) lit. a)–d)).

Într-un caz cu mai multe victime, procesul-verbal conține date despre toate victimele și nu apare în portal. Pregătește exemplarele pe hârtie, la fel ca pentru familii în caz de deces.

Dosarul complet nu apare în portal, iar administratorul clientului nu are acces la dosarele de accidente.
