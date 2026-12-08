import {
  buildWorkAccidentDocumentData,
  type WorkAccidentDocumentContext,
  type WorkAccidentEmployer,
  type WorkAccidentVictim,
} from '../src/work-accidents';

const client: WorkAccidentEmployer = {
  legalName: 'Rapid Livrări S.R.L.',
  address: 'Str. Fabricii nr. 12, Cluj-Napoca, jud. Cluj',
  phone: '0264 555 010',
  cui: 'RO40123456',
  registrationNumber: 'J12/1234/2019',
  caen: '5320',
  representativeName: 'Elena Rusu',
  representativeRole: 'Administrator',
  ssmAuthorization: null,
};

const yardOwner: WorkAccidentEmployer = {
  legalName: 'Imobiliara Nord S.R.L.',
  address: 'Bd. Muncii nr. 80, Cluj-Napoca, jud. Cluj',
  phone: '0264 555 777',
  cui: 'RO30987654',
  registrationNumber: 'J12/987/2012',
  caen: '6820',
  representativeName: 'Mihai Oprea',
  representativeRole: 'Director general',
  ssmAuthorization: null,
};

const andrei: WorkAccidentVictim = {
  lastName: 'Mihăilescu',
  firstName: 'Andrei',
  employerName: 'Rapid Livrări S.R.L.',
  registeredBy: 'Rapid Livrări S.R.L.',
  citizenship: 'română',
  birthDate: '1992-04-17',
  maritalStatus: 'married',
  childrenInCare: 2,
  minorChildren: 2,
  otherDependants: 0,
  domicile: 'Str. Observatorului nr. 7, bl. C2, ap. 14, Cluj-Napoca, jud. Cluj',
  workplace: 'Depozitul Rapid Livrări, Str. Fabricii nr. 12, Cluj-Napoca',
  baseProfession: 'Lucrător comercial',
  occupation: 'Curier',
  corCode: '962101',
  firstEmployedOn: '2012-09-01',
  occupationSince: '2019-03-01',
  workplaceSince: '2021-06-14',
  lastTrainingOn: '2026-10-05',
  authorization: null,
  consequence: 'temporary_incapacity',
  injury: 'fractură închisă a gleznei drepte',
  hospital: 'Spitalul Clinic Județean de Urgență Cluj',
  diedAt: null,
  invalidityDecision: null,
};

export const fullContext: WorkAccidentDocumentContext = {
  branding: true,
  organization: { legalName: 'Prevenire Plus S.R.L.' },
  client,
  route: 'commission',
  event: {
    kind: 'accident',
    date: '2026-12-03',
    time: '10:40',
    county: 'Cluj',
    locality: 'Cluj-Napoca',
    place: {
      name: 'curtea Imobiliara Nord S.R.L.',
      address: 'Bd. Muncii nr. 80, Cluj-Napoca, jud. Cluj',
      exactPlace: 'lângă rampa de descărcare, la gura de scurgere fără capac',
    },
    placeOwner: yardOwner,
    description:
      'În timp ce descărca un colet din autoutilitara firmei, curierul Andrei Mihăilescu a pășit înapoi și a căzut cu piciorul drept în gura de scurgere din curte, al cărei capac lipsea. Cauza prezumtivă: gura de scurgere neacoperită și nesemnalizată.',
  },
  victims: [andrei],
  commission: {
    decisionNumber: '27',
    decisionDate: '2026-12-03',
    members: [
      {
        name: 'Ioana Petrescu',
        jobTitle: 'Șef depozit',
        employer: 'Rapid Livrări S.R.L.',
        chair: true,
      },
      {
        name: 'Radu Tănase',
        jobTitle: 'Coordonator transport',
        employer: 'Rapid Livrări S.R.L.',
        chair: false,
      },
      {
        name: 'Cristina Dobre',
        jobTitle: 'Inspector de securitate și sănătate în muncă',
        employer: 'Prevenire Plus S.R.L.',
        chair: false,
      },
    ],
  },
  communication: {
    number: '1',
    date: '2026-12-03',
    communicatorName: 'Elena Rusu',
    communicatorRole: 'Administrator',
  },
  sceneNote: {
    date: '2026-12-03',
    time: '12:15',
    authorName: 'Cristina Dobre',
    authorRole: 'Inspector SSM, Prevenire Plus S.R.L.',
    victimPosition:
      'Victima a fost găsită așezată pe marginea gurii de scurgere, cu piciorul drept în interior, la circa 1,5 m în spatele autoutilitarei.',
    protectiveEquipment:
      'Victima purta încălțăminte de protecție, vestă reflectorizantă și mănuși, conform listei de echipament individual de protecție.',
    workEquipment:
      'Autoutilitara Ford Transit CJ-12-RAP, cu rampa hidraulică în stare de funcționare. Capacul metalic al gurii de scurgere lipsea și nu se afla în curte.',
    trainingSheets:
      'Fișa de instruire individuală este ținută electronic în SSM Ușor; ultima instruire periodică, din 05.10.2026, este semnată.',
    findings:
      'Gura de scurgere, de 40 × 40 cm și adâncă de 60 cm, nu era acoperită, semnalizată sau îngrădită. Zona era iluminată natural.',
    documentsAndSamples:
      'Foaia de parcurs a autoutilitarei din 03.12.2026 (copie); 6 fotografii ale locului.',
    otherClues: null,
    witnesses:
      'Vasile Pop, magazioner, Imobiliara Nord S.R.L.\nDaniel Stan, curier, Rapid Livrări S.R.L.',
  },
  sceneChanges: {
    date: '2026-12-03',
    reasons:
      'Autoutilitara a fost mutată pentru a permite accesul ambulanței, iar gura de scurgere a fost îngrădită pentru a nu se mai produce alte accidentări.',
    changes: [
      {
        description: 'Autoutilitara CJ-12-RAP a fost mutată cu 6 m spre poartă.',
        when: '03.12.2026, 10:55',
        by: 'Daniel Stan, curier',
      },
      {
        description: 'Gura de scurgere a fost îngrădită cu bandă de avertizare și două conuri.',
        when: '03.12.2026, 11:10',
        by: 'Vasile Pop, magazioner',
      },
    ],
    sketchesAndPhotos:
      'Înainte de mutarea autoutilitarei s-au făcut 4 fotografii, anexate la dosar.',
    objects: null,
  },
  statement: {
    declarant: {
      lastName: 'Mihăilescu',
      firstName: 'Andrei',
      fatherFirstName: 'Gheorghe',
      motherFirstName: 'Maria',
      birthLocality: 'Turda',
      birthCounty: 'Cluj',
      birthDate: '1992-04-17',
      domicile: {
        county: 'Cluj',
        locality: 'Cluj-Napoca',
        sector: null,
        street: 'Observatorului',
        number: '7',
        block: 'C2',
        entrance: '1',
        floor: '3',
        apartment: '14',
      },
      identityDocument: {
        type: 'ci',
        series: 'CJ',
        number: '123456',
        issuedBy: 'SPCLEP Cluj-Napoca',
        issuedOn: '2020-05-11',
      },
      cnp: '1920417125791',
      profession: 'Lucrător comercial',
      employer: 'Rapid Livrări S.R.L.',
      employedSince: '2021-06-14',
      jobTitle: 'Curier',
    },
    takenOn: '2026-12-04',
    takenBy: 'Cristina Dobre',
    badge: '17/2026',
    pageCount: 2,
    workplace: 'curtea Imobiliara Nord S.R.L.',
    workplaceAddress: 'Bd. Muncii nr. 80, Cluj-Napoca',
    involved: null,
    text: 'Pe 3 decembrie 2026, în jurul orei 10:40, livram colete la sediul Imobiliara Nord S.R.L. Am oprit autoutilitara lângă rampa de descărcare și am coborât coletul cu rampa hidraulică.\nCând am făcut un pas înapoi ca să închid ușa, am călcat în gura de scurgere din spatele mașinii, care nu avea capac. Nu am văzut-o, pentru că era acoperită de frunze. Am căzut și m-am lovit la glezna dreaptă.\nColegul meu, Daniel Stan, a sunat la 112 și am fost dus la spital.',
    certifiedBy: 'Cristina Dobre',
  },
  report: {
    number: '31',
    date: '2026-12-12',
    firstInvestigators: null,
    from: '2026-12-03',
    to: '2026-12-12',
    where: 'sediul Rapid Livrări S.R.L. și curtea Imobiliara Nord S.R.L.',
    extensionReasons: null,
    place:
      'Curtea interioară a Imobiliara Nord S.R.L., betonată, cu o rampă de descărcare. La 1,5 m de rampă se află o gură de scurgere de 40 × 40 cm.',
    equipment:
      'Autoutilitara Ford Transit CJ-12-RAP, cu rampă hidraulică, ITP valabilă până la 14.05.2027.',
    circumstances:
      'Curierul livra 3 colete conform foii de parcurs. Livrarea în curte era obișnuită, de două ori pe săptămână.',
    howItHappened:
      'La coborârea ultimului colet, victima a pășit înapoi și a căzut cu piciorul drept în gura de scurgere neacoperită.',
    consequences: 'Fractură închisă a gleznei drepte, cu incapacitate temporară de muncă.',
    cause: 'Gura de scurgere din curte nu era acoperită, semnalizată sau îngrădită.',
    otherCauses: null,
    otherFindings: null,
    responsible: null,
    sanctionProposals: null,
    criminalProposals: 'Nu este cazul.',
    workAccident: true,
    character:
      'Evenimentul a avut loc în timpul îndeplinirii îndatoririlor de serviciu și este accident de muncă cu incapacitate temporară de muncă, conform art. 5 lit. g) din Legea 319/2006.',
    registration: null,
    measures: [
      {
        measure:
          'Instruirea suplimentară a curierilor privind riscurile din zonele de descărcare ale clienților.',
        deadline: '20.12.2026',
        responsible: 'Ioana Petrescu',
      },
      {
        measure: 'Revizuirea evaluării riscurilor pentru postul de curier.',
        deadline: '31.12.2026',
        responsible: 'Elena Rusu',
      },
    ],
    reportingDeadline: '15.01.2027',
    copies: null,
  },
  dossier: {
    documents: [
      { title: 'Opisul actelor', annex: null, pages: 1 },
      { title: 'Procesul-verbal de cercetare', annex: null, pages: 6 },
      { title: 'Decizia de numire a comisiei de cercetare', annex: '1', pages: 2 },
      { title: 'Nota de constatare la fața locului', annex: '2', pages: 3 },
      { title: 'Declarația accidentatului, cu forma tehnoredactată', annex: '3', pages: 4 },
      { title: 'Fotografii ale locului, cu explicații', annex: '4', pages: 3 },
    ],
  },
  letter: {
    number: '412',
    date: '2026-12-15',
    recipient: 'Inspectoratul Teritorial de Muncă Cluj',
    recipientAddress: 'Str. Constanța nr. 12, Cluj-Napoca, jud. Cluj',
    attention: null,
    subject: 'dosarul de cercetare a accidentului de muncă din 03.12.2026',
    items: [
      {
        title: 'Dosarul de cercetare a accidentului de muncă suferit de Andrei Mihăilescu',
        pages: 19,
      },
    ],
    purpose: 'Vă rugăm să avizați dosarul, conform art. 125 alin. (1) din H.G. 1425/2006.',
    preparedBy: 'Cristina Dobre, Prevenire Plus S.R.L., 0740 000 111',
  },
};

const unknownFacts: WorkAccidentVictim = {
  ...andrei,
  citizenship: null,
  birthDate: null,
  maritalStatus: null,
  childrenInCare: null,
  minorChildren: null,
  otherDependants: null,
  domicile: null,
  workplace: null,
  baseProfession: null,
  occupation: null,
  corCode: null,
  firstEmployedOn: null,
  occupationSince: null,
  workplaceSince: null,
  lastTrainingOn: null,
  consequence: 'unknown',
  injury: null,
  hospital: null,
};

// Every fact a case can lack is missing, and four victims open a second block of annex 13.
export const sparseContext: WorkAccidentDocumentContext = {
  branding: false,
  organization: fullContext.organization,
  route: 'itm',
  client: {
    ...client,
    address: null,
    phone: null,
    cui: null,
    registrationNumber: null,
    caen: null,
    representativeName: null,
    representativeRole: null,
  },
  event: {
    ...fullContext.event,
    county: null,
    locality: null,
    place: { name: 'depozitul din Str. Fabricii nr. 12', address: null, exactPlace: null },
    placeOwner: null,
    description: null,
  },
  victims: [
    unknownFacts,
    { ...unknownFacts, lastName: 'Stan', firstName: 'Daniel' },
    {
      ...unknownFacts,
      lastName: 'Pop',
      firstName: 'Vasile',
      employerName: 'Imobiliara Nord S.R.L.',
      registeredBy: 'Imobiliara Nord S.R.L.',
    },
    {
      ...unknownFacts,
      lastName: 'Georgescu-Vlădulescu',
      firstName: 'Ana-Maria',
      consequence: 'death',
      diedAt: { date: '2026-12-04', time: null },
    },
  ],
  commission: { decisionNumber: null, decisionDate: null, members: [] },
};

export const workAccidentSamples = () => [
  { label: 'short', data: buildWorkAccidentDocumentData(fullContext) },
  { label: 'long', data: buildWorkAccidentDocumentData(sparseContext) },
];
