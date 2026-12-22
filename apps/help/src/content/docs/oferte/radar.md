---
title: Radar
description: De unde vin semnalele și datele de contact din Radar, cine apare, cum funcționează zona și harta, și ce spune legea despre contactarea organizațiilor.
topics:
  - id: radar.semnale
    heading: Semnalele și de unde vin
  - id: radar.cine
    heading: Cine apare și cine nu
  - id: radar.contacte
    heading: Datele de contact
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
  - apps/api/src/modules/radar/access.ts
  - supabase/migrations/20261207100000_radar.sql
  - supabase/migrations/20261207110000_radar_useful_leads.sql
  - supabase/migrations/20261215193000_radar_local_firms.sql
  - supabase/migrations/20261216002000_radar_shared_phones.sql
  - packages/radar/src/anaf.ts
  - packages/radar/src/employers.ts
  - packages/radar/src/phones.ts
  - packages/radar/src/legal-forms.ts
  - apps/app/src/features/radar/radar-page.tsx
  - apps/app/src/features/radar/radar-row.tsx
  - apps/app/src/features/radar/radar-signal.ts
  - apps/app/src/features/radar/radar-filters.ts
  - apps/app/src/features/radar/radar-zone-dialog.tsx
  - apps/app/src/features/radar/radar-consent.tsx
  - apps/app/src/features/radar/map/radar-map-panel.tsx
---

**Radar** îți arată potențiali clienți SSM și SU din zona biroului tău, pe baza unor fapte publice recente, ca să îi poți adăuga în **Oferte**. Face parte din planul Profesional și din perioada de probă. Îl văd doar adminii. Radar arată un fapt public recent. Nu știe dacă organizația are deja un serviciu SSM.

## Semnalele și de unde vin

O organizație cu mai multe semnale apare o singură dată.

- **Angajează**: loc de muncă liber la ANOFM. Semnalul apare pentru angajatori cu cel mult 2 angajați în ultimul bilanț sau pentru posturi în alt județ decât sediul. Apare și pentru firme înființate în ultimele 24 de luni cu cel mult 9 angajați ori număr necunoscut. București și Ilfov contează ca un singur județ. Rămâne cât timp anunțul este deschis.
- **Firmă nouă**: societate înregistrată în ultimele 90 de zile, din datele ONRC. Pot trece câteva săptămâni până când o firmă nou înregistrată apare în Radar. Semnalul rămâne 90 de zile de la înregistrare.
- **Personal în creștere**: firma a trecut de la 0 angajați într-un bilanț anual la cel puțin 1 în următorul, din bilanțurile Ministerului Finanțelor. Bilanțurile fără număr completat nu intră în comparație. Rămâne 12 luni.
- **Achiziție publică SSM/SU**: instituție publică care a cumpărat servicii SSM sau SU, din datele SEAP. Rămâne 12 luni.

## Cine apare și cine nu

Apar doar societăți, cooperative și instituții publice. **Firmă nouă** apare și fără telefon sau email. Celelalte semnale apar doar dacă există telefon sau email.

**Persoanele fizice autorizate, întreprinderile individuale, întreprinderile familiale, asociațiile familiale și cabinetele individuale nu apar**, pentru că numele și adresa lor sunt date personale ale titularului. Nu apar nici firmele inactive sau radiate la ANAF.

Radar preia numărul mobil de la ANAF numai dacă registrul confirmă că firma este persoană juridică și are număr de înmatriculare de societate sau de cooperativă. Numărul apare la firmă, fără numele unei persoane de contact.

## Ordinea din listă

Vezi întâi organizațiile cu telefon sau email și, dintre ele, pe cele care nu sunt încă în **Oferte** sau **Clienți**. Contează apoi, pe rând:

1. semnalul: firmă nouă, angajare cu cel mult 2 angajați, alte angajări și personal în creștere, achiziție publică;
2. numărul de telefon: o organizație fără email, cu un număr folosit și de altele, coboară;
3. distanța față de birou: până la 10 km, până la 30 km, mai departe, necunoscută;
4. data semnalului, cu cele mai recente primele.

**Nou de la ultima vizită** se socotește de la vizita de dinainte, comună tuturor adminilor. Mențiunea dispare după ce părăsești pagina.

## Datele de contact

Radar preia datele de contact publicate din patru surse:

- telefonul, emailul și site-ul din Overture Maps Foundation, doar când un singur loc din aceeași localitate are exact numele organizației;
- site-ul din datele ONRC;
- numărul fix declarat la ANAF pentru domiciliul fiscal și, la societăți și cooperative, numărul mobil;
- emailul din lista instituțiilor publice de pe data.gov.ro.

Numărul de la ANAF poartă eticheta **Telefon declarat la ANAF**. Dacă există și un telefon în Overture Maps, Radar îl preferă pe acela. Radar nu verifică cine răspunde, iar afișarea unui număr nu înseamnă acord pentru oferte.

Dacă același număr apare la mai multe organizații cu semnale active în Radar, vezi **Mai multe firme folosesc numărul**, chiar dacă celelalte sunt în alt județ sau în afara căutării. **Caută firma pe Google** deschide o căutare cu numele, CUI-ul, localitatea și „contact”, fără telefon sau email.

## Zona și sursele

Zona este lista județelor în care cauți clienți, comună tuturor adminilor. La început este județul firmei tale.

O organizație apare în zona ta după sediu. Un loc de muncă din alt județ o aduce în județul în care se lucrează, cu localitatea și distanța punctului de lucru. În județul sediului apare doar dacă are și alt semnal. O firmă din București care angajează în Ilfov, sau invers, apare în ambele. Dacă firma are semnale în mai multe localități, vezi localitatea semnalului aflat mai sus în [ordinea din listă](#ordinea-din-listă). La același fel de semnal, vezi localitatea cea mai apropiată.

Din **Zona și sursele** alegi județele și semnalele. Un tip oprit dispare din listă și din **Filtre**. Dacă oprești **Firmă nouă**, dispare și butonul **Firme noi**.

Distanța se măsoară în linie dreaptă de la centrul localității din datele organizației tale. Dacă Radar nu cunoaște localitatea, nu arată distanțe. Filtrul **Distanță față de birou**, între 10 și 100 km, exclude organizațiile fără poziție și păstrează zona. Vezi [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/).

## Harta

Harta arată biroul tău și primele 2.000 de organizații cu poziție cunoscută din rezultate, de pe toate paginile. Organizațiile fără adresă exactă și punctele de lucru apar în centrul localității, cu mențiunea **Poziție aproximativă**. Dacă harta nu se încarcă, lista funcționează în continuare.

## Adăugarea la oferte și ignorarea

**Adaugă la Oferte** creează o ofertă cu numele, CUI-ul, județul, localitatea, adresa, codul CAEN, telefonul și emailul din Radar. O valoare neacceptată de formular rămâne goală ca să o completezi tu. Dacă numele sau CUI-ul public nu se pot folosi, Radar te anunță și adaugi oferta din **Oferte**.

**Ignoră** scoate organizația din listă pentru toți adminii organizației tale. O poți readuce imediat cu **Anulează** sau din tabul **Ignorate**, cu **Readu în Radar**.

## Contactarea organizațiilor

Radar nu trimite mesaje. Cum contactezi o organizație hotărăști tu, iar regulile depind de canal:

- **Email și SMS**: o ofertă trimisă prin email sau SMS este o comunicare comercială permisă doar cu consimțământul prealabil și expres al destinatarului (Legea 506/2004, art. 12 alin. (1)). Regula se aplică și abonaților persoane juridice, deci și organizațiilor din Radar (Legea 506/2004, art. 12 alin. (4)). Publicarea adresei de email nu înseamnă acord pentru oferte.
- **Scrisoare prin poștă**: nu folosește comunicații electronice, așa că nu intră sub această regulă.
- **Telefon**: legea cere acord prealabil și pentru comunicările comerciale prin „orice altă metodă care folosește serviciile de comunicații electronice destinate publicului” (Legea 506/2004, art. 12 alin. (1)). Unii citesc formularea ca acoperind și apelurile făcute de un om, nu doar pe cele automate, iar nicio autoritate nu a lămurit problema. Când suni, prezintă-te, spune că ai numărul din datele publice ale firmei și oprește-te dacă ți se cere.

Aceasta este regula aplicată în Radar, nu un sfat juridic pentru situația ta.

## Sursele și licențele lor

- **ANOFM**: locurile de muncă publicate de Agenția Națională pentru Ocuparea Forței de Muncă.
- **ONRC**: datele deschise ale Oficiului Național al Registrului Comerțului, sub licența CC BY 4.0: firmele noi, datele firmelor și site-urile lor.
- **Ministerul Finanțelor**: bilanțurile publicate, sub licența CC BY 4.0: numărul mediu de angajați.
- **SEAP**: datele deschise ale achizițiilor publice, sub licența CC BY 4.0: cumpărările de servicii SSM și SU.
- **ANAF**: datele firmelor din registrul contribuabililor, telefoanele fixe și mobile și, pentru locurile de muncă, numărul de angajați din ultimul bilanț.
- **Overture Maps Foundation**: locurile publicate, sub licențele CDLA Permissive 2.0 și Apache 2.0: poziția pe hartă, telefonul, emailul și site-ul.
- **Overture Maps Foundation**: localitățile, preluate din OpenStreetMap, sub licența ODbL 1.0: centrul localității pentru organizațiile fără adresă exactă.
- **Harta**: © contributorii OpenStreetMap, cu hărțile de la OpenFreeMap și OpenMapTiles.
