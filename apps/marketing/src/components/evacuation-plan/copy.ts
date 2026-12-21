import type { Faq } from '../site/copy';

export const evacuationPlanPath = '/plan-de-evacuare/';

export type PosterLayoutId = 'ro_frame' | 'iso_23601' | 'sketch_only';

export interface PosterLayoutCard {
  id: PosterLayoutId;
  badge: string;
  title: string;
  formats: string;
  text: string;
  alt: string;
}

export interface LegalTrack {
  badge: string;
  act: string;
  title: string;
  lead: string;
  points: string[];
  note: string;
}

export const evacuationPlanPage = {
  seoTitle: 'Generator plan de evacuare gratuit (A3 / A4) | SSM Ușor',
  seoDescription:
    'Desenează planul de evacuare, marchează ieșirile și descarcă gratuit afișul în format PDF pentru tipărire pe A3 sau A4. Fără cont.',
  appName: 'Generator de plan de evacuare SSM Ușor',
  llmsLabel: 'Generator de plan de evacuare gratuit',
  features: [
    'Cadru românesc (OMAI 163/2007) și SR ISO 23601',
    'Export PDF A3 și A4, română sau bilingv',
    'Verificări automate înainte de tipărire',
  ],
};

export const evacuationHero = {
  eyebrow: 'Instrument gratuit · OMAI 163/2007 & SR ISO 23601',
  h1: 'Generator de plan de evacuare în format A3 sau A4',
  lede: 'Desenezi încăperile, marchezi ieșirile și trasezi căile de evacuare. Descarci gratuit afișul în română sau bilingv, direct din browser.',
  primaryCta: 'Deschide editorul gratuit',
  secondaryCta: 'Vezi cele 3 modele de afiș',
  facts: ['Fără cont', 'Verificări înainte de tipărire', 'Salvare în browser'],
  previewAriaLabel:
    'Exemplu de afiș Plan de evacuare în caz de urgență în format românesc cu trei coloane',
  previewCaption:
    'Modelul implicit: Cadru românesc cu 3 coloane (Incendiu + Cutremur), format A3 peisaj.',
};

export const posterLayouts = {
  id: 'modele',
  title: 'Trei modele de afiș, din aceeași schiță',
  intro:
    'Desenezi o singură dată încăperile, ușile, traseele verzi și mijloacele de apărare. Schimbi oricând modelul de afiș, formatul A3 peisaj sau A4 portret și orientarea după peretele pe care îl montezi.',
  items: [
    {
      id: 'ro_frame',
      badge: 'Implicit · RO sau RO+EN',
      title: 'Cadru românesc (3 coloane — Incendiu + Cutremur)',
      formats: 'A3 peisaj · A4 portret',
      text: 'Afișul clasic de perete: coloana roșie pentru prevenirea și acțiunea în caz de incendiu, centrul cu 112, schița de nivel și legenda completată automat, iar în dreapta regulile de evacuare și cutremur. Disponibil în română sau bilingv (RO+EN).',
      alt: 'Model de afiș Plan de evacuare în format cadru românesc cu trei coloane pentru incendiu, schiță și cutremur',
    },
    {
      id: 'iso_23601',
      badge: 'Cu antet verde',
      title: 'SR ISO 23601',
      formats: 'A3 peisaj · A4 portret',
      text: 'Schița ocupă cea mai mare parte a afișului. Lângă ea găsești legenda, instrucțiunile în caz de incendiu și avertismentul pentru lift, dacă e cazul.',
      alt: 'Model de afiș Plan de evacuare în format SR ISO 23601, cu antet verde, schiță extinsă și legendă',
    },
    {
      id: 'sketch_only',
      badge: 'Pentru panou existent',
      title: 'Doar schița (pentru panou PVC cu buzunar)',
      formats: 'A3 peisaj · A4 portret',
      text: 'Schița curată cu antetul nivelului și punctul de adunare, gândită pentru spațiile care au deja panouri PVC pretipărite cu buzunar transparent A4.',
      alt: 'Model de plan de evacuare cu schița nivelului, antetul și punctul de adunare, pentru panou PVC cu buzunar',
    },
  ] satisfies PosterLayoutCard[],
  rotationNote: {
    title: 'Orientare corectă pentru fiecare punct „Vă aflați aici”',
    text: 'Conform SR ISO 23601, ceea ce se află fizic în stânga privitorului trebuie să apară în stânga afișului. Când alegi direcția privitorului (0°, 90°, 180° sau 270°), schița se rotește automat, iar etichetele încăperilor și pictogramele rămân drepte.',
  },
};

export const legalSection = {
  id: 'cerinte-legale',
  title: 'Ce cere legea pentru planul de evacuare',
  intro:
    'Două acte normative distincte cer planul de evacuare, fără legătură cu pragul de 10 lucrători. În practică, același afiș grafic montat vizibil acoperă partea desenată cerută atât de OMAI 163/2007, cât și de H.G. 1425/2006 (alături de partea scrisă și de instruirea lucrătorilor).',
  tracks: [
    {
      badge: 'Controlat de ISU',
      act: 'OMAI 163/2007, art. 29',
      title: 'Normele generale de apărare împotriva incendiilor',
      lead: 'Obligatoriu indiferent de numărul de lucrători, în funcție de persoanele care pot fi prezente simultan (lucrători, clienți și vizitatori la un loc):',
      points: [
        'Pe nivel, dacă se pot afla simultan mai mult de 30 de persoane.',
        'Pe încăperi, dacă se pot afla simultan cel puțin 50 de persoane.',
        'Pentru fiecare cameră de cazare (hoteluri, pensiuni, cămine), indiferent de capacitate.',
      ],
      note: 'Schița trebuie să arate traseele de evacuare cu verde, ieșirile și scările, mijloacele de apărare împotriva incendiilor, zonele de refugiu și interdicția folosirii liftului. Planul se afișează pe fiecare nivel, pe căile de acces și în locurile vizibile, iar în încăperi, pe partea interioară a ușilor (art. 29 alin. (2)–(4)).',
    },
    {
      badge: 'Controlat de ITM',
      act: 'H.G. 1425/2006, art. 103 alin. (2)',
      title: 'Normele metodologice de aplicare a Legii 319/2006',
      lead: 'Obligație generală în securitatea și sănătatea în muncă, fără prag de persoane:',
      points: [
        'Angajatorul întocmește planul de evacuare a lucrătorilor în caz de pericol grav și iminent (art. 102 lit. b) și art. 103 alin. (2)).',
        'Planul se afișează la loc vizibil, iar lucrătorii sunt instruiți și verificați asupra modului de aplicare (art. 103 alin. (2) lit. b)–c)).',
        'Măsurile se stabilesc în funcție de natura activităților, numărul de lucrători, organizarea teritorială și prezența altor persoane (art. 104).',
      ],
      note: 'Chiar și pentru un spațiu fix cu mai puțin de 30 de persoane simultan, afișarea planului de evacuare acoperă obligația de întocmire și afișare (lit. a)–b)), alături de instruirea lucrătorilor verificată de ITM (lit. c)).',
    },
    {
      badge: 'Standard grafic',
      act: 'SR ISO 23601 & H.G. 971/2006 / SR EN ISO 7010',
      title: 'Format, orientare și pictograme standardizate',
      lead: 'Convențiile după care planul rămâne clar și ușor de citit într-o situație de urgență:',
      points: [
        'Format minim A3 (420 × 297 mm) pentru holuri, coridoare și niveluri; format A4 (210 × 297 mm) pentru încăperi individuale și uși de camere.',
        'Marcajul „Vă aflați aici” orientat față de peretele pe care este montat afișul.',
        'Verifică dacă pictogramele de siguranță de pe plan corespund indicatoarelor din clădire.',
      ],
      note: 'Legenda se generează automat doar pentru simbolurile plasate efectiv pe schiță, fără elemente în plus.',
    },
  ] satisfies LegalTrack[],
  takeaway: {
    title: 'Ce verifici înainte să afișezi planul',
    text: 'Parcurge traseele din schiță și verifică poziția ieșirilor, a stingătoarelor și a punctului de adunare. Verifică și exemplarul tipărit la dimensiunea finală. Editorul nu certifică respectarea cerințelor legale sau a standardelor.',
  },
};

export const comparisonSection = {
  id: 'comparatie',
  title: 'Instrument gratuit vs. În SSM Ușor',
  intro:
    'În editorul gratuit, schița rămâne în browser. În SSM Ușor, găsești planurile tuturor clienților într-o singură listă.',
  free: {
    badge: 'Disponibil acum · fără cont',
    title: 'Instrument gratuit',
    subtitle: 'Desenezi în browser și descarci afișul ales.',
    items: [
      'Încăperi, uși, trasee verzi și pictograme de siguranță',
      'Imagine de fundal (releveu sau schiță foto) încărcată local pentru trasare precisă',
      'Toate cele 3 modele de afiș: Cadru românesc (RO / RO+EN), SR ISO 23601 și Doar schița',
      'Export PDF vectorial A3 sau A4 pentru 1 punct de afișare, cu notă discretă „Realizat cu ssmusor.ro”',
      'Schița se salvează automat în browserul tău',
    ],
    cta: 'Deschide editorul gratuit',
  },
  app: {
    badge: 'Pentru servicii externe',
    title: 'În SSM Ușor',
    subtitle: 'Alegi clientul și punctul de lucru, iar editorul preia adresa și locul de adunare.',
    items: [
      'Salvare organizată pe client, punct de lucru și nivel',
      'Export PDF curat, fără marcaj în subsol',
      'Sincronizare cu lista de Mijloace de apărare (stingătoare, hidranți, instalații)',
      'Un singur PDF cu toate afișele, fiecare orientat după direcția aleasă',
      'Integrare în Documentație SU și în arhiva PDF a clientului',
    ],
    primaryCta: 'Anunță-mă când se deschid conturile',
    secondaryCta: 'Vezi prețurile',
  },
};

export const evacuationFaq = {
  id: 'intrebari',
  title: 'Întrebări frecvente',
  items: [
    {
      q: 'Când este obligatoriu planul de evacuare dacă firma are sub 30 de lucrători?',
      a: 'OMAI 163/2007 art. 29 alin. (1) numără persoanele care pot fi prezente simultan — lucrători, clienți și vizitatori la un loc (peste 30 pe nivel, cel puțin 50 într-o încăpere sau orice cameră de cazare, indiferent de capacitate). Separat, H.G. 1425/2006 art. 103 alin. (2) cere angajatorilor să întocmească și să afișeze planul de evacuare a lucrătorilor în caz de pericol grav și iminent și să îi instruiască, fără prag de persoane, adaptat naturii activităților, numărului de lucrători, organizării teritoriale și prezenței altor persoane (art. 104).',
    },
    {
      q: 'Ce format trebuie tipărit: A3 sau A4?',
      a: 'Standardul SR ISO 23601 prevede formatul A3 (420 × 297 mm) ca dimensiune minimă pentru holuri, coridoare și niveluri, și formatul A4 (210 × 297 mm) pentru încăperi individuale și uși de camere. În editor, A3 pornește implicit peisaj (pentru planuri de nivel), iar A4 portret (pentru uși și panouri PVC cu buzunar A4).',
    },
    {
      q: 'Ce înseamnă punctul „Vă aflați aici” rotit după perete?',
      a: 'Potrivit SR ISO 23601, schița trebuie orientată în raport cu persoana care privește afișul pe perete: ceea ce se află fizic în stânga privitorului trebuie să fie în stânga foii. Când setezi direcția privitorului (0°, 90°, 180° sau 270°), planul se rotește automat, iar etichetele încăperilor și pictogramele rămân drepte.',
    },
    {
      q: 'Ce trebuie să conțină planul de evacuare conform OMAI 163/2007?',
      a: 'OMAI 163/2007 art. 29 alin. (2)–(4) cere ca schița nivelului sau a încăperii să marcheze traseele de evacuare cu verde, ieșirile și scările interioare sau exterioare, mijloacele de apărare împotriva incendiilor (stingătoare, hidranți interiori, butoane de alarmă), zonele de refugiu sau terasele și interdicția folosirii liftului. Modelul-cadru din Anexa nr. 2 (art. 29 alin. (5)) completează schițele cu secțiunile scrise (mijloace de alarmare, ordine de evacuare, punct de adunare, bunuri și substanțe periculoase, responsabili), iar SR ISO 23601 adaugă legenda pictogramelor și orientarea „Vă aflați aici”.',
    },
    {
      q: 'Pot folosi generatorul dacă am deja panou PVC cu buzunar A4?',
      a: 'Da. Alege modelul de afiș „Doar schița (pentru panou PVC cu buzunar)” în format A4 portret. PDF-ul generat include schița, antetul nivelului și punctul de adunare pentru panoul existent.',
    },
    {
      q: 'Se salvează schița sau releveul meu pe serverele SSM Ușor?',
      a: 'Nu. În instrumentul gratuit totul rulează local în browser: schița se salvează automat în memoria browserului tău, fotografia sau releveul de fundal nu se încarcă nicăieri, iar PDF-ul vectorial se generează direct pe dispozitivul tău.',
    },
    {
      q: 'Trebuie să îmi creez cont ca să descarc PDF-ul? Apare un filigran peste desen?',
      a: 'Nu ai nevoie de cont și nu punem niciun filigran peste desen. PDF-ul descărcat din instrumentul gratuit are o notă discretă în subsol („Realizat cu ssmusor.ro”).',
    },
  ] satisfies Faq[],
};

export const evacuationBottomCta = {
  id: 'deschide',
  title: 'Desenează planul de evacuare',
  text: 'Trasează căile de evacuare, verifică orientarea afișului și descarcă gratuit PDF-ul pentru tipărire.',
  primaryCta: 'Deschide editorul gratuit',
  secondaryCta: 'Vezi Documentație SSM și SU',
  secondaryHref: '/functionalitati/documente-ssm-su/',
};
