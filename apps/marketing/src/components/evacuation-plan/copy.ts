import type { Faq } from '../site/copy';

export const evacuationPlanPath = '/plan-de-evacuare/';

export type PosterLayoutId = 'ro_frame' | 'iso_23601' | 'sketch_only';

export interface PosterLayoutCard {
  id: PosterLayoutId;
  badge: string;
  title: string;
  formats: string;
  text: string;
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
    'Desenezi schița de evacuare în 3–5 minute și descarci gratuit PDF vectorial gata de tipărit A3 sau A4, conform OMAI 163/2007, H.G. 1425/2006 și SR ISO 23601. Fără cont.',
  appName: 'Generator de plan de evacuare SSM Ușor',
  llmsLabel: 'Generator de plan de evacuare gratuit',
};

export const evacuationHero = {
  eyebrow: 'Instrument gratuit · OMAI 163/2007 & SR ISO 23601',
  h1: 'Generator de plan de evacuare gata de tipărit A3 / A4',
  lede: 'Desenezi schița de nivel în 3–5 minute, trasezi căile verzi de evacuare cu pictograme ISO 7010 și descarci un PDF vectorial gata de tipărit. Direct în browser, fără cont.',
  primaryCta: 'Deschide editorul gratuit',
  secondaryCta: 'Vezi cele 3 modele de afiș',
  facts: ['Gratuit, fără cont', 'PDF vectorial A3 și A4', 'Salvare automată în browser'],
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
    },
    {
      id: 'iso_23601',
      badge: 'Standard european',
      title: 'SR ISO 23601',
      formats: 'A3 peisaj · A4 portret',
      text: 'Bandă verde de siguranță în partea de sus, schița la scară mare (~72% din suprafață) și panou lateral curat cu legenda pictogramelor plasate, regulile de acțiune și interdicția automată a liftului.',
    },
    {
      id: 'sketch_only',
      badge: 'Pentru panou existent',
      title: 'Doar schița (pentru panou PVC cu buzunar)',
      formats: 'A4 portret · A3 peisaj',
      text: 'Schița curată cu antetul nivelului și punctul de adunare, gândită pentru spațiile care au deja panouri PVC pretipărite cu buzunar transparent A4.',
    },
  ] satisfies PosterLayoutCard[],
  rotationNote: {
    title: 'Orientare corectă pentru fiecare punct „Vă aflați aici”',
    text: 'Conform SR ISO 23601, ceea ce se află fizic în stânga privitorului trebuie să apară în stânga afișului. Când alegi direcția privitorului (0°, 90°, 180° sau 270°), schița se rotește automat, iar etichetele încăperilor și pictogramele ISO 7010 rămân drepte.',
  },
};

export const legalSection = {
  id: 'cerinte-legale',
  title: 'Ce cere legea pentru planul de evacuare',
  intro:
    'Două acte normative distincte cer planul de evacuare, fără legătură cu pragul de 10 lucrători. În practică, un singur afiș întocmit corect și montat vizibil răspunde atât la controlul ISU, cât și la cel ITM.',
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
      note: 'Schița trebuie să arate traseele de evacuare cu verde, ieșirile și scările, mijloacele de apărare împotriva incendiilor, zonele de refugiu și interdicția folosirii liftului, afișată vizibil pe căile de acces sau pe interiorul ușilor.',
    },
    {
      badge: 'Controlat de ITM',
      act: 'H.G. 1425/2006, art. 103 alin. (2)',
      title: 'Normele metodologice de aplicare a Legii 319/2006',
      lead: 'Obligație generală în securitatea și sănătatea în muncă, fără prag de persoane:',
      points: [
        'Angajatorul întocmește planul de evacuare a lucrătorilor în caz de pericol grav și iminent (art. 102 lit. b) și art. 103 alin. (2)).',
        'Planul se afișează la loc vizibil, iar lucrătorii sunt instruiți asupra modului de aplicare.',
        'Măsurile se stabilesc proporțional cu mărimea și activitatea unității (art. 104).',
      ],
      note: 'Chiar și pentru un spațiu fix cu mai puțin de 30 de persoane simultan, un plan de evacuare afișat la intrare acoperă direct cerința verificată de ITM.',
    },
    {
      badge: 'Standard grafic',
      act: 'SR ISO 23601 & H.G. 971/2006 / SR EN ISO 7010',
      title: 'Format, orientare și pictograme standardizate',
      lead: 'Convențiile după care planul rămâne clar și ușor de citit într-o situație de urgență:',
      points: [
        'Format minim A3 (420 × 297 mm) pentru holuri, coridoare și niveluri; format A4 (210 × 297 mm) pentru încăperi individuale și uși de camere.',
        'Marcajul „Vă aflați aici” orientat față de peretele pe care este montat afișul.',
        'Pictograme standardizate ISO 7010 pentru stingătoare, hidranți, butoane de alarmă, ieșiri de urgență, prim ajutor și pericole.',
      ],
      note: 'Legenda se generează automat doar pentru simbolurile plasate efectiv pe schiță, fără elemente în plus.',
    },
  ] satisfies LegalTrack[],
  takeaway: {
    title: 'Un singur afiș bine întocmit satisface atât ISU, cât și ITM',
    text: 'Planul grafic afișat pe perete acoperă cerințele de vizualizare din OMAI 163/2007 art. 29 alin. (2)–(4) și H.G. 1425/2006 art. 103 alin. (2). Partea scrisă a planului de evacuare (Anexa nr. 2 la OMAI 163/2007) se păstrează în Documentație SU.',
  },
};

export const comparisonSection = {
  id: 'comparatie',
  title: 'Instrument gratuit vs. În SSM Ușor',
  intro:
    'Editorul public rămâne gratuit pentru orice plan rapid, direct în browser. Dacă administrezi Documentație SU pentru mai mulți clienți, în SSM Ușor planurile de evacuare se leagă direct de fiecare punct de lucru.',
  free: {
    badge: 'Fără cont',
    title: 'Instrument gratuit',
    subtitle: 'Direct în browser, gata de tipărit în câteva minute.',
    items: [
      'Editor schematic complet: încăperi, uși, trasee verzi de evacuare și pictograme ISO 7010',
      'Imagine de fundal (releveu sau schiță foto) încărcată local pentru trasare precisă',
      'Toate cele 3 modele de afiș: Cadru românesc (RO / RO+EN), SR ISO 23601 și Doar schița',
      'Export PDF vectorial A3 sau A4 pentru 1 punct de afișare, cu notă discretă „Realizat cu ssmusor.ro”',
      'Salvare automată locală în browser — schița nu părăsește dispozitivul tău',
    ],
    cta: 'Deschide editorul gratuit',
  },
  app: {
    badge: 'Servicii externe și specialiști',
    title: 'În SSM Ușor',
    subtitle: 'Planurile de evacuare ale fiecărui client, alături de Documentație SU.',
    items: [
      'Salvare organizată pe client, punct de lucru și nivel',
      'Export PDF curat, fără marcaj în subsol',
      'Sincronizare cu lista de Mijloace de apărare (stingătoare, hidranți, instalații)',
      'Export grupat pentru mai multe puncte „Vă aflați aici”, rotite automat după fiecare perete',
      'Parte din Documentație SU, inclus automat în arhiva PDF a clientului',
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
      a: 'OMAI 163/2007 art. 29 alin. (1) numără persoanele care pot fi prezente simultan — lucrători, clienți și vizitatori la un loc (peste 30 pe nivel, cel puțin 50 într-o încăpere sau orice cameră de cazare, indiferent de capacitate). Separat, H.G. 1425/2006 art. 103 alin. (2) cere angajatorilor să întocmească și să afișeze planul de evacuare a lucrătorilor în caz de pericol grav și iminent, fără prag de persoane, proporțional cu unitatea (art. 104).',
    },
    {
      q: 'Ce format trebuie tipărit: A3 sau A4?',
      a: 'Standardul SR ISO 23601 recomandă formatul A3 peisaj (420 × 297 mm) ca dimensiune minimă pentru holuri, coridoare și intrările pe nivel, astfel încât traseele verzi și pictogramele să fie ușor de citit. Formatul A4 portret (210 × 297 mm) se folosește pentru încăperi individuale, pe interiorul ușilor camerelor de cazare sau pentru panouri PVC cu buzunar A4.',
    },
    {
      q: 'Ce înseamnă punctul „Vă aflați aici” rotit după perete?',
      a: 'Potrivit SR ISO 23601, schița trebuie orientată în raport cu persoana care privește afișul pe perete: ceea ce se află fizic în stânga privitorului trebuie să fie în stânga foii. Când setezi direcția privitorului (0°, 90°, 180° sau 270°), planul se rotește automat, iar etichetele încăperilor și pictogramele ISO 7010 rămân drepte.',
    },
    {
      q: 'Ce trebuie să conțină planul de evacuare conform OMAI 163/2007?',
      a: 'Conform OMAI 163/2007 art. 29 alin. (2)–(4), schița trebuie să marcheze traseele de evacuare cu verde, ieșirile și scările interioare sau exterioare, mijloacele de apărare împotriva incendiilor (stingătoare, hidranți interiori, butoane de alarmă), zonele de refugiu sau terasele și interdicția folosirii liftului în caz de incendiu, împreună cu legenda pictogramelor folosite și punctul de adunare.',
    },
    {
      q: 'Pot folosi generatorul dacă am deja panou PVC cu buzunar A4?',
      a: 'Da. Alege modelul de afiș „Doar schița (pentru panou PVC cu buzunar)” în format A4 portret. PDF-ul generat include doar schița curată, antetul nivelului și punctul de adunare, gata de introdus în buzunarul transparent al panoului existent.',
    },
    {
      q: 'Se salvează schița sau releveul meu pe serverele SSM Ușor?',
      a: 'Nu. În instrumentul gratuit totul rulează local în browser: schița se salvează automat în memoria browserului tău, fotografia sau releveul de fundal nu se încarcă nicăieri, iar PDF-ul vectorial se generează direct pe dispozitivul tău.',
    },
    {
      q: 'Trebuie să îmi creez cont ca să descarc PDF-ul? Apare un filigran peste desen?',
      a: 'Nu ai nevoie de cont și nu punem niciun filigran peste desen. PDF-ul descărcat din instrumentul gratuit poate fi tipărit și afișat imediat; conține doar o notă discretă în subsol („Realizat cu ssmusor.ro”).',
    },
  ] satisfies Faq[],
};

export const evacuationBottomCta = {
  id: 'deschide',
  title: 'Desenează planul de evacuare în 3–5 minute',
  text: 'Deschide editorul gratuit într-o filă nouă, trasează încăperile și căile verzi de evacuare și descarcă PDF-ul vectorial A3 sau A4 gata de tipărit.',
  primaryCta: 'Deschide editorul gratuit',
  secondaryCta: 'Vezi Documentație SSM și SU',
  secondaryHref: '/functionalitati/documente-ssm-su/',
};
