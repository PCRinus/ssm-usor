---
title: Fișa pentru medicina muncii
description: Răspunsurile din care se completează fișa de identificare a factorilor de risc profesional a unui post, întrebare cu întrebare, și fișa fiecărui lucrător pentru examenul medical, cu fișa de solicitare.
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
  - id: medicina-muncii.organizare
    heading: Organizarea muncii
  - id: medicina-muncii.sectie
    heading: Secția sau departamentul
  - id: medicina-muncii.echipa
    heading: Lucru în echipă
  - id: medicina-muncii.ore
    heading: Ore pe zi
  - id: medicina-muncii.schimburi
    heading: Schimburi
  - id: medicina-muncii.noapte
    heading: Schimb de noapte
  - id: medicina-muncii.pauze
    heading: Pauze organizate
  - id: medicina-muncii.banda
    heading: Bandă rulantă
  - id: medicina-muncii.riscuri
    heading: Riscuri
  - id: medicina-muncii.risc-de
    heading: Risc de
  - id: medicina-muncii.alte-riscuri
    heading: Alte riscuri
  - id: medicina-muncii.conditii
    heading: Condiții de muncă
  - id: medicina-muncii.masina
    heading: Conduce mașina firmei
  - id: medicina-muncii.permis
    heading: Categoria permisului
  - id: medicina-muncii.incinta
    heading: Conduce utilaje numai în incintă
  - id: medicina-muncii.incadrare
    heading: Condiții normale, deosebite sau speciale
  - id: medicina-muncii.alimentar
    heading: Lucrează în sectorul alimentar
  - id: medicina-muncii.arma
    heading: Port-armă
  - id: medicina-muncii.operatiuni
    heading: Operațiuni executate
  - id: medicina-muncii.spatiu
    heading: Spațiul de lucru
  - id: medicina-muncii.suprafata
    heading: Suprafața de lucru
  - id: medicina-muncii.unde
    heading: Unde se lucrează
  - id: medicina-muncii.precizari
    heading: Alte precizări
  - id: medicina-muncii.teren
    heading: Deplasări pe teren
  - id: medicina-muncii.ce-deplasari
    heading: Ce deplasări
  - id: medicina-muncii.efort
    heading: Efort și solicitări
  - id: medicina-muncii.ca-pentru
    heading: Completează ca pentru
  - id: medicina-muncii.efort-fizic
    heading: Efort fizic
  - id: medicina-muncii.pozitie
    heading: Poziția de lucru
  - id: medicina-muncii.pozitii-fortate
    heading: Poziții forțate
  - id: medicina-muncii.ce-pozitii
    heading: Ce poziții forțate
  - id: medicina-muncii.gesturi
    heading: Gesturi profesionale
  - id: medicina-muncii.suprasolicitari
    heading: Suprasolicitări
  - id: medicina-muncii.miscari-fortate
    heading: Mișcări forțate
  - id: medicina-muncii.miscari-repetitive
    heading: Mișcări repetitive
  - id: medicina-muncii.zone
    heading: Zone solicitate
  - id: medicina-muncii.manipulare
    heading: Manipulare manuală
  - id: medicina-muncii.ce-se-manipuleaza
    heading: Ce se manipulează
  - id: medicina-muncii.greutate
    heading: Greutatea maximă manipulată
  - id: medicina-muncii.expuneri
    heading: Expuneri
  - id: medicina-muncii.chimici
    heading: Agenți chimici
  - id: medicina-muncii.biologici
    heading: Agenți biologici
  - id: medicina-muncii.cancerigene
    heading: Noxe cancerigene
  - id: medicina-muncii.pulberi
    heading: Pulberi
  - id: medicina-muncii.zgomot
    heading: Zgomot
  - id: medicina-muncii.impact
    heading: Zgomot de impact
  - id: medicina-muncii.vibratii
    heading: Vibrații
  - id: medicina-muncii.zone-vibratii
    heading: Zonele expuse la vibrații
  - id: medicina-muncii.microclimat
    heading: Microclimat
  - id: medicina-muncii.variatii
    heading: Variații repetate de temperatură
  - id: medicina-muncii.presiune
    heading: Presiune crescută
  - id: medicina-muncii.ionizante
    heading: Radiații ionizante
  - id: medicina-muncii.neionizante
    heading: Radiații neionizante
  - id: medicina-muncii.fel-neionizante
    heading: Felul radiațiilor neionizante
  - id: medicina-muncii.protectie
    heading: Protecție
  - id: medicina-muncii.colectiva
    heading: Protecție colectivă
  - id: medicina-muncii.echipament-lucru
    heading: Echipament de lucru
  - id: medicina-muncii.observatii
    heading: Observații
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

Orice angajator își supraveghează lucrătorii la medicina muncii, oricare i-ar fi domeniul (H.G. nr. 355/2007, art. 6). Examenele medicale se fac pe baza fișei de identificare a factorilor de risc profesional, după modelul din anexa nr. 3, pe care angajatorul o completează în mod obligatoriu la toate rubricile și o semnează (art. 8 alin. (5)). Fișele completate se păstrează la serviciul de medicina muncii, pe durata contractului cu angajatorul (art. 37 alin. (1)), iar angajatorul păstrează lista locurilor de muncă cu riscuri profesionale și fișele de aptitudine (art. 38).

Aplicația scrie aceste fișe în documentul **14** al documentației SSM, câte una pentru fiecare post, din răspunsurile pe care le dai pe pagina postului (vezi [Fișele factorilor de risc profesional](/clienti/documente-ssm/#fișele-factorilor-de-risc-profesional)). Fiecare lucrător primește apoi fișa postului lui, cu numele și CNP-ul, pentru examenul medical.

## Secțiunea postului

Pe pagina unui post, secțiunea **Fișa pentru medicina muncii** ține răspunsurile din care se completează fișa postului. Lângă titlu vezi starea ei:

- **De completat**, cât timp postul nu are niciun răspuns;
- **3 răspunsuri lipsă**, cu câte întrebări ale postului mai așteaptă răspuns;
- **Lipsește punctul de lucru**, când postul are toate răspunsurile, dar punctul lui de lucru nu;
- **2 sugestii**, când fișa e completă, dar datele postului mai propun ceva;
- **Completă**.

Cât timp postul nu are niciun răspuns, secțiunea te întreabă ce face lucrătorul (vezi [Ce face lucrătorul](#ce-face-lucrătorul)). După aceea, întrebările sunt așezate pe grupuri, ca în model: organizarea muncii, riscurile, condițiile de muncă, spațiul de lucru, efortul și solicitările, expunerile și protecția, iar la sfârșit punctul de lucru. Fiecare rând spune ce ai răspuns, ce ai răspuns cu „nu”, după **Nu:**, și ce lipsește, după **De completat:**. **Modifică** deschide întrebările grupului.

Nicio rubrică nu rămâne goală, așa cum cere art. 8 alin. (5): o întrebare fără răspuns oprește documentul 14 și nu se tipărește niciodată ca un „nu”. Doar observațiile pot rămâne goale.

La un client arhivat secțiunea doar se citește.

## Ce face lucrătorul

Cele mai multe posturi seamănă: un birou, un magazin, un depozit, un șofer. De aceea nu răspunzi la fiecare întrebare de la zero, ci bifezi tot ce face lucrătorul pe post:

- **Birou**, **Vânzare / servire**, **Depozit / manipulare**, **Conducător auto**, **Curățenie / întreținere**, **Construcții / muncă fizică grea**;
- **În plus**: **Conduce mașina firmei**, la clienți, la furnizori sau între punctele de lucru, și **Merge pe teren**, la lucrări sau întâlniri la sediul clienților;
- **Ca la alt post al clientului**: răspunsurile unui alt post al aceluiași client, ca să copiezi un post deja completat.

**Vezi răspunsurile** îți arată, grup cu grup, ce s-ar completa, și ce rămâne de întrebat clientul. **Folosește răspunsurile** le salvează. Răspunsurile gata făcute sunt ale tale de îndată ce le folosești: le verifici și le schimbi ca pe oricare altele.

Mai târziu, **Completează din nou…** deschide aceeași alegere, fără nimic bifat. Dacă postul are deja alt răspuns la unele întrebări, vezi întrebările acelea cu răspunsul de acum și cu cel nou. Sunt bifate cele care doar adaugă la ce are postul: o listă sau un text care păstrează tot ce aveau și primesc ceva în plus, și „da”-ul unui lucru din **În plus** pe care l-ai bifat, la întrebarea lui: **Conduce mașina firmei** la condusul mașinii firmei, **Merge pe teren** la deplasările pe teren. Celelalte rămân nebifate, printre ele un „nu”, un „nu este cazul” sau o expunere absentă pe care un răspuns nou le-ar înlocui, pentru că și ele sunt răspunsuri date de tine; un text scris de mână ca „nu”, „-”, „nu se aplică” sau „n/a” contează la fel. Le bifezi doar dacă vrei să le schimbi, iar ce rămâne nebifat nu se schimbă. Un agent chimic sau o pulbere care ar aduce un agent cancerigen lângă „nu este cazul” de la noxele cancerigene se schimbă împreună cu noxele: „nu este cazul” nu poate rămâne lângă un agent cancerigen, așa că bifarea oricăruia dintre ele le bifează pe toate, noxele și fiecare agent sau pulbere de felul acesta, iar debifarea oricăruia le debifează pe toate. Ce postul nu avea încă se completează fără să te mai întrebe. La fel se întâmplă când copiezi răspunsurile altui post.

**Răspunde la toate întrebările** lasă alegerea deoparte și îți arată grupurile goale, ca să răspunzi tu la fiecare.

### Cum se combină răspunsurile

Când bifezi mai multe, răspunsurile lor se pun împreună, întrebare cu întrebare:

- un „da” trece înaintea unui „nu”: un birou cu **Conduce mașina firmei** conduce mașina firmei;
- cel mai greu trece înaintea celui mai ușor: efortul mediu al vânzării înaintea efortului mic al biroului, condițiile deosebite înaintea celor normale, zgomotul fără determinări înaintea lipsei zgomotului;
- listele și textele se adună, fiecare lucru o singură dată și în ordinea din fișă, oricare ar fi ordinea în care ai bifat, iar „nu este cazul” lasă locul unui răspuns adevărat. Dacă textul sau lista adunată ar trece de lungimea pe care o primește întrebarea, răspunsul de acum al postului rămâne cum e, iar dialogul îți spune ce nu încape, ca să-l scurtezi tu;
- lucrul așezat și lucrul în picioare dau poziția **mixtă**;
- un microclimat care diferă de la un fel de muncă la altul rămâne de stabilit de tine;
- ce un fel de muncă lasă clientului rămâne al clientului, chiar dacă alt fel de muncă ar spune „nu”: un post de birou care lucrează și pe șantier nu primește „nu este cazul” la noxele cancerigene ale biroului, pentru că pe șantier poate fi praf de cuarț (silice cristalină). Un „da” rămâne „da”, și la fel ce spune cu adevărat un post copiat: un post de șantier copiat lângă **Construcții** își păstrează „pulbere de silice cristalină” la noxele cancerigene și „salopetă” la echipamentul de lucru. Un „nu” sau un „nu este cazul” al postului copiat lasă însă întrebarea clientului.

Un lucru din **În plus** bifat singur doar adaugă la ce are deja postul: **Conduce mașina firmei** adaugă condusul mașinii firmei, deplasările cu mașina printre operațiuni și riscul de accident de circulație la răspunsurile de acum, fără să schimbe restul fișei. Deplasările pe teren rămân nebifate dacă postul are „nu” la ele.

Categoria permisului, greutatea maximă, felul radiațiilor neionizante, protecția colectivă și observațiile nu au răspunsuri gata făcute. Ce ai răspuns la ele nu se șterge când completezi din nou.

## Întrebările pentru client

Unele răspunsuri le știe doar clientul: cât cântărește cea mai grea sarcină, ce protecție colectivă există cu adevărat, ce poartă oamenii la lucru, dacă magazinul vinde alimente. Un răspuns gata făcut ar fi o presupunere pe un formular legal, așa că aceste întrebări rămân deschise.

Cât timp postul are întrebări fără răspuns, secțiunea spune câte și îți dă **Răspunde la cele 4**, care le pune pe toate într-un singur dialog, **Răspunsurile lipsă**. Ce nu știi încă lași gol și alegi **Salvează**; răspunsurile date se păstrează, iar restul rămân de completat.

## Sugestiile

Aplicația citește datele postului și îți propune răspunsuri, fiecare cu locul de unde vine:

- din fișa de evaluare a riscurilor a postului: riscurile, agenții chimici și biologici, pulberile, zgomotul, vibrațiile, radiațiile și microclimatul pe care le numesc factorii de risc;
- din măsurile tehnice ale evaluării, protecția colectivă. Sunt măsuri planificate, așa că verifică dacă există deja la client;
- din activitățile postului, operațiunile executate;
- din substanțele periculoase ale clientului, agenții chimici. Substanțele sunt ale clientului, nu ale unui post, așa că verifică dacă se folosesc pe postul acesta.

O sugestie stă în rândul grupului ei. **Adaugă** o pune în răspunsuri, **Nu se aplică** o lasă deoparte, iar aplicația ține minte că ai lăsat-o; o propune din nou doar dacă se schimbă textul din care vine. Nimic nu se salvează până nu alegi **Adaugă**.

Când adaugi o sugestie la un răspuns pe care tocmai îl schimbi, ea adaugă doar ce aduce nou, iar schimbările tale rămân: o parte ștearsă din text, o căsuță debifată sau un agent modificat rămân așa. Dacă sugestia nu încape în răspuns, sau propune altceva decât ai ales deja (căldură, când ai ales frig), nu se adaugă: dialogul îți spune de ce, iar sugestia rămâne propusă.

## Organizarea muncii

### Secția sau departamentul

Secția sau departamentul în care lucrează postul. La o firmă mică fără secții, **Nu este cazul**.

### Lucru în echipă

**Da** când lucrătorul face munca împreună cu alții, **Nu** când o face singur.

### Ore pe zi

Câte ore lucrează pe zi, din jumătate în jumătate de oră, de la 0,5 la 24.

### Schimburi

În câte schimburi se lucrează pe post, de la 1 la 4.

### Schimb de noapte

**Da** când postul lucrează și noaptea, chiar dacă prin rotație.

### Pauze organizate

**Da** când programul are pauze stabilite.

### Bandă rulantă

**Da** când ritmul muncii îl dă o bandă rulantă sau o linie de producție.

## Riscuri

### Risc de

Riscurile din lista modelului cărora le este expus lucrătorul. Bifează **Niciunul** când nu e niciunul. Mișcările repetitive nu sunt aici: fișa le tipărește din răspunsul de la [Mișcări repetitive](#mișcări-repetitive), ca să nu se contrazică.

### Alte riscuri

Riscurile care nu sunt în listă, de exemplu „cădere la același nivel prin alunecare sau împiedicare” sau „accident de circulație”. **Nu este cazul** când nu sunt.

## Condiții de muncă

### Conduce mașina firmei

**Da** când lucrătorul conduce un vehicul al firmei pe drumurile publice.

### Categoria permisului

Categoria permisului de conducere cerută, de exemplu „B”. Se întreabă doar când lucrătorul conduce mașina firmei.

### Conduce utilaje numai în incintă

**Da** când lucrătorul conduce un utilaj sau un vehicul doar în incinta firmei, de exemplu un motostivuitor în depozit.

### Condiții normale, deosebite sau speciale

Încadrarea locului de muncă după legea pensiilor. Cele mai multe posturi lucrează în **condiții normale**. Alege **condiții deosebite** sau **condiții speciale** doar când locul de muncă are o încadrare făcută după procedura legală.

### Lucrează în sectorul alimentar

**Da** când lucrătorul vine în contact cu alimentele, de exemplu la producerea, ambalarea sau vânzarea lor. Medicul cere atunci și examenele pentru sectorul alimentar.

### Port-armă

**Da** când lucrătorul poartă armă în timpul muncii.

### Operațiuni executate

Ce face lucrătorul, în câteva cuvinte. Fișa tipărește textul ca atare.

## Spațiul de lucru

### Suprafața de lucru

Pe ce fel de suprafață lucrează: verticală, orizontală sau oblică. Se pot bifa mai multe.

### Unde se lucrează

Locurile din lista modelului: la înălțime, în mișcare, pe sol, în aer liber și celelalte. Bifează **Niciunul din listă** când nu se potrivește niciunul și descrie locul la [Alte precizări](#alte-precizări).

### Alte precizări

Ce mai trebuie spus despre locul de muncă, de exemplu „în spațiu închis, la birou”.

### Deplasări pe teren

**Da** când lucrătorul pleacă de la locul de muncă pentru lucrări, transport sau întâlniri.

### Ce deplasări

Unde și de ce se deplasează lucrătorul, de exemplu „la clienți, la furnizori, între puncte de lucru”.

## Efort și solicitări

### Completează ca pentru

Răspunde la întrebările grupului ca pentru un fel de muncă: birou, vânzare în picioare, depozit, conducător auto, curățenie sau muncă fizică grea. Celelalte grupuri rămân cum sunt, așa că un post de birou la care se lucrează în picioare ia doar efortul vânzării. Lângă fiecare răspuns care se schimbă vezi ce era înainte. Greutatea maximă nu se completează niciodată singură.

### Efort fizic

Cât de greu e efortul fizic: mic, mediu, mare sau foarte mare.

### Poziția de lucru

Poziția în care lucrează cel mai mult: în picioare, așezat, aplecat sau mixtă, când le schimbă des.

### Poziții forțate

**Da** când munca cere poziții incomode: aplecat, în genunchi, cu brațele ridicate.

### Ce poziții forțate

Pozițiile forțate, în câteva cuvinte. Se întreabă doar când răspunsul de mai sus e **Da**.

### Gesturi profesionale

Mișcările pe care le repetă munca, de exemplu „tastare, folosirea mouse-ului, scris”.

### Suprasolicitări

Ce suprasolicită munca: vederea, auzul, atenția, emoțiile sau altceva. Ultimele trei se tipăresc ca suprasolicitări neuropsihosenzoriale. Bifează **Niciuna** când nu e cazul.

### Mișcări forțate

**Da** când munca cere forță în mișcări, de exemplu la ridicarea sau împingerea sarcinilor.

### Mișcări repetitive

**Da** când munca repetă aceleași mișcări, de exemplu tastarea sau manevrarea volanului.

### Zone solicitate

Părțile corpului solicitate de mișcările forțate sau repetitive. Se întreabă doar când unul dintre cele două răspunsuri de mai sus e **Da**.

### Manipulare manuală

Ce operațiuni de manipulare manuală a maselor face lucrătorul: ridicare, coborâre, împingere, tragere, purtare, deplasare. Bifează **Niciuna** când nu ridică și nu mută sarcini.

### Ce se manipulează

Ce sarcini manipulează, de exemplu „marfă ambalată, cutii”.

### Greutatea maximă manipulată

Cea mai grea sarcină, în kilograme. Nicio lege nu dă o cifră pentru un post anume, așa că o afli de la client; aplicația nu o completează niciodată singură.

## Expuneri

Fișa întreabă dacă lucrătorul este expus, ca medicul să aleagă examenele. Nu cere rezultate de laborator. Unde modelul cere nivelul expunerii, alege:

- **nu este cazul**, când nu există sursa;
- **sub V.L.E.** sau **peste V.L.E.**, doar când un buletin de determinări o spune;
- altfel **nu s-au efectuat determinări**. O expunere nemăsurată nu se tipărește niciodată ca fiind sub valoarea limită.

### Agenți chimici

Fiecare agent chimic, cu nivelul expunerii și dacă e foarte periculos, cancerigen sau se absoarbe prin piele. **Nu este cazul** când nu e niciunul.

### Agenți biologici

Fiecare agent biologic, cu grupa lui. Grupa se poate lăsa „neprecizată”, de exemplu la contactul cu persoane bolnave fără un agent anume. **Nu este cazul** când nu e niciunul.

### Noxe cancerigene

Agenții cancerigeni ai locului de muncă. **Nu este cazul** când nu sunt; răspunsul nu se poate da cât timp un agent chimic e bifat cancerigen sau pulberile numesc azbest ori silice cristalină: cuarț (scris și „cvarț”), cristobalit, tridimit, pulberi silicogene, siliciu sau SiO₂ liber ori cristalin, prescurtat și „l.c.”; azbestul se recunoaște și ca amiant sau azbociment. Silicea numită fără formă se socotește și ea, ca și siliciul liber. Silicații (în afară de azbest), carbura de siliciu, siliciul metalic, fumul de silice, silicea amorfă și pulberile „fără siliciu liber” sau „non-silicogene” nu sunt cancerigene și nu opresc răspunsul; o pulbere care numește și forma cristalină sau liberă, alături de cea amorfă, îl oprește. Un „fără” sau „non” se referă la toate pulberile numite după el, până la un cuvânt care schimbă sensul: „dar”, „însă”, „cu”, „conține” sau „inclusiv”. Așa, „fără azbest și cuarț” și „fără urme de azbest” nu opresc răspunsul, iar „pulberi non-metalice cu silice cristalină” și „caolin fără azbest, dar cu cuarț 2%” îl opresc. Fiecare pulbere dintr-o listă despărțită prin virgulă sau punct și virgulă se citește singură.

Opresc răspunsul și praful de lemn și fibrele ceramice refractare. Praful de lemn de esență tare este cancerigen (H.G. nr. 1.093/2006, anexa nr. 1, pct. A.5, și H.G. nr. 1.218/2006, anexa nr. 4, nr. 18), iar când e amestecat cu alt praf de lemn, valoarea-limită a esenței tari se aplică întregului amestec (anexa nr. 4, nota 3). De aceea orice praf de lemn oprește răspunsul, inclusiv cel la care nu e scrisă specia, în afară de cel care numește numai rășinoase: brad, molid, pin, larice, zadă, duglas, cedru sau tuia. „Rumeguș de brad” nu oprește răspunsul, „praf de lemn de brad și fag” îl oprește. Se recunoaște ca praf de lemn o pulbere care numește lemnul, rumegușul, talajul sau așchiile, ori o specie scrisă imediat după „praf de” sau „pulberi de”, ca „praf de salcâm”. Fibrele ceramice refractare sunt în H.G. nr. 1.218/2006, anexa nr. 4, nr. 25. Sugestia pentru praful de lemn scrie doar „praf de lemn”; dacă lemnul e numai de rășinoase, adaugă specia.

### Pulberi

Fiecare fel de pulbere, cu nivelul expunerii. **Nu este cazul** când nu sunt.

### Zgomot

Dacă locul de muncă are o sursă de zgomot și ce spun determinările.

### Zgomot de impact

**Da** când zgomotul vine în lovituri, de exemplu de la ciocane sau prese. Se întreabă doar când există zgomot.

### Vibrații

Dacă locul de muncă are o sursă de vibrații și ce spun determinările.

### Zonele expuse la vibrații

Unde acționează vibrațiile: asupra coloanei, a membrelor superioare sau a întregului organism. Se întreabă doar când există vibrații.

### Microclimat

Alege **normal (spațiu închis, încălzit și ventilat)**, **temperaturi ridicate**, **temperaturi scăzute** sau **în aer liber, variabil cu anotimpul**. Presiunea se tipărește „normală (atmosferică)”, sau „crescută” când răspunzi **Da** la **Presiune crescută**, iar umiditatea urmează microclimatul. Fișa nu cere temperaturi în grade.

### Variații repetate de temperatură

**Da** când lucrătorul trece des dintr-o temperatură în alta, de exemplu între depozitul frigorific și magazin.

### Presiune crescută

**Da** doar la munca sub presiune, de exemplu în chesoane sau sub apă.

### Radiații ionizante

**Da** când lucrătorul e expus la radiații ionizante. Fișa tipărește atunci toate rubricile părții speciale a modelului (data intrării în mediul cu expunere, grupa A sau B, aparatura, sursele, tipul de expunere, dozele cumulate, supraexpunerile anterioare), goale: le completezi de mână, din evidența dozimetrică individuală a lucrătorului, înainte de semnare. Fereastra de generare a documentației și cea de descărcare a fișei lucrătorului îți amintesc de ele.

### Radiații neionizante

**Da** când lucrătorul e expus la radiații ultraviolete, infraroșii, laser, microunde sau câmpuri electromagnetice.

### Felul radiațiilor neionizante

Ce radiații neionizante, de exemplu „ultraviolete”. Se întreabă doar când răspunsul de mai sus e **Da**.

## Protecție

Echipamentul individual de protecție nu se întreabă aici: fișa îl tipărește din echipamentul postului, cel din documentul 6.

### Protecție colectivă

Măsurile care protejează pe toată lumea, nu un singur om: ventilație, apărători, balustrade, covoare antiderapante. Scrie doar ce există la client. **Nu este cazul** când nu e nimic.

### Echipament de lucru

Hainele de lucru sau uniforma obișnuită, de exemplu „șorț și bonetă”. Nu este echipament de protecție: H.G. nr. 1048/2006 scoate din echipamentul individual de protecție îmbrăcămintea de lucru și uniformele obișnuite (art. 3 alin. (2) lit. a)). **Nu este cazul** la un birou.

### Observații

Ce mai vrei să afle medicul. Singura rubrică ce poate rămâne goală.

## Punctul de lucru

Anexele igienico-sanitare, iluminatul și dimensiunile încăperii țin de clădire, așa că le răspunzi la punctul de lucru, o singură dată pentru toate posturile de acolo (vezi [Fișa pentru medicina muncii](/clienti/detalii/puncte-de-lucru/#fișa-pentru-medicina-muncii)). Rândul **Punctul de lucru** din secțiunea postului arată punctele de lucru ale lucrătorilor actuali de pe post; un lucrător fără punct de lucru și un post fără lucrători se socotesc la sediul social. **Modifică** deschide punctul de lucru. Dacă clientul nu are niciun punct de lucru în care se desfășoară activitate, fișa nu are ce loc de muncă să descrie: rândul îți spune asta, iar **Adaugă punctul de lucru** te duce în fila **Firmă și puncte de lucru**.

## Coloana Medicina muncii

În lista **Posturi și riscuri** a clientului, coloana **Medicina muncii** arată starea fișei fiecărui post: **De completat** sau **Completă**. Sub o fișă începută scrie câte răspunsuri mai lipsesc. Numărul socotește doar întrebările postului; ce lipsește la punctul de lucru vezi pe pagina postului.

## Fișa lucrătorului

Medicul de medicina muncii examinează fiecare lucrător pe baza fișei postului lui. Pe pagina lucrătorului, în fila **Documente**, deasupra fișierelor, **Descarcă fișa…** dă fișa postului din ultimul document 14 emis, cu numele, CNP-ul și naveta lucrătorului. Nu se păstrează în aplicație: se face când o descarci, iar angajatorul semnează hârtia care merge la clinică.

Fișa se poate descărca după ce documentul 14 e emis. Dacă nu se poate încă, rândul spune de ce și te duce acolo unde se rezolvă: la documentație, când documentul 14 nu e emis, a fost emis pe o formă mai veche a fișei sau nu descrie punctul de lucru al lucrătorului, ori la postul lucrătorului, când documentul emis nu are încă fișa postului.

Fișa se completează la toate rubricile (H.G. nr. 355/2007, art. 8 alin. (5)), așa că nu se descarcă nici cât timp clientului îi lipsește ceva din ce tipărește ea: adresa sediului, cu județul, localitatea și strada, telefonul persoanei de contact sau numele și funcția reprezentantului legal. Rândul te duce atunci în fila **Firmă și puncte de lucru** a clientului. Nu se descarcă nici pentru un lucrător al cărui punct de lucru e arhivat, pentru că nicio fișă nu îl descrie: îl muți întâi la un punct de lucru actual, din datele lucrătorului. Un lucrător fără punct de lucru se socotește la sediul social, ca în documentul 14 (la celelalte puncte de lucru, dacă la sediu nu se desfășoară activitate); dacă fișa postului lui nu descrie locul acela, generezi și emiți din nou documentul 14.

### Examenul medical

Alegi examenul pentru care trimiți lucrătorul, din cele opt ale fișei de solicitare: angajare, control medical periodic, adaptare, reluarea muncii, supraveghere specială, la cerere, schimbarea locului de muncă, altele. Controlul periodic îl face orice lucrător (H.G. nr. 355/2007, art. 20), iar reluarea muncii urmează unei absențe de cel puțin 90 de zile pentru motive medicale sau de 6 luni pentru alte motive (art. 23).

### CNP-ul lucrătorului

Fișa nu se face fără CNP. Dacă lucrătorul nu are CNP-ul trecut, îl scrii în dialog, iar aplicația îl salvează și în datele lucrătorului înainte de descărcare.

### Naveta lucrătorului

Rubrica „NAVETĂ” se completează și ea, iar un rând gol s-ar citi „nu”. Dacă nimeni n-a spus încă dacă lucrătorul face navetă, alegi în dialog **Face navetă**, cu minutele drumului într-un singur sens, cel puțin un minut, sau **Nu face navetă**, iar aplicația salvează răspunsul și în datele lucrătorului înainte de descărcare. Fișa tipărește la „câte ore/zi” drumul dus și întors, sau bifează „nu”.

### Fișa de solicitare a examenului medical

La examenul medical la angajare, angajatorul completează și fișa de solicitare a examenului medical, după modelul din anexa nr. 2 (H.G. nr. 355/2007, art. 16 alin. (1)). Examenul la angajare se face și lucrătorului care își schimbă locul de muncă sau e detașat în alt loc de muncă ori în altă activitate și celui care își schimbă meseria sau profesia (art. 15 lit. b) și c)). Când alegi **Angajare** sau **Schimbarea locului de muncă**, fișa de solicitare vine mereu împreună cu fișa lucrătorului. Pentru celelalte o adaugi bifând **Adaugă și fișa de solicitare a examenului medical**.

Fișa de solicitare tipărește codul CAEN al clientului, așa că nu se descarcă cât timp acesta lipsește. Fișa lucrătorului fără fișa de solicitare se descarcă și fără codul CAEN. Când îl ceri, dialogul spune că lipsește și te duce la el, în datele firmei clientului.

## Fișele pentru controlul medical periodic

În lista **Posturi și riscuri**, **Fișe pentru medicina muncii…** dă într-un singur fișier fișele tuturor lucrătorilor actuali, pentru controlul medical periodic. Dialogul spune câte fișe conține și numește lucrătorii lăsați deoparte, fiecare cu motivul și cu un buton spre ce trebuie completat: datele lucrătorului (CNP-ul, naveta sau punctul lui de lucru), postul lui sau documentația SSM, când documentul 14 emis nu descrie punctul lui de lucru. Când clientului îi lipsesc date pe care le tipăresc fișele, dialogul le numește și te duce la ele. Poți adăuga și fișele de solicitare, dacă clientul are codul CAEN trecut.
