import type { Faq } from './copy';
import type { ScreenName } from './screens';
import type { SiteMarkName } from './SiteMark.astro';

export type FeatureSlug =
  | 'documente-ssm-su'
  | 'evaluare-riscuri'
  | 'raport-semestrial-itm'
  | 'portal-instruiri'
  | 'accidente-de-munca'
  | 'import-ai'
  | 'legislatie'
  | 'radar';

export interface FeatureMenuItem {
  slug: FeatureSlug;
  href: `/functionalitati/${FeatureSlug}/`;
  title: string;
  subtitle: string;
  mark: SiteMarkName;
}

export interface FeatureMenuGroup {
  title: string;
  items: FeatureMenuItem[];
}

export const featureGroups: FeatureMenuGroup[] = [
  {
    title: 'Documentație și conformitate',
    items: [
      {
        slug: 'documente-ssm-su',
        href: '/functionalitati/documente-ssm-su/',
        title: 'Documentație SSM și SU',
        subtitle: 'Documentele clientului, gata completate.',
        mark: 'formats',
      },
      {
        slug: 'evaluare-riscuri',
        href: '/functionalitati/evaluare-riscuri/',
        title: 'Evaluare riscuri și bibliotecă',
        subtitle: 'Un post evaluat o dată, la orice client.',
        mark: 'risk',
      },
      {
        slug: 'raport-semestrial-itm',
        href: '/functionalitati/raport-semestrial-itm/',
        title: 'Raport semestrial ITM',
        subtitle: 'Raportul pentru ITM, din datele tale.',
        mark: 'itmReport',
      },
    ],
  },
  {
    title: 'Oameni și teren',
    items: [
      {
        slug: 'portal-instruiri',
        href: '/functionalitati/portal-instruiri/',
        title: 'Instruiri, teste și portal',
        subtitle: 'Testul și fișa, semnate de pe telefon.',
        mark: 'signature',
      },
      {
        slug: 'accidente-de-munca',
        href: '/functionalitati/accidente-de-munca/',
        title: 'Accidente de muncă',
        subtitle: 'Cercetarea, cu termenul fiecărui pas.',
        mark: 'accidents',
      },
    ],
  },
  {
    title: 'Automatizare și firmă',
    items: [
      {
        slug: 'import-ai',
        href: '/functionalitati/import-ai/',
        title: 'Import AI din documente vechi',
        subtitle: 'Clienții, preluați din documente vechi.',
        mark: 'sheets',
      },
      {
        slug: 'legislatie',
        href: '/functionalitati/legislatie/',
        title: 'Legislație urmărită zilnic',
        subtitle: 'Ce s-a schimbat și ce refaci.',
        mark: 'legislation',
      },
      {
        slug: 'radar',
        href: '/functionalitati/radar/',
        title: 'Radar',
        subtitle: 'Firme noi și angajări în zona ta.',
        mark: 'radar',
      },
    ],
  },
];

export const featureMenuItems: FeatureMenuItem[] = featureGroups.flatMap((group) => group.items);

export type FeatureStage =
  | {
      kind: 'browser';
      screen: ScreenName;
      alt: string;
      wide?: boolean;
      atDiff?: boolean;
    }
  | {
      kind: 'import';
      label: string;
      screen: ScreenName;
      alt: string;
    };

export type FeatureSpotlight =
  | {
      kind: 'browser';
      title: string;
      text: string;
      points: string[];
      screen: ScreenName;
      alt: string;
      wide?: boolean;
      atPlan?: boolean;
    }
  | {
      kind: 'phone';
      title: string;
      text: string;
      points: string[];
      screen: ScreenName;
      alt: string;
    }
  | {
      kind: 'phones';
      title: string;
      text: string;
      points: string[];
      phones: { screen: ScreenName; alt: string }[];
    };

export interface FeaturePageData {
  slug: FeatureSlug;
  href: `/functionalitati/${FeatureSlug}/`;
  name: string;
  seoTitle: string;
  seoDescription: string;
  h1: string;
  lede: string;
  stage: FeatureStage;
  bandLabel: string;
  bandOrdered?: boolean;
  bandItems: { mark: SiteMarkName; title: string; text: string }[];
  spotlight: FeatureSpotlight;
  gridTitle: string;
  gridIntro: string;
  gridItems: { title: string; text: string }[];
  faq: Faq[];
  related: [FeatureSlug, FeatureSlug];
}

export const featurePages: FeaturePageData[] = [
  {
    slug: 'documente-ssm-su',
    href: '/functionalitati/documente-ssm-su/',
    name: 'Documentație SSM și SU',
    seoTitle: 'Generare documente SSM și SU (PSI) în Word și PDF | SSM Ușor',
    seoDescription:
      'Generezi documentația SSM și SU din datele clientului. Verifici câmpurile marcate, emiți documentele și descarci dosarul în format Word sau PDF.',
    h1: 'Dosarul SSM și SU, din datele clientului.',
    lede: 'Generezi documentația SSM și SU (PSI) din datele clientului. Posturile și lucrătorii apar direct în documente. Completezi doar câmpurile marcate și descarci actele emise în Word sau PDF.',
    stage: {
      kind: 'browser',
      screen: 'documents',
      alt: 'Documentația SSM a unui client, așezată pe dosare numerotate, cu documentele emise și ciornele',
    },
    bandLabel: 'Cum arată documentația unui client',
    bandItems: [
      {
        mark: 'formats',
        title: 'Word sau PDF, oricând',
        text: 'Descarci documentația clientului într-o arhivă Word sau, pentru documentele emise, în PDF.',
      },
      {
        mark: 'documents',
        title: 'Pe dosare, ca în biblioraft',
        text: 'Documentația SSM și cea SU stau pe secțiuni numerotate, ca dosarul tipărit. Pe fiecare vezi câte documente sunt emise și ce e de actualizat.',
      },
      {
        mark: 'kept',
        title: 'Ce ai emis rămâne emis',
        text: 'Un document emis nu se mai modifică. Când refaci ceva, lucrezi pe o ciornă nouă și o emiți tu, când e gata.',
      },
    ],
    spotlight: {
      kind: 'browser',
      title: 'Deschizi clientul și vezi ce e de făcut.',
      text: 'Pagina clientului pune sus tot ce cere atenție, iar fiecare rând te duce unde rezolvi. Documentele pornesc din aceleași date, așa că nu mai copiezi nimic dintr-un Word în altul.',
      points: [
        'Mijloacele de apărare cu verificarea depășită, lucrătorii de instruit și semnăturile care așteaptă în portal.',
        'Firma, punctele de lucru, posturile și lucrătorii intră singure în documente.',
        'În editor, locurile marcate „DE COMPLETAT” te așteaptă pe rând, până nu mai rămâne niciunul.',
      ],
      screen: 'clientOverview',
      alt: 'Pagina unui client: ce e de făcut, apoi lucrătorii, documentația și datele clientului',
    },
    gridTitle: 'Ce pregătești pentru fiecare client',
    gridIntro:
      'Documentația SSM și cea SU pleacă din aceleași date ale clientului. O citești, o ajustezi în editor și o emiți.',
    gridItems: [
      {
        title: 'Dosar SSM complet',
        text: 'Deciziile interne, materialele de instruire, evaluarea riscurilor și planul de prevenire și protecție stau pe secțiuni numerotate. Vezi pe fiecare ce e emis și ce mai e de făcut.',
      },
      {
        title: 'Dosar SU pregătit',
        text: 'Graficul anual de instruire, raportul de control propriu și raportul de evaluare pleacă din datele clientului. Formularele pentru exercițiile de evacuare îți vin gata de completat.',
      },
      {
        title: 'Modificări rapide, cu „DE COMPLETAT”',
        text: 'Unde aplicația nu a avut ce scrie, textul rămâne marcat. Înainte de emitere afli ce a mai rămas, iar editorul te duce la fiecare loc.',
      },
      {
        title: 'Export Word și PDF, gata de control',
        text: 'Descarci toată documentația într-o arhivă Word sau, pentru documentele emise, în PDF. La control arăți documentele exact cum le-ai emis.',
      },
    ],
    faq: [
      {
        q: 'Pot modifica documentele?',
        a: 'Da. O ciornă o deschizi în editor și o modifici, ori o generezi din nou cu datele de acum ale clientului. Când e gata, o emiți.',
      },
      {
        q: 'Ce se întâmplă cu un document emis când se schimbă legea?',
        a: 'Rămâne în vigoare așa cum l-ai emis. Echipa SSM Ușor actualizează șablonul, iar tu regenerezi documentul: primești o ciornă nouă, pe care o verifici și o emiți când hotărăști.',
      },
      {
        q: 'Pot descărca toată documentația unui client?',
        a: 'Da, oricând: o arhivă cu fișierele Word sau una cu PDF-urile documentelor emise, separat pentru SSM și pentru SU.',
      },
      {
        q: 'De unde vin datele din documente?',
        a: 'Din pagina clientului: firma, punctele de lucru, posturile, lucrătorii și persoanele cu atribuții. Le scrii o dată sau le aduci din dosarele vechi cu importul AI.',
      },
    ],
    related: ['evaluare-riscuri', 'legislatie'],
  },
  {
    slug: 'evaluare-riscuri',
    href: '/functionalitati/evaluare-riscuri/',
    name: 'Evaluare riscuri și bibliotecă',
    seoTitle: 'Evaluarea riscurilor profesionale prin metoda INCDPM | SSM Ușor',
    seoDescription:
      'Adaptezi fișa de evaluare a riscurilor pentru fiecare post. Măsurile pe care le alegi intră în planul de prevenire și protecție al clientului.',
    h1: 'Evaluarea riscurilor pe posturi.',
    lede: 'Pentru fiecare client, adaptezi fișele de evaluare a riscurilor din biblioteca ta, după metoda INCDPM. Măsurile alese intră în planul de prevenire și protecție.',
    stage: {
      kind: 'browser',
      screen: 'riskLibrary',
      alt: 'Evaluări de risc: posturi evaluate o dată, cu nivelul global și clienții la care sunt folosite',
      wide: true,
    },
    bandLabel: 'Ce ține biblioteca ta',
    bandItems: [
      {
        mark: 'instructions',
        title: 'Instrucțiuni proprii',
        text: 'Le scrii o dată sau le preiei din dosarul vechi, pentru SSM și pentru SU. Apoi le alegi pentru fiecare post al clientului.',
      },
      {
        mark: 'risk',
        title: 'Evaluări de risc',
        text: 'Un post evaluat devine punctul de pornire pentru același post la alt client. Fișa clientului primește o copie, pe care o ajustezi.',
      },
      {
        mark: 'tests',
        title: 'Teste de verificare',
        text: 'Pornești de la întrebările predefinite și le adaugi pe ale tale. Sunt aceleași la toți clienții, pentru testul SSM și pentru cele SU.',
      },
    ],
    spotlight: {
      kind: 'browser',
      title: 'Din evaluare, direct în planul de prevenire.',
      text: 'Pentru fiecare factor alegi gravitatea și probabilitatea, iar nivelul de risc se citește din grila metodei. Evaluarea riscurilor și planul de prevenire și protecție se generează apoi din aceleași fișe.',
      points: [
        'Aplici un post din bibliotecă, iar fiecare client își păstrează fișa lui.',
        'Factorii cu măsuri intră în plan, fiecare măsură în coloana felului ei.',
        'Zonele cu risc ridicat și specific îți sunt propuse din evaluare, iar tu le confirmi.',
      ],
      screen: 'documents',
      alt: 'Dosarele numerotate ale documentației SSM, cu evaluarea riscurilor',
      atPlan: true,
    },
    gridTitle: 'Ce face biblioteca pentru tine',
    gridIntro:
      'Tot ce pregătești pentru un client rămâne în biblioteca firmei. La clientul următor pornești de acolo și ajustezi doar ce diferă.',
    gridItems: [
      {
        title: 'Metoda I.N.C.D.P.M.\u00a0București',
        text: 'Alegi clasa de gravitate și pe cea de probabilitate, iar nivelul de risc se citește din grila metodei. Lângă fiecare post vezi nivelul global și câți factori sunt inacceptabili.',
      },
      {
        title: 'Bibliotecă centrală pe firmă',
        text: 'Evaluările, instrucțiunile proprii și testele sunt ale organizației tale, nu ale unui singur client. Biblioteca crește cu fiecare client pe care îl lucrezi.',
      },
      {
        title: 'Măsuri legate de planul de prevenire',
        text: 'Planul de prevenire și protecție se generează din fișele clientului, cu factorii și măsurile lor. Nu mai muți măsurile de mână dintr-un document în altul.',
      },
      {
        title: 'Instrucțiuni alese pe post',
        text: 'Pentru fiecare post alegi instrucțiunile proprii SSM și SU din bibliotecă. Testele de verificare rămân aceleași la toți clienții, cu întrebările tale adăugate.',
      },
    ],
    faq: [
      {
        q: 'Ce metodă folosiți pentru evaluare?',
        a: 'Metoda I.N.C.D.P.M.\u00a0București. Alegi o clasă de gravitate și una de probabilitate pentru fiecare factor, iar nivelul de risc se citește din grila metodei.',
      },
      {
        q: 'Pot porni de la evaluările pe care le am deja?',
        a: 'Da. Le încarci în importul AI odată cu documentația clientului, iar după ce le verifici intră în biblioteca ta și în fișele clientului.',
      },
      {
        q: 'Același post arată altfel la alt client. Cum îl țin?',
        a: 'Aplici evaluarea din bibliotecă, iar fișa clientului primește o copie, nu o legătură. Ajustezi ce diferă, fără să schimbi biblioteca sau fișele altor clienți.',
      },
      {
        q: 'Vine aplicația cu factori de risc deja scriși?',
        a: 'Nu. Biblioteca de evaluări pornește goală și o completezi tu, din evaluările pe care le faci sau le aduci din dosarele vechi. Așa rămân evaluările tale, nu un șablon general.',
      },
    ],
    related: ['documente-ssm-su', 'portal-instruiri'],
  },
  {
    slug: 'raport-semestrial-itm',
    href: '/functionalitati/raport-semestrial-itm/',
    name: 'Raportul semestrial pentru ITM',
    seoTitle: 'Raport semestrial ITM pentru serviciul extern SSM | SSM Ușor',
    seoDescription:
      'Raportul semestrial ITM pornește din clienții, angajații și instruirile semestrului, pe modelul ITM-ului tău. Îl verifici, îl semnezi și îl trimiți.',
    h1: 'Raportul semestrial ITM, din datele tale.',
    lede: 'Raportul de activitate pentru ITM pornește din munca făcută în semestru: clienții, angajații lor și instruirile ținute. Îl verifici, completezi ce lipsește, îl semnezi în aplicație și îl trimiți la termen.',
    stage: {
      kind: 'browser',
      screen: 'itmReport',
      alt: 'Raportul semestrial pentru ITM: clienții din semestru, fiecare cu activitățile, codul CAEN, angajații și participanții deja completați',
    },
    bandLabel: 'Cum ajunge raportul la ITM',
    bandOrdered: true,
    bandItems: [
      {
        mark: 'itmRows',
        title: 'După semestru: rândurile pornesc completate',
        text: 'Fiecare client deservit în semestru are rândul lui, cu activitățile, angajații, participanții și orele de instruire deja puse.',
      },
      {
        mark: 'itmModel',
        title: 'Pe modelul ITM-ului tău',
        text: 'Raportul iese pe modelul inspectoratului din județul tău, acolo unde are unul, sau pe cel din anexa\u00a0nr.\u00a010.',
      },
      {
        mark: 'itmSigned',
        title: 'Semnat și trimis la termen',
        text: 'Titularul certificatului și conducătorul serviciului semnează din aplicație, apoi descarci raportul și îl trimiți. Termenul îți apare în Ce ai de făcut.',
      },
    ],
    spotlight: {
      kind: 'browser',
      title: 'Semnează amândoi, fiecare de unde e.',
      text: 'Pornești semnarea, iar titularul certificatului și conducătorul serviciului primesc fiecare cererea pe email. În raport vezi cine a semnat și cine mai are de semnat.',
      points: [
        'Semnătură electronică avansată, cu un cod primit pe email, fără nimic de instalat.',
        'Dacă schimbi raportul după o semnătură, semnăturile se anulează și pornești semnarea din nou, ca la ITM să ajungă exact ce s-a semnat.',
        'Oricare dintre voi poate semna și de mână, pe PDF-ul descărcat.',
      ],
      screen: 'itmReportSigning',
      alt: 'Raportul semestrial în semnare: titularul certificatului a semnat, conducătorul serviciului extern are cererea trimisă',
    },
    gridTitle: 'Ce se completează singur',
    gridIntro:
      'Valorile pornesc din ce ai lucrat în aplicație în semestru. Le verifici și le corectezi unde e nevoie, înainte de semnare.',
    gridItems: [
      {
        title: 'Clienții semestrului',
        text: 'Apare fiecare client pe care l-ai deservit în semestru, inclusiv cel al cărui contract s-a încheiat între timp.',
      },
      {
        title: 'Angajați și participanți',
        text: 'Numărul de angajați la sfârșitul semestrului și câți lucrători au fost instruiți sau testați în semestru.',
      },
      {
        title: 'Activități și ore',
        text: 'Activitățile vin din documentele emise, instruiri, teste și dosarele de accident. Orele se adună din instruirile ținute, iar timpul pentru alte lucrări îl adaugi tu.',
      },
      {
        title: 'Evenimente și antet',
        text: 'Evenimentele intră din dosarele de accident, iar antetul pornește cu datele și certificatul firmei tale.',
      },
    ],
    faq: [
      {
        q: 'Ce model are raportul?',
        a: 'Modelul ITM-ului din județul în care îți ai sediul, acolo unde inspectoratul cere altul decât cel standard: Timiș, Bihor, Iași, Neamț, Caraș\u2011Severin, Brașov sau Covasna. În celelalte județe, raportul urmează modelul din anexa\u00a0nr.\u00a010 la H.G.\u00a0nr.\u00a01425/2006, pe care îl poți alege și tu înainte de semnare.',
      },
      {
        q: 'Pot schimba valorile completate?',
        a: 'Da. Valorile calculate se pot corecta pentru fiecare client înainte de semnare, iar fișierul Word sau Excel descărcat se poate modifica și el.',
      },
      {
        q: 'Cine semnează raportul?',
        a: 'Titularul certificatului de abilitare și conducătorul serviciului extern, cu semnătură electronică avansată din aplicație. Dacă preferi, descarci PDF-ul și îl semnați de mână.',
      },
      {
        q: 'Până când trebuie trimis?',
        a: 'În 15 zile de la încheierea semestrului, la ITM-ul pe raza căruia serviciul își are sediul social (art.\u00a034 alin.\u00a0(2) din H.G.\u00a0nr.\u00a01425/2006). Din prima zi după semestru, raportul apare în Ce ai de făcut, cu termenul lui.',
      },
    ],
    related: ['portal-instruiri', 'accidente-de-munca'],
  },
  {
    slug: 'portal-instruiri',
    href: '/functionalitati/portal-instruiri/',
    name: 'Instruiri, teste și portal',
    seoTitle: 'Fișe de instruire SSM și SU semnate online | SSM Ușor',
    seoDescription:
      'Lucrătorii dau testele SSM și SU în portal și semnează electronic fișele de instruire de pe telefon. Cu un singur cod poți semna mai multe fișe.',
    h1: 'Fișe de instruire semnate online.',
    lede: 'Lucrătorii dau testele SSM și SU în portal și semnează fișele de instruire de pe telefon, fără să instaleze nimic. Din aplicație poți semna cu un singur cod fișele mai multor lucrători.',
    stage: {
      kind: 'browser',
      screen: 'signatures',
      alt: 'Lista ta de semnături la toți clienții, cu rândurile alese pentru semnare',
      wide: true,
    },
    bandLabel: 'Cum ajunge fișa semnată la dosar',
    bandItems: [
      {
        mark: 'signature',
        title: 'Semnătură electronică avansată',
        text: 'Lucrătorul semnează cu un cod primit pe email. Cine nu are email primește codul prin SMS, pe un număr din România, pe planurile plătite.',
      },
      {
        mark: 'tests',
        title: 'Testul, imediat după instruire',
        text: 'Testul SSM sau SU îl așteaptă în portal după instruirea pe care ai notat-o în aplicație. Tu îi vezi încercările pe loc.',
      },
      {
        mark: 'kept',
        title: 'Fișa semnată, la dosar',
        text: 'Fișele semnate stau la originalele fiecărui lucrător, gata de arătat la control. Lucrătorul și le descarcă oricând din portal.',
      },
    ],
    spotlight: {
      kind: 'phones',
      title: 'Portalul lucrătorului, pe telefon.',
      text: 'Lucrătorul primește adresa portal.ssmusor.ro pe email sau prin SMS și intră cu un cod. Își vede instruirile, dă testul și semnează rubricile lui.',
      points: [
        'Fără parolă și fără nimic de instalat: intră cu un cod primit pe email sau prin SMS.',
        'Semnătură electronică avansată, cu un cod primit pe email sau, fără email, prin SMS.',
        'Instruiri, teste și declarații de accident în același loc, cu fișele semnate de descărcat.',
      ],
      phones: [
        {
          screen: 'phonePortalHome',
          alt: 'Prima pagină a lucrătorului în portal, cu ce are de făcut',
        },
        {
          screen: 'phonePortalTest',
          alt: 'O întrebare din test, pe telefonul lucrătorului',
        },
        {
          screen: 'phonePortalSign',
          alt: 'Lucrătorul alege fișele pe care le semnează',
        },
      ],
    },
    gridTitle: 'Ce rezolvi din aplicație și din portal',
    gridIntro:
      'Instruirea o notezi o dată pentru tot grupul, iar semnăturile vin de pe telefoane. Fișele ajung la dosarul fiecărui lucrător.',
    gridItems: [
      {
        title: 'Instruire la angajare și periodică',
        text: 'Introductiv-generală, la locul de muncă, periodică și periodică suplimentară. O instruire de grup o notezi o singură dată, din pagina Instruiri ținute.',
      },
      {
        title: 'Verificare rapidă prin teste grilă',
        text: 'Testul SSM la angajare, cel SU la angajare și cel SU anual se alcătuiesc din întrebările tale. Lucrătorul răspunde în portal, iar tu vezi dacă a trecut.',
      },
      {
        title: 'Semnare în bloc dintr-o confirmare',
        text: 'Pe pagina Semnături alegi fișele de la mai mulți clienți și le semnezi cu un singur cod, primit pe emailul contului tău.',
      },
      {
        title: 'Fișe și declarații păstrate la dosar',
        text: 'Fișele semnate rămân la originalele lucrătorului, gata de arătat la control. Declarațiile semnate în portal după un accident intră în dosarul evenimentului.',
      },
    ],
    faq: [
      {
        q: 'Trebuie să instaleze lucrătorii ceva?',
        a: 'Nu. Primesc adresa portalului pe email sau prin SMS, o deschid în browserul telefonului și intră cu un cod, fără parolă.',
      },
      {
        q: 'Ce semnătură electronică folosiți?',
        a: 'O semnătură electronică avansată, pentru fișele de instruire, fișele de testare și declarațiile de accident.',
      },
      {
        q: 'Un lucrător nu are adresă de email. Poate semna?',
        a: 'Da. Pe planurile plătite primește invitația și codurile prin SMS, pe numărul din România trecut la el în aplicație.',
      },
      {
        q: 'Cum semnezi tu fișele?',
        a: 'Din pagina Semnături, unde vezi tot ce te așteaptă la toți clienții. Alegi rândurile și le semnezi cu un singur cod, primit pe emailul contului tău.',
      },
    ],
    related: ['accidente-de-munca', 'documente-ssm-su'],
  },
  {
    slug: 'accidente-de-munca',
    href: '/functionalitati/accidente-de-munca/',
    name: 'Accidente de muncă',
    seoTitle: 'Dosarul de cercetare a accidentului de muncă | SSM Ușor',
    seoDescription:
      'Urmărești termenele pentru cercetarea accidentului de muncă, primești declarațiile semnate în portal și completezi FIAM cu datele din dosar.',
    h1: 'Dosarul de cercetare a accidentului.',
    lede: 'Vezi cine cercetează accidentul de muncă și ce termene ai de respectat. Victima și martorii semnează declarațiile pe telefon, iar aplicația completează FIAM cu datele din dosar.',
    stage: {
      kind: 'browser',
      screen: 'workAccidents',
      alt: 'Dosarul unui accident de muncă: pașii cercetării, starea și termenul fiecăruia, cu declarațiile victimei și ale martorei',
    },
    bandLabel: 'Cum merge cercetarea',
    bandOrdered: true,
    bandItems: [
      {
        mark: 'accidents',
        title: 'Din prima zi: traseu și termene',
        text: 'Pornești de la eveniment, iar aplicația propune comisia angajatorului sau ITM. Fiecare pas își arată termenul în dosar.',
      },
      {
        mark: 'portalStatement',
        title: 'În teren: declarații și CI din portal',
        text: 'Victima și martorii scriu declarația de pe telefon și fotografiază buletinul. Semnează cu un cod primit pe email sau prin SMS.',
      },
      {
        mark: 'kept',
        title: 'La predare: dosar cu opis și FIAM',
        text: 'Fiecare act semnat intră numerotat în opis. FIAM pornește din datele dosarului, gata de verificat și de semnat.',
      },
    ],
    spotlight: {
      kind: 'phone',
      title: 'Martorul scrie și semnează de pe telefon.',
      text: 'Declarația se completează pe formularul legal, cu datele lucrătorului deja puse. Ca membru al comisiei, o contrasemnezi cu „Pune în dosar”, iar ea intră direct în opis.',
      points: [
        'Fără parolă și fără nimic de instalat: intră cu un cod primit pe email sau prin SMS.',
        'Buletinul fotografiat completează seria și numărul, iar codul primit confirmă semnătura.',
        'Fiecare își descarcă din portal propria declarație. Victima găsește acolo și FIAM, după avizarea la ITM, iar procesul\u2011verbal când e singura victimă.',
      ],
      screen: 'phonePortalStatement',
      alt: 'Declarația unei martore despre eveniment, deschisă în portal pe telefon, cu datele ei deja completate',
    },
    gridTitle: 'Ce documente pornesc gata completate',
    gridIntro:
      'Fiecare act pornește cu datele clientului, ale lucrătorului și ale evenimentului. Îl modifici în editor și îl descarci în Word sau PDF.',
    gridItems: [
      {
        title: 'Comunicare și notă de constatare',
        text: 'Comunicarea evenimentului pornește cu firma, locul și ora deja puse, iar tu o trimiți la ITM. Nota de constatare de la fața locului pornește din aceleași date.',
      },
      {
        title: 'Declarații semnate electronic',
        text: 'Declarațiile vin din portal cu semnătură electronică avansată. Pe cele date pe hârtie le încarci, iar aplicația pregătește copia tehnoredactată.',
      },
      {
        title: 'Proces\u2011verbal de cercetare',
        text: 'Pe traseul angajatorului, procesul\u2011verbal pornește cu datele din dosar, pe capitolele cerute de lege. Tu completezi constatările comisiei, apoi trimiți dosarul la avizare.',
      },
      {
        title: 'FIAM și opis complet',
        text: 'FIAM pornește din datele dosarului, cu secțiunile modelului în ordine. Opisul listează fiecare act, gata pentru avizarea la ITM.',
      },
    ],
    faq: [
      {
        q: 'Cine cercetează accidentul: comisia angajatorului sau ITM?',
        a: 'Aplicația îți propune traseul după urmările evenimentului, conform Legii\u00a0nr.\u00a0319/2006 și H.G.\u00a0nr.\u00a01425/2006, iar tu îl confirmi sau îl schimbi. Pe traseul angajatorului scrii procesul\u2011verbal în aplicație, iar pe traseul ITM încarci procesul\u2011verbal primit de la inspector.',
      },
      {
        q: 'Cum semnează martorii declarația de pe telefon?',
        a: 'Primesc cererea în portal, completează declarația și fotografiază buletinul ca seria și numărul să se completeze singure. Semnează cu un cod primit pe email sau prin SMS, fără parolă și fără nimic de instalat.',
      },
      {
        q: 'Pot modifica documentele înainte de semnare?',
        a: 'Da. Comunicarea, nota de constatare, procesul\u2011verbal de cercetare și FIAM pornesc cu datele clientului și ale evenimentului deja puse, iar tu le modifici în editor și le descarci în Word sau PDF.',
      },
      {
        q: 'Ce faci cu un accident ușor?',
        a: 'Îl comunici ca pe orice eveniment, iar aplicația îl trece în registrul de evidență, fără cercetare și fără FIAM.',
      },
    ],
    related: ['documente-ssm-su', 'portal-instruiri'],
  },
  {
    slug: 'import-ai',
    href: '/functionalitati/import-ai/',
    name: 'Import AI din documente vechi',
    seoTitle: 'Digitalizare dosare SSM și fișe de instruire | SSM Ușor',
    seoDescription:
      'Încarci dosare SSM în Word sau PDF și fotografii ale fișelor de instruire. Verifici datele citite de AI înainte să imporți lucrătorii și instruirile lor.',
    h1: 'Imporți dosare SSM cu AI.',
    lede: 'Încarci documente Word, PDF-uri și fotografii ale fișelor de instruire scrise de mână. Aplicația citește datele firmei, posturile și numele lucrătorilor. Le verifici înainte de import.',
    stage: {
      kind: 'import',
      label: 'Fișele de instruire de pe hârtie devin lista de lucrători din aplicație',
      screen: 'importEmployees',
      alt: 'Lucrătorii unui client, creați din fișele de instruire, cu instruirile SSM și SU de pe fișe',
    },
    bandLabel: 'Ce citește importul AI',
    bandItems: [
      {
        mark: 'documents',
        title: 'Dosare Word, PDF și poze',
        text: 'Încarci fișiere, un folder sau o arhivă ZIP, în Word, PDF sau fotografii. Un fișier ales de două ori se citește o singură dată.',
      },
      {
        mark: 'sheets',
        title: 'Fișe scrise de mână',
        text: 'Fotografiezi fișele de instruire în orice ordine sau le încarci scanate. Scrisul de mână e citit și pus pe lucrători, cu instruirile lor.',
      },
      {
        mark: 'review',
        title: 'Verifici înainte de salvare',
        text: 'Deschizi pasajul din document sau locul de pe fotografie din care a fost citită o valoare. O corectezi, apoi confirmi.',
      },
    ],
    spotlight: {
      kind: 'browser',
      title: 'Tu verifici, secțiune cu secțiune.',
      text: 'Propunerea e împărțită pe secțiuni: identitatea clientului, punctele de lucru, posturile, responsabilii, instruirea și apărarea împotriva incendiilor. Clientul se creează doar când confirmi.',
      points: [
        'Datele firmei, punctele de lucru, posturile și persoanele cu atribuții, citite din documentație.',
        'Instrucțiunile proprii SSM și SU și evaluările de risc intră în biblioteca ta.',
        'Instruirile făcute pe hârtie rămân făcute: lucrătorii nu reiau instruirea la angajare și nici testul.',
      ],
      screen: 'importReview',
      alt: 'Verificarea datelor preluate din dosarul unui client, secțiune cu secțiune',
    },
    gridTitle: 'Ce preia importul AI',
    gridIntro:
      'Din dosarul unui client faci un client în aplicație, cu lucrătorii și istoricul lor. Tu hotărăști ce se preia.',
    gridItems: [
      {
        title: 'Firme și angajați din dosare vechi',
        text: 'Din documentație vin datele firmei și ale punctelor de lucru, iar din fișele de instruire vin lucrătorii. Pornești din Clienți, cu Adaugă cu AI.',
      },
      {
        title: 'Istoric de instruiri păstrat',
        text: 'Datele instruirilor și testele de pe fișe intră la fiecare lucrător. Ce s-a făcut pe hârtie rămâne făcut și nu se reia.',
      },
      {
        title: 'Verificare pas cu pas înainte de import',
        text: 'Pe fotografia fișei, locul valorii citite rămâne luminat. Schimbările se salvează pe măsură ce lucrezi, dar nimic nu se aplică până nu confirmi.',
      },
      {
        title: 'Documente din surse amestecate',
        text: 'Documente Word, PDF-uri, fotografii JPG, PNG sau HEIC și scanări, într-un folder sau o arhivă ZIP. Arhiva o deschide aplicația, ca să vezi ce intră.',
      },
    ],
    faq: [
      {
        q: 'Ce pot încărca?',
        a: 'Documentația SSM și SU a clientului, în PDF sau Word, și fotografiile ori scanările fișelor de instruire. Poți trage un folder întreg sau o arhivă ZIP.',
      },
      {
        q: 'Se salvează ceva fără să verific?',
        a: 'Nu. Vezi ce s-a citit, corectezi și alegi ce se preia. Nimic nu intră în aplicație până nu confirmi.',
      },
      {
        q: 'Cât costă un import?',
        a: 'Citirile se plătesc în credite AI. Fiecare plan include credite în fiecare lună, iar la prima plată primești o singură dată credite de bun venit, care nu expiră. Dacă un import eșuează înainte de final, creditele lui se întorc.',
      },
      {
        q: 'Ce se întâmplă cu fișele semnate pe hârtie?',
        a: 'Rămân dovada instruirii. Datele și testele de pe ele trec la lucrători, iar ei nu reiau instruirea la angajare și nici testul.',
      },
    ],
    related: ['documente-ssm-su', 'portal-instruiri'],
  },
  {
    slug: 'legislatie',
    href: '/functionalitati/legislatie/',
    name: 'Legislație urmărită zilnic',
    seoTitle: 'Modificări legislative SSM și SU urmărite zilnic | SSM Ușor',
    seoDescription:
      'Compari textul vechi și cel nou al articolelor din legislația SSM și SU. Vezi pentru ce clienți trebuie să actualizezi documentele.',
    h1: 'Ce se schimbă în legislație?',
    lede: 'Aplicația verifică zilnic pe Portalul Legislativ actele citate în documentele tale de SSM și SU (PSI). Compari cele două versiuni ale articolului și vezi ce documente refaci pentru fiecare client.',
    stage: {
      kind: 'browser',
      screen: 'legislationDiff',
      alt: 'Pagina unei modificări: articolul schimbat, înainte și acum, și documentele de actualizat',
      atDiff: true,
    },
    bandLabel: 'De la lege la documente',
    bandItems: [
      {
        mark: 'legislation',
        title: 'Zilnic, din Portalul Legislativ',
        text: 'În fiecare dimineață, aplicația citește forma consolidată a fiecărui act urmărit. O formă nouă apare la Modificări.',
      },
      {
        mark: 'review',
        title: 'Înainte și acum',
        text: 'Articolul schimbat apare în două coloane. Cuvintele scoase sunt tăiate, iar cele adăugate sunt evidențiate.',
      },
      {
        mark: 'formats',
        title: 'Documentele, refăcute',
        text: 'Echipa SSM Ușor actualizează șabloanele atinse. Tu regenerezi documentele la toți clienții odată și emiți ciornele noi.',
      },
    ],
    spotlight: {
      kind: 'browser',
      title: 'Vezi ce acte urmărești și pe cine ating.',
      text: 'Fiecare act are domeniul lui, SSM, SU sau amândouă, și documentele care îl citează. Documentele de actualizat stau pe taburi separate, pentru SSM și pentru SU.',
      points: [
        'Urmărire zilnică din Portalul Legislativ, cu actul deschis dintr-un clic.',
        'Vezi exact ce s-a schimbat în text, cuvânt cu cuvânt.',
        'Afli ce clienți și ce documente trebuie refăcute.',
      ],
      screen: 'legislation',
      alt: 'Actele urmărite, cu domeniul, starea și documentele care le citează',
      wide: true,
    },
    gridTitle: 'De la schimbarea legii la documente noi',
    gridIntro:
      'Tu hotărăști când refaci documentele. Ce ai emis rămâne în vigoare până emiți versiunea nouă.',
    gridItems: [
      {
        title: 'Acte SSM și SU urmărite automat',
        text: 'Sunt urmărite actele normative citate în documentele aplicației. Pe tabul Acte urmărite vezi fiecare act, starea lui și documentele care îl citează.',
      },
      {
        title: 'Diferențe cuvânt cu cuvânt',
        text: 'Textul de înainte și cel de acum stau unul lângă altul. Vezi și forma consolidată nouă, cu actul care a modificat legea.',
      },
      {
        title: 'Clienți afectați identificați imediat',
        text: 'Pagina modificării îți spune câte documente sunt de actualizat și la câți clienți. Nu mai cauți prin dosare unde apare articolul.',
      },
      {
        title: 'Regenerare rapidă a documentelor',
        text: 'Cu Regenerează toate refaci deodată documentele unui tab. Ciornele editate de mână rămân neatinse, iar documentele emise primesc o ciornă nouă.',
      },
    ],
    faq: [
      {
        q: 'Ce acte urmăriți?',
        a: 'Actele normative citate în documentele pe care le generează aplicația, pentru SSM și pentru SU. Textele vin de pe Portalul Legislativ al Ministerului Justiției.',
      },
      {
        q: 'Se schimbă documentele fără mine?',
        a: 'Nu. Echipa SSM Ușor actualizează șabloanele atinse, iar tu hotărăști când regenerezi. Un document emis rămâne în vigoare până emiți ciorna nouă.',
      },
      {
        q: 'Ce se întâmplă cu ce am scris de mână într-un document?',
        a: 'O ciornă editată de mână nu e suprascrisă când regenerezi în bloc. Fereastra de confirmare îți spune dinainte care ciorne rămân neatinse.',
      },
      {
        q: 'Cât de des verificați?',
        a: 'O dată pe zi, dimineața devreme. O formă consolidată nouă apare la Modificări, cu articolele schimbate.',
      },
    ],
    related: ['documente-ssm-su', 'evaluare-riscuri'],
  },
  {
    slug: 'radar',
    href: '/functionalitati/radar/',
    name: 'Radar',
    seoTitle: 'Firme nou înființate pe județe | SSM Ușor',
    seoDescription:
      'Alegi județele în care lucrezi și vezi în Radar firmele înființate în ultimele 90 de zile. Poți pregăti o ofertă de servicii SSM și SU fără să copiezi datele firmei.',
    h1: 'Găsești clienți în zona ta.',
    lede: 'Radar îți arată firmele nou înființate și pe cele care angajează în apropiere. Pregătești oferta de servicii SSM și SU fără să copiezi datele firmei.',
    stage: {
      kind: 'browser',
      screen: 'radar',
      wide: true,
      alt: 'Harta firmelor noi din zona Clujului, alături de lista cu activitatea, distanța față de birou și datele de contact ale fiecărei firme',
    },
    bandLabel: 'De la căutare la ofertă',
    bandOrdered: true,
    bandItems: [
      {
        mark: 'radar',
        title: 'Cauți firme noi',
        text: 'Alegi județele în care lucrezi și apeși „Firme noi”. Vezi doar firmele înregistrate în ultimele 90 de zile.',
      },
      {
        mark: 'review',
        title: 'Alegi cui îi faci o ofertă',
        text: 'Vezi cu ce se ocupă firma, unde are sediul și cât de aproape e de biroul tău. Dacă a publicat un anunț de angajare, vezi și ce posturi oferă.',
      },
      {
        mark: 'formats',
        title: 'Începi oferta',
        text: 'Apeși „Adaugă la Oferte”. Radar completează denumirea și CUI-ul firmei, plus adresa și datele de contact disponibile.',
      },
    ],
    spotlight: {
      kind: 'browser',
      title: 'Cum filtrezi lista de firme?',
      text: 'Alegi județele în care lucrezi și distanța față de birou. De exemplu, poți vedea pe hartă doar firmele aflate pe o rază de 30 km, chiar dacă sunt în județe diferite.',
      points: [
        'Alegi ce urmărești, de la firme noi la achiziții publice.',
        'Poți schimba raza de căutare între 10 și 100 km.',
        'Distanța se măsoară în linie dreaptă, din centrul localității în care ai biroul.',
      ],
      screen: 'radarZone',
      alt: 'Zona și sursele din Radar, cu județul Cluj selectat și tipurile de semnale disponibile',
    },
    gridTitle: 'Ce afli din Radar?',
    gridIntro:
      'Dacă o firmă s-a înființat recent și deja angajează, vezi ambele informații pe același rând. Marcajul „Nou de la ultima vizită” îți arată ce a apărut între timp.',
    gridItems: [
      {
        title: 'Firme nou înființate',
        text: 'Vezi data înregistrării la ONRC și localitatea sediului. Când se cunoaște codul CAEN, vezi și activitatea principală.',
      },
      {
        title: 'Anunțuri de angajare',
        text: 'Dacă o firmă cu sediul în alt județ caută oameni în zona ta, vezi localitatea punctului de lucru și posturile anunțate la ANOFM.',
      },
      {
        title: 'Primii angajați',
        text: 'Vezi ce firme au declarat cel puțin un angajat în ultimul bilanț anual și niciunul în cel anterior.',
      },
      {
        title: 'Achiziții publice',
        text: 'Vezi ce instituții publice au cumpărat servicii SSM sau SU prin SEAP în ultimele 12 luni.',
      },
    ],
    faq: [
      {
        q: 'Cine poate folosi Radar?',
        a: 'Doar administratorii organizației pot folosi Radar. Îl poți încerca în perioada de probă, apoi îl ai pe planurile Profesional și Enterprise.',
      },
      {
        q: 'Găsesc un număr de telefon pentru fiecare firmă?',
        a: 'Nu întotdeauna. Radar afișează telefonul, adresa de e-mail și site-ul când le găsește în surse publice. Poți căuta firma pe Google direct din listă.',
      },
      {
        q: 'Cum știu dacă avem deja o ofertă pentru o firmă?',
        a: 'Radar verifică firma după CUI. Dacă apare marcajul „În Oferte”, poți deschide oferta direct din listă. Vezi și dacă firma îți este deja client.',
      },
      {
        q: 'Firma primește un mesaj când o adaug la Oferte?',
        a: 'Nu. Radar salvează oferta în contul tău fără să trimită vreun mesaj firmei.',
      },
    ],
    related: ['import-ai', 'documente-ssm-su'],
  },
];

export function featureMenuItem(slug: FeatureSlug): FeatureMenuItem {
  return featureMenuItems.find((item) => item.slug === slug)!;
}
