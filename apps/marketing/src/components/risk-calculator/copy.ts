import type { Faq } from '../site/copy';

export const riskCalculatorPath = '/calculator-risc-incdpm/';

export const riskCalculatorPage = {
  seoTitle: 'Calculator nivel de risc global (Metoda INCDPM) + grafice | SSM Ușor',
  seoDescription:
    'Calculează gratuit nivelul de risc global după metoda I.N.C.D.P.M. București, verifică grila 7×6, descarcă graficele SVG și PNG pentru raport și copiază tabelul în Word sau Excel. Direct în browser, fără cont.',
  appName: 'Calculator nivel de risc global (Metoda INCDPM) SSM Ușor',
  llmsLabel: 'Calculator nivel de risc global (Metoda INCDPM)',
};

export const calculatorHero = {
  eyebrow: 'Instrument gratuit · Metoda I.N.C.D.P.M. București',
  h1: 'Calculator nivel de risc global și grafice pentru raport',
  lede: 'Introduci clasele de gravitate și probabilitate pentru fiecare factor de risc, iar calculatorul aplică grila 7×6, calculează nivelul de risc global (Nr) și îți pregătește cele două grafice pentru fișa de evaluare a riscurilor. Direct în browser, fără cont.',
  facts: ['Gratuit, fără cont', 'Grafice SVG și PNG pentru Word', 'Datele rămân în browserul tău'],
};

export const calculatorUi = {
  jobPositionLabel: 'Denumire post de lucru (opțional)',
  jobPositionPlaceholder: 'ex. Electrician întreținere',
  jobPositionHint: 'Apare în titlurile graficelor, în tabelul copiat și la tipărire.',
  loadExample: 'Încarcă exemplu',
  reset: 'Resetează',
  undoReset: 'Anulează resetarea',
  resetDoneNote: 'Lista de factori a fost golită.',
  savedLocally: 'Salvat local',
  demoBanner: 'Exemplu demonstrativ — editează direct sau șterge rândurile.',
  clearDemo: 'Golește exemplul',
  addFactor: 'Adaugă factor de risc',
  copyTable: 'Copiază tabelul (Word / Excel)',
  copiedTable: 'Copiat',
  copyFailed: 'Nu am putut copia automat',
  printReport: 'Tipărește / PDF',
  summaryGlobalLabel: 'Nivel de risc global (Nr)',
  summaryAcceptablePill: 'Acceptabil ≤ 3,50',
  summaryOverLimitPill: 'Peste pragul de 3,50',
  summaryEmptyPill: 'Fără factori',
  summaryTotalLabel: 'Factori de risc',
  summaryUnacceptableLabel: 'Factori inacceptabili (nivel > 3)',
  summaryThresholdFootnote:
    'Pragul de 3,50 este un prag de acceptabilitate folosit în practică în metoda I.N.C.D.P.M. București.',
  unacceptableTitle: 'Factori de risc cu nivel parțial inacceptabil (peste 3)',
  unacceptableEmpty: 'Niciun factor nu depășește nivelul parțial 3.',
  tableHeaders: {
    code: 'Cod',
    component: 'Componentă sistem de muncă',
    description: 'Factor de risc (opțional)',
    gravity: 'Gravitate (1–7)',
    probability: 'Probabilitate (1–6)',
    level: 'Nivel parțial',
    actions: 'Acțiuni',
  },
  descriptionPlaceholder: 'Descriere scurtă a factorului de risc',
  duplicateRow: 'Duplică',
  deleteRow: 'Șterge',
  emptyTableTitle: 'Nu ai încă niciun factor de risc în tabel.',
  emptyTableText:
    'Adaugă primul factor de risc sau încarcă exemplul demonstrativ pentru a vedea graficele.',
  gridSummaryTitle: 'Grila 7×6 de evaluare a riscurilor (Gravitate × Probabilitate)',
  gridIntro:
    'Apasă pe orice celulă din grilă pentru a verifica combinația dintre clasa de gravitate (consecința maximă previzibilă) și clasa de probabilitate (frecvența producerii).',
  gridApplyHint: 'Celulele marcate cu punct apar în factorii tăi curenți.',
  chartsTitle: 'Grafice pregătite pentru raport',
  chartsIntro:
    'Descarcă imaginile la rezoluție înaltă (PNG cu fundal alb) pentru inserare directă în Word sau în format vectorial (SVG).',
  factorChartTitle: 'Nivelurile parțiale de risc pe factori de risc',
  componentChartTitle: 'Ponderea factorilor de risc pe elemente ale sistemului de muncă',
  downloadSvg: 'Descarcă SVG',
  downloadPng: 'Descarcă PNG',
  downloadPngFailed: 'Exportul PNG a eșuat',
  disclaimer:
    'Metoda I.N.C.D.P.M. București este metoda cea mai folosită în România pentru evaluarea riscurilor de accidentare și îmbolnăvire profesională, nu singura metodă posibilă. Pragul de 3,50 este un prag de acceptabilitate folosit în practică. SSM Ușor nu este afiliat cu I.N.C.D.P.M. „Alexandru Darabont”.',
  printMetaPrefix: 'Evaluare nivel de risc global · Metoda I.N.C.D.P.M. București',
};

export const calculatorComparison = {
  id: 'comparatie',
  title: 'Calculator gratuit vs. Evaluarea riscurilor în SSM Ușor',
  intro:
    'Calculatorul rămâne gratuit când ai nevoie să verifici rapid nivelul de risc global și să scoți graficele pentru un post de lucru. Când gestionezi evaluările pentru zeci de clienți, aplicația SSM Ușor le ține pe toate legate între ele.',
  free: {
    badge: 'Disponibil acum · fără cont',
    title: 'Calculator gratuit',
    subtitle: 'Pentru un post de lucru, direct în browser.',
    items: [
      'Calcul instant pentru nivelul parțial (grila 7×6) și nivelul de risc global (Nr)',
      'Cele două grafice ale raportului, gata de descărcat în PNG și SVG',
      'Copiere directă a tabelului în Word sau Excel și tipărire curată pe A4',
      'Salvare automată locală în browser — datele nu părăsesc dispozitivul tău',
    ],
    cta: 'Începe calculul de mai sus',
    ctaHref: '#calculator',
  },
  app: {
    badge: 'Pentru servicii externe',
    title: 'În SSM Ușor',
    subtitle: 'Pentru tot portofoliul tău de clienți și posturi de lucru.',
    items: [
      'Bibliotecă proprie de evaluări de risc: evaluezi un post o dată și îl adaptezi la orice client',
      'Fișa de evaluare a riscurilor și planul de prevenire și protecție generate din aceleași date',
      'Zonele cu risc ridicat și specific propuse automat din factorii inacceptabili',
      'Import AI din evaluările pe care le ai deja în Word sau PDF',
      'Dosarul complet SSM și SU, păstrat pe clienți, cu descărcare în Word sau PDF',
    ],
    primaryCta: 'Anunță-mă când se deschid conturile',
    secondaryCta: 'Vezi evaluarea riscurilor în aplicație',
    secondaryHref: '/functionalitati/evaluare-riscuri/',
  },
};

export const calculatorFaq = {
  id: 'intrebari',
  title: 'Întrebări frecvente',
  items: [
    {
      q: 'Cum se calculează nivelul de risc global (Nr)?',
      a: 'Nivelul de risc global se calculează ca medie ponderată a nivelurilor parțiale de risc stabilite pentru factorii identificați, unde fiecare nivel parțial este ponderat cu propria lui valoare: Nr = Σ(R²) / ΣR, adică suma pătratelor nivelurilor parțiale împărțită la suma lor, rotunjită la două zecimale.',
    },
    {
      q: 'Cum funcționează grila 7×6 din metoda I.N.C.D.P.M.?',
      a: 'Fiecare factor de risc primește o clasă de gravitate de la 1 (consecințe minore reversibile) la 7 (deces) și o clasă de probabilitate de la 1 (extrem de rare, peste 10 ani) la 6 (foarte frecvente, mai des de o dată pe lună). Intersecția lor în grila 7×6 dă nivelul parțial de risc, de la 1 la 7; valorile peste 3 (4–7) sunt considerate niveluri inacceptabile și cer măsuri prioritare.',
    },
    {
      q: 'De unde vine pragul de 3,50 pentru nivelul de risc global?',
      a: 'Pragul de 3,50 este un prag de acceptabilitate folosit în practică în metoda I.N.C.D.P.M. București, la jumătatea scării de 7 niveluri. Un nivel global de până la 3,50 indică un risc global acceptabil, iar peste 3,50 indică un nivel global ridicat; indiferent de media globală, factorii individuali cu nivel parțial 4–7 necesită măsuri de prevenire.',
    },
    {
      q: 'Este obligatorie metoda I.N.C.D.P.M. prin lege?',
      a: 'Legea 319/2006 (art. 12 alin. (1) lit. a)) și H.G. 1425/2006 (art. 15 alin. (1) pct. 1) stabilesc obligația evaluării riscurilor pentru securitatea și sănătatea lucrătorilor, fără să impună o singură metodă prin lege. Metoda I.N.C.D.P.M. București este metoda cea mai folosită în România de către evaluatorii de riscuri și serviciile externe SSM.',
    },
    {
      q: 'Rămân datele mele confidențiale?',
      a: 'Da. Calculatorul rulează integral în browserul tău: factorii introduși, calculele și graficele nu sunt trimise către niciun server. Lista curentă se salvează doar local în memoria browserului tău, ca să nu pierzi munca dacă reîncarci pagina, și o poți șterge oricând din butonul Resetează.',
    },
    {
      q: 'Pot pune graficele și tabelul direct în raportul Word?',
      a: 'Da. Fiecare grafic poate fi descărcat ca PNG la rezoluție dublă pe fundal alb (gata de inserat în Word sau Google Docs) sau ca SVG vectorial. Butonul „Copiază tabelul (Word / Excel)” copiază tabelul formatat, cu toate coloanele și nivelul de risc global, ca să îl lipești direct cu Ctrl+V / Cmd+V.',
    },
  ] satisfies Faq[],
};

export const calculatorBottomCta = {
  id: 'aplicatie',
  title: 'Lucrezi evaluări de risc pentru mai mulți clienți?',
  text: 'În SSM Ușor îți păstrezi propria bibliotecă de evaluări de risc, iar din fișa fiecărui post generezi automat evaluarea riscurilor și planul de prevenire și protecție.',
  primaryCta: 'Anunță-mă când se deschid conturile',
  primaryHref: '/#cont',
  secondaryCta: 'Vezi și planul de evacuare gratuit',
  secondaryHref: '/plan-de-evacuare/',
};
