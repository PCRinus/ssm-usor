---
title: Fișa pentru medicina muncii
description: Cum completezi fișa de identificare a factorilor de risc profesional a unui post și cum descarci fișa lucrătorului și fișa de solicitare.
topics:
  - id: medicina-muncii.sectiunea
    heading: Secțiunea postului
  - id: medicina-muncii.felul-muncii
    heading: Ce face lucrătorul
  - id: medicina-muncii.combinare
    heading: Cum se combină răspunsurile
  - id: medicina-muncii.intrebari-client
    heading: Întrebările pentru client
  - id: medicina-muncii.sugestii
    heading: Sugestiile
  - id: medicina-muncii.riscuri
    heading: Riscuri
  - id: medicina-muncii.incadrare
    heading: Condiții normale, deosebite sau speciale
  - id: medicina-muncii.ca-pentru
    heading: Completează ca pentru
  - id: medicina-muncii.suprasolicitari
    heading: Suprasolicitări
  - id: medicina-muncii.greutate
    heading: Greutatea maximă manipulată
  - id: medicina-muncii.expuneri
    heading: Expuneri
  - id: medicina-muncii.biologici
    heading: Agenți biologici
  - id: medicina-muncii.cancerigene
    heading: Noxe cancerigene
  - id: medicina-muncii.microclimat
    heading: Microclimat
  - id: medicina-muncii.ionizante
    heading: Radiații ionizante
  - id: medicina-muncii.protectie
    heading: Protecție
  - id: medicina-muncii.echipament-lucru
    heading: Echipament de lucru
  - id: medicina-muncii.punct-de-lucru
    heading: Punctul de lucru
  - id: medicina-muncii.fisa-lucratorului
    heading: Fișa lucrătorului
  - id: medicina-muncii.examenul
    heading: Examenul medical
  - id: medicina-muncii.cnp
    heading: CNP-ul lucrătorului
  - id: medicina-muncii.naveta
    heading: Naveta lucrătorului
  - id: medicina-muncii.solicitare
    heading: Fișa de solicitare a examenului medical
  - id: medicina-muncii.control-periodic
    heading: Fișele pentru controlul medical periodic
sources:
  - docs/architecture/adr-048-risk-factor-sheets.md
  - packages/contracts/src/risk-factor-sheets.ts
  - packages/contracts/src/risk-factor-sheet-presets.ts
  - packages/contracts/src/worker-risk-factor-sheets.ts
  - apps/app/src/features/risk-factor-sheets/*.ts
  - apps/app/src/features/risk-factor-sheets/*.tsx
  - apps/app/src/features/job-positions/job-position-columns.tsx
---

Orice angajator trebuie să asigure supravegherea sănătății lucrătorilor, indiferent de domeniu (HG 355/2007, art. 6). Examinările medicale profilactice se fac pe baza fișei de identificare a factorilor de risc profesional, după modelul din anexa 3. Angajatorul o completează obligatoriu la toate rubricile și o semnează (HG 355/2007, art. 8 alin. (5)).

Structura de medicina muncii păstrează fișa pe durata contractului cu angajatorul (HG 355/2007, art. 37 alin. (1)). Angajatorul păstrează lista locurilor de muncă cu riscuri profesionale și fișele de aptitudine (HG 355/2007, art. 38). Aplicația întocmește lista și fișele posturilor în documentul **14** al documentației SSM (vezi [Fișele factorilor de risc profesional](/clienti/documente-ssm/#fișele-factorilor-de-risc-profesional)).

## Secțiunea postului

Pe pagina postului, secțiunea **Fișa pentru medicina muncii** ține răspunsurile postului și arată starea ei:

- **De completat**: postul nu are încă niciun răspuns.
- **3 răspunsuri lipsă**: atâtea întrebări ale postului așteaptă răspuns.
- **Lipsește punctul de lucru**: postul are toate răspunsurile, dar punctul de lucru lipsește sau este incomplet.
- **2 sugestii**: fișa este completă, dar datele postului mai propun răspunsuri.
- **Completă**: totul este completat și nu mai sunt sugestii.

O întrebare fără răspuns oprește documentul 14 și nu se tipărește ca „nu” (HG 355/2007, art. 8 alin. (5)). Doar **Observații** poate rămâne gol.

În lista **Posturi și riscuri**, numărul de răspunsuri lipsă socotește doar întrebările postului, nu și punctul de lucru.

## Ce face lucrătorul

Bifează tot ce face lucrătorul pe post și opțiunile potrivite din **În plus**, ori copiază alt post al clientului. După salvare, modifici răspunsurile ca pe oricare altele.

Mai târziu, **Completează din nou…** deschide aceeași fereastră fără nimic bifat. Întrebările fără răspuns se completează automat. Pentru întrebările care au deja alt răspuns, vezi răspunsul actual și pe cel nou:

- sunt bifate cele care doar adaugă la o listă sau un text și „da”-ul unei opțiuni din **În plus**, la întrebarea ei;
- rămân nebifate cele care ar înlocui un răspuns, inclusiv „nu”, „nu este cazul”, „nu se aplică”, „-” sau „n/a”.

Ce rămâne nebifat nu se schimbă. Dacă un răspuns nou aduce un agent sau o pulbere cancerigenă, iar la **Noxe cancerigene** ai „nu este cazul”, cele două întrebări se bifează și se debifează împreună.

### Cum se combină răspunsurile

Când bifezi mai multe opțiuni sau posturi, răspunsurile se adună întrebare cu întrebare:

- „da” trece înaintea lui „nu”, iar varianta mai grea înaintea celei mai ușoare (inclusiv „nu s-au efectuat determinări” înaintea lui „sub V.L.E.”);
- listele și textele se reunesc fără dubluri, iar „nu este cazul” lasă locul unui răspuns real;
- dacă rezultatul depășește lungimea permisă, răspunsul actual rămâne neschimbat ca să-l scurtezi manual;
- lucrul așezat lângă cel în picioare dă poziția **mixtă**, iar un microclimat diferit rămâne la alegerea ta;
- o întrebare pe care un fel de muncă o lasă clientului rămâne deschisă, chiar dacă altul răspunde „nu”. O închide doar un „da” sau un răspuns real al unui post copiat.

O opțiune din **În plus** bifată singură doar adaugă la răspunsurile postului. **Categoria permisului**, **Greutatea maximă manipulată**, **Felul radiațiilor neionizante**, **Protecție colectivă** și **Observații** nu se șterg când completezi din nou.

## Întrebările pentru client

Unele răspunsuri le știe doar clientul, cum sunt greutatea maximă manipulată, protecția colectivă existentă sau lucrul în sectorul alimentar. Răspunsurile predefinite le lasă goale, ca să nu apară presupuneri pe un formular legal.

Apasă **Răspunde** (sau **Răspunde la cele …**) ca să deschizi **Răspunsurile lipsă**. Dacă nu știi încă un răspuns, lasă-l gol și apasă **Salvează**. Răspunsurile date se păstrează, iar restul rămân de completat.

## Sugestiile

Aplicația propune răspunsuri din datele postului și ale clientului:

- riscuri, agenți chimici și biologici, pulberi, zgomot, vibrații, radiații și microclimat, din evaluarea riscurilor;
- protecție colectivă, din măsurile tehnice ale evaluării (verifică dacă există deja la client, pentru că în evaluare sunt planificate);
- operațiuni executate, din activitățile postului;
- agenți chimici, din substanțele periculoase ale clientului (verifică dacă se folosesc pe acest post).

Nimic nu se salvează până nu apeși **Adaugă**. Dacă apeși **Nu se aplică**, sugestia nu mai apare cât timp textul din care vine rămâne neschimbat.

Într-o fereastră de editare, **Adaugă** pune doar partea nouă și păstrează modificările tale. Dacă sugestia nu încape sau propune altceva decât ai ales, rămâne propusă și vezi motivul sub ea.

## Riscuri

„Mișcări repetitive” din modelul legal nu apare la **Risc de**. Pe fișă se tipărește automat din **Mișcări repetitive** din **Efort și solicitări**, ca să nu se contrazică.

## Condiții normale, deosebite sau speciale

Alege încadrarea locului de muncă după legea pensiilor. Cele mai multe posturi lucrează în **condiții normale**. Alege **condiții deosebite** sau **condiții speciale** doar dacă locul de muncă este încadrat astfel prin procedura legală.

## Efort și solicitări

### Completează ca pentru

Alege un fel de muncă pentru a completa doar întrebările din **Efort și solicitări**, fără să schimbi celelalte grupuri. Sub fiecare răspuns modificat vezi ce era salvat înainte. **Greutatea maximă manipulată** nu se completează automat.

### Suprasolicitări

Opțiunile **mentale**, **emoționale** și **altele** se tipăresc pe fișă la „suprasolicitări neuropsihosenzoriale”.

### Greutatea maximă manipulată

Scrie cea mai grea sarcină manipulată, în kilograme. Nicio lege nu stabilește o greutate pentru un post, așa că întreabă clientul. Aplicația nu o completează singură.

## Expuneri

Aceste rubrici îi spun medicului la ce factori este expus lucrătorul, ca să aleagă examenele. Nu trebuie să scrii valori de laborator.

Unde se cere nivelul expunerii, alege:

- **nu este cazul**, dacă nu există sursa;
- **sub V.L.E.** sau **peste V.L.E.**, doar dacă ai un buletin de determinări;
- **nu s-au efectuat determinări**, în rest.

O expunere nemăsurată nu se tipărește niciodată ca fiind sub valoarea-limită.

### Agenți biologici

Alege grupa fiecărui agent biologic. Dacă expunerea nu are un agent anume, de exemplu la contactul cu persoane bolnave, lasă grupa **neprecizată**.

### Noxe cancerigene

Apasă **Nu este cazul** când la locul de muncă nu există agenți cancerigeni. Altfel, scrie care sunt.

La salvare, aplicația șterge răspunsul **Nu este cazul** dacă ai bifat un agent chimic cancerigen sau ai scris la pulberi:

- azbest;
- silice cristalină, de exemplu cuarț sau siliciu liber, ori silice fără formă precizată;
- fibre ceramice refractare (HG 1218/2006, anexa 4, nr. 25);
- praf de lemn, cu excepția celui provenit numai din rășinoase.

Silicea amorfă, fumul de silice, carbura de siliciu, siliciul metalic și silicații, în afară de azbest, nu șterg răspunsul. Scrie-le cu numele lor. Dacă lemnul este numai de rășinoase, scrie specia, de exemplu „praf de lemn de brad”.

Praful de lemn de esență tare este cancerigen (HG 1093/2006, anexa 1, pct. A.5; HG 1218/2006, anexa 4, nr. 18). Dacă este amestecat cu alt praf de lemn, valoarea-limită a esenței tari se aplică întregului amestec (HG 1218/2006, anexa 4, nota 3).

### Microclimat

Aplicația nu cere temperaturi în grade, presiunea în cifre sau umiditatea măsurată. Temperatura și umiditatea se tipăresc din alegerea de la **Microclimat**. Pentru **temperaturi ridicate** sau **temperaturi scăzute**, umiditatea apare „specifică locului de muncă”.

Presiunea apare „normală (atmosferică)”, sau „crescută” dacă răspunzi **Da** la **Presiune crescută** (de exemplu, lucru în chesoane sau sub apă).

### Radiații ionizante

Dacă răspunzi **Da**, pe fișă se tipăresc goale toate rubricile părții speciale din model. Completează-le de mână, din evidența dozimetrică individuală a lucrătorului, înainte de semnare (data intrării în expunere, grupa A sau B, sursele, aparatura, dozele și supraexpunerile). Când generezi documentația sau descarci fișa, primești un avertisment despre aceste rubrici.

## Protecție

Echipamentul individual de protecție nu se completează aici. Pe fișă se tipărește automat din echipamentul postului (documentul 6).

La **Protecție colectivă**, scrie doar măsurile care există deja la client, cum sunt ventilația, apărătorile, balustradele sau covoarele antiderapante. **Observații** este singura rubrică ce poate rămâne goală.

### Echipament de lucru

Scrie hainele de lucru sau uniforma obișnuită, de exemplu „șorț și bonetă”. Îmbrăcămintea de lucru și uniformele obișnuite nu sunt echipament individual de protecție (HG 1048/2006, art. 3 alin. (2) lit. a)). Pentru un birou, apasă **Nu este cazul**.

## Punctul de lucru

Anexele igienico-sanitare, iluminatul și dimensiunile încăperii țin de clădire. Le completezi o singură dată la punctul de lucru, pentru toate posturile de acolo (vezi [Fișa pentru medicina muncii](/clienti/detalii/puncte-de-lucru/#fișa-pentru-medicina-muncii)).

Rândul **Punctul de lucru** arată punctele de lucru ale lucrătorilor actuali de pe post. Un lucrător fără punct de lucru și un post fără lucrători se socotesc la sediul social. Dacă la sediu nu se desfășoară activitate, se socotesc la celelalte puncte de lucru.

Dacă clientul nu are niciun punct de lucru cu activitate, apasă **Adaugă punctul de lucru** ca să deschizi tabul **Firmă și puncte de lucru**.

## Fișa lucrătorului

Deschide tabul **Documente** al lucrătorului și apasă **Descarcă fișa…**. Primești fișa postului din ultimul document 14 emis, cu numele, CNP-ul și naveta lucrătorului. Fișa se generează la descărcare și nu se păstrează în aplicație. Angajatorul semnează exemplarul pentru clinică.

Ca să o descarci, trebuie să ai:

- documentul 14 emis pe forma actuală, cu fișa postului și punctul de lucru al lucrătorului;
- adresa completă a sediului (județ, localitate, stradă), telefonul de contact și numele și funcția reprezentantului legal (HG 355/2007, art. 8 alin. (5));
- lucrătorul la un punct de lucru activ. Dacă al lui este arhivat, mută-l întâi la altul.

Pentru un lucrător fără punct de lucru, vezi [Punctul de lucru](#punctul-de-lucru).

### Examenul medical

Alege examenul pentru care trimiți lucrătorul, din cele opt rubrici ale anexei 2.

Controlul medical periodic este obligatoriu pentru toți lucrătorii (HG 355/2007, art. 20). Examenul la reluarea activității se face după o absență de cel puțin 90 de zile pentru motive medicale sau de 6 luni pentru alte motive. Termenul este de cel mult 7 zile de la reluarea activității (HG 355/2007, art. 23).

### CNP-ul lucrătorului

Fișa nu se descarcă fără CNP. Dacă lipsește, scrie-l în fereastra de descărcare. Aplicația îl salvează și în datele lucrătorului înainte de descărcare.

### Naveta lucrătorului

Rubrica „NAVETĂ” nu poate rămâne goală, pentru că un rând gol s-ar citi „nu” (HG 355/2007, art. 8 alin. (5)). Dacă nu este completată, alege **Face navetă**, cu durata într-un singur sens (cel puțin un minut), sau **Nu face navetă**. Aplicația salvează răspunsul în datele lucrătorului. Pe fișă, la „câte ore/zi” apare drumul dus și întors, sau se bifează „nu”.

### Fișa de solicitare a examenului medical

La angajare, angajatorul completează și fișa de solicitare, după modelul din anexa 2 (HG 355/2007, art. 16 alin. (1)). Același examen se face la schimbarea locului de muncă, la detașarea în alt loc ori altă activitate și la schimbarea meseriei sau profesiei (HG 355/2007, art. 15 lit. b) și c)).

Pentru **angajare** și **schimbarea locului de muncă**, fișa de solicitare se descarcă mereu împreună cu fișa lucrătorului. Pentru celelalte examene, bifează **Adaugă și fișa de solicitare a examenului medical**.

Pe fișa de solicitare apare codul CAEN al clientului, așa că fără el nu o poți descărca. Fișa lucrătorului fără fișa de solicitare se descarcă și fără codul CAEN.

## Fișele pentru controlul medical periodic

În lista **Posturi și riscuri**, apasă **Fișe pentru medicina muncii…** ca să descarci într-un singur PDF fișele tuturor lucrătorilor actuali, pentru controlul medical periodic.

Fereastra arată câte fișe sunt gata și cine lipsește, cu motivul și butonul spre ce trebuie completat: datele lucrătorului, postul lui sau documentația SSM. Dacă lipsesc date obligatorii ale clientului, vezi ce lipsește și butonul **Completează datele firmei**. Poți include și fișele de solicitare dacă clientul are codul CAEN completat.
