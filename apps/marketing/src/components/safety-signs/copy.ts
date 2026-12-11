import { evacuationPlanPath } from '../evacuation-plan/copy';
import type { Faq } from '../site/copy';

export const safetySignsPath = '/indicatoare-de-securitate/';

export const safetySignsPage = {
  seoTitle: 'Generator indicatoare de securitate (H.G. 971/2006 / ISO 7010) | SSM Ușor',
  seoDescription:
    'Pregătești rapid indicatoare de securitate actualizate după H.G. 971/2006 și H.G. 359/2015, cu text personalizat în română sau bilingv (RO+EN), gata de tipărit pe A4, A5 sau A6. Gratuit, fără cont.',
  appName: 'Generator de indicatoare de securitate SSM Ușor',
  llmsLabel: 'Generator gratuit de indicatoare de securitate (H.G. 971/2006 / ISO 7010)',
};

export const safetySignsHero = {
  eyebrow: 'Instrument gratuit · H.G. 971/2006 & SR EN ISO 7010',
  h1: 'Generator de indicatoare de securitate gata de tipărit',
  lede: 'Alegi pictograma conformă H.G. 971/2006 (actualizat H.G. 359/2015), personalizezi panoul suplimentar în română sau bilingv (RO + EN) și descarci PDF vectorial A4, 2 × A5 ori 4 × A6. Direct în browser, fără cont.',
  facts: [
    'Catalog actualizat după H.G. 359/2015',
    'Text personalizat în română și engleză',
    'Gata de tipărit pe A4, A5 sau A6',
  ],
};

export const escapeRouteCallout = {
  title: 'De ce lipsesc indicatoarele de evacuare (E001, E002) din acest generator?',
  text: 'În spațiile unde iluminatul normal poate lipsi sau poate ceda, H.G. 971/2006 (Anexa 2 pct. 2.1) și normele de securitate la incendiu cer ca indicatoarele pentru căile de evacuare să fie fotoluminescente, reflectorizante sau iluminate — lucru pe care o foaie tipărită pe hârtie obișnuită nu îl asigură. Pentru schița afișată pe perete, folosește ',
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
      q: 'Când pot folosi indicatoare tipărite și plastifiate?',
      a: 'Indicatoarele tipărite color și plastifiate sunt o soluție practică pentru semnalizare temporară sau marcaje interioare în spații uscate (tablouri electrice, dulapuri, ateliere, uși tehnice, marcarea EIP ori a stingătoarelor), păstrând formele și culorile din H.G. 971/2006. Pentru montaj permanent în zone cu umezeală, trafic, risc mecanic, exterior sau pe căi de evacuare, alege panouri rigide rezistente, respectiv fotoluminescente sau iluminate.',
    },
    {
      q: 'De ce nu pot genera din acest instrument semnul „Ieșire de urgență” (E001 / E002)?',
      a: 'În spațiile unde iluminatul normal poate lipsi sau poate ceda, H.G. 971/2006 (Anexa 2 pct. 2.1) și normele de securitate la incendiu cer ca indicatoarele pentru căile de evacuare să fie fotoluminescente, reflectorizante sau iluminate. Deoarece hârtia obișnuită nu asigură vizibilitate pe întuneric, le-am exclus intenționat din generator.',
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
