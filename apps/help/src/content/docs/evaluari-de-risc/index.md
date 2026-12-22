---
title: Evaluări de risc
description: Biblioteca de evaluări de risc, fișele de evaluare a riscurilor, factorii și măsurile metodei I.N.C.D.P.M., zonele cu risc ridicat și specific și ce cer documentele 9.1, 9.2 și 10.
topics:
  - id: evaluari-de-risc.biblioteca
    heading: Biblioteca
  - id: evaluari-de-risc.pagina-evaluarii
    heading: Pagina unei evaluări din bibliotecă
  - id: evaluari-de-risc.aplicare
    heading: Aplicarea la o fișă
  - id: evaluari-de-risc.arhivare
    heading: Arhivarea și ștergerea
  - id: evaluari-de-risc.fisa
    heading: Fișa de evaluare a riscurilor
  - id: evaluari-de-risc.in-afara-posturilor
    heading: Fișele în afara posturilor și grupurile sensibile
  - id: evaluari-de-risc.factori
    heading: Factorii de risc
  - id: evaluari-de-risc.clase
    heading: Gravitatea, probabilitatea și nivelul global
  - id: evaluari-de-risc.masuri
    heading: Măsurile și planul de prevenire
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

Evaluarea riscurilor se face pe fișe de evaluare a riscurilor: una pentru fiecare post al clientului și, unde este cazul, pentru grupurile sensibile ori alte persoane expuse. Din aceste fișe aplicația generează evaluarea riscurilor (9.1) și planul de prevenire și protecție (10).

## Biblioteca

Angajatorul trebuie să aibă o evaluare a riscurilor pentru securitatea și sănătatea în muncă, inclusiv pentru grupurile sensibile la riscuri specifice (Legea 319/2006, art. 12 alin. (1) lit. a)). Pericolele se identifică și riscurile se evaluează pentru fiecare componentă a sistemului de muncă, pe locuri de muncă sau posturi de lucru (HG 1425/2006, art. 15 alin. (1) pct. 1).

Aplicația folosește metoda I.N.C.D.P.M. București. Capitolele care descriu metoda se tipăresc la fel pentru toți clienții.

- O **evaluare de risc** stă în biblioteca organizației, care pornește goală. O păstrezi acolo ca să o aplici la orice client. Numele ei trebuie să fie unic, chiar și față de evaluările arhivate.
- O **fișă de evaluare a riscurilor** aparține unui client și intră în documentele lui.

Coloana **Folosită la** numără doar fișele clienților activi, fără posturile arhivate. O evaluare folosită doar la clienți sau posturi arhivate arată „—” și apare la filtrul **Nefolosită**. Căutarea, filtrele și ordonarea urmează [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/). Evaluările fără factori rămân la urmă la ordonarea după nivel.

## Pagina unei evaluări din bibliotecă

O evaluare din bibliotecă are aceleași secțiuni ca fișa unui client, cu trei diferențe:

- **Sistemul de muncă** ține doar mijloacele de producție, mediul de muncă și expunerea, toate opționale. Expunerea lăsată goală lasă fiecărei fișe expunerea ei.
- **Termenele** și **Persoana care răspunde** din plan sunt valori implicite pe care le adaptezi la fiecare client.
- Ce schimbi în bibliotecă nu ajunge în fișele în care ai aplicat deja evaluarea.

Cel mai repede umpli biblioteca evaluând postul la un client și apăsând **Salvează în bibliotecă…** pe o fișă cu cel puțin un factor. Se copiază factorii, măsurile, câmpurile planului și textele sistemului de muncă. Expunerea se copiază doar dacă ai schimbat-o de la „8 h / schimb”.

Secțiunea **Unde este folosită** arată fișele cu cel puțin un factor din evaluare, inclusiv ale clienților arhivați. Fișele posturilor arhivate nu apar, dar din cauza lor evaluarea nu se poate șterge.

### Aplicarea la o fișă

Pe fișa unui client, **Aplică din bibliotecă** arată evaluările active care au cel puțin un factor.

- **Factorii** se adaugă după cei existenți, deci poți aplica mai multe evaluări la aceeași fișă.
- **Textele sistemului de muncă** completează doar câmpurile goale ale fișei. Expunerea contează ca goală cât timp este „8 h / schimb”.
- **Termenele** și **Persoana care răspunde** se copiază din bibliotecă și le schimbi pentru client.

Fișa primește o copie, nu o legătură: modificările ulterioare nu se transmit între fișă și bibliotecă. Ajustează clasele pentru locul de muncă al clientului, pentru că evaluarea rămâne judecata ta profesională.

### Arhivarea și ștergerea

Cu **Arhivează…**, evaluarea nu mai apare în **Aplică din bibliotecă** și nu mai este propusă la import. Fișele în care ai aplicat-o își păstrează copiile factorilor, deci o poți arhiva și când este folosită. Cu **Reactivează…**, revine la **Active**.

Poți folosi **Șterge…** doar pentru o evaluare pe care nu o folosește niciun client. O evaluare folosită doar la clienți sau posturi arhivate nu se poate șterge. Un factor din evaluare se poate șterge oricând, fără să schimbe copiile din fișe.

## Fișa de evaluare a riscurilor

Deschide fișa unui post de pe pagina postului, cu **Începe evaluarea** sau **Deschide fișa**. Un post nu poate declara că nu are nevoie de evaluare. Cu **Șterge fișa…** ștergi fișa cu factorii și măsurile ei. La un client arhivat, fișa se poate doar citi.

În **Sistemul de muncă**, sarcina de muncă a unui post vine din activitățile lui, iar persoanele expuse din lucrătorii actuali. Tu completezi **Mijloace de producție**, **Mediul de muncă** și **Expunere**, care pornește cu „8 h / schimb”.

Cu **Copiază de la altă fișă** adaugi factorii altei fișe a aceluiași client, apoi ajustezi clasele. Un factor venit din bibliotecă își păstrează mențiunea de origine și după ce îl modifici. Mențiunea arată de unde a pornit, nu că cele două au rămas identice.

### Fișele în afara posturilor și grupurile sensibile

Pe pagina **Posturi și riscuri**, secțiunea **Fișe de evaluare a riscurilor în afara posturilor** ține fișa grupurilor sensibile și fișele altor persoane expuse, cum ar fi vizitatorii. Adaugi una nouă cu **Adaugă o fișă** și completezi și **Sarcina de muncă** și **Persoanele expuse**.

Grupurile sensibile, cum ar fi femeile gravide, lăuze sau care alăptează, tinerii și persoanele cu dizabilități, trebuie protejate împotriva pericolelor care le afectează în mod specific (Legea 319/2006, art. 35). Pentru ele ai două opțiuni:

- **Evaluează**: pornește fișa grupurilor sensibile.
- **Nu există grupuri sensibile**: înregistrează declarația clientului, tipărită în documentele 9.1 și 10.

După declarație, **Evaluează totuși** o înlocuiește cu o fișă, iar **Modifică** o retrage. Dacă ștergi fișa, întrebarea se redeschide.

## Factorii de risc

Apasă **Adaugă un factor** și completează **Componenta sistemului de muncă**, **Grupa** și **Descrierea factorului** la acel loc de muncă. Cele patru componente sunt executant, sarcină de muncă, mijloace de producție și mediul de muncă. Dacă bifezi **Adaugă încă unul**, formularul păstrează componenta și grupa pentru factorul următor.

Poți filtra factorii pe componente, după o celulă aleasă din grila metodei, sau îi poți ordona (vezi [Liste care se ordonează altfel](/cum-functioneaza/cautare/#liste-care-se-ordonează-altfel)). Când unui factor îi lipsește ceva pentru documente, lipsa apare chiar în rândul lui.

### Gravitatea, probabilitatea și nivelul global

Alegi **Clasa de gravitate**, de la 1 la 7, după consecința maximă previzibilă, și **Clasa de probabilitate**, de la 1 la 6. Consecința tipărită pe fișă vine din formularea clasei de gravitate.

**Nivel de risc**, de la 1 la 7, se citește automat din grila I.N.C.D.P.M. Un factor cu nivelul peste 3 este **inacceptabil** și are nevoie de cel puțin o măsură de prevenire.

**Nivelul de risc global** este media ponderată a metodei, unde fiecare nivel cântărește cât el însuși, afișată cu două zecimale. Peste 3,50 fișa este **peste limita acceptabilă**. Nivelul global al unității se calculează la fel, din nivelurile globale ale fișelor.

### Măsurile și planul de prevenire

Fiecare măsură are un fel: **Tehnică**, **Organizatorică**, **Igienico-sanitară** sau **Altă măsură**. Un factor fără măsuri nu intră în planul de prevenire.

Pentru fiecare factor care are măsuri, completează **Termen** și **Persoana care răspunde**, ambele obligatorii. **Acțiuni în vederea realizării măsurilor** și **Observații** sunt opționale. Planul de prevenire și protecție cuprinde cel puțin coloanele din anexa 7 (HG 1425/2006, art. 46 alin. (4) și anexa 7).

## Zonele cu risc ridicat și specific

Angajatorul trebuie să țină evidența zonelor cu risc ridicat și specific (Legea 319/2006, art. 13 lit. k)). Evidența cuprinde nominalizarea, localizarea și măsurile stabilite în urma evaluării riscurilor (HG 1425/2006, art. 105). Zonele se aduc la cunoștința tuturor lucrătorilor, iar măsurile la cunoștința conducătorilor locurilor de muncă și a lucrătorilor din acele zone (HG 1425/2006, art. 106). Acțiunile pentru aceste zone sunt prioritare în planul de prevenire (HG 1425/2006, art. 107).

Un nivel de risc mare nu face singur o zonă. Un loc ca tabloul electric poate fi zonă oricare ar fi nivelurile de risc. Aplicația propune sugestii din factorii inacceptabili nelegați, grupate după zona de lucru a postului, dar nu adaugă nicio zonă fără confirmarea ta.

- **Confirmă zona** sau **Modifică și confirmă** o adaugă. Dacă există deja o zonă cu acel nume, **Adaugă la zona** leagă factorii noi de ea.
- **Ignoră** ține minte fiecare factor ignorat. Un factor nou peste nivelul 3 redeschide sugestia doar cu el. Poți readuce sugestiile ignorate din **Arată** și **Repune în sugestii**.

### Adăugarea de mână și declarația

Cu **Adaugă o zonă** adaugi zonele pe care nivelurile de risc nu le arată. Dacă alegi o denumire folosită la alt client și **Măsuri proprii** este gol, se copiază măsurile proprii ale acelei zone.

Fiecare zonă are nevoie de cel puțin un factor legat sau de măsuri proprii. Măsurile factorilor legați se actualizează singure în evidență când modifici fișa de evaluare, pentru că zona leagă factorul, nu îi copiază textul. Ștergerea unei zone păstrează factorii în fișele lor.

Cât timp clientul nu are nicio zonă, **Nu există zone cu risc ridicat și specific** înregistrează declarația și ascunde sugestiile. **Modifică** o retrage, **Adaugă totuși o zonă** o înlocuiește, iar ștergerea ultimei zone redeschide întrebarea. O zonă legată de factorii unui post apare și în anexa acelui post din documentul 13 ([Documentația SSM](/clienti/documente-ssm/#atribuțiile-ssm-ale-posturilor)).

## Ce cer documentele 9.1, 9.2 și 10

Fișele de evaluare trebuie să îndeplinească patru condiții. Altfel nu poți genera documentația SSM, inclusiv documentele 9.1 și 10:

- fiecare post actual are fișă de evaluare cu cel puțin un factor;
- grupurile sensibile sunt evaluate cu cel puțin un factor ori declarate absente;
- fiecare factor inacceptabil are cel puțin o măsură de prevenire;
- fiecare factor cu măsuri are termen și persoană care răspunde.

În 9.1 apar echipa de evaluare a clientului și evaluatorul organizației. Dacă organizația nu are un evaluator cu nume și titlu, apare specialistul care generează.

Documentul 9.2 se generează după ce adaugi zonele, fiecare cu măsuri, sau declari că nu există. Restul documentației se generează și fără el. O zonă rămâne incompletă dacă nu are măsuri proprii și niciun factor legat de ea nu are măsuri. Factorii posturilor arhivate nu se iau în calcul. După ce o completezi, apasă **Generează documentele lipsă**. Documentele generate nu se schimbă singure: generează-le din nou după modificări.
