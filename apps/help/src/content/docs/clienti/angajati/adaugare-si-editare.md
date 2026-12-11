---
title: Adăugarea și modificarea unui lucrător
description: Ce cere formularul lucrătorului, câmp cu câmp, ce reguli verifică aplicația și ce faci când refuză să salveze.
topics:
  - id: angajati.adaugare
    heading: Adăugarea unui lucrător
  - id: angajati.nume
    heading: Numele și prenumele
  - id: angajati.cnp
    heading: CNP-ul
  - id: angajati.cnp-invalid
    heading: CNP invalid
  - id: angajati.duplicat
    heading: CNP sau marcă folosite deja
  - id: angajati.marca
    heading: Marca
  - id: angajati.angajare
    heading: Angajare
  - id: angajati.post-de-lucru
    heading: Postul de lucru
  - id: angajati.functia-din-contract
    heading: Funcția din contract
  - id: angajati.numar-contract
    heading: Numărul contractului
  - id: angajati.data-angajarii
    heading: Data angajării
  - id: angajati.contact
    heading: Contactul
  - id: angajati.email
    heading: Emailul
  - id: angajati.telefon
    heading: Telefonul
  - id: angajati.date-fisa
    heading: Datele pentru fișa de instruire
  - id: angajati.punct-de-lucru
    heading: Punctul de lucru
  - id: angajati.data-nasterii
    heading: Data nașterii
  - id: angajati.domiciliu
    heading: Locul nașterii și domiciliul
  - id: angajati.grupa-sanguina
    heading: Grupa sanguină și Rh
  - id: angajati.calificare
    heading: Calificarea și studiile
  - id: angajati.autorizatii
    heading: Autorizațiile
  - id: angajati.traseu
    heading: Traseul de deplasare
  - id: angajati.mijloace-de-transport
    heading: Mijloacele de transport
  - id: angajati.durata-deplasarii
    heading: Durata deplasării
  - id: angajati.observatii
    heading: Observațiile
  - id: angajati.modificare
    heading: Modificarea datelor
  - id: angajati.schimbare-post
    heading: Schimbarea postului
  - id: angajati.salvare-refuzata
    heading: Când nu se salvează
sources:
  - docs/architecture/adr-006-job-positions.md
  - docs/architecture/adr-039-training-categories-from-job-positions.md
  - docs/architecture/adr-021-training-records-and-individual-sheets.md
  - docs/architecture/adr-022-participants-and-the-portal.md
  - docs/architecture/adr-023-advanced-electronic-signature.md
  - packages/contracts/src/employees.ts
  - packages/contracts/src/cnp.ts
  - packages/contracts/src/phone.ts
  - apps/api/src/modules/employees/handlers.ts
  - apps/api/src/modules/trainings/sheet.ts
  - apps/api/src/modules/documents/site-sheet.ts
  - apps/app/src/features/employees/employee-form.tsx
  - apps/app/src/features/employees/employee-page.tsx
  - apps/app/src/features/employees/employee-form-schema.ts
  - apps/app/src/features/employees/use-employee-form.ts
  - apps/app/src/features/employees/employee-job-position-dialog.tsx
  - apps/app/src/features/employees/employee-workplace-combobox.tsx
  - apps/app/src/lib/phone.ts
  - supabase/migrations/20260918100000_employees.sql
  - supabase/migrations/20261016200000_employee_sheet_fields.sql
  - supabase/migrations/20261018160000_employee_contract_number.sql
  - supabase/migrations/20261101191000_employee_identifiers_per_employment.sql
  - supabase/migrations/20261115100000_employee_residence_address.sql
  - supabase/migrations/20261115110000_employee_commute_means.sql
  - packages/contracts/src/commute-means.ts
  - apps/app/src/features/employees/commute-means-combobox.tsx
---

Formularul lucrătorului e același când adaugi pe cineva și când corectezi ce ai scris despre el. Doar cinci câmpuri sunt obligatorii; restul le completezi când le afli. Ce lipsește îți cere aplicația abia acolo unde e nevoie de el, de obicei la fișa de instruire.

## Adăugarea unui lucrător

Din pagina **Lucrători** a clientului alege **Adaugă manual** (la un client fără lucrători, cardul **Adaugă manual**, în locul listei). Angajatorul e clientul din care ai pornit și nu se poate schimba; pentru alt angajator, revino la lista de clienți.

Obligatorii sunt:

- **Nume** și **Prenume**;
- **Post de lucru**;
- **Funcția din contract**;
- **Data angajării**.

După salvare revii la listă și vezi un mesaj cu numele celui adăugat. Lista e ordonată și împărțită pe pagini, așa că rândul nou poate fi pe altă pagină.

## Identificare

### Numele și prenumele

Scrie-le ca în actul de identitate, fiecare în câmpul lui, cel mult 100 de caractere fiecare. Fișele tipăresc numele de familie cu majuscule, urmat de prenume.

### CNP-ul

CNP-ul e opțional. Are 13 cifre; poți lipi și un CNP scris cu spații, puncte sau cratime, aplicația păstrează doar cifrele.

Când ieși din câmp, un CNP valid completează **Data nașterii**, dacă e încă goală. Pentru cetățenii români, CNP-ul cuprinde data nașterii, așa că cele două trebuie să se potrivească (vezi [Data nașterii](#data-nașterii)).

CNP-ul nu apare în listele de lucrători, în portal, pe fișele de instruire sau pe actul adițional. Pe pagina lucrătorului îl vezi ascuns, cu ultimele patru cifre. Ochiul de după el îl arată întreg; îl ascunzi din nou cu același buton, iar când pleci de pe pagină se ascunde singur.

### CNP invalid

„CNP invalid. Verifică cele 13 cifre, data nașterii și cifra de control.” apare când:

- nu sunt exact 13 cifre sau prima cifră e 0;
- luna sau ziua din CNP nu există (de exemplu, 31 aprilie);
- ultima cifră, cifra de control, nu se potrivește cu celelalte 12.

Cel mai des e o cifră greșită sau două cifre inversate. Verifică CNP-ul pe actul de identitate. Dacă nu îl ai la îndemână, lasă câmpul gol și completează-l mai târziu.

### CNP sau marcă folosite deja

La același client, doi lucrători actuali nu pot avea același CNP sau aceeași marcă. Dacă încerci, vezi sub câmp „Un lucrător actual al clientului are deja acest CNP.” sau „Un lucrător actual al clientului are deja această marcă.”

De obicei înseamnă că persoana e deja în listă: caut-o printre lucrătorii actuali înainte s-o adaugi din nou. Foștii lucrători nu țin ocupate CNP-ul și marca, așa că cineva reangajat după o pauză se adaugă ca lucrător nou, cu aceleași date (vezi [Plecarea unui lucrător](/clienti/angajati/plecare/)).

### Marca

Numărul intern al lucrătorului la client, cel din evidența de personal, dacă clientul folosește așa ceva. Cel mult 40 de caractere. Marca apare sub nume în listă, pe fișele de instruire, și poți căuta după ea.

## Angajare

Pe pagina lucrătorului, panoul **Angajare** arată postul, funcția din contract, punctul de lucru, data angajării, numărul contractului și marca. Sub data angajării vezi vechimea lucrătorului, socotită până azi. La un fost lucrător apare și **Data încetării**, cu vechimea la plecare sub ea. Numele postului te duce la pagina postului.

### Postul de lucru

Postul spune ce muncă face lucrătorul, deci ce riscuri are, ce echipament primește și cât de des se instruiește. De post depind categoria de personal și intervalul instruirii periodice.

Postul e felul muncii, nu locul ei: de exemplu „Activități de birou”, „Vânzător” sau „Șofer”. Toți lucrătorii care fac aceeași muncă, cu aceleași riscuri, ocupă același post, chiar dacă în contract au funcții diferite: contabilul și secretara pot ocupa amândoi postul „Activități de birou”. Adresa unde lucrează e [punctul de lucru](#punctul-de-lucru), un câmp separat.

Alegi postul din posturile clientului. Lângă fiecare vezi categoria de personal și câți lucrători îl ocupă. Dacă postul nu e în listă, alege **Adaugă un post nou…**: îl creezi pe loc și formularul îl alege.

Dacă postul ales a fost arhivat între timp, vezi sub câmp „Postul ales nu mai există la acest client. Alege altul.”

Un lucrător ocupă un singur post. Cine face muncă mixtă ocupă un post care spune asta, de exemplu „Administrator – vânzător”.

Programul de instruire al clientului, SSM și SU, are câte un interval pentru fiecare categorie de personal în care clientul are posturi, ocupate sau nu. Un post nou într-o categorie fără interval nu schimbă singur programul; aplicația îți cere intervalul când generezi documentele.

### Funcția din contract

Titlul din contractul individual de muncă. Când alegi postul, câmpul se completează cu numele postului; schimbă-l dacă în contract scrie altfel. Cât timp nu l-ai schimbat, urmează postul: dacă alegi alt post, se schimbă și funcția.

Funcția și postul sunt lucruri diferite. Doi oameni cu aceeași funcție pot ocupa posturi diferite. Documentele despre persoană tipăresc funcția din contract; cele despre muncă tipăresc postul. Între 2 și 160 de caractere.

### Numărul contractului

Numărul contractului individual de muncă, opțional, cel mult 50 de caractere. Se tipărește pe actul adițional privind semnarea electronică, lângă data angajării, care e data contractului.

### Data angajării

Ziua din contract. Până se înregistrează o instruire la locul de muncă, de la data angajării se socotește termenul următoarei instruiri.

La un fost lucrător, data angajării nu poate fi după data încetării; altfel vezi sub câmp „Data angajării nu poate fi după data încetării.” Dacă te-ai înșelat la data încetării, corecteaz-o întâi: anulează trecerea la foști și trece-l din nou, cu data bună.

## Contactul

Emailul și telefonul sunt opționale. Le folosești pentru invitația în portal și pentru codurile de semnare: lucrătorul intră în portal și semnează cu un cod primit la una dintre aceste adrese. Fără niciuna, nu-l poți invita în portal și nu-i poți descărca actul adițional.

### Emailul

O adresă de email validă, cel mult 254 de caractere. Aplicația o păstrează cu litere mici.

### Telefonul

Alegi țara din listă, România fiind prima, și scrii numărul. Merge și „0721 000 000”, și „+40 721 000 000”; un număr scris cu „+” sau „00” își păstrează țara. Sunt acceptate și numerele de fix.

„Numărul de telefon nu este valid pentru țara aleasă.” înseamnă că numărul are prea multe sau prea puține cifre pentru acea țară, sau că ai ales altă țară decât a numărului.

## Datele pentru fișa de instruire

Poți salva lucrătorul fără câmpurile din această secțiune; ele apar pe fișele individuale de instruire. Un câmp gol se tipărește gol, ca pe formularul pe hârtie, cu două excepții: traseul de deplasare pentru fișa SSM și punctul de lucru la un client cu mai multe puncte. Fără ele, fișa nu se poate întocmi (vezi [Ce lipsește pentru fișă](/clienti/angajati/instruire-si-teste/)).

Pe pagina lucrătorului, un câmp de care o fișă are nevoie și care e gol apare cu galben, de exemplu „Lipsește pentru fișa SSM” sau „Lipsește pentru fișele SSM și SU”. **Adaugă** de pe același rând deschide formularul la acel câmp.

### Punctul de lucru

Unde lucrează lucrătorul, dintre punctele de lucru ale clientului. Când adaugi un lucrător la un client cu un singur punct de lucru activ, acesta e ales automat; îl poți șterge dacă nu e cel bun.

La un client cu mai multe puncte de lucru active, fișele cer punctul de lucru, pentru că „Locul de muncă” de pe fișă tipărește punctul de lucru împreună cu zona de lucru a postului, de exemplu „Str. Fabricii 3 – Atelier”. De aceea formularul nu-l marchează nici obligatoriu, nici opțional: poți salva lucrătorul fără el, dar la un astfel de client fișele lui nu se pot întocmi până nu-l alegi.

Fișa obiectivului (7.1) din setul SU numără lucrătorii fiecărei clădiri, de exemplu „Clădirea 1 (Sediu) – 4; Clădirea 2 (Atelier) – 9”, când fiecare lucrător are ales un punct de lucru care e clădire. Dacă un lucrător nu are punct de lucru, lucrează pe un șantier sau la un sediu unde nu se desfășoară activitate, fișa tipărește doar numărul total și lasă numărul pe clădiri de completat.

Dacă punctul de lucru lipsește, alege **Adaugă un punct de lucru nou…**: îl adaugi pe loc și formularul îl alege. Un punct de lucru arhivat rămâne la lucrătorii care îl aveau, marcat **Arhivat**, dar nu mai poate fi ales din nou. Dacă punctul ales a fost arhivat între timp, vezi sub câmp „Punctul de lucru ales nu mai este activ la acest client. Alege altul.”

### Data nașterii

Data nașterii trebuie:

- să fie înaintea datei angajării; altfel vezi „Data nașterii trebuie să fie înaintea datei angajării.”;
- să se potrivească cu CNP-ul, când CNP-ul o cuprinde; altfel vezi „Data nașterii nu corespunde cu CNP-ul.”

La al doilea mesaj, una dintre cele două e greșită. Verifică-le pe actul de identitate. Dacă ștergi data, CNP-ul o completează din nou când ieși din câmpul lui.

CNP-urile care încep cu 7, 8 sau 9, atribuite străinilor, nu spun secolul nașterii, așa că la ele aplicația nu compară data cu CNP-ul.

### Locul nașterii și domiciliul

Așa cum vrei să apară pe fișă: localitatea și județul pentru locul nașterii, adresa completă pentru domiciliu. Cel mult 160 și, respectiv, 240 de caractere.

**Adresa unde locuiește** e opțională: o completezi doar când lucrătorul nu locuiește la domiciliul din buletin, de exemplu când stă cu chirie în orașul unde lucrează. Cel mult 240 de caractere. Nu se tipărește pe fișe: modelul fișei de instruire individuale SSM are doar rubrica „Domiciliul” (HG 1425/2006, normele metodologice, anexa nr. 11), iar fișa SU tipărește tot domiciliul. O vezi pe pagina lucrătorului, iar lucrătorul o vede în portal, la **Datele mele**.

### Grupa sanguină și Rh

Le alegi din listă sau lași „Necunoscută” și „Necunoscut”. Se tipăresc pe fișa SSM, de exemplu „A(II) Rh+”.

### Calificarea și studiile

Text liber, cel mult 160 de caractere fiecare, de exemplu „electrician” și „medii”. Calificarea apare pe ambele fișe, studiile pe fișa SU.

### Autorizațiile

Autorizațiile cerute de munca lui, de exemplu ISCIR sau electrician autorizat ANRE. Cel mult 500 de caractere. Se tipăresc pe fișa SSM.

### Traseul de deplasare

Drumul obișnuit de acasă la locul de muncă și înapoi, de exemplu „Str. Florilor 5 – Str. Fabricii 3”. Cel mult 1000 de caractere. Cu ce merge lucrătorul alegi alături, la [Mijloacele de transport](#mijloacele-de-transport).

Fișa SSM îl cere: fără traseu, nu se poate întocmi. Contează pentru că un accident petrecut în timpul și pe traseul normal de la domiciliu la locul de muncă și înapoi, fără abateri nejustificate, e accident de muncă (Legea 319/2006, art. 30 alin. (1) lit. g) și alin. (2)), iar traseul declarat e cel cu care se compară o cercetare.

Poți salva lucrătorul și fără traseu, pentru că rar îl știi când îl introduci prima dată. Formularul nu-l marchează nici obligatoriu, nici opțional: fișa SSM îl cere. Completează-l înainte de prima instruire: lucrătorul semnează fișa pe pagina care tipărește traseul.

### Mijloacele de transport

Cu ce ajunge lucrătorul de acasă la locul de muncă. Alegi din listă unul sau mai multe, pentru că un drum le combină adesea, de exemplu **Pe jos** și **Transport public**:

- **Pe jos**;
- **Bicicletă sau trotinetă**;
- **Mașina personală**;
- **Transport asigurat de angajator**: mașina, microbuzul sau autobuzul pus la dispoziție de angajator;
- **Transport public**: autobuz, tramvai, troleibuz, metrou, tren.

Dacă mijlocul nu e în listă, scrie-l în căsuța de căutare și alege **Adaugă „…”**. Poți adăuga un singur mijloc scris de tine, de cel mult 120 de caractere; unul scris după el îl înlocuiește. Scrie-l cum vrei să se citească după traseu: „motocicleta” se tipărește „cu motocicleta”.

Câmpul e opțional, iar fișa nu-l cere. Fișa SSM tipărește mijloacele pe rândul traseului, după traseu și înaintea duratei: „Str. Florilor 5 – Str. Fabricii 3, pe jos și cu transportul public (25 de minute)”. Un mijloc pe care traseul îl numește deja nu se tipărește a doua oară: la traseul „Str. Florilor 5 – Str. Fabricii 3, cu autobuzul 12”, **Transport public** nu mai adaugă nimic.

Transportul asigurat de angajator schimbă cine cercetează un accident pe drum: de cercetarea accidentului de circulație produs pe drumurile publice, urmat de incapacitate temporară de muncă, răspunde angajatorul care a organizat transportul (HG 1425/2006, normele metodologice, art. 116 alin. (7)).

### Durata deplasării

Cât durează drumul obișnuit într-un singur sens, în minute: un număr întreg între 0 și 600. Se tipărește lângă traseu, de exemplu „(25 de minute)”. Scrie 0 dacă lucrătorul nu face navetă: fișa pentru medicina muncii bifează atunci „nu” la navetă, iar fișa de instruire nu tipărește nicio durată. Câmpul gol înseamnă că nu se știe încă, și fișa pentru medicina muncii nu se descarcă până nu îl completezi, aici sau în dialogul ei.

### Observațiile

Notițele tale despre lucrător, cel mult 2000 de caractere. Nu apar pe fișe și nici în portal.

## Modificarea datelor

Pe pagina lucrătorului, tabul **Date** are datele împărțite în panouri: **Angajare**, **Identitate**, **Contact și adrese**, **Pentru fișele de instruire** și **Observații**. **Modifică** de lângă titlul unui panou deschide formularul completat, la primul câmp al acelui panou. Același formular îl deschizi și cu **Modifică** din meniul rândului, în listă. După salvare revii pe pagina lucrătorului.

Formularul corectează ce ai scris despre lucrător. Trecerea la foști nu se face de aici: are acțiunea ei, **Trece la foști lucrători…**.

Instruirile înregistrate nu se schimbă când modifici datele lucrătorului: fiecare păstrează postul pe care îl avea lucrătorul în ziua ei. Fișa nesemnată se reface din datele de azi de fiecare dată când o deschizi.

## Schimbarea postului

Pentru un lucrător mutat pe alt post, folosește **Schimbă postul…** de pe rândul postului, în panoul **Angajare** de pe pagina lui. La un fost lucrător butonul nu apare. Noul post aduce alte riscuri, alt echipament și, poate, alt interval de instruire.

Funcția din contract se schimbă odată cu postul doar dacă avea aceeași denumire ca postul vechi: o mutare nu înseamnă neapărat un contract nou. Dacă s-a schimbat și contractul, scrie noua funcție în același dialog.

„Postul ales nu mai există la acest client. Alege altul.” apare când postul a fost arhivat între timp.

## Când nu se salvează

Când un câmp nu e bun, mesajul apare sub el și pagina te duce la primul câmp greșit. Celelalte mesaje apar sub formular:

- „Clientul este arhivat; nu mai pot fi adăugați lucrători.” sau, când modifici un lucrător, „Clientul este arhivat; lucrătorii lui nu se mai schimbă.”: clientul a fost arhivat între timp.
- „Nu mai poți adăuga lucrători noi: de mai bine de o lună ai mai mulți lucrători activi decât treapta abonamentului.”: organizația a trecut de treapta abonamentului de mai bine de o lună. Adăugarea revine când treci pe o treaptă mai mare sau arhivezi clienții cu care nu mai lucrezi, ori îi treci la foști pe lucrătorii care nu mai lucrează la clienți (vezi [Abonamentul](/organizatie/abonament/#cât-folosești)). Același lucru îl spune și caseta de deasupra listei, iar butonul **Adaugă manual** e inactiv până atunci.
- „Datele intră în conflict cu alt lucrător al clientului.”: rar, când datele s-au schimbat între timp; reîncarcă pagina și încearcă din nou. Un CNP sau o marcă pe care le are deja alt lucrător se arată sub câmpul lor (vezi [CNP sau marcă folosite deja](#cnp-sau-marcă-folosite-deja)).
- „Lucrătorul nu mai există la acest client.” sau „Clientul nu mai există în organizația ta.”: reîncarcă lista.
- „Nu am putut salva lucrătorul. Verifică conexiunea și încearcă din nou.”: salvarea nu a ajuns la aplicație; ce ai scris rămâne în formular, încearcă din nou.
