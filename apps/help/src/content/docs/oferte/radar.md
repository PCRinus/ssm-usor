---
title: Radar
description: Ce îți arată Radar, de unde vin semnalele și datele de contact, zona în care cauți, harta, cum adaugi o organizație la oferte sau o ignori, și ce spune legea despre contactarea organizațiilor.
topics:
  - id: radar.pagina
    heading: Ce îți arată Radar
  - id: radar.semnale
    heading: Semnalele și de unde vin
  - id: radar.contacte
    heading: Datele de contact
  - id: radar.cine
    heading: Cine apare și cine nu
  - id: radar.zona
    heading: Zona și sursele
  - id: radar.harta
    heading: Harta
  - id: radar.oferte
    heading: Adăugarea la oferte și ignorarea
  - id: radar.contactare
    heading: Contactarea organizațiilor
  - id: radar.credit
    heading: Sursele și licențele lor
sources:
  - docs/architecture/adr-049-radar.md
  - packages/contracts/src/radar.ts
  - apps/api/src/modules/radar/handlers.ts
  - supabase/migrations/20261207100000_radar.sql
  - supabase/migrations/20261207110000_radar_useful_leads.sql
  - supabase/migrations/20261215193000_radar_local_firms.sql
  - supabase/migrations/20261216002000_radar_shared_phones.sql
  - packages/radar/src/anaf.ts
  - packages/radar/src/phones.ts
  - packages/radar/src/legal-forms.ts
  - apps/app/src/features/radar/radar-page.tsx
  - apps/app/src/features/radar/radar-row.tsx
  - apps/app/src/features/radar/radar-signal.ts
  - apps/app/src/features/radar/radar-zone-dialog.tsx
  - apps/app/src/features/radar/map/radar-map-panel.tsx
---

**Radar** te ajută să găsești potențiali clienți pentru servicii SSM și SU în zona biroului tău. Apasă **Firme noi** ca să vezi doar societățile înregistrate în ultimele 90 de zile. Pentru fiecare vezi unde are sediul, când s-a înființat și ce activitate a declarat, dacă se cunoaște. O poți adăuga direct la oferte.

Radar face parte din planul Profesional, ca ofertele, și îl văd doar adminii organizației.

## Ce îți arată Radar

Fiecare organizație are un rând în listă. Sub **numele firmei** vezi de ce apare în Radar. La o firmă nouă vezi activitatea principală, dacă se cunoaște, și data înregistrării la ONRC. La o firmă care angajează vezi ce posturi oferă și, când se cunosc, câți angajați avea în ultimul bilanț, luna înființării și județul sediului, dacă diferă de cel în care se lucrează.

Mai găsești pe rândul fiecărei organizații următoarele informații și acțiuni.

- **Data și sursa semnalului**. Apasă pe numele sursei ca să vezi anunțul original, când există o legătură către el.
- **Localitatea și distanța** față de biroul tău. Dacă firma angajează în zona ta și are sediul în alt județ, vezi localitatea și distanța până la punctul de lucru.
- **Datele de contact** pe care le-a găsit Radar. Apasă pe numărul de telefon ca să suni sau pe adresa de e-mail ca să scrii un mesaj. Poți deschide și site-ul organizației, dacă este disponibil.
- **Adaugă la Oferte** și **Ignoră**.

Poți folosi **Caută firma pe Google** pentru orice organizație, chiar dacă ai deja telefonul și adresa de e-mail. Căutarea se deschide într-o filă nouă și include numele, CUI-ul și localitatea, fără datele de contact.

Mai întâi vezi organizațiile cu telefon sau e-mail, apoi firmele noi fără aceste date. În fiecare grup, Radar pune potențialii clienți înaintea celor pe care îi ai deja în Oferte sau în Clienții tăi.

Primele sunt firmele nou înființate, urmate de angajatorii care recrutează și aveau cel mult doi angajați în ultimul bilanț. Vin apoi celelalte anunțuri de angajare și firmele care au trecut de la zero angajați la cel puțin unul, iar la final achizițiile publice. Dacă o organizație are mai multe semnale, apare o singură dată, cu semnalul prioritar și celelalte dedesubt.

La aceeași prioritate, o firmă care are doar un număr comun cu alte organizații apare după cele cu telefon distinct sau e-mail. Apoi contează distanța. Vezi întâi organizațiile pe o rază de 10 km de birou, apoi pe cele până la 30 km, pe cele mai îndepărtate și la urmă pe cele fără poziție cunoscută. În fiecare grup, semnalele mai recente apar primele. Dacă lipsește poziția biroului, Radar folosește doar data pentru departajare.

„Nou de la ultima vizită” se socotește de la vizita ta de dinainte: rămâne pe rânduri cât timp ești pe pagină și dispare după ce o părăsești. Vizita e comună pentru toți adminii organizației.

O firmă apare ca nouă până la 90 de zile de la înregistrare. Un anunț de angajare rămâne cât timp este deschis, iar o creștere de personal sau o achiziție publică rămâne douăsprezece luni.

Radar nu spune că o organizație nu are deja un serviciu SSM: îți arată doar un fapt public recent, iar tu decizi dacă merită contactată.

## Semnalele și de unde vin

- **Angajează**: un loc de muncă liber publicat la ANOFM (Agenția Națională pentru Ocuparea Forței de Muncă), cu meseria și localitatea în care se lucrează. Orice angajator are nevoie de SSM de la primul angajat, așa că un angajator cu vechime are, cel mai probabil, deja pe cineva. Radar arată anunțul doar când angajatorul avea cel mult doi angajați în ultimul bilanț, când firma s-a înființat în ultimele 24 de luni și are cel mult nouă angajați (sau numărul lor nu se cunoaște încă), ori când locul de muncă e în alt județ decât sediul; București și Ilfov se socotesc aici un singur județ.
- **Firmă nouă**: o societate înregistrată în ultimele 90 de zile, din datele deschise ale ONRC (Oficiul Național al Registrului Comerțului), cu activitatea ei principală.
- **Personal în creștere**: firma nu avea niciun angajat într-un bilanț și are cel puțin unul în următorul, din bilanțurile publicate de Ministerul Finanțelor. O creștere de la câțiva angajați la mai mulți nu apare: firma are, cel mai probabil, deja pe cineva pentru SSM. Un bilanț în care numărul de angajați nu e completat nu intră în comparație.
- **Achiziție publică SSM/SU**: o instituție publică a cumpărat servicii SSM sau SU, din datele deschise ale SEAP (Sistemul Electronic de Achiziții Publice).

ONRC publică periodic datele despre firme. Pot trece câteva săptămâni până când înregistrarea unei firme apare în Radar. Bilanțurile sunt anuale.

## Datele de contact

Radar caută datele de contact publicate pentru organizație în următoarele surse.

- telefonul, e-mailul și site-ul din locurile publicate în Overture Maps Foundation, atunci când un singur loc din aceeași localitate poartă exact numele organizației; când potrivirea nu e sigură, contactul lipsește, pentru că un număr greșit e mai rău decât niciunul;
- site-ul din datele ONRC;
- numărul fix declarat la ANAF pentru domiciliul fiscal sau, pentru societăți și cooperative, și numărul mobil;
- pentru instituțiile publice, contactele din lista instituțiilor publice publicată pe data.gov.ro.

**Telefon declarat la ANAF** înseamnă că numărul apare în registrul fiscal al organizației. Radar nu verifică cine răspunde. Dacă firma are și un număr în Overture Maps, Radar îl preferă pe acesta. Afișarea unui număr nu înseamnă că destinatarul a acceptat să primească oferte.

Dacă același număr apare la mai multe organizații cu semnale active în Radar, vezi o atenționare lângă el, chiar dacă celelalte organizații sunt în alt județ sau nu apar în căutarea ta. Verifică dacă ai ajuns la firma pe care o cauți.

## Cine apare și cine nu

Apar doar societăți și instituții publice. Pentru firmele înregistrate în ultimele 90 de zile poți vedea semnalul **Firmă nouă** chiar dacă lipsește atât telefonul, cât și e-mailul. Celelalte semnale apar doar pentru organizațiile cu telefon sau e-mail. **Persoanele fizice autorizate, întreprinderile individuale și cele familiale nu apar**: numele și adresa lor sunt datele personale ale celui care le deține. Nu apar nici firmele pe care ANAF le arată ca inactive sau radiate.

Radar preia numărul mobil de la ANAF numai dacă registrul confirmă că firma este persoană juridică și are număr de înmatriculare de societate sau de cooperativă. Numărul apare la firmă, fără numele unei persoane de contact.

## Zona și sursele

Zona este lista județelor în care cauți clienți. La început este județul organizației tale, din datele firmei.

O organizație intră în zona ta prin sediu, cu excepția unui loc de muncă din alt județ decât sediul: acesta o aduce în zona județului în care se lucrează, nu în a sediului. De exemplu, o firmă cu sediul în Timiș care angajează la Bacău apare la cei care caută în Bacău, cu localitatea și distanța punctului de lucru; la cei din Timiș apare doar dacă are și un alt semnal, de exemplu e firmă nouă. Când o firmă are semnale în mai multe localități din zona ta, rândul arată localitatea semnalului prioritar, iar la aceeași prioritate pe cea mai apropiată de birou. O schimbi din butonul **Zona și sursele**, unde alegi județele și tipurile de semnal pe care vrei să le vezi; un tip oprit nu mai apare nici în listă, nici în filtre. Zona e comună pentru toți adminii organizației.

Distanța de pe fiecare rând se măsoară în linie dreaptă, de la biroul tău până la organizație sau până la punctul ei de lucru, rotunjită la kilometru. Biroul este pus pe hartă în centrul localității din datele organizației tale; când Radar nu cunoaște localitatea, nu arată distanțe.

Butonul **Firme noi** păstrează căutarea și distanța aleasă. Apasă-l din nou pentru toate tipurile de semnal active. Dacă ai oprit semnalul **Firmă nouă** în **Zona și sursele**, butonul dispare.

Din **Filtre** alegi tipurile de semnal și o distanță între 10 și 100 km față de birou. Filtrele îngustează lista fără să schimbe zona. Filtrul de distanță lasă deoparte organizațiile a căror poziție nu e cunoscută. Căutarea găsește o organizație după nume sau după CUI.

## Harta

Pe calculator, harta stă lângă listă; pe telefon alegi între **Listă** și **Hartă**. Harta arată biroul tău, primele 2.000 de organizații cu poziție cunoscută din rezultate, chiar dacă sunt pe alte pagini și, când ai ales o distanță, cercul ei.

Organizațiile apropiate se adună într-un cerc cu numărul lor; un clic pe cerc mărește harta acolo. Organizațiile din același punct, care nu se despart oricât ai mări, ți le arată pe nume. O organizație a cărei adresă exactă nu se cunoaște stă în centrul localității ei, cu un contur punctat, și rândul ei spune „Poziție aproximativă”; la fel un punct de lucru, care stă în centrul localității în care se lucrează. Biroul tău stă puțin deasupra și la dreapta locului lui, ca să nu acopere cercul cu organizațiile din centrul localității și nici să fie acoperit de el.

În listă, apasă pe **numele localității** de lângă simbolul de poziție ca să vezi organizația pe hartă. Un clic pe o organizație de pe hartă îi arată rândul în listă sau, pe telefon, sub hartă.

Dacă harta nu se încarcă, lista funcționează în continuare; **Reîncarcă harta** mai încearcă o dată.

## Adăugarea la oferte și ignorarea

**Adaugă la Oferte** creează o ofertă cu numele, CUI-ul, județul, localitatea, adresa, codul CAEN, telefonul și e-mailul pe care Radar le are. O valoare pe care o ofertă nu o primește așa cum e, de exemplu un telefon prea lung, rămâne goală și o completezi tu. Rândul arată apoi „În Oferte”, cu **Deschide oferta**. O organizație care este deja oferta sau clientul tău arată asta în locul butonului de adăugare. Când numele sau CUI-ul organizației, așa cum apar în sursele publice, nu se pot folosi pentru o ofertă, Radar îți spune asta și o adaugi tu din **Oferte**, cu datele ei corecte.

**Ignoră** scoate organizația din listă pentru toți adminii organizației tale. Imediat după, **Anulează** o aduce înapoi. Organizațiile ignorate le găsești în tabul **Ignorate**, de unde le readuci cu **Readu în Radar**.

## Contactarea organizațiilor

Radar nu trimite nimic. Cum contactezi o organizație hotărăști tu, iar regulile sunt diferite după mijloc:

- **E-mail și SMS**: o ofertă trimisă prin e-mail sau SMS este o comunicare comercială, iar Legea 506/2004 privind prelucrarea datelor cu caracter personal și protecția vieții private în sectorul comunicațiilor electronice, art. 12 alin. (1), o permite doar cu acordul prealabil și expres al destinatarului. Alin. (4) aplică aceeași regulă și abonaților care sunt persoane juridice, deci și firmelor și instituțiilor din Radar. Faptul că o firmă și-a publicat adresa de e-mail nu înseamnă că a fost de acord să primească oferte pe ea.
- **Scrisoare prin poștă**: o scrisoare trimisă prin poștă nu folosește comunicațiile electronice, așa că nu intră sub această regulă.
- **Telefon**: art. 12 alin. (1) se referă și la „orice altă metodă care folosește serviciile de comunicații electronice destinate publicului”. Unii citesc aceste cuvinte ca acoperind și apelurile făcute de un om, nu doar pe cele automate, iar nicio autoritate nu a lămurit încă problema. Când suni, prezintă-te, spune de unde ai numărul (din datele publice ale firmei) și oprește-te dacă ți se cere.

Aici e descris cum se aplică regula în Radar; nu este un sfat juridic pentru situația ta.

## Sursele și licențele lor

- **ANOFM**: locurile de muncă publicate de Agenția Națională pentru Ocuparea Forței de Muncă.
- **ONRC**: datele deschise ale Oficiului Național al Registrului Comerțului, sub licența CC BY 4.0: firmele noi, datele firmelor și site-urile lor.
- **Ministerul Finanțelor**: bilanțurile publicate, sub licența CC BY 4.0: numărul mediu de angajați.
- **SEAP**: datele deschise ale achizițiilor publice, sub licența CC BY 4.0: cumpărările de servicii SSM și SU.
- **ANAF**: datele firmelor din registrul contribuabililor, telefoanele fixe și mobile și, pentru locurile de muncă, numărul de angajați din ultimul bilanț.
- **Overture Maps Foundation**: locurile publicate, sub licențele CDLA Permissive 2.0 și Apache 2.0: poziția pe hartă, telefonul, e-mailul și site-ul.
- **Overture Maps Foundation**: localitățile, preluate din OpenStreetMap, sub licența ODbL 1.0: centrul localității, unde stă pe hartă o organizație a cărei adresă exactă nu se cunoaște.
- **Harta**: © contributorii OpenStreetMap, cu hărțile de la OpenFreeMap și OpenMapTiles.
