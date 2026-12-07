---
title: Instrucțiuni proprii
description: Ce este o instrucțiune proprie, cum o scrii în formularul ghidat, cum o aplici la posturile unui client, unde se tipărește și cum îți umpli biblioteca din documentația importată.
topics:
  - id: instructiuni.ce-este
    heading: Ce este o instrucțiune proprie
  - id: instructiuni.biblioteca
    heading: IPSSM și IPSU
  - id: instructiuni.formular
    heading: Scrierea unei instrucțiuni
  - id: instructiuni.lipeste-text
    heading: Lipește text
  - id: instructiuni.pornire-existenta
    heading: Pornești de la o instrucțiune existentă
  - id: instructiuni.nume-client
    heading: Numele unui client în text
  - id: instructiuni.aplicare
    heading: Aplicarea la posturi
  - id: instructiuni.tiparire
    heading: Unde se tipărește
  - id: instructiuni.versiuni
    heading: Versiunile și documentele rămase în urmă
  - id: instructiuni.din-import
    heading: Instrucțiunile din documentația importată
sources:
  - docs/architecture/adr-034-own-instructions-as-app-text.md
  - docs/architecture/adr-012-own-instructions.md
  - packages/contracts/src/instruction-body.ts
  - packages/contracts/src/instruction-splitter.ts
  - packages/document-engine/src/annex.ts
  - apps/app/src/features/instructions/*.tsx
  - apps/app/src/features/instructions/instruction-draft.ts
  - apps/app/src/features/imports/library/*.tsx
  - apps/app/src/features/imports/library/library-model.ts
---

Instrucțiunile proprii sunt biblioteca ta de texte pentru activitățile și echipamentele clienților. Le scrii o dată, le aplici la posturile oricărui client, iar aplicația le tipărește ca anexe ale instrucțiunilor proprii ale fiecărui client (3.1 în setul SSM, 2.1 în setul SU).

## Ce este o instrucțiune proprie

O instrucțiune proprie spune cum se lucrează în siguranță la o activitate, la un echipament de muncă sau cu o categorie de echipament de protecție: munca de birou, o scară metalică, un polizor, purtarea căștii. Angajatorul are obligația să elaboreze instrucțiuni proprii pentru activitățile și locurile lui de muncă (Legea nr. 319/2006, art. 13 lit. e)); tu le scrii pentru clienții tăi.

O instrucțiune are un titlu, o categorie și un text făcut din articole numerotate, cu titluri de secțiune între ele. Articolele se numerotează de la 1, după locul lor; titlurile de secțiune nu se numără. Textul nu are formatare, tabele sau imagini: anexa se tipărește la fel pentru toate instrucțiunile.

## IPSSM și IPSU

Biblioteca e în meniul **Instrucțiuni proprii**, cu două taburi:

- **IPSSM**: instrucțiunile de securitate și sănătate în muncă, cu categoriile _Activități_, _Echipamente de muncă_ și _Echipament de protecție_;
- **IPSU**: instrucțiunile pentru situații de urgență (SU), cu categoriile _Spații și activități_, _Instalații și echipamente_ și _Lucrări periculoase_.

Categoria ordonează anexele și grupează lista din care alegi instrucțiunile unui post. Nu se tipărește.

Lista arată, pentru fiecare instrucțiune, categoria, versiunea cu data ei, de exemplu „v3, din 12.10.2026”, cu numărul de articole sub ea, și coloana **Folosită la**: la câte posturi e aplicată și, sub ele, la câți clienți, de exemplu „41 de posturi” și „la 23 de clienți”. Se numără doar posturile clienților activi, așa că o instrucțiune aplicată doar la posturile unui client arhivat arată „—”. Lista e ordonată după titlu; apeși pe capul unei coloane ca s-o ordonezi după categorie, după versiune, cea mai nouă întâi, sau după folosire, cea mai folosită întâi. O bibliotecă mare se împarte în pagini.

Deasupra listei alegi între **Active** și **Arhivate**. Căsuța de căutare găsește instrucțiunile tabului deschis după titlu, fără să conteze diacriticele: „inaltime” găsește „Lucrul la înălțime”. **Filtre** restrânge lista la una sau mai multe categorii ale tabului și, cu **Nefolosită**, la instrucțiunile care arată „—” la **Folosită la**. Filtrele alese apar sub căutare; le scoți una câte una sau pe toate cu **Șterge filtrele**. La **Arhivate** lipsesc coloana **Folosită la** și filtrul **Nefolosită**, pentru că o instrucțiune arhivată nu e aplicată la niciun post.

Meniul unei instrucțiuni, cele trei puncte de la capătul rândului, are:

- **Modifică detaliile…**: schimbi titlul, categoria sau domeniul.
- **Arhivează…**: după ce confirmi, instrucțiunea trece la **Arhivate**. Nu mai poate fi aplicată la posturi și textul ei nu se mai schimbă; documentele care o anexează deja rămân cum sunt. O instrucțiune aplicată la un post nu se arhivează: fereastra îți spune la câte posturi e aplicată, ca s-o scoți întâi de pe ele. Aici se numără și posturile clienților arhivați, așa că o instrucțiune care arată „—” la **Folosită la** poate aștepta încă un astfel de post: fereastra îți spune atunci să reactivezi clientul, ca s-o scoți de la postul lui. Altfel, un client reactivat mai târziu și-ar genera documentele cu o instrucțiune pe care n-o mai vede nimeni.
- **Reactivează…**, la o instrucțiune arhivată: o aduci înapoi la **Active**.

## Scrierea unei instrucțiuni

Apeși **Scrie o instrucțiune**, alegi titlul, categoria și domeniul, apoi de la ce pornești: **Structura propusă** sau o instrucțiune existentă. Instrucțiunea intră în bibliotecă la prima salvare.

Structura propusă împarte textul în secțiunile potrivite categoriei. La _Echipamente de muncă_, de exemplu: Domeniul de aplicare, Cine îl poate folosi, Verificări înainte de pornire, În timpul utilizării, Oprire, curățare și întreținere, Ce faci la o defecțiune, Echipament de protecție necesar, Acțiuni interzise, Situații de urgență. Secțiunile sunt o propunere: le poți redenumi, muta sau șterge.

Fiecare secțiune e un card. Sus e titlul ei, pe care îl schimbi direct, și câte articole are; dedesubt sunt articolele, fiecare cu numărul lui. Articolele se numerotează de la 1 în toată instrucțiunea, după locul lor; un articol încă necompletat apare ca „Articol nou” și nu primește număr.

- **Meniul secțiunii**, cele trei puncte de lângă titlu, mută secțiunea mai sus sau mai jos cu toate articolele ei, adaugă o secțiune dedesubt sau o șterge. Dacă ai șters o secțiune din greșeală, apeși **Anulează** în mesajul care apare.
- **Meniul articolului**, cele trei puncte de lângă articol, îl mută mai sus sau mai jos, adaugă un articol dedesubt sau îl șterge. Cu **Începe o secțiune după acest articol**, articolele de sub el trec într-o secțiune nouă, căreia îi scrii titlul.
- **Articol nou**, sub articolele unei secțiuni, adaugă unul la sfârșitul ei.
- **Adaugă o secțiune**, după ultima secțiune, arată secțiunile din structura propusă care lipsesc din instrucțiune, fiecare cu ce scrii în ea. Una aleasă de acolo intră la locul ei din structură, nu la sfârșit, iar pagina te duce la ea. **Secțiune nouă**, din aceeași listă, adaugă o secțiune fără titlu la sfârșitul instrucțiunii. Pe telefon, lista se deschide de jos.

O secțiune în care nu ai scris niciun articol are marginea punctată și eticheta **Goală: nu se tipărește**. Cardul ei arată ce să scrii acolo, cu butoanele **Scrie primul articol** și, unde avem un model, **Arată un exemplu**. La salvare, o secțiune din structura propusă rămasă goală nu se păstrează; o readuci oricând din **Adaugă o secțiune**.

Cât timp instrucțiunea nu are niciun articol, deasupra secțiunilor apare „Ai deja textul într-un document?”, cu butonul **Lipește text**: textul se împarte în articole, pe secțiuni, ca la [Lipește text](#lipește-text).

- **Textul gri** din fiecare căsuță e un îndemn: spune ce să scrii acolo. Nu se salvează și nu se tipărește, iar o secțiune lăsată goală nu apare în anexă.
- **Arată un exemplu** pune în secțiune un articol scris de noi, ca model. Îl adaptezi sau îl ștergi.
- Fiecare rând dintr-un articol e un paragraf. Un rând care începe cu „a)”, „1.”, „–” sau „•” se tipărește ca punct al unei enumerări. În instrucțiunile SSM, un rând care începe cu altă bulină („•”, „▪”, „»”, „-”) se tipărește tot cu „–”, ca listele din partea comună.
- În anexele SU, o notă de tipul „(Preluare din …)” de la începutul unui paragraf se tipărește cu litere cursive. Alineatul care urmează începe pe un rând nou, cu numărul îngroșat. Dacă două alineate sunt scrise pe același rând, aplicația le desparte la sfârșitul propoziției când numerele lor sunt consecutive. Trimiterile din text, cum ar fi „alin. (2)”, rămân în propoziție.
- **Previzualizare** îți arată anexa așa cum se tipărește, chiar înainte să salvezi.

După ultimul articol, anexa tipărește singură „Acte normative avute în vedere”: Legea nr. 319/2006 și H.G. nr. 1425/2006 la IPSSM, Legea nr. 307/2006 și normele generale aprobate prin O.M.A.I. nr. 163/2007 la IPSU. Nu le scrii tu.

### Lipește text

Dacă ai instrucțiunea într-un fișier Word sau PDF, copiezi textul și alegi **Lipește text**. Aplicația îl împarte în articole după numerotare („Art. 12”, „12.”, „12)”), face titluri de secțiune din rândurile scurte și îți arată ce a ieșit înainte să adauge. Articolele se numerotează din nou de la 1. Un text fără nicio numerotare devine câte un articol pe paragraf, iar fereastra îți spune asta.

Același lucru se întâmplă când lipești mai multe paragrafe într-un singur articol: aplicația îți propune să le împartă.

### Pornești de la o instrucțiune existentă

La **Pornește de la** alegi o instrucțiune din bibliotecă. Textul ei se copiază în cea nouă, ca să-l adaptezi; instrucțiunea din bibliotecă rămâne cum este. E calea potrivită pentru o variantă a unei instrucțiuni pe care o ai deja, de exemplu pentru alt tip de scară.

### Numele unui client în text

O instrucțiune din bibliotecă se aplică la mai mulți clienți. Dacă textul numește unul dintre clienții tăi, formularul marchează articolul și îți spune: „Textul numește clientul … Instrucțiunea se aplică și altor clienți.” Salvarea nu e oprită; hotărăști tu dacă scoți numele.

## Aplicarea la posturi

Pe pagina unui post, cardurile **Instrucțiuni specifice SSM** și **Instrucțiuni specifice SU** arată ce instrucțiuni privesc postul. Cu **Alege instrucțiunile** bifezi instrucțiunile din bibliotecă, iar cu **Copiază de la alt post** le iei de la un post asemănător.

Fiecare post are cel puțin o instrucțiune specifică SSM și una SU. Instruirea la locul de muncă cuprinde prevederile instrucțiunilor proprii elaborate pentru locul de muncă sau postul de lucru (H.G. 1425/2006, art. 93 alin. (2) lit. b)), iar instructajul specific locului de muncă în domeniul situațiilor de urgență îi arată fiecărui salariat cauzele de incendiu ale locului lui de muncă și măsurile de prevenire (Ordinul MAI 712/2005, art. 16 și 17).

Un post fără instrucțiuni SSM oprește generarea instrucțiunilor proprii ale clientului, iar unul fără instrucțiuni SU oprește documentele SU: fiecare document are nevoie să știe ce anexează pentru fiecare post.

## Unde se tipărește

Fiecare instrucțiune aplicată la un post al clientului devine o anexă a instrucțiunilor proprii ale lui: IPSSM în Documentație SSM, IPSU în Documentație SU.

- **Pagina de titlu.** Anexa începe cu o pagină de titlu: „ANEXA N”, instrucțiunile cărora le aparține, titlul și data versiunii.
- **Textul.** Pe paginile următoare, articolele cu „Art. N.” îngroșat, titlurile de secțiune și actele normative la sfârșit. În anexele SU, listele scurte rămân lângă fraza care le introduce, iar ultimul punct dintr-o listă lungă și ultimul alineat de un rând al unui articol rămân lângă textul dinaintea lor, dacă încap pe aceeași pagină.
- **Antetul.** Fiecare pagină are antetul documentului, care numește anexa și îi numără paginile separat: „Anexa 2 · Pag. 1 din 3”. O anexă nu continuă numerotarea instrucțiunilor proprii, pentru că aceeași instrucțiune apare la mai mulți clienți.
- **Descarcă Word** dă instrucțiunile proprii împreună cu anexele, ca PDF-ul. În fișierul Word paginile poartă doar „Pag. X”, fără total; PDF-ul emis are numărul complet.

Tematica de instruire (4.1 în SSM, 3.1 în SU) citează fiecare anexă cu articolele ei, „Art. 1–N”, unde N e numărul exact de articole al versiunii anexate.

## Versiunile și documentele rămase în urmă

Fiecare salvare care schimbă textul face o versiune nouă, chiar dacă schimbă doar o diacritică, o literă mare sau un semn, ca „< 50 V” în loc de „> 50 V”; cele vechi rămân, ca documentele emise să-și păstreze anexele. O salvare care schimbă doar spațiile dintre cuvinte nu face o versiune nouă.

Un document emis cu o versiune mai veche rămâne în urmă: în Documentație SSM sau Documentație SU apare „Instrucțiuni actualizate”, cu instrucțiunea care s-a schimbat. Îl generezi din nou ca să ia versiunea nouă.

## Instrucțiunile din documentația importată

Când imporți un client din documentația lui, aplicația citește separat și instrucțiunile proprii din pachet și ți le propune pentru bibliotecă, cu posturile la care se aplică. Le verifici în pagina importului, la **Instrucțiuni proprii**, după ce creezi clientul. Pașii sunt în [Importul din documente](/clienti/import/#instrucțiunile-proprii-din-documentație).
