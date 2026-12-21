/** Romanian, sentence case, with diacritics; the reader is addressed as "tu". */
import { evacuationPlanPath } from '../evacuation-plan/copy';
import { extinguisherPath } from '../extinguishers/copy';
import { riskCalculatorPath } from '../risk-calculator/copy';
import { safetySignsPath } from '../safety-signs/copy';
import type { FeatureSlug } from './features';
import type { ScreenName } from './screens';
import type { SiteMarkName } from './SiteMark.astro';

export type SocialNetwork = 'linkedin' | 'instagram' | 'facebook';

const appUrl = import.meta.env.PUBLIC_APP_URL || 'https://app.ssmusor.ro';

export const founder = {
  name: 'Mircea Casapu',
  role: 'fondator SSM Ușor',
  linkedin: 'https://www.linkedin.com/in/mircea-casapu/',
};

export const links = {
  login: `${appUrl}/autentificare`,
  evacuationPlanEditor: `${appUrl}/plan-de-evacuare`,
  email: 'contact@ssmusor.ro',
  notifyHref:
    'mailto:contact@ssmusor.ro?subject=Anun%C8%9B%C4%83-m%C4%83%20c%C3%A2nd%20se%20deschid%20conturile&body=Bun%C4%83%2C%0A%0AVreau%20s%C4%83%20fiu%20anun%C8%9Bat%20c%C3%A2nd%20pot%20crea%20un%20cont%20SSM%20U%C8%99or.%0A%0AFirma%3A%20%0ANum%C4%83r%20de%20clien%C8%9Bi%3A%20',
  social: [
    {
      network: 'linkedin',
      href: 'https://www.linkedin.com/company/ssm-usor/',
      label: 'SSM Ușor pe LinkedIn',
    },
    {
      network: 'instagram',
      href: 'https://www.instagram.com/ssmusor.ro/',
      label: 'SSM Ușor pe Instagram',
    },
    {
      network: 'facebook',
      href: 'https://www.facebook.com/ssmusor.ro/',
      label: 'SSM Ușor pe Facebook',
    },
  ] satisfies { network: SocialNetwork; href: string; label: string }[],
};

export const cta = {
  login: 'Intră în cont',
  signup: 'Creează un cont',
  signupNote: 'în curând',
  notify: 'Anunță-mă când se deschid conturile',
  haveAccount: 'Ai deja cont?',
};

export const waitlist = {
  // Bump when the consent sentence below changes; it is stored with each subscription.
  consentVersion: '2026-09',
  label: 'Adresa ta de email',
  placeholder: 'nume@firma.ro',
  submit: 'Anunță-mă',
  consent: 'Folosim adresa doar ca să te anunțăm când se deschid conturile.',
  consentLink: 'Politica de confidențialitate',
  sending: 'Se trimite…',
  success: 'Ți-am trimis un email. Deschide-l și confirmă adresa ca să te trecem pe listă.',
  error: 'Nu am putut trimite cererea. Încearcă din nou sau scrie-ne la contact@ssmusor.ro.',
  challengeFailed: 'Verificarea anti-spam nu a reușit. Reîncarcă pagina și încearcă din nou.',
};

export const page = {
  title: 'Program SSM și SU (PSI) pentru servicii externe | SSM Ușor',
  description:
    'Documentele SSM și SU ale clienților, completate din datele lor. Instruiri la zi și fișe semnate de lucrători pe telefon. Pentru servicii externe SSM.',
  siteName: 'SSM Ușor',
  alternateNames: ['SSM Usor', 'ssmusor.ro'],
  imageAlt:
    'Sigla SSM Ușor, titlul „Documentele SSM și SU, completate. Fișele, semnate pe telefon.” și pagina de start din aplicație',
};

export const header = {
  featuresLabel: 'Funcționalități',
  toolsLabel: 'Instrumente gratuite',
  toolsStripText: 'Toate funcționează gratuit în browser, fără cont.',
  menuLabel: 'Meniu',
  closeLabel: 'Închide',
  megaStripText: 'Oferte, contracte cu clienții și un singur abonament pentru tot portofoliul.',
  megaStripLink: 'Vezi planurile și prețurile',
  drawerSoonNote: 'Crearea contului se deschide în curând.',
};

export const nav = [{ href: '/preturi/', label: 'Prețuri' }];

export interface FreeToolCompanion {
  id: 'risk_calculator' | 'safety_signs' | 'extinguisher_calculator';
  href: string;
  mark: SiteMarkName;
  badge: string;
  title: string;
  navCopy: string;
  homeCopy: string;
  cta: string;
}

export const freeTools = {
  flagship: {
    href: evacuationPlanPath,
    editorHref: links.evacuationPlanEditor,
    title: 'Plan de evacuare',
    navCopy: 'Afișul gata de pus pe perete, din browser.',
    editorCta: 'Deschide editorul',
    detailsCta: 'Vezi detalii',
  },
  companions: [
    {
      id: 'risk_calculator',
      href: riskCalculatorPath,
      mark: 'riskCalc',
      badge: 'Instrument gratuit',
      title: 'Calculator nivel de risc global',
      navCopy: 'Nivelul de risc global și graficele pentru raport.',
      homeCopy:
        'Calculezi nivelul de risc global pentru un post și scoți graficele gata de pus în raport.',
      cta: 'Deschide calculatorul',
    },
    {
      id: 'safety_signs',
      href: safetySignsPath,
      mark: 'safetySigns',
      badge: 'Instrument gratuit',
      title: 'Indicatoare de securitate',
      navCopy: 'Indicatoare cu textul tău, în română sau bilingv.',
      homeCopy:
        'Pregătești indicatoare de securitate cu textul tău, în română sau bilingv, gata de tipărit.',
      cta: 'Deschide generatorul',
    },
    {
      id: 'extinguisher_calculator',
      href: extinguisherPath,
      mark: 'extinguisher',
      badge: 'Instrument gratuit',
      title: 'Calculator stingătoare PSI',
      navCopy: 'Necesar, verificări și termene de reîncărcare.',
      homeCopy:
        'Estimezi câte stingătoare îți lipsesc și verifici când trebuie controlate sau reîncărcate.',
      cta: 'Deschide calculatorul',
    },
  ] satisfies FreeToolCompanion[],
};

export function navHref(href: string, home = '/'): string {
  return href.startsWith('#') ? `${home}${href}` : href;
}

export const hero = {
  title: 'Documentele SSM și SU, completate. Fișele, semnate pe telefon.',
  lede: 'Pentru serviciile externe SSM și SU. Aduci clientul din dosarul pe care îl ai deja, iar documentele pornesc cu datele lui puse. Lucrătorii dau testul și semnează fișele de pe telefon, fără nimic de instalat.',
  status: 'Conturile noi se deschid în curând. La lansare ai 14 zile gratuite, fără card.',
  stageLabel: 'Pagina de start din aplicație și semnarea de pe telefon',
  dashboardAlt: 'Pagina de start: ce ai de făcut și situația instruirilor la toți clienții',
  phoneAlt: 'Portalul lucrătorului: alege ce semnează',
};

export type FactMark = 'eu' | 'signature' | 'legislation' | 'formats' | 'payment';

export const facts: { mark: FactMark; title: string; text: string }[] = [
  {
    mark: 'eu',
    title: 'Găzduite în Uniunea Europeană',
    text: 'Datele clienților tăi sunt stocate în UE.',
  },
  {
    mark: 'signature',
    title: 'Semnătură electronică avansată',
    text: 'Vezi cine a semnat fiecare fișă și când.',
  },
  {
    mark: 'legislation',
    title: 'Legislația, urmărită zilnic',
    text: 'Afli când un document trebuie refăcut.',
  },
  {
    mark: 'formats',
    title: 'Documentele rămân ale tale',
    text: 'Le descarci oricând, în Word sau PDF.',
  },
  {
    mark: 'payment',
    title: 'Plata cu cardul, în siguranță',
    text: 'Datele cardului tău nu ajung la noi.',
  },
];

export interface Shot {
  screen: ScreenName;
  alt: string;
}

export type StepVisual =
  { kind: 'desktop'; shot: Shot } | { kind: 'phones'; first: Shot; second: Shot };

export interface Step {
  tab: string;
  title: string;
  text: string;
  link: { text: string; href: string };
  visual: StepVisual;
}

export const steps = {
  title: 'De la clientul nou la fișa semnată, în trei pași.',
  label: 'Pașii',
  items: [
    {
      tab: 'Aduci clientul',
      title: 'Aduci clientul, cu tot cu dosarul lui.',
      text: 'Încarci documentația pe care o ai și fotografiile fișelor de instruire. Firma, posturile și lucrătorii intră în aplicație după ce verifici ce s-a citit. Pentru un client nou, scrii CUI-ul și datele firmei se completează singure.',
      link: {
        text: 'Cum citește importul AI dosarele vechi',
        href: '/functionalitati/import-ai/',
      },
      visual: {
        kind: 'desktop',
        shot: {
          screen: 'importReview',
          alt: 'Verificarea datelor preluate din dosarul unui client, secțiune cu secțiune',
        },
      },
    },
    {
      tab: 'Primești dosarele',
      title: 'Primești dosarele completate.',
      text: 'Dosarul SSM și dosarul pentru situații de urgență pornesc cu datele clientului deja puse. Le citești, le ajustezi direct în browser și le emiți când sunt gata.',
      link: {
        text: 'Cum arată documentația SSM și SU',
        href: '/functionalitati/documente-ssm-su/',
      },
      visual: {
        kind: 'desktop',
        shot: {
          screen: 'documents',
          alt: 'Documentația SSM a unui client, așezată pe dosare, cu ce e emis și ce e ciornă',
        },
      },
    },
    {
      tab: 'Instruiești și semnezi',
      title: 'Instruiești, testezi și semnezi de pe telefon.',
      text: 'Notezi instruirea pentru tot grupul deodată. Lucrătorii dau testul și semnează fișele fără parolă și fără nimic de instalat. Tu semnezi alături, din aplicație, mai multe fișe deodată.',
      link: {
        text: 'Despre instruiri, teste și semnături',
        href: '/functionalitati/portal-instruiri/',
      },
      visual: {
        kind: 'phones',
        first: {
          screen: 'phonePortalTest',
          alt: 'O întrebare din test, pe telefonul lucrătorului',
        },
        second: { screen: 'phonePortalSign', alt: 'Lucrătorul alege ce semnează' },
      },
    },
  ] satisfies Step[],
};

export type ImportMarkName = 'documents' | 'sheets' | 'kept' | 'review';

export interface TrainingSheet {
  name: string;
  mark: string;
  job: string;
  place: string;
  signature: 'badea' | 'coman' | 'dobre';
  rows: [date: string, duration: string][];
}

export const importSection = {
  title: 'Încarci dosarul vechi. Inteligența artificială îl citește, tu verifici.',
  intro:
    'Nu mai copiezi de mână fișele de instruire și dosarul fiecărui client. Încarci ce ai, iar aplicația îți propune firma, posturile și lucrătorii, cu tot istoricul lor.',
  stageLabel: 'Fișele de instruire de pe hârtie devin lista de lucrători din aplicație',
  shotAlt:
    'Lucrătorii unui client, creați din fișele de instruire, cu instruirile SSM și SU și testele de pe fișe',
  outcomes: [
    {
      mark: 'documents',
      title: 'Clientul, din documentația lui',
      text: 'Inteligența artificială citește dosarul și îți propune datele firmei, punctele de lucru, posturile și persoanele cu atribuții.',
    },
    {
      mark: 'sheets',
      title: 'Lucrătorii, din fișele de instruire',
      text: 'Fotografiezi fișele în orice ordine. Scrisul de mână e citit și pus pe lucrători, cu instruirile și testele fiecăruia.',
    },
    {
      mark: 'kept',
      title: 'Nicio instruire de refăcut',
      text: 'Ce s-a făcut pe hârtie rămâne făcut. Nu reiei instruirea la angajare și nici testul.',
    },
    {
      mark: 'review',
      title: 'Tu verifici fiecare valoare',
      text: 'Lângă fiecare valoare vezi pasajul din document sau locul de pe fotografie din care a fost citită. O corectezi, apoi confirmi.',
    },
  ] satisfies { mark: ImportMarkName; title: string; text: string }[],
  note: 'Citirile se plătesc în credite AI, incluse în fiecare plan în fiecare lună.',
  link: { text: 'Tot ce poate citi importul AI', href: '/functionalitati/import-ai/' },
  sheet: {
    unit: 'Unitatea',
    company: 'Brutăria Spicul Auriu SRL',
    title: ['FIȘĂ INDIVIDUALĂ DE INSTRUIRE PRIVIND', 'SECURITATEA ȘI SĂNĂTATEA ÎN MUNCĂ'],
    name: 'Numele și prenumele',
    mark: 'Legitimație, marca',
    job: 'Funcția',
    place: 'Locul de muncă',
    periodic: 'Instruirea periodică',
    columns: [
      'Data instruirii',
      'Durata',
      'Semnătura celui instruit',
      'Semnătura celui care a instruit',
    ],
  },
  // Back to front: the last one lies on top.
  sheets: [
    {
      name: 'Dobre Cristian',
      mark: '37',
      job: 'patiser',
      place: 'laborator',
      signature: 'dobre',
      rows: [
        ['15.11.2024', '2 ore'],
        ['15.05.2025', '2 ore'],
        ['15.11.2025', '2 ore'],
        ['15.05.2026', '2 ore'],
      ],
    },
    {
      name: 'Coman Daniela',
      mark: '12',
      job: 'patiser',
      place: 'laborator',
      signature: 'coman',
      rows: [
        ['20.02.2025', '2 ore'],
        ['20.08.2025', '2 ore'],
        ['20.02.2026', '2 ore'],
        ['20.08.2026', '2 ore'],
      ],
    },
    {
      name: 'Badea Ion',
      mark: '5',
      job: 'brutar',
      place: 'secția panificație',
      signature: 'badea',
      rows: [
        ['18.06.2024', '2 ore'],
        ['18.12.2024', '2 ore'],
        ['18.06.2025', '2 ore'],
        ['18.12.2025', '2 ore'],
        ['18.06.2026', '2 ore'],
      ],
    },
  ] satisfies TrainingSheet[],
};

export const portal = {
  eyebrow: 'portal.ssmusor.ro',
  title: 'Lucrătorii semnează de pe telefon, nu pe hârtie.',
  intro:
    'Primesc un mesaj pe email sau SMS și intră în portal fără parolă. De acolo fac tot ce le ceri, fără drum până la birou.',
  items: [
    'Citesc materialul, dau testul și semnează fișa de instruire.',
    'După un accident, completează declarația, fotografiază buletinul ca datele să se completeze singure și o semnează cu un cod primit pe email sau prin SMS.',
    'Își descarcă oricând documentele care îi privesc.',
    'Administratorul firmei vede cine a terminat și cine mai are de semnat.',
  ],
  note: 'Fișele semnate rămân la dosarul fiecărui lucrător, gata de arătat la control.',
  link: {
    text: 'Despre instruiri, teste și portal',
    href: '/functionalitati/portal-instruiri/',
  },
  phones: [
    { screen: 'phonePortalSign', alt: 'Portal: alegerea fișelor de semnat' },
    { screen: 'phonePortalTest', alt: 'Portal: o întrebare din test' },
    { screen: 'phonePortalStatement', alt: 'Portal: declarația lucrătorului despre un eveniment' },
  ] satisfies Shot[],
};

export interface BeyondCard {
  slug: FeatureSlug;
  href: `/functionalitati/${FeatureSlug}/`;
  mark: SiteMarkName;
  title: string;
  text: string;
  cta: string;
}

export const beyond = {
  title: 'Dincolo de instruiri, tot dosarul clientului stă la zi.',
  intro:
    'Accidentele, evaluările, legislația și documentele nu mai stau în dosare separate. Le găsești lângă instruiri, pe pagina fiecărui client.',
  items: [
    {
      slug: 'documente-ssm-su',
      href: '/functionalitati/documente-ssm-su/',
      mark: 'formats',
      title: 'Documentația, pe dosare',
      text: 'Dosarul SSM și dosarul SU, așezate ca în biblioraft: vezi dintr-o privire ce e emis și ce e ciornă.',
      cta: 'Despre documentație',
    },
    {
      slug: 'evaluare-riscuri',
      href: '/functionalitati/evaluare-riscuri/',
      mark: 'risk',
      title: 'Evaluarea riscurilor',
      text: 'Evaluezi un post o dată, iar zonele cu risc ridicat îți sunt propuse din evaluare.',
      cta: 'Despre evaluarea riscurilor',
    },
    {
      slug: 'portal-instruiri',
      href: '/functionalitati/portal-instruiri/',
      mark: 'signature',
      title: 'Instruiri, teste și portal',
      text: 'Știi de dimineață cine urmează la instruire, iar testul și fișa se semnează de pe telefon.',
      cta: 'Despre instruiri și portal',
    },
    {
      slug: 'accidente-de-munca',
      href: '/functionalitati/accidente-de-munca/',
      mark: 'accidents',
      title: 'Accidente de muncă',
      text: 'Dosarul evenimentului, de la comunicare la FIAM, cu termenul fiecărui pas la vedere.',
      cta: 'Despre accidentele de muncă',
    },
    {
      slug: 'import-ai',
      href: '/functionalitati/import-ai/',
      mark: 'sheets',
      title: 'Import AI din documente vechi',
      text: 'Clienții, preluați din documentele pe care le ai: firma, posturile, lucrătorii și instruirile lor.',
      cta: 'Despre importul AI',
    },
    {
      slug: 'legislatie',
      href: '/functionalitati/legislatie/',
      mark: 'legislation',
      title: 'Legislația, pe articole',
      text: 'Vezi cuvânt cu cuvânt ce s-a schimbat în lege și refaci documentele la toți clienții odată.',
      cta: 'Despre legislație',
    },
  ] satisfies BeyondCard[],
};

export const evacuationHome = {
  eyebrow: 'Instrument gratuit',
  title: 'Planul de evacuare, gata de pus pe perete.',
  intro:
    'Desenezi schița spațiului, trasezi căile de evacuare și descarci afișul gata de tipărit, direct din browser. Îl poți folosi gratuit pentru orice client, fără cont.',
  facts: [
    'Încarci releveul sau o schiță pe fundal, trasezi căile verzi și așezi semnele de siguranță la locul lor.',
    'Rotești schița după peretele pe care montezi afișul, ca stânga și dreapta de pe plan să se potrivească cu clădirea.',
    'Descarci direct în format A3 sau A4, gata de tipărit, iar schița rămâne salvată local în browserul tău.',
  ],
  primaryCta: 'Deschide editorul gratuit',
  secondaryCta: 'Vezi detalii',
  companionsHeading: 'Alte instrumente din browser',
  previewAlt:
    'Exemplu de plan de evacuare gata de tipărit, cu schița nivelului, traseele verzi, semnele de siguranță și regulile de urgență',
};

export const access = {
  title: 'Conturile noi se deschid în curând.',
  intro: 'Lasă-ne adresa de email și îți scriem în ziua în care poți crea cont.',
  shortIntro: 'Îți scriem în ziua în care poți crea cont.',
  // "Modelele de documente sunt verificate juridic…" belongs here only once the legal review is done.
  trust: [
    'Ce ai emis rămâne exact cum l-ai emis.',
    'Datele clienților tăi rămân ale tale.',
    'Gândit pentru serviciile externe de prevenire și protecție din România.',
  ],
};

export interface Faq {
  q: string;
  a: string;
  /** A part of `a` shown as a link. */
  link?: { text: string; href: string };
}

export const faq = {
  title: 'Întrebări frecvente',
  items: [
    {
      q: 'Pot să îmi creez un cont acum?',
      a: 'Încă nu. Lasă-ne adresa și te anunțăm când se deschid conturile. Dacă ai deja cont, intră din colțul din dreapta sus.',
    },
    {
      q: 'Pentru cine e SSM Ușor?',
      a: 'Pentru serviciile externe SSM și SU, de la specialistul care lucrează singur la echipele cu mai mulți colegi. Clienții tăi și lucrătorii lor intră doar în portal, invitați de tine.',
    },
    {
      q: 'Am mulți clienți. Trebuie să îi introduc pe toți de la zero?',
      a: 'Nu. Încarci documentația pe care o ai deja și fotografiile fișelor de instruire. Aplicația preia din ele firma, posturile și lucrătorii, cu instruirile lor. Nu se salvează nimic până nu verifici și confirmi.',
    },
    {
      q: 'Trebuie să instaleze lucrătorii ceva?',
      a: 'Nu. Primesc un mesaj pe email sau SMS și deschid portalul din browserul telefonului, fără parolă.',
    },
    {
      q: 'Faceți și documentația pentru situații de urgență?',
      a: 'Da. Fiecare client are, pe lângă dosarul SSM, dosarul pentru situații de urgență, pregătit din aceleași date.',
    },
    {
      q: 'Pot să îmi iau documentele dacă renunț?',
      a: 'Da. Le descarci oricând, pentru fiecare client, în Word sau PDF, și încă 30 de zile după ce renunți.',
    },
    {
      q: 'Cât costă?',
      a: 'Start de la 39 €, Profesional de la 89 € + TVA pe lună, cu oricâți clienți. Prețul depinde de câți lucrători au clienții tăi în total. Detaliile sunt pe pagina de prețuri.',
      link: { text: 'pagina de prețuri', href: '/preturi/' },
    },
  ] satisfies Faq[],
};

export const footer = {
  tagline:
    'Programul serviciilor externe SSM și SU: documente, instruiri, semnături și accidente de muncă, pentru toți clienții tăi.',
  productTitle: 'Produs',
  resourcesTitle: 'Resurse',
  legalTitle: 'Legal și contact',
  resources: [
    { href: '/preturi/', label: 'Prețuri' },
    { href: '/preturi/calculator/', label: 'Calculator de preț' },
    { href: '/plan-de-evacuare/', label: 'Plan de evacuare gratuit' },
    { href: riskCalculatorPath, label: 'Calculator nivel de risc INCDPM' },
    { href: safetySignsPath, label: 'Indicatoare de securitate' },
    { href: extinguisherPath, label: 'Calculator stingătoare PSI' },
    { href: '/#intrebari', label: 'Întrebări frecvente' },
  ],
  legal: [
    { href: '/termeni/', label: 'Termeni' },
    { href: '/confidentialitate/', label: 'Confidențialitate' },
    { href: '/prelucrare-date/', label: 'Prelucrarea datelor' },
  ],
  cookies: 'Cookie-uri',
  disclaimer:
    'Exemplele de pe site sunt ilustrative. SSM Ușor nu oferă consultanță juridică și nu înlocuiește responsabilitatea specialistului autorizat.',
};

export const cookieCard = {
  title: 'Ne lași să folosim cookie-uri?',
  // Hyphens that do not break, so a phone keeps „site-ul” on one line.
  text: 'Ne ajută să vedem cum este folosit site\u2011ul și să\u2011l facem mai bun. Te poți răzgândi oricând.',
  details: { href: '/confidentialitate/#cookie-uri', label: 'Detalii' },
  refuse: 'Nu, mulțumesc',
  accept: 'Da, accept',
  close: 'Închide',
};

export const notFound = {
  title: 'Pagina nu există | SSM Ușor',
  description: 'Adresa căutată nu există pe site-ul SSM Ușor.',
  heading: 'Pagina nu există',
  before: 'La adresa',
  fallbackPath: 'aceasta',
  after: 'nu e nimic. Poate te ajută una dintre paginile de mai jos.',
  pages: [
    {
      href: '/#cum',
      title: 'Cum funcționează',
      text: 'De la clientul nou la fișa semnată, în trei pași.',
    },
    {
      href: '/preturi/',
      title: 'Prețuri',
      text: 'Un abonament pentru tot portofoliul, de la 39\u00a0€ pe lună.',
    },
    {
      href: '/preturi/calculator/',
      title: 'Calculator de preț',
      text: 'Află cât plătești după câți lucrători au clienții tăi.',
    },
  ],
};
