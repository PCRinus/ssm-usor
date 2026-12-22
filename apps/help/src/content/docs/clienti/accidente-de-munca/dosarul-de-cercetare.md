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
  - apps/portal/src/features/work-accidents/statement-identity-step.tsx
  - apps/portal/src/features/work-accidents/statement-home-step.tsx
  - apps/portal/src/features/work-accidents/statement-values.ts
  - apps/portal/src/features/work-accidents/statement-id-photo.tsx
  - apps/portal/src/features/documents/accident-rows.tsx
  - apps/api/src/modules/portal/statement-id-read.ts
  - apps/api/src/modules/portal/accident-documents.ts
  - apps/api/src/modules/work-accidents/statement-signing.ts
  - apps/api/src/modules/work-accidents/dossier.ts
  - apps/api/src/modules/work-accidents/evidence.ts
  - packages/document-engine/src/work-accidents.ts
---

## Nota de constatare la fața locului

Dacă cercetează comisia angajatorului, pregătește **Nota de constatare la fața locului** imediat după eveniment și dă-o angajatorului la semnat. Consemnează poziția victimei, echipamentul individual de protecție, starea echipamentului de muncă și alte indicii. Dacă fișa individuală de instruire este pe hârtie, consemnează în notă închiderea ei prin barare și semnătură (HG 1425/2006, art. 122 alin. (1) lit. c)).

## Procesul-verbal al modificărilor la locul evenimentului

Păstrează locul în starea rezultată din eveniment până la acordul celor care cercetează. Poți interveni doar dacă menținerea stării ar provoca alte evenimente, ar agrava starea accidentaților sau ar pune vieți în pericol (HG 1425/2006, art. 111 alin. (1)).

Dacă modifici locul, fă schițe sau fotografii după posibilități, ridică obiectele care poartă urme ale evenimentului și predă-le celor care cercetează (HG 1425/2006, art. 111 alin. (2)). Consemnează modificările în **Procesul-verbal al modificărilor la locul evenimentului**, semnat de angajator sau de reprezentantul său legal (HG 1425/2006, art. 111 alin. (3)).

## Declarații

Apasă **Cere declarații** pentru lucrătorii clientului. Pentru persoane din afară sau declarații pe hârtie, apasă **Încarcă o declarație pe hârtie** și păstrează originalul semnat. Pentru a corecta o declarație semnată, apasă **Anulează declarația** și cere una nouă. Declarația anulată rămâne în istoric.

În portal, lucrătorul poate semna o declarație doar după ce actul adițional care acoperă declarațiile este semnat de el și de administratorul clientului. Dacă are un act vechi sau nu are niciunul, portalul îi oferă versiunea nouă. Dacă actul nu este semnat de amândoi, ia declarația pe hârtie. Lucrătorul lasă goale câmpurile care nu i se aplică; pe declarație apar cu o liniuță sau rămân necompletate.

### Datele cărții de identitate

La **Carte de identitate (buletin)**, lucrătorul scrie **Seria**, **Numărul**, **Eliberat de** și **Eliberat la**, ori apasă **Fotografiază buletinul** sau **Încarcă un PDF în schimb** (primele două pagini) și verifică valorile. Dacă buletinul a expirat, portalul avertizează fără să oprească semnarea.

O citire reușită consumă un credit AI al organizației, iar numărul de citiri pe declarație este limitat (vezi [Creditele AI](/organizatie/credite-si-sms/#creditele-ai)). Când lucrătorul ajunge la limită sau creditele se termină, scrie datele de mână.

## Pune în dosar o declarație

Declarația urmează anexa 14 și intră în dosar cu forma tehnoredactată, certificată ca fiind conformă cu originalul și semnată de inspector sau de un membru al comisiei (HG 1425/2006, art. 123 lit. g)–h)).

O declarație o pot pune în dosar numai membrii comisiei sau, la un accident ușor fără comisie, specialistul care a cerut-o. Numai ei pot deschide și poza actului de identitate.

- **Declarație în portal**: apasă **Pune în dosar**. În fereastră, apasă **Vezi declarația semnată** și verifică ce atestă rubrica **Dată în fața mea/noastră**. Apoi apasă **Pune în dosar** și confirmă cu codul primit. Aplicația scrie data de azi, adaugă semnătura ta și certifică copia conformă. Semnezi ca membru al comisiei sau, la un accident ușor, ca **Persoana care a luat declarația**.
- **Declarație pe hârtie**: verifică rubrica pe originalul semnat, încarcă-l și apasă **Pune în dosar** ca să certifici copia.

Tu răspunzi pentru ce atestă rubrica și pentru conformitatea copiei. După semnare, apasă **Descarcă** pe rândul declarației și compară copia conformă cu originalul. Dacă diferă, anulează declarația.

### Dacă se schimbă traseul

O declarație semnată în portal pe formularul de accident ușor nu se mai poate pune în dosar dacă traseul devine **Comisia angajatorului** sau **ITM**. La fel, una semnată pe formularul comisiei nu se mai poate pune în dosar dacă traseul devine **Fără comisie (accident ușor)**. Anuleaz-o și cere una nouă.

## Probe și ordinea documentelor

Apasă **Încarcă un fișier** în secțiunea **Probe**. Apoi, în pasul **Dosarul trimis la ITM pentru avizare** sau **Dosarul cerut de ITM**, alege rubrica fiecărei probe la **Unde intră probele în dosar (art. 122)**. Aplicația ordonează piesele după HG 1425/2006, art. 122:

- **a)–f)** opisul, procesul-verbal de cercetare, nota de constatare, schițele și fotografiile, declarațiile accidentaților, ale martorilor și ale altor persoane;
- **g)–k)** actele privind împrejurările și cauzele, certificatul constatator și autorizațiile angajatorului, fișa factorilor de risc și fișa de aptitudine, contractul individual de muncă, fișa individuală de instruire;
- **l)–q)** după caz, concluziile medico-legale, hotărârea de declarare a decesului, certificatele de concediu medical, decizia de invaliditate, actele unităților sanitare, procesul-verbal al poliției rutiere;
- **Alte acte (alin. 2)**: expertizele, corespondența, adresa de prelungire și procesul-verbal al modificărilor la locul evenimentului.

Adaugă explicații la schițe și la fotografii și verifică dacă fotografiile sunt clare (HG 1425/2006, art. 123 lit. e)–f)). O probă inclusă într-o trimitere apare ca **Trimis** și nu se mai șterge. Pentru o corectură, alege **Încarcă o versiune nouă** din meniul fișierului.

## Cercetarea comisiei

Verifică **Procesul-verbal de cercetare** și **Opisul dosarului**. Confruntă descrierea, urmările și cauzele cu probele. Verifică încadrarea, angajatorul care înregistrează, măsurile de prevenire, responsabilii și termenele (HG 1425/2006, art. 128 lit. i)–n) și q)–t) și art. 129 alin. (8¹)). Apasă **Cercetarea s-a încheiat** când poți consemna data finalizării.

## Dosarul trimis la ITM pentru avizare

Completează ce apare la **Lipsesc încă din dosar** și apasă **Generează dosarul**. Verifică ordinea și că opisul arată numărul de file al fiecărui document și totalul, apoi apasă **Emite dosarul**. Documentele în afara procesului-verbal sunt identificate ca anexe, paginile și spațiile albe se barează, iar filele dosarului comisiei sunt numerotate și semnate de membrii comisiei (HG 1425/2006, art. 123 lit. a)–d)).

**Ștampila nu este obligatorie.** Normele menționează ștampila angajatorului, iar FIAM și anexa lui păstrează „L.S.” din model. Angajatorii, privați sau publici, nu au însă obligația să aplice ștampila pe documentele depuse la instituții sau autorități publice ori încheiate în relația cu ele. Dacă o persoană dintr-o astfel de instituție cere ștampila, săvârșește o abatere disciplinară (OG 17/2015, art. V alin. (1), (1¹) și (2¹)).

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

| Situația                                             | Unde ajunge dosarul                                                                                                                                                                      |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incapacitate temporară de muncă                      | Un exemplar la angajatorul care înregistrează. La angajatori diferiți, originalul rămâne în arhiva angajatorului care înregistrează, iar ceilalți angajatori păstrează câte un exemplar. |
| Incident periculos                                   | Un exemplar la ITM care a cercetat.                                                                                                                                                      |
| Invaliditate confirmată, deces sau accident colectiv | Originalul la organul de urmărire penală, un exemplar la ITM care a cercetat.                                                                                                            |
| Invaliditate evidentă                                | Originalul la ITM care a cercetat, un exemplar la angajatorul care înregistrează.                                                                                                        |
| Cercetare de Inspecția Muncii                        | Originalul la organul de urmărire penală, câte un exemplar la Inspecția Muncii și la ITM de la locul evenimentului.                                                                      |

Dacă faptele pot constitui infracțiuni într-un caz de incapacitate temporară sau de incident periculos, se întocmesc două exemplare, iar originalul merge la organul de urmărire penală (HG 1425/2006, art. 124 alin. (2)).

## Documentele lucrătorului după un accident

În portal, la **Documente**, lucrătorul găsește câte o secțiune pentru fiecare accident, doar cu documentele lui:

- **Declarația ta**: apare după punerea în dosar. Este originalul, dacă lucrătorul a semnat în portal, sau copia tehnoredactată certificată, dacă a dat declarația pe hârtie. Martorul vede doar declarația lui.
- **Formularul de înregistrare (FIAM)**: apare pentru persoana accidentată înregistrată de client, după consemnarea avizării FIAM de către ITM (HG 1425/2006, art. 140 alin. (4)).
- **Procesul-verbal de cercetare**: apare doar dacă lucrătorul este singura victimă, după avizarea dosarului comisiei sau după încărcarea procesului-verbal de la ITM (HG 1425/2006, art. 132 alin. (1) lit. a)–d)).

Într-un caz cu mai multe victime, procesul-verbal conține date despre toate victimele și nu apare în portal. Pregătește exemplarele pe hârtie, la fel ca pentru familii în caz de deces.

Dosarul complet nu apare în portal, iar administratorul clientului nu are acces la dosarele de accidente.
