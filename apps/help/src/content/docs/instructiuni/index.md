---
title: Instrucțiuni proprii
description: Biblioteca de instrucțiuni proprii IPSSM și IPSU, scrierea și lipirea textului, aplicarea la posturi, anexarea în documente și versiunile.
topics:
  - id: instructiuni.biblioteca
    heading: IPSSM și IPSU
  - id: instructiuni.arhivare
    heading: Arhivarea și schimbarea domeniului
  - id: instructiuni.formular
    heading: Scrierea unei instrucțiuni
  - id: instructiuni.lipeste-text
    heading: Lipește text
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

**Instrucțiuni proprii** este biblioteca ta de texte pentru activitățile și echipamentele clienților. Angajatorul are obligația să elaboreze instrucțiuni proprii pentru activitățile și locurile lui de muncă (Legea 319/2006, art. 13 lit. e)). Scrii o instrucțiune o dată, o aplici la posturile oricărui client, iar aplicația o tipărește ca anexă a instrucțiunilor proprii ale clientului (3.1 în SSM, 2.1 în SU).

## IPSSM și IPSU

Biblioteca are două taburi, cu categoriile lor:

- **IPSSM** (SSM): _Activități_, _Echipamente de muncă_ și _Echipament de protecție_;
- **IPSU** (SU): _Spații și activități_, _Instalații și echipamente_ și _Lucrări periculoase_.

Categoria ordonează anexele și grupează lista din care alegi instrucțiunile unui post. Categoria nu se tipărește.

Coloana **Folosită la** numără doar posturile clienților activi. O instrucțiune aplicată doar la un client arhivat arată „—” și apare la filtrul **Nefolosită**.

Căutarea după titlu, filtrele și ordonarea urmează regulile din [Căutarea, filtrele și ordinea](/cum-functioneaza/cautare/). Trecerea între **Active** și **Arhivate** golește căutarea și filtrele. La **Arhivate** lipsesc coloana **Folosită la** și filtrul **Nefolosită**.

### Arhivarea și schimbarea domeniului

Cu **Arhivează…**, instrucțiunea trece la **Arhivate**. Nu o mai poți aplica la posturi și nu îi mai poți schimba textul, dar documentele care o anexează deja rămân neschimbate. Cu **Reactivează…**, revine la **Active**.

Nu poți arhiva o instrucțiune și nici nu o poți muta în celălalt domeniu cât timp este aplicată la un post. Se numără și posturile clienților arhivați: dacă instrucțiunea arată „—” la **Folosită la**, reactivează clientul arhivat și scoate-o de la postul lui, apoi o poți arhiva.

## Scrierea unei instrucțiuni

Apasă **Scrie o instrucțiune**, completează titlul, domeniul și categoria, apoi alege de la ce pornești:

- **Structura propusă**: secțiuni potrivite categoriei, pe care le poți redenumi, muta sau șterge. Secțiunile rămase goale nu se salvează și nu se tipăresc;
- o instrucțiune existentă, din **Pornești de la**: textul ei se copiază în instrucțiunea nouă, iar originalul din bibliotecă rămâne neschimbat.

Instrucțiunea intră în bibliotecă la prima salvare. Textul are doar articole numerotate de la 1 și titluri de secțiune nenumerotate, fără formatare, tabele sau imagini. Fiecare rând dintr-un articol este un paragraf. Un rând care începe cu „a)”, „1.”, „–” sau „•” se tipărește ca punct al unei enumerări.

După ultimul articol, anexa tipărește singură „Acte normative avute în vedere”: Legea 319/2006 și HG 1425/2006 la IPSSM, Legea 307/2006 și normele generale aprobate prin OMAI 163/2007 la IPSU. Nu le scrie tu.

### Lipește text

Dacă ai instrucțiunea în Word sau PDF, apasă **Lipește text** și lipește conținutul. Aplicația îl împarte în articole după numerotare, de exemplu „Art. 12”, „12.” sau „12)”, transformă rândurile scurte în titluri de secțiune și renumerotează articolele de la 1. Un text fără numerotare devine câte un articol pe paragraf.

Verifică împărțirea în previzualizare înainte să adaugi articolele. Aplicația propune împărțirea și când lipești mai multe paragrafe într-un singur articol.

### Numele unui client în text

O instrucțiune din bibliotecă se aplică la mai mulți clienți. Dacă textul numește unul dintre clienții tăi, aplicația marchează articolul cu un avertisment. Salvarea nu este oprită, deci hotărăști tu dacă scoți numele.

## Aplicarea la posturi

Pe pagina unui post, în secțiunile **Instrucțiuni specifice SSM** și **Instrucțiuni specifice SU**, apasă **Alege instrucțiunile** sau **Copiază de la alt post**.

Fiecare post are nevoie de cel puțin o instrucțiune specifică SSM și una SU. Instruirea la locul de muncă cuprinde prevederile instrucțiunilor proprii elaborate pentru locul de muncă sau postul de lucru (HG 1425/2006, art. 93 alin. (2) lit. b)). Instructajul specific locului de muncă în domeniul situațiilor de urgență îi asigură fiecărui salariat cunoștințe despre cauzele potențiale de incendiu ale locului de muncă și măsurile de prevenire (OMAI 712/2005, art. 17 lit. b)).

Un post fără instrucțiuni SSM blochează generarea instrucțiunilor proprii ale clientului (3.1). Un post fără instrucțiuni SU blochează generarea documentelor SU.

## Unde se tipărește

Fiecare instrucțiune aplicată la un post al clientului devine o anexă a instrucțiunilor proprii ale clientului: IPSSM în 3.1 din Documentație SSM, IPSU în 2.1 din Documentație SU.

Anexa începe cu o pagină de titlu cu „ANEXA N”, continuă cu articolele numerotate „Art. N.” și actele normative la sfârșit și își numără paginile separat de restul documentului, de exemplu „Anexa 2 · Pag. 1 din 3”. **Descarcă Word** include anexele cu „Pag. X”, fără total. PDF-ul emis arată și totalul de pagini.

Tematica de instruire (4.1 în SSM, 3.1 în SU) citează fiecare anexă cu intervalul exact al articolelor ei, „Art. 1–N”.

## Versiunile și documentele rămase în urmă

Orice salvare care schimbă textul creează o versiune nouă, chiar dacă schimbă o singură diacritică, o literă mare sau un semn. Versiunile vechi rămân păstrate pentru documentele emise. O salvare care schimbă doar spațiile dintre cuvinte nu creează o versiune nouă.

Documentele emise cu o versiune mai veche apar cu **Instrucțiuni actualizate** în Documentație SSM sau SU și pe pagina [Legislație](/legislatie/#documentele-de-actualizat). Regenerează-le ca să preia versiunea nouă.

## Instrucțiunile din documentația importată

La importul unui client din documentația lui, aplicația citește separat instrucțiunile proprii din pachet și le propune pentru bibliotecă, împreună cu posturile la care se aplică. Le verifici în pagina importului, la **Instrucțiuni proprii**, după crearea clientului (vezi [Importul din documente](/clienti/import/#instrucțiunile-proprii-din-documentație)).
