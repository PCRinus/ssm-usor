---
title: Sediul și punctele de lucru
description: Punctele de lucru ale unui client, sediul social, adresele lor și datele SU pe care le cer documentele, câmp cu câmp.
topics:
  - id: detalii.puncte-de-lucru
    heading: Lista punctelor de lucru
  - id: detalii.adaugare-punct
    heading: Adăugarea unui punct de lucru
  - id: detalii.denumire-punct
    heading: Denumirea
  - id: detalii.sediu-social
    heading: Este sediul social
  - id: detalii.sediu-fara-activitate
    heading: La sediul social se desfășoară activitate
  - id: detalii.adresa-punct
    heading: Adresa
  - id: detalii.adresa-diferita
    heading: Când adresa sediului diferă
  - id: detalii.arhivare-punct
    heading: Arhivarea unui punct de lucru
  - id: detalii.date-su
    heading: Datele SU
  - id: detalii.activitate
    heading: Activitatea
  - id: detalii.fel-loc-de-munca
    heading: Felul locului de muncă
  - id: detalii.suprafata-utila
    heading: Suprafața utilă
  - id: detalii.norma-stingatoare
    heading: Norma de dotare cu stingătoare
  - id: detalii.punct-de-adunare
    heading: Punctul de adunare
  - id: detalii.fisa-loc-de-munca
    heading: Materialele, sursele de aprindere și echipamentele
  - id: detalii.masuri-specifice
    heading: Măsurile specifice
  - id: detalii.date-su-incomplete
    heading: Date SU incomplete
  - id: detalii.fisa-medicina-muncii
    heading: Fișa pentru medicina muncii
  - id: detalii.anexe-sanitare
    heading: Anexele igienico-sanitare
  - id: detalii.iluminat
    heading: Iluminatul
  - id: detalii.dimensiuni-incapere
    heading: Dimensiunile încăperii
sources:
  - apps/app/src/features/evacuation-plan/plan-data.ts
  - docs/architecture/adr-018-fire-safety-means.md
  - docs/architecture/adr-048-risk-factor-sheets.md
  - docs/architecture/adr-020-fire-safety-from-ten-employees.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-041-su-import-questions-and-suggestions.md
  - docs/architecture/adr-030-import-from-documents.md
  - packages/contracts/src/fire-safety.ts
  - packages/contracts/src/documents.ts
  - apps/api/src/modules/documents/fire-safety.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/app/src/features/clients/workplaces-card.tsx
  - apps/app/src/features/clients/workplace-columns.tsx
  - apps/app/src/features/clients/workplace-cells.tsx
  - apps/app/src/features/clients/workplace-list.ts
  - apps/app/src/features/clients/workplace-dialog.tsx
  - apps/app/src/features/clients/workplace-schema.ts
  - apps/app/src/features/fire-safety-means/fire-means-schema.ts
  - apps/app/src/features/fire-safety-means/fire-safety-means-page.tsx
  - apps/app/src/features/fire-safety-means/substance-dialog.tsx
  - apps/app/src/features/fire-safety-means/safety-sheet-reader.tsx
  - apps/app/src/features/missing-data/missing-rows.ts
---

Un punct de lucru e un loc în care lucrează lucrătorii clientului: sediul, un magazin, un birou, un atelier, un șantier. Fiecare lucrător are punctul lui de lucru (vezi [Punctul de lucru](/clienti/angajati/adaugare-si-editare/#punctul-de-lucru)), iar documentele SU tipăresc fiecare punct de lucru activ, cu activitatea, adresa și mijloacele lui de apărare împotriva incendiilor. Singura excepție e sediul social care e doar o adresă (vezi [La sediul social se desfășoară activitate](#la-sediul-social-se-desfășoară-activitate)).

## Lista punctelor de lucru

Punctele de lucru sunt pe pagina **Firmă și puncte de lucru**, în tabelul **Sediu și puncte de lucru**, cu sediul social primul și celelalte după denumire. Fiecare rând arată:

- **Denumire**, iar dedesubt felul locului: **Sediu social**, **Sediu social, fără activitate** (vezi [La sediul social se desfășoară activitate](#la-sediul-social-se-desfășoară-activitate)) sau **Șantier temporar sau mobil** (vezi [Felul locului de muncă](#felul-locului-de-muncă)). Unui punct de lucru căruia îi lipsesc date cerute de documentele SU îi vezi în locul lor, cu portocaliu, **Date SU incomplete** (vezi [Date SU incomplete](#date-su-incomplete));
- **Adresă**, iar la sediul social, cu portocaliu, adresa din datele firmei când diferă (vezi [Când adresa sediului diferă](#când-adresa-sediului-diferă));
- **Activitate** (vezi [Activitatea](#activitatea));
- **Lucrători**: câți lucrători actuali au acest punct de lucru. Numărul duce la lista **Lucrători** a clientului, filtrată pe punctul de lucru, unde îi vezi pe aceiași lucrători;
- **Mijloace de apărare**: câte stingătoare, alte echipamente și instalații are punctul de lucru pe pagina **Mijloace de apărare**, cu un link spre el, iar dedesubt cea mai apropiată verificare. Dacă a trecut termenul unei verificări, vezi cu roșu câte au verificarea depășită. Un punct de lucru la care se desfășoară activitate și nu are niciun stingător arată cu portocaliu **Niciun stingător**, pentru că documentele SU cer cel puțin unul.

Când unii lucrători actuali nu au punct de lucru, tabelul se încheie cu rândul **Fără punct de lucru** și numărul lor. Numărul, ca și rândul, duce la lista **Lucrători** filtrată pe **Fără punct de lucru**, unde le poți alege punctul de lucru din fișa fiecăruia. Tot aici apar, deocamdată, și lucrătorii care lucrează la distanță. Lucrătorii care au un punct de lucru arhivat nu se numără nici la un rând.

Pe telefon tabelul se derulează spre dreapta, ca să vezi celelalte coloane.

Un clic pe rând deschide punctul de lucru ca să-l modifici. Din meniul de la capătul rândului ajungi la **Modifică** și **Arhivează**.

## Adăugarea unui punct de lucru

Alege **Adaugă** de lângă titlul **Sediu și puncte de lucru**. Același dialog se deschide și din formularul lucrătorului, cu **Adaugă un punct de lucru nou…**.

Doar denumirea e obligatorie. Poți salva și fără datele SU: ce lipsește îți cere aplicația când generezi documentele SU.

Începe cu sediul social, apoi adaugă celelalte locuri în care lucrează clientul.

### Denumirea

Cum îi spuneți locului, de exemplu „Sediu social” sau „Magazin Timișoara”. Între 2 și 160 de caractere. Documentele SU o tipăresc.

### Este sediul social

Bifează căsuța pentru punctul de lucru care e sediul social al firmei. Un client are un singur sediu social. Dacă bifezi căsuța la al doilea punct de lucru, vezi „Clientul are deja un sediu social. Modifică-l pe acela sau debifează opțiunea.”

Fișa obiectivului (7.1) din setul SU tipărește celelalte puncte de lucru ca puncte de lucru ale firmei. Când adresa sediului lipsește din datele firmei, fișa folosește adresa acestui punct de lucru.

### La sediul social se desfășoară activitate

Căsuța apare doar la sediul social și e bifată de la început. Debifeaz-o când sediul e doar o adresă, la care clientul nu lucrează: un domiciliu sau un sediu găzduit de altă firmă.

Când e debifată:

- dialogul nu mai arată secțiunea **Apărare împotriva incendiilor**, iar documentele SU nu cer pentru sediu nici date SU, nici stingător;
- documentele SU lasă sediul deoparte peste tot unde enumeră locurile de muncă: lista mijloacelor de apărare (5.1), fișa și instrucțiunile afișate la locul de muncă (5.2), decizia pentru perioadele caniculare și sezonul rece (1.8), graficele de verificare (5.4), registrele, raportul de evaluare (7.2) și tematica (3.1);
- lista mijloacelor de apărare împotriva incendiilor spune într-un rând că la sediul social nu se desfășoară activitate, cu adresa sediului, ca să se vadă de ce acolo nu e niciun stingător;
- adresa sediului rămâne adresa firmei unde documentele o tipăresc ca atare, de exemplu pe fișa obiectivului;
- pe pagina **Mijloace de apărare** sediul nu mai are card. Ce ai completat înainte pentru el (datele SU, stingătoarele, instalațiile, verificările, clădirea) rămâne păstrat, dar nu se mai vede și nu se tipărește; revine dacă bifezi din nou căsuța;
- sediul nu mai poate fi ales ca punct de lucru al unui angajat, nici la importul angajaților din fișe;
- sediul nu mai poate fi ales ca loc de muncă al unei persoane responsabile. O persoană legată de sediu dinainte rămâne așa, iar documentele SU o trec ca pe una legată de toate locurile de muncă.

Nu poți debifa căsuța când:

- clientul nu are alt punct de lucru activ. Vezi „Clientul nu are alt punct de lucru activ. Adaugă întâi punctul de lucru în care se desfășoară activitatea.” Din același motiv nu poți arhiva ultimul punct de lucru cât timp la sediu nu se desfășoară activitate;
- la sediu lucrează angajați actuali. Mesajul spune câți; mută-i întâi, din fișa fiecăruia, la punctul de lucru unde lucrează.

Când imporți clientul din documente, importul îți poate propune că la sediul social nu se desfășoară activitate, dacă documentele numesc un punct de lucru separat și nu pun nimic la sediu; răspunsul e tot al tău (vezi [Importul unui client din documente](/clienti/import/#importul-unui-client-din-documente)).

Un punct de lucru în care nu se mai lucrează nu are această căsuță: îl arhivezi (vezi [Arhivarea unui punct de lucru](#arhivarea-unui-punct-de-lucru)).

Niciunul dintre actele următoare nu leagă un stingător sau o fișă afișată de adresa sediului social. Normele generale de apărare împotriva incendiilor stabilesc tipul și numărul stingătoarelor pe construcție, după reglementările tehnice sau normele specifice (OMAI 163/2007, art. 131). Pentru construcțiile fără astfel de prevederi, anexa 6 dă un număr orientativ, iar nota ei lasă alegerea proiectantului sau, la o construcție existentă, scenariului de incendiu ori persoanei cu atribuții, după riscul de incendiu și materialele din spațiu; la clădirile de locuit numărul e doar o recomandare. Legea 307/2006 dă obligațiile administratorului „în unitatea sa” (art. 19), iar celui care folosește un spațiu îi cere să respecte măsurile stabilite de proprietar sau de administrator (art. 21). Legea 265/2022 cere declarația privind activitatea pentru sediul social și pentru fiecare sediu secundar (art. 121 și 122), iar îndrumările Oficiului Național al Registrului Comerțului privesc și firma care nu desfășoară la sediul social activitatea declarată.

Nici Inspectoratul General pentru Situații de Urgență, nici vreun inspectorat județean nu a publicat o poziție despre un sediu social la care nu se desfășoară activitate. De aceea căsuța debifată rămâne răspunsul clientului, iar documentele SU arată de ce sediul lipsește din liste.

### Adresa

Alege **Județ**, apoi **Localitate** din localitățile acelui județ, și scrie **Adresă**, cel mult 240 de caractere. Când schimbi județul, localitatea se golește, ca să o alegi din noul județ. Toate trei sunt opționale.

### Când adresa sediului diferă

La sediul social, aplicația compară adresa punctului de lucru cu adresa sediului din datele firmei. Dacă diferă, sub adresă vezi „În datele firmei: …” și **Folosește această adresă**, care copiază adresa din datele firmei la punctul de lucru.

Contează doar ce e completat în datele firmei: un câmp gol acolo nu e o diferență și nu golește adresa punctului de lucru. Dacă adresa bună e cea a punctului de lucru, corecteaz-o în datele firmei (vezi [Sediul social](/clienti/adaugare-si-modificare/#sediul-social)).

## Arhivarea unui punct de lucru

Arhivezi un punct de lucru în care clientul nu mai lucrează. Alege **Arhivează** din meniul rândului și confirmă. Punctul de lucru nu mai apare în listă și nici în documentele generate de acum înainte. Documentele deja emise rămân neschimbate.

Lucrătorii care îl aveau îl păstrează, marcat **Arhivat**, dar nu mai poate fi ales din nou.

## Datele SU

Secțiunea **Apărare împotriva incendiilor** din dialog ține ce cer documentele SU despre fiecare punct de lucru. Documentele SU cer toate câmpurile fără „(opțional)”:

- activitatea;
- la un spațiu fix, suprafața utilă și norma de dotare cu stingătoare;
- punctul de adunare;
- materialele combustibile, sursele de aprindere și echipamentele și mijloacele de lucru.

Setul SU se generează întreg, așa că un singur punct de lucru activ cu date lipsă oprește tot setul. Sediul social la care nu se desfășoară activitate nu e cerut. În lista datelor lipsă apare „Datele SU ale locurilor de muncă”; linkul deschide primul punct de lucru incomplet, la primul câmp lipsă.

### Activitatea

Ce se face în acel loc, de exemplu „Gelaterie”, „Birouri” sau „Atelier de sudură”. Între 2 și 160 de caractere. Documentele SU tipăresc activitatea fiecărui punct de lucru, iar fișa obiectivului o trece la domeniul de activitate al firmei.

### Felul locului de muncă

- **Spațiu fix**: un sediu, un birou, un magazin, o hală;
- **Șantier temporar sau mobil**: un loc în care se lucrează o perioadă, ca la o firmă de construcții.

Un șantier nu are suprafață utilă și nici normă de dotare cu stingătoare, așa că cele două câmpuri dispar când îl alegi, iar documentele tipăresc „—” în locul lor. Fișa obiectivului îl trece printre punctele de lucru cu mențiunea „(șantier temporar sau mobil)”.

### Suprafața utilă

În metri pătrați, un număr întreg între 1 și 1.000.000. Altfel vezi „Introdu suprafața în metri pătrați, un număr întreg de la 1 la 1.000.000.” Lista mijloacelor de apărare împotriva incendiilor o tipărește, iar pagina **Mijloace de apărare** o folosește ca să-ți arate câte stingătoare recomandă norma.

### Norma de dotare cu stingătoare

Categoria de construcție în care se încadrează spațiul, din anexa 6 a Normelor generale de apărare împotriva incendiilor (OMAI 163/2007, art. 131 alin. (2) și anexa 6). Anexa dă un număr orientativ de stingătoare portative pentru construcțiile pentru care reglementările tehnice nu prevăd altceva:

- clădiri administrative: 1 la 300 m²;
- clădiri comerciale: 1 la 200 m²;
- clădiri de locuit: 1 pe nivel/apartament, cu caracter de recomandare;
- clădiri civile cu funcțiuni mixte: 1 la 300 m²;
- alte amenajări: 1 la 150 m².

Sub listă vezi ce cuprinde categoria aleasă. Pentru un spațiu care nu se încadrează în nicio categorie, de exemplu un atelier, alege **Fără normă din anexa 6**.

Pe pagina **Mijloace de apărare**, lângă numărul de stingătoare al punctului de lucru, vezi minimul orientativ: suprafața împărțită la suprafața din normă, rotunjită în sus, cel puțin un stingător. La clădirile de locuit vezi „cel puțin unul pe nivel”, iar fără normă nu vezi niciun minim. Anexa socotește numărul după suprafața desfășurată; aplicația îl socotește din suprafața pe care o scrii aici.

Minimul e doar o indicație: nu se tipărește și nu oprește generarea. Anexa îl numește orientativ și spune că tipul și numărul de stingătoare le stabilește proiectantul sau, la construcțiile existente, scenariile de incendiu ori persoana cu atribuții, după riscul de incendiu și materialele din spațiu. Ce cere aplicația la generare e cel puțin un stingător la fiecare punct de lucru activ, în afară de sediul social la care nu se desfășoară activitate.

### Punctul de adunare

Locul în care se strâng oamenii după evacuare, de exemplu „parcarea din fața clădirii”. Între 2 și 240 de caractere. Documentele SU îl tipăresc pentru fiecare punct de lucru. Când creezi un [plan de evacuare](/clienti/documente-su/#planuri-de-evacuare), editorul preia acest loc și adresa punctului de lucru. Dacă le schimbi ulterior, verifică și planurile pe care le-ai desenat deja.

### Materialele, sursele de aprindere și echipamentele

Trei texte despre locul acela, pe care doar cine îl cunoaște le poate scrie. Documentul „Organizarea apărării împotriva incendiilor la locul de muncă” le tipărește în prima lui secțiune:

- **Materiale combustibile**: ce poate arde, de exemplu „produse finite din lemn, lacuri, solvenți”;
- **Surse de aprindere**: de unde poate porni un incendiu, de exemplu „de natură electrică, termică, autoaprindere”;
- **Echipamente și mijloace de lucru**: cu ce se lucrează acolo, de exemplu „motoare electrice, instalații de ventilație, scule”.

Fiecare are între 2 și 600 de caractere. Exemplele din câmpuri sunt doar sugestii; scrie ce e la acel punct de lucru.

### Măsurile specifice

Opționale, între 2 și 600 de caractere: ce măsuri cere doar acel loc, de exemplu „asigurarea funcționării sistemului de evacuare a gazelor”. Lăsate goale, documentul tipărește punctul lor gol, ca să fie completat de mână.

Măsurile generale, aceleași la orice punct de lucru, sunt deja în document. Printre ele: focul deschis numai cu permis de lucru, fumatul după regula clientului, deșeurile combustibile strânse în timpul activității și la terminarea fiecărui schimb și căile de acces și de evacuare ținute libere.

### Date SU incomplete

Rândul din listă arată că punctului de lucru îi lipsește cel puțin unul dintre câmpurile cerute de documentele SU. Deschide-l și completează câmpurile fără „(opțional)” din secțiunea **Apărare împotriva incendiilor**.

## Fișa pentru medicina muncii

Fișa de identificare a factorilor de risc profesional a fiecărui post, din documentul 14, tipărește și cum arată locul în care se lucrează (H.G. nr. 355/2007, anexa nr. 3). Răspunzi o singură dată, la punctul de lucru, în secțiunea **Fișa pentru medicina muncii** a dialogului, iar răspunsurile ajung în fișele tuturor posturilor ai căror lucrători actuali lucrează acolo. Un lucrător fără punct de lucru și un post fără lucrători se socotesc la sediul social; când la sediu nu se desfășoară activitate, la celelalte puncte de lucru. Cum se răspunde despre post este în [Fișa pentru medicina muncii](/clienti/posturi/fisa-medicina-muncii/).

Poți salva punctul de lucru și fără aceste răspunsuri. Documentul 14 le așteaptă pentru fiecare punct de lucru pe care îl descriu fișele; până atunci, fereastra de generare numește punctele de lucru și te aduce aici, iar restul documentației se generează.

### Anexele igienico-sanitare

Ce are locul de muncă: vestiar, chiuvetă, WC, duș, sală de mese, spațiu de recreere. Bifează **Niciuna** când nu are niciuna dintre ele. La **Alte anexe** scrii ce mai are, de exemplu „oficiu”; rămâne opțional.

### Iluminatul

Dacă iluminatul e **Suficient** sau **Insuficient**, și dacă e **Natural**, **Artificial** sau **Mixt**.

### Dimensiunile încăperii

Lungimea, lățimea și înălțimea încăperii în care se lucrează, în metri. Când se lucrează în mai multe încăperi, de mărimi diferite, bifează **Se lucrează în mai multe încăperi, de mărimi diferite** în loc de dimensiuni. La un șantier temporar sau mobil nu se întreabă: fișa tipărește „variabile (pe teren / la beneficiar)”.

## Substanțele periculoase

Pe pagina **Mijloace de apărare**, sub punctele de lucru, cardul **Substanțe periculoase** ține lista substanțelor periculoase ale clientului, pe care documentele SU o tipăresc în lista substanțelor periculoase (5.3). Pentru fiecare substanță scrii denumirea, clasificarea, cantitatea deținută și opt texte: proprietățile fizico-chimice, codurile de identificare, riscurile pentru sănătate și mediu, mijloacele de protecție, măsurile de intervenție și de prim ajutor, substanțele pentru stingere, locul de depozitare și modul de manipulare. Sub fiecare câmp scrie din ce secțiune a fișei cu date de securitate se copiază. Un text lăsat gol apare în listă ca loc de completat.

Fișa cu date de securitate o primește clientul de la furnizorul produsului. Regulamentul (CE) nr. 1907/2006 (REACH), art. 31 alin. (1), îi cere furnizorului unui produs periculos s-o dea, întocmită după anexa II, cu cele 16 secțiuni ale ei; alin. (5) cere ca fișa să fie într-o limbă oficială a statului în care se vinde produsul, iar alin. (8), s-o dea gratuit, pe hârtie sau electronic, cel târziu la prima livrare. Clasificarea din secțiunea 2 este cea după Regulamentul (CE) nr. 1272/2008 (CLP).

### Completarea din fișa cu date de securitate

În fereastra unei substanțe, nouă sau deja în listă, inclusiv una preluată din import cu eticheta „Incompletă”, alegi **Alege fișa (PDF)** și PDF-ul fișei produsului. O fișă înseamnă o substanță. Citirea folosește 3 credite AI, iar fereastra îți arată, înainte să alegi fișierul, câte îți mai rămân. Dacă nu-ți ajung, butonul nu se poate apăsa.

Citirea durează de obicei sub un minut. Între timp poți completa cantitatea și locul de depozitare, dar fereastra nu se poate închide până se termină citirea, ca să nu pierzi o citire plătită. După citire:

- **Câmpurile goale** se completează din fișă și sunt marcate „Din fișă” până le modifici. Textele sunt în română, și când fișa e în altă limbă, și sunt scurtate la ce contează pentru apărarea împotriva incendiilor și pentru prima intervenție. O secțiune pe care fișa n-o completează lasă câmpul gol.
- **Un câmp completat deja** rămâne cum l-ai scris. Dacă fișa spune altceva, vezi sub el „Păstrăm textul tău. În fișă: …”; cu **Folosește textul din fișă** îl iei pe cel din fișă. Dacă modifici sau ștergi câmpul, textul din fișă de sub el dispare.
- **O a doua fișă**, citită cu **Citește altă fișă**, completează la fel: câmpurile goale și cele încă marcate „Din fișă”. Un câmp completat doar de prima fișă își păstrează textul și marcajul.
- **Cantitatea și locul de depozitare** nu se completează niciodată: sunt ale clientului, nu ale produsului.
- **Nimic nu se salvează** până nu apeși **Salvează**. Fișierul nu se păstrează; dacă vrei să-l ai la client, îl încarci la **Alte documente**.

Fiecare frază de pericol (H sau EUH), număr CAS, CE sau ONU trecut în ce am completat trebuie să apară în fișă. Unul pe care nu-l găsim în fișă îl lăsăm deoparte, iar fereastra îți spune câte am lăsat, ca să verifici în fișă clasificarea și codurile de identificare.

Citim deocamdată doar fișe în PDF cu text, cum le trimit furnizorii, de cel mult 10 MB și 40 de pagini. O fișă scanată sau fotografiată, un fișier deteriorat sau protejat cu parolă și un document care nu e o fișă cu date de securitate, de exemplu o fișă tehnică sau o etichetă, nu se citesc, iar creditele îți sunt returnate. La fel când citirea nu reușește din motive care nu țin de fișier. Fereastra îți spune de fiecare dată dacă ți-au fost returnate creditele; un fișier refuzat înainte de citire, de exemplu unul care nu e PDF sau are peste 10 MB, nu folosește credite.
