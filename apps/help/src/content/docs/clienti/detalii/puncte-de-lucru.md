---
title: Sediul și punctele de lucru
description: Punctele de lucru ale unui client, sediul social cu sau fără activitate, datele SU și condițiile pentru fișa de medicina muncii.
topics:
  - id: detalii.puncte-de-lucru
    heading: Punctele de lucru
  - id: detalii.sediu-social
    heading: Este sediul social
  - id: detalii.sediu-fara-activitate
    heading: La sediul social se desfășoară activitate
  - id: detalii.adresa-diferita
    heading: Când adresa sediului diferă
  - id: detalii.arhivare-punct
    heading: Arhivarea unui punct de lucru
  - id: detalii.date-su
    heading: Datele SU
  - id: detalii.fel-loc-de-munca
    heading: Felul locului de muncă
  - id: detalii.norma-stingatoare
    heading: Norma de dotare cu stingătoare
  - id: detalii.punct-de-adunare
    heading: Punctul de adunare
  - id: detalii.fisa-loc-de-munca
    heading: Materialele, sursele de aprindere și echipamentele
  - id: detalii.masuri-specifice
    heading: Măsurile specifice
  - id: detalii.fisa-medicina-muncii
    heading: Fișa pentru medicina muncii
sources:
  - apps/app/src/features/evacuation-plan/plan-data.ts
  - docs/architecture/adr-018-fire-safety-means.md
  - docs/architecture/adr-048-risk-factor-sheets.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-041-su-import-questions-and-suggestions.md
  - packages/contracts/src/fire-safety.ts
  - packages/contracts/src/documents.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/app/src/features/clients/client-form.tsx
  - apps/app/src/features/clients/workplaces-card.tsx
  - apps/app/src/features/clients/workplace-columns.tsx
  - apps/app/src/features/clients/workplace-cells.tsx
  - apps/app/src/features/clients/workplace-list.ts
  - apps/app/src/features/clients/workplace-dialog.tsx
  - apps/app/src/features/clients/workplace-schema.ts
  - apps/app/src/features/missing-data/missing-rows.ts
---

Un punct de lucru este un loc unde lucrează lucrătorii clientului: sediul, un birou, un magazin, un atelier sau un șantier. Fiecare lucrător are punctul lui (vezi [Punctul de lucru](/clienti/angajati/adaugare-si-editare/#punctul-de-lucru)), iar documentele SU tipăresc fiecare punct de lucru activ, în afară de [sediul social fără activitate](#la-sediul-social-se-desfășoară-activitate). Pentru stingătoare, instalații și substanțe, vezi [Mijloace de apărare](/clienti/mijloace-de-aparare/).

## Punctele de lucru

Pe pagina **Firmă și puncte de lucru**, tabelul **Sediu și puncte de lucru** arată sediul social și celelalte locuri active. Pentru salvare ajunge **Denumire**.

- **Date SU incomplete**: lipsesc câmpuri obligatorii pentru documentația SU.
- **Niciun stingător**: punctul de lucru are activitate și are nevoie de cel puțin un stingător în **Mijloace de apărare**.
- **Fără punct de lucru**: apare la final când unii lucrători actuali nu au punct de lucru ales, inclusiv cei care lucrează la distanță. Lucrătorii cu un punct de lucru arhivat nu intră în niciun rând.

### Este sediul social

Bifează opțiunea la punctul de lucru care este sediul social. Un client are un singur sediu social. Fișa obiectivului (7.1) tipărește celelalte locuri ca puncte de lucru secundare și preia adresa sediului de aici dacă lipsește din datele firmei.

### Când adresa sediului diferă

La sediul social, aplicația compară adresa cu cea din datele firmei. Dacă diferă, apasă **Folosește această adresă** ca să copiezi adresa din datele firmei aici. Câmpurile goale din datele firmei nu contează ca diferență și nu golesc adresa. Dacă adresa corectă este cea a punctului de lucru, corecteaz-o în datele firmei (vezi [Sediul social](/clienti/adaugare-si-modificare/#sediul-social)).

## La sediul social se desfășoară activitate

La adăugarea unui client, bifează opțiunea dacă se lucrează la sediu, ca să se adauge automat ca punct de lucru. La punctul de lucru marcat ca sediu social, opțiunea este bifată inițial. Debifeaz-o când sediul este doar o adresă fără activitate, de exemplu un domiciliu sau un sediu găzduit.

Când este debifată:

- documentele SU nu cer date SU ori stingătoare pentru sediu și îl lasă deoparte din liste (5.1, 5.2, 1.8, 5.4, registre, 7.2 și 3.1). Lista **5.1** notează că la adresa lui nu se desfășoară activitate;
- adresa sediului rămâne adresa firmei, de exemplu pe fișa obiectivului (7.1);
- sediul dispare din **Mijloace de apărare**, dar datele lui revin dacă bifezi din nou;
- sediul nu poate fi ales pentru lucrători sau persoane responsabile. Persoanele legate dinainte apar pentru toate punctele de lucru.

Nu o poți debifa fără alt punct de lucru activ sau cât timp lucrează acolo lucrători actuali. Un punct de lucru în care nu se mai lucrează nu are această opțiune: [arhivează-l](#arhivarea-unui-punct-de-lucru).

### Temeiul pentru sediul fără activitate

Niciun act nu leagă stingătoarele sau fișa afișată de adresa sediului social fără activitate. Tipul și numărul stingătoarelor se stabilesc pe construcție după reglementările tehnice sau normele specifice (OMAI 163/2007, art. 131). Pentru construcțiile fără astfel de prevederi, anexa 6 dă un număr orientativ. Nota ei lasă alegerea proiectantului sau, la o construcție existentă, scenariului de incendiu ori persoanei cu atribuții, după riscul de incendiu și materialele din spațiu. La clădirile de locuit, numărul are doar caracter de recomandare (OMAI 163/2007, anexa 6).

Administratorul are obligații „în unitatea sa”, iar utilizatorul unui spațiu respectă măsurile stabilite de proprietar sau administrator (Legea 307/2006, art. 19 alin. (1) și art. 21). Declarația privind activitatea se depune separat pentru sediul social și pentru sediile secundare (Legea 265/2022, art. 121 și 122). Îndrumările Oficiului Național al Registrului Comerțului privesc și firma care nu desfășoară la sediul social activitatea declarată.

IGSU și inspectoratele județene nu au o poziție publicată pentru sediul social fără activitate. Debifarea rămâne decizia clientului, iar documentele SU arată motivul absenței din liste.

## Arhivarea unui punct de lucru

Alege **Arhivează** din meniul rândului când clientul nu mai lucrează acolo. Punctul de lucru iese din listă și din documentele generate ulterior, iar documentele emise rămân neschimbate.

Lucrătorii care îl aveau îl păstrează marcat **Arhivat**, dar nu mai poate fi ales din nou. Nu poți arhiva singurul alt punct de lucru activ cât timp la sediul social nu se desfășoară activitate.

## Datele SU

Pentru documentația SU, completează secțiunea **Apărare împotriva incendiilor** la fiecare punct de lucru activ unde se desfășoară activitate. Scrie activitatea, punctul de adunare, materialele, sursele de aprindere și echipamentele. La un spațiu fix, mai scrie suprafața utilă și alege norma de dotare.

Un singur punct de lucru incomplet oprește generarea întregului set SU.

### Felul locului de muncă

Alege **Spațiu fix** pentru un birou, magazin sau hală, ori **Șantier temporar sau mobil** pentru lucrări pe teren. Un șantier nu cere suprafață utilă, normă de dotare sau dimensiunile încăperii. Documentele SU tipăresc „—” în locul suprafeței și al normei, iar fișa obiectivului (7.1) notează „(șantier temporar sau mobil)”.

### Norma de dotare cu stingătoare

Alege categoria construcției din anexa 6 pentru construcțiile fără prevederi în reglementările tehnice specifice (OMAI 163/2007, art. 131 alin. (2) și anexa 6):

- clădiri administrative sau civile cu funcțiuni mixte: 1 la 300 m²;
- clădiri comerciale: 1 la 200 m²;
- clădiri de locuit: 1 pe nivel sau apartament, cu caracter de recomandare;
- alte amenajări: 1 la 150 m².

Pentru spații care nu intră în aceste categorii, cum este un atelier, alege **Fără normă din anexa 6**. Pe **Mijloace de apărare**, aplicația calculează minimul orientativ din **Suprafața utilă (m²)**, rotunjit în sus, cel puțin un stingător. La clădirile de locuit arată „cel puțin unul pe nivel”, iar fără normă nu arată niciun minim. Anexa folosește suprafața desfășurată, iar minimul este doar orientativ: nu se tipărește și nu blochează generarea.

### Punctul de adunare

Scrie locul unde se adună oamenii după evacuare. Apare în documentele SU și se preia la crearea unui [plan de evacuare](/clienti/planuri-de-evacuare/). Modificarea ulterioară nu actualizează planurile deja salvate.

### Materialele, sursele de aprindere și echipamentele

Trei texte tipărite în prima secțiune a documentului **5.2**, Organizarea apărării împotriva incendiilor la locul de muncă. Exemplele din câmpuri sunt doar orientative: scrie ce există efectiv la acel punct de lucru.

### Măsurile specifice

Câmp opțional pentru măsurile proprii acelui loc. Dacă rămâne gol, documentul **5.2** lasă punctul liber pentru completare de mână.

Măsurile generale sunt deja incluse în document: focul deschis doar cu permis de lucru, fumatul după regula clientului, strângerea deșeurilor combustibile și menținerea căilor de acces și evacuare libere.

## Fișa pentru medicina muncii

Documentul **14** preia condițiile spațiului de la punctul de lucru pentru toate posturile ai căror lucrători actuali lucrează acolo (HG 355/2007, anexa 3). Pentru lucrătorii fără punct de lucru și posturile fără lucrători, documentul folosește sediul social sau, dacă sediul nu are activitate, celelalte puncte de lucru active.

- **Anexe igienico-sanitare**: bifează ce există ori **niciuna**, și completează **Alte anexe** dacă este cazul.
- **Iluminat**: alege dacă este **Suficient** sau **Insuficient** și **Natural**, **Artificial** ori **Mixt**.
- **Dimensiunile încăperii**: scrie dimensiunile în metri sau bifează **Se lucrează în mai multe încăperi, de mărimi diferite**. La un șantier mobil nu se cer și pe fișă apare „variabile (pe teren / la beneficiar)”.

Poți salva punctul de lucru fără aceste date. Dacă lipsesc, poți genera toate celelalte documente SSM în afară de documentul **14**. Pentru câmpurile postului, vezi [Fișa pentru medicina muncii](/clienti/posturi/fisa-medicina-muncii/).
