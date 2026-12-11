import { evacuationPlanPath } from '../evacuation-plan/copy';
import type { Faq } from '../site/copy';

export const safetySignsPath = '/indicatoare-de-securitate/';

export const safetySignsPage = {
  seoTitle: 'Generator indicatoare de securitate (H.G. 971/2006 / ISO 7010) | SSM Ușor',
  seoDescription:
    'Alegi din 60 de pictograme ISO 7010 actualizate după H.G. 359/2015, adaugi panou suplimentar în română sau bilingv (RO+EN) și descarci gratuit PDF vectorial A4, A5 sau A6. Fără cont.',
  appName: 'Generator de indicatoare de securitate SSM Ușor',
  llmsLabel: 'Generator gratuit de indicatoare de securitate (H.G. 971/2006 / ISO 7010)',
};

export const safetySignsHero = {
  eyebrow: 'Instrument gratuit · H.G. 971/2006 & SR EN ISO 7010',
  h1: 'Generator de indicatoare de securitate gata de tipărit',
  lede: 'Alegi pictograma conformă H.G. 971/2006 (actualizat H.G. 359/2015), personalizezi panoul suplimentar în română sau bilingv (RO + EN) și descarci PDF vectorial A4, 2 × A5 ori 4 × A6. Direct în browser, fără cont.',
  facts: [
    '60 de pictograme ISO 7010',
    'Panou suplimentar RO și RO+EN',
    'PDF vectorial A4, A5 și A6',
  ],
};

export const escapeRouteCallout = {
  title: 'De ce lipsesc indicatoarele de evacuare (E001, E002) din acest generator?',
  text: 'Conform H.G. 971/2006, Anexa 2 pct. 2.1, indicatoarele pentru căile de evacuare și ieșirile de urgență trebuie să rămână vizibile și la căderea iluminatului normal — adică să fie fotoluminescente, reflectorizante sau iluminate. O foaie tipărită pe hârtie simplă nu îndeplinește această cerință. Pentru schița afișată pe perete, folosește ',
  linkText: 'generatorul gratuit de plan de evacuare',
  linkHref: evacuationPlanPath,
};

export const safetySignsLegal = {
  id: 'cerinte-legale',
  title: 'Ce prevede legea pentru semnalizarea de securitate',
  intro:
    'Semnalizarea de securitate și sănătate la locul de muncă este reglementată de H.G. 971/2006, actualizată prin H.G. 359/2015 și aliniată pictografic cu SR EN ISO 7010. Generatorul respectă culorile de securitate, formele geometrice și regula panoului suplimentar.',
  cards: [
    {
      badge: 'Forme și culori',
      act: 'H.G. 971/2006, Anexa 2 pct. 3',
      title: 'Cinci categorii standardizate',
      text: 'Roșu circular tăiat pentru interzicere (minimum 35% roșu), triunghi galben cu contur negru pentru avertizare, cerc albastru pentru obligativitate, pătrat verde pentru salvare și prim ajutor și pătrat roșu pentru mijloacele de apărare împotriva incendiilor (minimum 50% culoare de securitate).',
    },
    {
      badge: 'Actualizare 2015',
      act: 'H.G. 359/2015 (aliniere CLP)',
      title: 'Catalog curățat de semnele abrogate',
      text: 'Indicatorul vechi cu „X” galben („Materiale nocive sau iritante”) a fost eliminat în 2015 și nu apare în catalog. W028 folosește formularea actuală („Materiale comburante sau oxidante”), iar W001 (Pericol general) poartă nota legală că nu înlocuiește etichetarea CLP pentru substanțe chimice.',
    },
    {
      badge: 'Panou suplimentar & suport',
      act: 'H.G. 971/2006, art. 5 lit. h) & Anexa 2 pct. 2.1',
      title: 'Text clar și utilizare corectă pe hârtie',
      text: 'Panoul suplimentar combinat cu pictograma transmite informații specifice locului de muncă (tensiune, EIP obligatoriu, telefon de urgență, versiune în engleză pentru lucrători străini). Indicatoarele tipărite și plastifiate sunt potrivite pentru spații interioare uscate; pentru exterior sau căi de evacuare folosește panouri rigide rezistente, respectiv fotoluminescente sau iluminate.',
    },
  ],
};

export const safetySignsFaq = {
  id: 'intrebari',
  title: 'Întrebări frecvente',
  items: [
    {
      q: 'Sunt acceptate la control indicatoarele tipărite și plastifiate?',
      a: 'Pentru spații interioare uscate (tablouri electrice, dulapuri, ateliere, uși tehnice, marcarea EIP sau a stingătoarelor), indicatoarele tipărite clar, color și plastifiate respectă cerințele de formă, culoare și lizibilitate din H.G. 971/2006. În spații umede, exterioare, cu risc mecanic sau pe căile de evacuare trebuie montate panouri rigide rezistente, respectiv fotoluminescente sau iluminate.',
    },
    {
      q: 'De ce nu pot genera din acest instrument semnul „Ieșire de urgență” (E001 / E002)?',
      a: 'H.G. 971/2006, Anexa 2 pct. 2.1 impune ca indicatoarele pentru căile de evacuare să fie vizibile și în lipsa iluminatului normal (material fotoluminescent, reflectorizant sau iluminare de securitate). Un afiș pe hârtie simplă nu poate respecta această condiție, așa că le-am exclus intenționat din generator.',
    },
    {
      q: 'Ce s-a schimbat prin H.G. 359/2015 în catalogul de indicatoare?',
      a: 'H.G. 359/2015 a aliniat H.G. 971/2006 la Regulamentul european CLP: a eliminat indicatorul galben de avertizare cu litera „X” („Materiale nocive sau iritante”), a precizat că indicatorul „Pericol general” (W001) nu se folosește pentru substanțe sau amestecuri chimice periculoase și a actualizat denumirea W028 la „Materiale comburante sau oxidante”.',
    },
    {
      q: 'Când merită să folosesc modul bilingv (RO + EN)?',
      a: 'Când în firmă sau pe șantier lucrează și lucrători străini ori vizitatori care nu citesc fluent româna. Panoul suplimentar adaugă automat traducerea standard ISO 7010 în engleză sub titlul în română, iar ambele linii rămân editabile.',
    },
    {
      q: 'Ce format aleg: A4, 2 × A5 sau 4 × A6?',
      a: 'A4 portret sau peisaj se vede clar de la 5–10 metri (intrări în hale, șantiere, depozite). Formatul 2 × A5 pe o coală A4 este potrivit pentru uși, pereți de birouri și truse sanitare, iar 4 × A6 pentru tablouri electrice, utilaje, prize sau stingătoare, cu linii discrete de tăiere.',
    },
    {
      q: 'Se trimit datele sau textele mele pe server?',
      a: 'Nu. Totul rulează local în browserul tău: previzualizarea, generarea PDF-ului vectorial cu diacritice și descărcarea SVG se fac direct pe dispozitivul tău, fără cont și fără să încărcăm nimic.',
    },
  ] satisfies Faq[],
};

export const safetySignsBottomCta = {
  id: 'continua',
  title: 'Ai și dosarele SSM și SU ale clienților de ținut la zi?',
  text: 'SSM Ușor adună documentația SSM și SU, mijloacele de apărare împotriva incendiilor, instruirile și semnăturile lucrătorilor de pe telefon într-un singur loc.',
  primaryCta: 'Anunță-mă când se deschid conturile',
  primaryHref: '/#cont',
  secondaryCta: 'Deschide generatorul de plan de evacuare',
  secondaryHref: evacuationPlanPath,
};
