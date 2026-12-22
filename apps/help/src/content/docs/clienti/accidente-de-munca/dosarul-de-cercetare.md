---
title: Dosarul de cercetare
description: Adună declarațiile și probele, verifică opisul și pregătește exemplarele dosarului și ale procesului-verbal.
sidebar:
  order: 3
topics:
  - id: accidente.nota-de-constatare
    heading: Nota de constatare la fața locului
  - id: accidente.modificari-la-locul-evenimentului
    heading: Procesul-verbal al modificărilor la locul evenimentului
  - id: accidente.declaratii
    heading: Declarații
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
  - apps/portal/src/features/work-accidents/statement-form.tsx
  - apps/portal/src/features/work-accidents/statement-id-photo.tsx
  - apps/api/src/modules/portal/statement-id-read.ts
  - apps/api/src/modules/work-accidents/dossier.ts
  - apps/api/src/modules/work-accidents/evidence.ts
  - packages/document-engine/src/work-accidents.ts
---

## Nota de constatare la fața locului

Pentru cercetarea comisiei, pregătește **Nota de constatare la fața locului** imediat după eveniment și dă-o angajatorului la semnat. Consemnează ce s-a constatat despre poziția victimei, echipamentul individual de protecție, starea echipamentului de muncă și alte indicii. Dacă fișa individuală de instruire este pe hârtie, consemnează în notă că a fost închisă prin barare și semnătură (H.G. nr. 1425/2006, art. 122 alin. (1) lit. c)).

## Procesul-verbal al modificărilor la locul evenimentului

Păstrează locul în starea rezultată din eveniment până la acordul celor care cercetează. Intervenția este permisă dacă păstrarea stării ar provoca alte evenimente, ar agrava starea accidentaților sau ar pune vieți în pericol (H.G. nr. 1425/2006, art. 111 alin. (1)). Dacă trebuie să modifici locul, fă schițe ori fotografii, după posibilități. Identifică și ridică obiectele care poartă urme ale evenimentului și predă-le celor care cercetează (art. 111 alin. (2)). Consemnează schimbările în **Procesul-verbal al modificărilor la locul evenimentului** pentru semnătura angajatorului sau a reprezentantului său legal (art. 111 alin. (3)).

## Declarații

În pasul **Declarații**, folosește **Cere declarații** pentru lucrătorii clientului implicați. Pentru o persoană din afara clientului sau când folosești hârtia, alege **Încarcă o declarație pe hârtie** și păstrează originalul semnat. O declarație deja semnată se corectează prin **Anulează declarația** și o cerere nouă. Declarația anulată rămâne în istoric.

În **Cere declarații**, sub fiecare lucrător vezi dacă poate semna în portal. Unui lucrător fără act adițional sau cu un act adițional vechi, portalul îi dă să semneze versiunea nouă. Declarația o poate semna după ce actul este semnat și de administratorul clientului. Altfel, declarația se ia pe hârtie. În portal, lucrătorul completează datele cerute în formular și poate bifa **nu e cazul** lângă rubricile care oferă această opțiune.

În dosarul de cercetare, declarația urmează modelul din anexa nr. 14 și este însoțită de copia tehnoredactată, certificată și semnată de inspectorul care a cercetat sau de un membru al comisiei (H.G. nr. 1425/2006, art. 123 lit. g)–h)). La un accident ușor fără comisie, formularul poartă rubrica **Persoana care a luat declarația** (fără caseta membrilor comisiei), iar copia tehnoredactată este certificată și pusă în dosar de specialistul care a cerut declarația. Dacă traseul cazului se schimbă între accident ușor și comisie după ce o declarație a fost semnată, declarația de pe celălalt formular nu se mai poate pune în dosar: anuleaz-o și cere-o din nou. Vezi [Pune în dosar o declarație](/clienti/angajati/portal-si-act-aditional/#pune-în-dosar-o-declarație) pentru ce verifici și ce atestă semnătura ta.

### Datele cărții de identitate

Când lucrătorul alege **Carte de identitate (buletin)**, portalul cere **Seria**, **Numărul**, **Eliberat de** și **Eliberat la**. Le poate scrie direct, poate folosi **Fotografiază buletinul** sau, dacă are buletinul scanat, **Încarcă un PDF**; din PDF se citesc primele două pagini, de obicei fața și spatele buletinului. După citire, verifică valorile și completează sau corectează ce e nevoie înainte de semnare. Dacă buletinul citit a expirat, portalul îi arată data expirării și îi spune să citească buletinul nou, dacă îl are deja. Avertismentul nu oprește semnarea.

Portalul permite cel mult cinci citiri reușite pentru aceeași declarație și arată sub buton câte încercări mai are lucrătorul. O citire consumă un credit AI al organizației. Dacă nu reușește, creditul revine în cont și lucrătorul poate încerca din nou. Când creditele disponibile s-au terminat sau a ajuns la limita de citiri, lucrătorul scrie datele de mână; după a cincea citire, **Fotografiază buletinul** devine inactiv. Vezi și [Creditele AI](/organizatie/credite-si-sms/#creditele-ai).

## Probe și ordinea documentelor

În **Probe**, alege **Încarcă un fișier**. La **Unde intră probele în dosar (art. 122)** alege rubrica fiecărei probe. Aplicația așază documentele în ordinea opisului, după art. 122 din H.G. nr. 1425/2006:

- **a)–f)** opisul, procesul-verbal de cercetare, nota de constatare, schițele și fotografiile, declarațiile accidentaților, apoi cele ale martorilor și ale altor persoane care pot lămuri evenimentul.
- **g)–k)** actele privind împrejurările și cauzele, certificatul constatator și autorizațiile angajatorului, fișa factorilor de risc și fișa de aptitudine, contractul individual de muncă și fișa individuală de instruire.
- **l)–q)** după caz, concluziile medico-legale, hotărârea de declarare a decesului, certificatele de concediu medical, decizia de încadrare în grad de invaliditate, actele unităților sanitare și procesul-verbal al poliției rutiere.
- **Alte acte (alin. 2)** pentru documente precum expertizele, corespondența, adresa de prelungire și procesul-verbal al modificărilor la locul evenimentului.

Adaugă explicații la schițe și la fotografii și verifică dacă fotografiile sunt clare (H.G. nr. 1425/2006, art. 123 lit. e)–f)). Când o probă a intrat într-o trimitere înregistrată, apare ca **Trimis** și rămâne în dosar. Dacă ai o corectură, folosește **Încarcă o versiune nouă**. Istoricul păstrează proba trimisă.

## Cercetarea comisiei

În **Cercetarea comisiei**, verifică **Procesul-verbal de cercetare** și **Opisul dosarului**. În procesul-verbal, confruntă descrierea, urmările și cauzele cu probele, verifică încadrarea, angajatorul care înregistrează, măsurile de prevenire, responsabilii și termenele (H.G. nr. 1425/2006, art. 128 lit. i)–n) și q)–t) și art. 129 alin. (8¹)). Alege **Cercetarea s-a încheiat** când poți consemna data finalizării.

## Dosarul trimis la ITM pentru avizare

În pasul **Dosarul trimis la ITM pentru avizare**, urmează lista **Lipsesc încă din dosar** și alege **Generează dosarul**. Înainte de **Emite dosarul**, verifică ordinea și faptul că opisul arată numărul de file pentru fiecare document și totalul. Actele în afara procesului-verbal sunt identificate ca anexe, iar paginile și spațiile albe se barează (H.G. nr. 1425/2006, art. 123 lit. b)–d)). Pentru dosarul comisiei, art. 123 lit. a) descrie filele numerotate, semnate de membrii comisiei și ștampilate cu ștampila angajatorului.

Trimite dosarul comisiei la ITM pe raza căruia s-a produs evenimentul, pentru verificare și avizare (H.G. nr. 1425/2006, art. 125 alin. (1)). Apoi folosește **Înregistrează trimiterea**. Dacă primești documentele înapoi cu observații, vezi [Dosarul refăcut după returnare](/clienti/accidente-de-munca/termenele/#dosarul-refăcut-după-returnare).

Pentru un accident ușor la care ITM a cerut dosarul, pasul **Dosarul cerut de ITM** folosește aceleași acțiuni: generezi, emiți și descarci dosarul numerotat, fără blocul de semnături al comisiei pe pagini, cu procesul-verbal al accidentului ușor încărcat pus imediat după opis.

## Pe cine mai anunți și cui trimiți o copie

Dacă sunt victime ale altor angajatori, angajatorul pe teritoriul căruia a avut loc evenimentul îi anunță și pe angajatorii acelor victime (H.G. nr. 1425/2006, art. 108 alin. (2)).

**Procesul-verbal de cercetare** are destinatari stabiliți de H.G. nr. 1425/2006, art. 132 alin. (1):

| Urmarea                                   | Cui îi revine un exemplar                                                                                                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incapacitate temporară de muncă           | Angajatorului care înregistrează, ITM care a avizat dosarul, asigurătorului și victimelor. Dacă lucrătorii au angajatori diferiți, câte un exemplar și pentru fiecare angajator. |
| Invaliditate                              | Angajatorului care înregistrează, organului de urmărire penală, ITM care a cercetat, Inspecției Muncii, asigurătorului și victimelor.                                            |
| Accident mortal, inclusiv în afara muncii | Angajatorului care înregistrează, organului de urmărire penală, ITM care a cercetat, Inspecției Muncii, asigurătorului și familiilor victimelor.                                 |
| Incident periculos                        | Angajatorului care înregistrează incidentul, organelor de urmărire penală, ITM care a cercetat, Inspecției Muncii și asigurătorului.                                             |

Mai trimite un exemplar angajatorului la care s-a produs accidentul, dacă este diferit de cel care îl înregistrează. Dacă sediul, domiciliul ori reședința angajatorului care înregistrează se află în alt județ decât locul accidentului, trimite un exemplar și ITM de acolo (H.G. nr. 1425/2006, art. 133). Pentru familii și pentru victimele unui caz cu mai multe victime, pregătește tu exemplarele de predat.

**Dosarul de cercetare** se păstrează potrivit H.G. nr. 1425/2006, art. 124:

| Situația                                             | Unde ajunge dosarul                                                                                                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incapacitate temporară de muncă                      | Un exemplar în arhiva angajatorului care înregistrează. Când victimele au angajatori diferiți, originalul rămâne în această arhivă și ceilalți angajatori păstrează câte un exemplar. |
| Incident periculos                                   | Un exemplar la ITM care a cercetat.                                                                                                                                                   |
| Invaliditate confirmată, deces sau accident colectiv | Originalul la organul de urmărire penală, un exemplar la ITM care a cercetat.                                                                                                         |
| Invaliditate evidentă                                | Originalul la ITM care a cercetat, un exemplar la angajatorul care înregistrează.                                                                                                     |
| Cercetare de Inspecția Muncii                        | Originalul la organul de urmărire penală, câte un exemplar la Inspecția Muncii și la ITM de la locul evenimentului.                                                                   |

Când faptele pot constitui infracțiuni într-un caz de incapacitate temporară sau de incident periculos, se fac două exemplare, iar originalul merge la organul de urmărire penală (art. 124 alin. (2)).
