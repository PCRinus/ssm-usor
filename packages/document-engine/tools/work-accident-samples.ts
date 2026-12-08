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
  lastTrainingOn: '2026-10-05',
  authorization: null,
  consequence: 'temporary_incapacity',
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
    date: '2026-12-03',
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
    pageCount: 2,
    workplace: 'curtea Imobiliara Nord S.R.L.',
    text: 'Pe 3 decembrie 2026, în jurul orei 10:40, livram colete la sediul Imobiliara Nord S.R.L. Am oprit autoutilitara lângă rampa de descărcare și am coborât coletul cu rampa hidraulică.\nCând am făcut un pas înapoi ca să închid ușa, am călcat în gura de scurgere din spatele mașinii, care nu avea capac. Nu am văzut-o, pentru că era acoperită de frunze. Am căzut și m-am lovit la glezna dreaptă.\nColegul meu, Daniel Stan, a sunat la 112 și am fost dus la spital.',
    certifiedBy: 'Cristina Dobre',
  },
  report: {
    to: '2026-12-12',
    place:
      'Curtea interioară a Imobiliara Nord S.R.L., betonată, cu o rampă de descărcare. La 1,5 m de rampă se află o gură de scurgere de 40 × 40 cm.',
    howItHappened:
      'La coborârea ultimului colet, victima a pășit înapoi și a căzut cu piciorul drept în gura de scurgere neacoperită.',
    workAccident: true,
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
    date: '2026-12-15',
    recipient: 'Inspectoratul Teritorial de Muncă Cluj',
    items: [
      {
        title: 'Dosarul de cercetare a accidentului de muncă suferit de Andrei Mihăilescu',
      },
    ],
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
  lastTrainingOn: null,
  consequence: 'unknown',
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
    },
  ],
  commission: { members: [] },
};

export const workAccidentSamples = () => [
  { label: 'short', data: buildWorkAccidentDocumentData(fullContext) },
  { label: 'long', data: buildWorkAccidentDocumentData(sparseContext) },
];
