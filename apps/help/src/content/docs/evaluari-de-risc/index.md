---
title: Evaluări de risc
description: Biblioteca de evaluări de risc a organizației, fișele de evaluare a riscurilor ale unui client, cu factorii, clasele și măsurile lor, și ce cer evaluarea riscurilor, evidența zonelor cu risc ridicat și specific și planul de prevenire și protecție ca să se genereze.
topics:
  - id: evaluari-de-risc.ce-este
    heading: Ce este o evaluare de risc
  - id: evaluari-de-risc.biblioteca
    heading: Biblioteca
  - id: evaluari-de-risc.evaluare-noua
    heading: O evaluare nouă
  - id: evaluari-de-risc.salvare
    heading: Salvarea unei fișe în bibliotecă
  - id: evaluari-de-risc.pagina-evaluarii
    heading: Pagina unei evaluări din bibliotecă
  - id: evaluari-de-risc.utilizare
    heading: Unde este folosită o evaluare
  - id: evaluari-de-risc.aplicare
    heading: Aplicarea la o fișă
  - id: evaluari-de-risc.arhivare
    heading: Arhivarea și ștergerea
  - id: evaluari-de-risc.fisa
    heading: Fișa de evaluare a riscurilor
  - id: evaluari-de-risc.in-afara-posturilor
    heading: Fișele în afara posturilor
  - id: evaluari-de-risc.grupuri-sensibile
    heading: Grupurile sensibile
  - id: evaluari-de-risc.sistemul-de-munca
    heading: Sistemul de muncă
  - id: evaluari-de-risc.factori
    heading: Factorii de risc
  - id: evaluari-de-risc.clase
    heading: Gravitatea, probabilitatea și nivelul de risc
  - id: evaluari-de-risc.nivel-global
    heading: Nivelul de risc global
  - id: evaluari-de-risc.masuri
    heading: Măsurile de prevenire
  - id: evaluari-de-risc.plan
    heading: Câmpurile planului de prevenire
  - id: evaluari-de-risc.copiere
    heading: Factorii altei fișe a clientului
  - id: evaluari-de-risc.provenienta
    heading: Factorii veniți din bibliotecă
  - id: evaluari-de-risc.zone-cu-risc
    heading: Zonele cu risc ridicat și specific
  - id: evaluari-de-risc.documente
    heading: Ce cer documentele 9.1, 9.2 și 10
sources:
  - docs/architecture/adr-015-risk-assessment.md
  - docs/architecture/adr-045-risk-zones-record.md
  - docs/architecture/adr-036-risk-library-and-import.md
  - packages/contracts/src/risk-evaluations.ts
  - packages/contracts/src/risk-levels.ts
  - apps/app/src/features/evaluation-profiles/*.tsx
  - apps/app/src/features/evaluation-profiles/*.ts
  - apps/app/src/features/risk-evaluations/*.tsx
  - apps/app/src/features/risk-evaluations/*.ts
  - apps/app/src/features/risk-zones/*.tsx
  - apps/app/src/features/risk-zones/*.ts
  - packages/contracts/src/risk-zones.ts
  - apps/api/src/modules/risk-zones/zones.ts
  - apps/app/src/features/missing-data/missing-rows.ts
  - apps/api/src/modules/documents/context.ts
  - apps/api/src/modules/documents/risk-zones-record.ts
---

Evaluarea riscurilor se face pe fișe de evaluare a riscurilor: câte una pentru fiecare post al unui client și, unde e cazul, pentru grupurile sensibile și pentru alte persoane expuse. Din aceleași fișe aplicația generează evaluarea riscurilor de accidentare și îmbolnăvire profesională (documentul 9.1) și planul de prevenire și protecție (documentul 10). Un post pe care îl evaluezi des, ca lucrătorul de birou sau vânzătorul, îl păstrezi în bibliotecă și îl aplici la orice client.

## Ce este o evaluare de risc

Angajatorul trebuie să aibă o evaluare a riscurilor pentru securitatea și sănătatea în muncă, „inclusiv pentru acele grupuri sensibile la riscuri specifice” (Legea nr. 319/2006, art. 12 alin. (1) lit. a)). Pericolele se identifică și riscurile se evaluează pentru fiecare componentă a sistemului de muncă (executant, sarcină de muncă, mijloace de muncă, mediul de muncă), pe locuri de muncă sau posturi de lucru (H.G. nr. 1425/2006, art. 15 alin. (1) pct. 1).

Aplicația evaluează prin metoda I.N.C.D.P.M. București: pentru fiecare factor de risc alegi o clasă de gravitate și una de probabilitate, iar nivelul de risc se citește din grila metodei. Capitolele care descriu metoda se tipăresc la fel pentru toți clienții.

Două cuvinte numesc două lucruri diferite:

- o **evaluare de risc** e o intrare din biblioteca organizației tale, numită după post („Bucătar”), pe care o aplici la clienți;
- o **fișă de evaluare a riscurilor** e a unui client: a unui post al lui sau a unei categorii de persoane din afara posturilor. Ea intră în documentele clientului.

## Biblioteca

Biblioteca e în meniul **Evaluări de risc**. Pornește goală: aplicația nu vine cu factori de risc scriși de noi, așa că biblioteca se umple din posturile pe care le evaluezi tu.

Lista arată, pentru fiecare evaluare, nivelul de risc global, cu roșu peste limita acceptabilă de 3,50, și sub el câți factori are și câți dintre ei sunt inacceptabili, numărul lor cu roșu când e cel puțin unul. O evaluare fără factori arată „—” și „Niciun factor”. Coloana **Folosită la** arată la câte fișe e folosită și, sub ele, la câți clienți, de exemplu „5 fișe” și „la 3 clienți” (vezi [Unde este folosită o evaluare](#unde-este-folosită-o-evaluare)), iar **Modificat**, data ultimei schimbări a numelui, a textelor sau a factorilor. Lista e ordonată după nume; apeși pe capul unei coloane ca s-o ordonezi după nivelul global, cel mai mare întâi, după folosire, cea mai folosită întâi, sau după data modificării. Evaluările fără factori rămân la urmă oricum ai ordona după nivel. O bibliotecă mare se împarte în pagini.

Deasupra listei alegi între **Active** și **Arhivate**. Căsuța de căutare găsește evaluările tabului deschis după numele postului, fără să conteze diacriticele: „sofer” găsește „Șofer”. **Filtre** restrânge lista după nivelul global, peste limita acceptabilă, în limită sau fără factori, oricâte deodată, și, cu **Nefolosită**, la evaluările care arată „—” la **Folosită la**. Filtrele alese apar sub căutare; le scoți una câte una sau pe toate cu **Șterge filtrele**.

Meniul unei evaluări, cele trei puncte de la capătul rândului, are:

- **Redenumește…**: schimbi numele evaluării.
- **Arhivează…**: după ce confirmi, evaluarea trece la **Arhivate**. Vezi [Arhivarea și ștergerea](#arhivarea-și-ștergerea).
- **Reactivează…**, la o evaluare arhivată: după ce confirmi, o aduci înapoi la **Active**.
- **Șterge…**, doar pentru o evaluare pe care nu o folosește niciun client.

Două evaluări nu pot avea același nume, nici când una e arhivată: deosebește-le prin nume, de exemplu „Lucrător de birou – contabilitate”.

### O evaluare nouă

**Evaluare nouă**, sus pe pagină, îți cere doar numele postului. După ce o creezi, se deschide pagina ei și îi adaugi factorii de risc, ca într-o fișă.

### Salvarea unei fișe în bibliotecă

Calea cea mai scurtă e să evaluezi întâi postul la un client și să salvezi fișa. Pe pagina unei fișe cu cel puțin un factor, **Salvează în bibliotecă** copiază într-o evaluare nouă din bibliotecă factorii fișei, cu clasele, măsurile și câmpurile planului, și textele sistemului de muncă; expunerea o ia doar dacă ai schimbat-o de la „8 h / schimb”. Numele propus e al fișei; îl poți schimba.

Cât timp niciun factor al unei fișe nu vine din bibliotecă, sub factori apare îndemnul „Factorii nu sunt încă în biblioteca organizației tale”, cu același buton. Cu **Nu acum** îndemnul nu mai apare la fișa respectivă, în browserul în care l-ai închis.

La un client activ, după salvare factorii fișei arată că sunt în evaluarea nou creată, iar clientul apare la [Unde este folosită o evaluare](#unde-este-folosită-o-evaluare).

## Pagina unei evaluări din bibliotecă

Pagina unei evaluări din bibliotecă are aceleași carduri ca o fișă: **Rezultatul evaluării**, **Sistemul de muncă** și **Factori de risc**, pe care le completezi la fel ca în [fișa de evaluare a riscurilor a unui client](#fișa-de-evaluare-a-riscurilor). Diferențele:

- **Sistemul de muncă** are doar mijloacele de producție, mediul de muncă și expunerea, toate opționale. Sarcina de muncă și persoanele expuse vin din postul clientului. O expunere lăsată goală lasă fiecărei fișe expunerea ei.
- **Termenele și persoanele care răspund** din plan sunt valori implicite: se copiază în fișă și le schimbi acolo pentru fiecare client.
- Ce schimbi aici nu ajunge în fișele în care ai aplicat deja evaluarea.

Sus ai **Redenumește…**, **Arhivează…** sau **Reactivează…** și, pentru o evaluare nefolosită, **Șterge…**. Arhivarea și reactivarea îți cer confirmarea, ca în listă.

### Unde este folosită o evaluare

O evaluare e folosită cât timp cel puțin un factor din fișa unui client a venit din ea: prin aplicare, prin salvarea fișei în bibliotecă sau prin copierea factorilor de la altă fișă.

- Coloana **Folosită la** din listă numără fișele care au cel puțin un factor din evaluare, fișa unui post sau una din afara posturilor, ca grupurile sensibile, și sub ele clienții lor: „5 fișe”, „la 3 clienți”. Se numără doar fișele clienților activi, fără cele ale posturilor arhivate, așa că o evaluare folosită doar la clienți sau posturi arhivate arată „—” și apare la filtrul **Nefolosită**.
- Cardul **Unde este folosită**, pe pagina evaluării, arată fișele grupate pe clienți, cu câți factori din această evaluare are fiecare, și te duce la fiecare fișă. Un client arhivat apare cu „(arhivat)”. Pentru o evaluare folosită doar la posturi arhivate, cardul spune asta și că de aceea evaluarea nu se poate șterge.

## Aplicarea la o fișă

Pe pagina fișei unui client, în cardul **Factori de risc**, **Aplică din bibliotecă** îți arată evaluările din bibliotecă care au cel puțin un factor și nu sunt arhivate. Alegi una și apeși **Aplică evaluarea**:

- **Factorii** evaluării, cu clasele, măsurile și câmpurile planului, se adaugă după cei pe care fișa îi are deja. Poți aplica astfel două evaluări la aceeași fișă, de exemplu una de birou și una de condus auto.
- **Textele sistemului de muncă** (mijloacele de producție, mediul de muncă și expunerea) completează doar câmpurile goale ale fișei; un text scris deja în fișă nu se înlocuiește. Expunerea contează ca goală cât timp e „8 h / schimb”. Dacă aplici două evaluări una după alta, textele vin de la prima.
- **Termenele și persoanele care răspund** se copiază ca în bibliotecă. Le schimbi în fișă cu persoanele și termenele clientului.

După aplicare, ajustează clasele la acest client: evaluarea e judecata ta profesională, iar aplicația nu alege nicio clasă în locul tău.

Fișa primește o copie, nu o legătură. Ce schimbi apoi în fișă nu ajunge în bibliotecă, iar ce schimbi în bibliotecă nu ajunge în fișă.

## Arhivarea și ștergerea

O evaluare pe care nu o mai aplici o arhivezi cu **Arhivează…**, din listă sau de pe pagina ei; fereastra care se deschide îți spune ce se schimbă și arhivează evaluarea doar după ce confirmi. Arhivată, nu mai apare în **Aplică din bibliotecă**, iar la importul unei documentații nu mai e propusă ca evaluare asemănătoare. Își păstrează pagina, factorii și lista clienților care o folosesc. Fișele în care ai aplicat-o își păstrează factorii, pentru că au copiile lor, așa că o poți arhiva și când e folosită. **Reactivează…** o aduce înapoi.

Doar o evaluare pe care nu o folosește niciun client se poate șterge: pentru una folosită, meniul nu are **Șterge…**, ci doar **Arhivează…**. La fel, o evaluare folosită doar la clienți sau posturi arhivate nu se poate șterge. Un singur factor al unei evaluări folosite se poate șterge oricând; fișele își păstrează copia lui.

## Fișa de evaluare a riscurilor

Fișa unui post o găsești pe pagina postului, în cardul **Fișa de evaluare a riscurilor**, cu **Începe evaluarea** cât timp postul nu are fișă și **Deschide fișa** după aceea. Tabelul posturilor are o coloană **Fișa de evaluare a riscurilor**: nivelul de risc global al postului, de exemplu „Nivel global 2,00”, cu numărul de factori sub el, sau **Neevaluat** și **Fără factori** cât timp fișa nu are un nivel. Un nivel peste limita acceptabilă de 3,5 apare cu galben, ca stările nedecise. Un clic pe capul coloanei ordonează posturile după nivel, cel mai mare întâi, iar posturile fără factori și cele neevaluate rămân la urmă. Un post nu poate declara că nu are nevoie de evaluare.

Fișa are trei carduri:

- **Rezultatul evaluării**: nivelul de risc global, ponderea factorilor pe componente și grila metodei;
- **Sistemul de muncă**: postul și textele care îl descriu;
- **Factori de risc**: factorii, cu clasele și măsurile lor.

**Șterge fișa…** șterge fișa cu factorii și măsurile ei. La un client arhivat, fișa se poate doar citi.

### Fișele în afara posturilor

Pe pagina **Posturi și riscuri** a clientului, cardul **Fișe de evaluare a riscurilor în afara posturilor** ține fișele care nu sunt ale unui post: a grupurilor sensibile și ale altor persoane expuse. Cu **Adaugă o fișă** dai un nume categoriei, de exemplu „Vizitatori” sau „Personalul firmelor de curățenie”, și o evaluezi ca pe un post.

O fișă în afara posturilor are, la sistemul de muncă, și **Sarcina de muncă** și **Persoanele expuse**, pe care un post le ia din activitățile și lucrătorii lui.

### Grupurile sensibile

Grupurile sensibile la riscuri specifice sunt femeile gravide, lăuze sau care alăptează, tinerii sub 18 ani și persoanele cu dizabilități. Legea cere evaluarea lor acolo unde clientul are astfel de lucrători, așa că rândul **Grupuri sensibile** din card are două ieșiri:

- **Evaluează** pornește fișa grupurilor sensibile;
- **Nu există grupuri sensibile** înregistrează că clientul a declarat că nu are lucrători din aceste grupuri. Evaluarea riscurilor și planul de prevenire tipăresc o propoziție care spune asta.

După declarație, **Evaluează totuși** pornește fișa și înlocuiește declarația, iar **Modifică** o retrage. Dacă ștergi fișa grupurilor sensibile, întrebarea se redeschide.

## Sistemul de muncă

Cardul descrie postul evaluat. Pentru un post, sarcina de muncă vine din activitățile lui, iar persoanele expuse din numărul de lucrători actuali. Tu scrii:

- **Mijloace de producție**: echipamentele de muncă, uneltele și materialele folosite;
- **Mediul de muncă**: spațiul, microclimatul, iluminatul, zgomotul;
- **Expunere**: „8 h / schimb” dacă nu o schimbi.

Evaluarea riscurilor tipărește descrierea postului din aceste texte și din datele postului.

## Factorii de risc

**Adaugă un factor** deschide formularul unui factor:

- **Componenta sistemului de muncă**: executant, sarcina de muncă, mijloace de producție sau mediul de muncă;
- **Grupa**: lista îți propune grupele metodei pentru componenta aleasă, ca „Factori de risc mecanic” sau „Acțiuni greșite”, și grupele pe care le-ai scris înainte; poți scrie și alta;
- **Descrierea factorului**: forma concretă în care apare la acest loc de muncă, de exemplu „Electrocutare prin atingere indirectă – deteriorarea sau inexistența instalațiilor de împământare”.

Cu **Adaugă încă unul** bifat, formularul se golește după salvare și păstrează componenta și grupa, ca să scrii la rând factorii aceleiași grupe.

Lista se poate filtra pe componente și ordona după nivel, gravitate, probabilitate sau măsuri. În grila metodei din **Rezultatul evaluării**, o celulă aleasă îți arată doar factorii ei. Un factor căruia îi lipsește ceva pentru documente spune ce lipsește chiar în rândul lui. Un factor inacceptabil fără măsuri spune, de exemplu, „Planul de prevenire nu are nicio măsură pentru acest factor, iar nivelul 4 cere una. Adaugă o măsură.”

### Gravitatea, probabilitatea și nivelul de risc

Clasele le alegi tu, ca evaluator:

- **Clasa de gravitate**, de la 1 la 7, după consecința maximă previzibilă: de la „Minore reversibile” la „Deces”;
- **Clasa de probabilitate**, de la 1 la 6, după cât de des se poate produce: de la „o dată la peste 10 ani” la „mai des de o dată pe lună”.

**Nivelul de risc**, de la 1 la 7, nu se scrie: aplicația îl citește din grila metodei, gravitate față de probabilitate, și îl schimbă când schimbi o clasă. Un factor cu nivelul peste 3 e **inacceptabil** și are nevoie de cel puțin o măsură de prevenire.

Consecința nu e un câmp separat: fișa tipărește formularea clasei de gravitate.

### Nivelul de risc global

Nivelul de risc global al fișei e media ponderată a metodei: fiecare nivel de factor cântărește cât el însuși, deci factorii cu nivel mare trag media în sus. Se afișează cu două zecimale. Peste 3,5 fișa e **peste limita acceptabilă**.

Nivelul global al unității, din evaluarea riscurilor, se calculează la fel, din nivelurile globale ale fișelor.

### Măsurile de prevenire

Fiecare măsură are un fel, din cele patru coloane ale planului: **Tehnică**, **Organizatorică**, **Igienico-sanitară** sau **Altă măsură**. Un factor poate avea mai multe măsuri, de feluri diferite. Un factor fără măsuri nu intră în planul de prevenire.

### Câmpurile planului de prevenire

Pentru planul de prevenire și protecție, factorul mai are:

- **Acțiuni în vederea realizării măsurilor**, opțional;
- **Termen**: „Permanent”, o dată sau o periodicitate, ca „trimestrial”;
- **Persoana care răspunde** de măsuri la client, de obicei administratorul. Lista îți propune reprezentantul legal, persoanele responsabile ale clientului și numele folosite înainte;
- **Observații**, opțional.

Termenul și persoana care răspunde sunt cerute pentru fiecare factor care are măsuri. Pe termen, acțiuni și observații, câmpul îți propune ce ai scris înainte.

Planul are o coloană pentru fiecare dintre aceste câmpuri și pentru fiecare fel de măsură: coloanele din anexa nr. 7 la H.G. nr. 1425/2006, rubricile pe care planul trebuie să le aibă cel puțin (art. 46).

### Factorii altei fișe a clientului

**Copiază de la altă fișă**, în cardul **Factori de risc**, adaugă factorii altei fișe a aceluiași client, cu clasele, măsurile și câmpurile planului, după cei pe care fișa îi are deja. E calea potrivită pentru două posturi asemănătoare ale aceluiași client. Ajustează apoi clasele la noul loc de muncă.

### Factorii veniți din bibliotecă

Un factor venit din bibliotecă arată sub descriere „În evaluarea … din bibliotecă”, cu legătură spre evaluarea respectivă, iar cardul **Factori de risc** spune câți factori ai fișei vin din fiecare evaluare și câți nu sunt în bibliotecă. Originea rămâne și după ce modifici factorul în fișă: arată de unde a pornit, nu că cele două sunt la fel.

## Zonele cu risc ridicat și specific

O zonă cu risc ridicat și specific este un loc anume din unitate unde un pericol deosebit cere măsuri proprii: camera tabloului electric general, depozitul de substanțe de curățenie, zona de sudură, camera centralei termice. Legea nr. 319/2006, art. 13 lit. k), cere angajatorului să țină evidența acestor zone, iar H.G. nr. 1425/2006, art. 105, spune ce cuprinde evidența: numele și localizarea zonelor și măsurile stabilite pentru ele în urma evaluării riscurilor. Art. 106 cere ca zonele să fie aduse la cunoștința tuturor lucrătorilor, iar art. 107 face din acțiunile pentru aceste zone o prioritate a planului de prevenire și protecție.

Pe pagina **Posturi și riscuri** a clientului, cardul **Zone cu risc ridicat și specific** ține zonele clientului. Fiecare zonă are o denumire, locul de muncă și localizarea în el, de exemplu „parter, camera tehnică de lângă intrare”, factorii de risc legați de ea, fiecare cu nivelul lui de risc și cu fișa din care vine, și măsurile.

### Sugestiile din fișele de evaluare

Sub zone, aplicația propune zone din fișele de evaluare ale clientului: factorii peste nivelul 3, inacceptabili, pe care nicio zonă nu îi leagă încă, grupați după zona de lucru a postului. Un post fără zonă de lucru dă o sugestie cu numele lui, iar o fișă în afara posturilor, cu numele fișei. Sub fiecare sugestie vezi de unde vine, de exemplu „Zona de lucru a postului Gestionar”, și factorii ei; numele postului te duce la fișa lui de evaluare.

Un nivel de risc mare nu face singur o zonă: un factor inacceptabil poate ține de o sarcină, nu de un loc, iar camera tabloului electric e o zonă cu risc ridicat și specific oricare ar fi nivelurile posturilor care trec prin ea. Tu hotărăști, iar evidența nu numește nicio zonă pe care n-ai confirmat-o:

- **Confirmă zona** adaugă zona așa cum e propusă, cu denumirea și factorii ei;
- **Modifică și confirmă** deschide zona completată, ca să schimbi denumirea, să alegi locul de muncă, să scrii localizarea, să adaugi sau să scoți factori și să scrii măsurile proprii, apoi **Confirmă zona**;
- **Ignoră** scoate sugestia din listă. Aplicația ține minte factorii ignorați, unul câte unul: dacă la același post apare mai târziu un factor nou peste nivelul 3, sugestia revine doar cu factorul nou.

Când clientul are deja o zonă cu denumirea sugestiei, sugestia oferă **Adaugă la zona** cu numele ei, care leagă factorii noi de zona existentă, în loc de o a doua zonă cu același nume.

Sub sugestii, legătura **Arată** de lângă numărul sugestiilor ignorate le afișează, fiecare cu **Repune în sugestii**, care o readuce printre sugestii. **Ascunde** le strânge la loc.

### O zonă adăugată de mână

Zonele pe care scorurile nu le arată le adaugi cu **Adaugă o zonă**. **Denumire** îți propune numele folosite la ceilalți clienți ai organizației; dacă alegi unul și n-ai scris încă măsurile proprii, ele se completează cu măsurile proprii ale acelei zone, pe care le poți schimba. **Loc de muncă** și **Localizare** sunt opționale. La **Factori de risc** alegi, dintre factorii fișelor clientului, pe cei care țin de zonă; cei inacceptabili sunt primii în fiecare fișă, iar căutarea găsește un factor după descriere sau după fișă.

O zonă are nevoie de cel puțin un factor legat sau de măsuri proprii, pentru că evidența cere măsurile fiecărei zone. Sub formular, **Ce scrie evidența la Măsuri** îți arată măsurile pe care le va tipări documentul 9.2: măsurile de prevenire ale factorilor aleși, pe feluri și fiecare o singură dată, apoi măsurile proprii ale zonei. O măsură schimbată în fișa de evaluare se schimbă și în evidență, pentru că zona leagă factorul, nu îi copiază măsurile.

Din meniul de lângă o zonă, **Modifică** o deschide din nou, iar **Șterge** o șterge; factorii ei rămân în fișele de evaluare.

### Declarația că nu există zone

Cât timp clientul nu are nicio zonă, butonul **Nu există zone cu risc ridicat și specific** înregistrează că, în urma evaluării riscurilor, nu au fost identificate astfel de zone. Cât timp declarația stă, sugestiile nu se mai arată, nici cele ignorate. **Modifică** retrage declarația, iar **Adaugă totuși o zonă** deschide o zonă nouă; zona adăugată înlocuiește declarația. Dacă ștergi ultima zonă, întrebarea se redeschide.

Cât timp nu ai adăugat nicio zonă și nici n-ai declarat că nu există, cardul îți spune că documentul 9.2 așteaptă zonele clientului sau declarația. Documentul 9.2 tipărește zonele într-un tabel, cu riscurile și măsurile lor, sau, după declarație, o singură propoziție; vezi mai jos ce cer documentele. O zonă legată de factorii de risc ai unui post apare și în anexa acelui post din documentul 13, cu atribuțiile SSM ale postului; vezi [Documentația SSM](/clienti/documente-ssm/#atribuțiile-ssm-ale-posturilor).

## Ce cer documentele 9.1, 9.2 și 10

Evaluarea riscurilor (documentul 9.1) și planul de prevenire și protecție (documentul 10), din Documentație SSM, se generează din fișele clientului. Ca să le poți genera:

- fiecare post actual are fișa de evaluare a riscurilor, cu cel puțin un factor de risc;
- grupurile sensibile sunt evaluate, cu cel puțin un factor, sau clientul a declarat că nu are lucrători din aceste grupuri;
- fiecare factor inacceptabil, peste nivelul 3, are cel puțin o măsură de prevenire;
- fiecare factor care are măsuri are un termen și o persoană care răspunde.

Formularul de generare îți arată ce lipsește, fișă cu fișă, cu o legătură spre locul unde completezi. Evaluarea riscurilor mai numește echipa de evaluare a riscurilor, din persoanele responsabile ale clientului, și evaluatorul de riscuri al organizației; fără evaluator, numește specialistul care generează.

Evaluarea riscurilor are un subcapitol pentru fiecare fișă: întâi posturile, în ordinea alfabetică a denumirilor, apoi grupurile sensibile și celelalte fișe. Planul are câte un tabel pentru fiecare fișă. Un rând al lui e un factor care are cel puțin o măsură, întâi cei inacceptabili, apoi după nivel.

Evidența zonelor cu risc ridicat și specific (documentul 9.2) așteaptă o hotărâre luată în cardul **Zone cu risc ridicat și specific** de pe pagina **Posturi și riscuri** a clientului: adaugi zonele cu risc ridicat și specific ale clientului sau declari că nu are astfel de zone. Legea nr. 319/2006, art. 13 lit. k), cere angajatorului să țină evidența acestor zone, iar H.G. nr. 1425/2006, art. 105, spune ce cuprinde: numele și localizarea zonelor și măsurile stabilite pentru ele în urma evaluării riscurilor. De aceea fiecare zonă are nevoie de măsuri: de la factorii de risc legați sau scrise pentru zonă. O zonă ai cărei factori nu au măsuri de prevenire, au fost șterși sau țin de posturi arhivate așteaptă un factor cu măsuri sau măsurile ei.

Până atunci, restul documentației se generează fără documentul 9.2. Formularul de generare arată deoparte ce așteaptă el, cu o legătură spre cardul zonelor; după ce ai hotărât, îl generezi cu **Generează documentele lipsă**.

Evidența are un rând pentru fiecare zonă, în ordinea în care le-ai adăugat: denumirea, locul de muncă și localizarea, riscurile și măsurile. Riscurile sunt factorii legați de zonă, fiecare cu nivelul lui de risc, cel mai mare întâi; factorii unui post arhivat nu se tipăresc. Măsurile sunt măsurile de prevenire ale acestor factori, fiecare o singură dată, întâi cele tehnice, apoi cele organizatorice, igienico-sanitare și de altă natură, iar la sfârșit măsurile proprii ale zonei. Sub tabel, evidența spune că zonele se aduc la cunoștința tuturor lucrătorilor la instruire, iar măsurile la cunoștința conducătorilor locurilor de muncă și a lucrătorilor din aceste zone, cum cere art. 106 din aceeași hotărâre. Dacă ai declarat că clientul nu are astfel de zone, evidența spune doar că în urma evaluării riscurilor nu au fost identificate zone cu risc ridicat și specific.

Documentele generate nu se schimbă singure: dacă modifici o fișă după generare, generezi din nou evaluarea riscurilor și planul ca să ia schimbarea. La fel evidența zonelor, când schimbi o zonă sau un factor legat de ea.
