import type { Faq } from '../site/copy';

export const riskCalculatorPath = '/calculator-risc-incdpm/';

export const riskCalculatorPage = {
  seoTitle: 'Calculator nivel de risc global (Metoda INCDPM) + grafice | SSM Ușor',
  seoDescription:
    'Calculează gratuit nivelul de risc global după metoda I.N.C.D.P.M. București, verifică grila 7×6, descarcă graficele PNG și SVG pentru raport și copiază tabelul în Word sau Excel. Direct în browser, fără cont.',
  appName: 'Calculator nivel de risc global (Metoda INCDPM) SSM Ușor',
  llmsLabel: 'Calculator nivel de risc global (Metoda INCDPM)',
};

export const calculatorHero = {
  eyebrow: 'Instrument gratuit · Metoda I.N.C.D.P.M. București',
  h1: 'Calculator nivel de risc global',
  lede: 'Introduci factorii de risc cu gravitatea și probabilitatea lor. Primești imediat nivelul global, lista factorilor peste nivelul 3 și cele două grafice pentru raport. Direct în browser, fără cont.',
  facts: [
    'Grila 7×6 și formula I.N.C.D.P.M.',
    'Export grafice PNG și SVG',
    'Copiere directă în Word sau Excel',
  ],
};

export const calculatorUi = {
  jobPositionLabel: 'Denumire post de lucru (opțional)',
  jobPositionPlaceholder: 'ex. Electrician întreținere',
  jobPositionHint: 'Apare în titlul graficelor, în PDF, în tabelul copiat și la tipărire.',
  loadExample: 'Încarcă exemplu',
  loadExampleDoneNote: 'Exemplul de pornire a fost încărcat.',
  reset: 'Resetează',
  undoReset: 'Anulează',
  resetDoneNote: 'Lista de factori a fost golită.',
  savedLocally: 'Salvat local',
  demoBanner: 'Exemplu de pornire. Editează direct rândurile sau golește exemplul.',
  clearDemo: 'Golește exemplul',
  addFactor: 'Adaugă factor de risc',
  copyTable: 'Copiază pentru Word / Excel',
  copiedTable: 'Copiat',
  copyFailed: 'Nu am putut copia automat',
  copyInfoAriaLabel: 'Cum funcționează copierea pentru Word și Excel',
  copyInfoTitle: 'Cum folosești tabelul copiat',
  copyInfoText:
    'Apasă „Copiază pentru Word / Excel”, apoi în Word, Google Docs sau Excel apasă Ctrl+V (Cmd+V pe Mac). Tabelul apare formatat, cu toate coloanele și nivelul global.',
  downloadPdf: 'Descarcă PDF',
  downloadingPdf: 'Se generează PDF...',
  downloadPdfFailed: 'Exportul PDF a eșuat',
  printReport: 'Tipărește',
  summaryGlobalLabel: 'Nivel de risc global (Nr)',
  summaryAcceptablePill: 'Acceptabil ≤ 3,50',
  summaryOverLimitPill: 'Peste pragul de 3,50',
  summaryEmptyPill: 'Fără factori',
  summaryTotalLabel: 'Factori de risc',
  summaryUnacceptableLabel: 'Factori peste nivelul 3',
  summaryThresholdFootnote: 'În practică, pragul de acceptabilitate este 3,50.',
  unacceptableTitle: 'Factori cu nivel parțial peste 3',
  unacceptableEmpty: 'Niciun factor nu depășește nivelul parțial 3.',
  tableHeaders: {
    code: 'Cod',
    component: 'Componentă',
    description: 'Factor de risc (opțional)',
    gravity: 'Gravitate',
    probability: 'Probabilitate',
    level: 'Nivel parțial',
    actions: 'Acțiuni',
  },
  descriptionPlaceholder: 'Descriere scurtă a factorului de risc',
  dragRowHandle: 'Mută rândul',
  dragRowAriaHint: 'trage sau folosește săgețile sus și jos',
  moveRowUp: 'Mută mai sus',
  moveRowDown: 'Mută mai jos',
  reorderAnnouncementPrefix: 'Factor mutat la poziția',
  duplicateRow: 'Duplică',
  deleteRow: 'Șterge',
  emptyTableTitle: 'Nu ai încă niciun factor de risc în tabel.',
  emptyTableText:
    'Adaugă primul factor de risc sau încarcă exemplul ca să vezi calculul și graficele.',
  gridSummaryTitle: 'Grila 7×6 (Gravitate × Probabilitate)',
  gridIntro:
    'Apasă pe orice celulă ca să vezi descrierea gravității și probabilității și să adaugi combinația în tabel.',
  gridApplyHint: 'Numărul din colț arată câți factori din tabel au acea combinație.',
  chartsTitle: 'Grafice pentru raport',
  chartsIntro: 'Descarcă PNG pe fundal alb pentru Word sau SVG pentru editare.',
  factorChartCardTitle: 'Grafic 1: Niveluri parțiale',
  componentChartCardTitle: 'Grafic 2: Pondere pe componente',
  factorChartTitle: 'Nivelurile parțiale de risc pe factori de risc',
  componentChartTitle: 'Ponderea factorilor de risc pe elemente ale sistemului de muncă',
  downloadSvg: 'Descarcă SVG',
  downloadPng: 'Descarcă PNG',
  downloadPngFailed: 'Exportul PNG a eșuat',
  disclaimer:
    'Metoda I.N.C.D.P.M. București este cea mai folosită în România pentru evaluarea riscurilor, dar legea nu impune o anumită metodă. SSM Ușor nu este afiliat cu I.N.C.D.P.M. „Alexandru Darabont”.',
  printMetaPrefix: 'Evaluare nivel de risc global · Metoda I.N.C.D.P.M. București',
};

export const calculatorComparison = {
  id: 'comparatie',
  title: 'Când ajunge calculatorul și când te ajută aplicația',
  intro:
    'Pentru un post evaluat izolat, calculatorul de mai sus îți dă nivelul de risc global și graficele în câteva minute. Când gestionezi zeci de clienți și actualizezi dosare periodic, SSM Ușor le ține pe toate legate între ele.',
  free: {
    badge: 'Disponibil acum · fără cont',
    title: 'Calculator gratuit',
    subtitle: 'Pentru un post de lucru, direct în browser.',
    items: [
      'Calcul imediat pentru nivelul parțial (grila 7×6) și nivelul de risc global (Nr)',
      'Cele două grafice ale raportului, gata de descărcat în PNG și SVG',
      'Export în PDF A4 cu tabel și grafice, copiere în Word sau Excel și tipărire curată',
      'Salvare automată în browser, fără să trimitem date pe server',
    ],
    cta: 'Începe calculul de mai sus',
    ctaHref: '#calculator',
  },
  app: {
    badge: 'Pentru servicii externe',
    title: 'În SSM Ușor',
    subtitle: 'Pentru tot portofoliul tău de clienți și posturi.',
    items: [
      'Bibliotecă proprie de evaluări: evaluezi un post o dată și îl adaptezi la orice client',
      'Fișa de evaluare și planul de prevenire și protecție, generate din aceleași date',
      'Zonele cu risc ridicat și specific propuse automat din factorii peste nivelul 3',
      'Import AI din evaluările pe care le ai deja în Word sau PDF',
      'Dosarul complet SSM și SU pe fiecare client, cu export în Word sau PDF',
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
      a: 'Nivelul de risc global este media ponderată a nivelurilor parțiale de risc ale factorilor identificați, unde fiecare nivel parțial este ponderat cu propria lui valoare. Formula este Nr = Σ(R²) / ΣR, adică suma pătratelor nivelurilor parțiale împărțită la suma lor, rotunjită la două zecimale.',
    },
    {
      q: 'Cum funcționează grila 7×6 din metoda I.N.C.D.P.M.?',
      a: 'Fiecare factor de risc primește o clasă de gravitate, de la 1 (consecințe minore reversibile) la 7 (deces), și o clasă de probabilitate, de la 1 (extrem de rare, peste 10 ani) la 6 (foarte frecvente, mai des de o dată pe lună). Intersecția lor în grila 7×6 dă nivelul parțial de risc, de la 1 la 7. Nivelurile de la 4 la 7 sunt considerate inacceptabile și cer măsuri prioritare.',
    },
    {
      q: 'De unde vine pragul de 3,50 pentru nivelul de risc global?',
      a: 'Pragul de 3,50 este limita de acceptabilitate folosită în practică pentru metoda I.N.C.D.P.M. București, la jumătatea scării de 7 niveluri. Un rezultat de până la 3,50 indică un risc global acceptabil, iar unul peste 3,50 indică un risc global ridicat. Indiferent de valoarea globală, orice factor individual cu nivel parțial de la 4 la 7 are nevoie de măsuri de prevenire.',
    },
    {
      q: 'Este obligatorie metoda I.N.C.D.P.M. prin lege?',
      a: 'Legea 319/2006 (art. 12 alin. (1) lit. a)) și H.G. 1425/2006 (art. 15 alin. (1) pct. 1) prevăd obligația evaluării riscurilor pentru securitatea și sănătatea lucrătorilor, fără să impună o singură metodă. Metoda I.N.C.D.P.M. București este însă cea mai folosită în România de evaluatori și de serviciile externe SSM.',
    },
    {
      q: 'Rămân datele mele confidențiale?',
      a: 'Da. Calculatorul rulează integral în browserul tău, iar factorii introduși, calculele și graficele nu ajung pe niciun server. Lista curentă se salvează doar local în browser, ca să nu pierzi munca dacă reîncarci pagina, și o poți șterge oricând din butonul Resetează.',
    },
    {
      q: 'Pot pune graficele și tabelul direct în raportul Word?',
      a: 'Da. Fiecare grafic se descarcă în format PNG pe fundal alb (gata de inserat în Word sau Google Docs) sau în format SVG. Poți descărca și raportul complet cu butonul „Descarcă PDF”, iar butonul „Copiază pentru Word / Excel” copiază tabelul formatat, cu toate coloanele și nivelul de risc global, ca să îl lipești direct cu Ctrl+V sau Cmd+V.',
    },
  ] satisfies Faq[],
};

export const calculatorBottomCta = {
  id: 'aplicatie',
  title: 'Lucrezi evaluări de risc pentru mai mulți clienți?',
  text: 'În SSM Ușor îți păstrezi propria bibliotecă de evaluări și generezi pentru fiecare post fișa de evaluare a riscurilor și planul de prevenire și protecție.',
  primaryCta: 'Anunță-mă când se deschid conturile',
  primaryHref: '/#cont',
  secondaryCta: 'Vezi și planul de evacuare gratuit',
  secondaryHref: '/plan-de-evacuare/',
};
