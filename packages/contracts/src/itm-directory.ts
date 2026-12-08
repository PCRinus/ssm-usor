import type { CountyCode } from './counties';

export interface ItmDirectoryEntry {
  readonly name: string;
  readonly website: string;
  readonly eventFormUrl: string | null;
  readonly eventFormNeedsEmployerAccount: boolean;
  readonly registryAddress: string;
  readonly registryEmail: string;
  readonly eventEmail: string | null;
  readonly registryPhone: string;
  readonly eventPhone: string | null;
}

type ItmContacts = Pick<ItmDirectoryEntry, 'registryAddress' | 'registryEmail' | 'registryPhone'> &
  Partial<
    Omit<
      ItmDirectoryEntry,
      'name' | 'website' | 'registryAddress' | 'registryEmail' | 'registryPhone'
    >
  >;

function siamc(countySlug: string): string {
  return `https://www.inspectiamuncii.ro/web/itm-${countySlug}/zona-privata-angajator-comunicare-eveniment`;
}

function inspectorate(name: string, website: string, contacts: ItmContacts): ItmDirectoryEntry {
  return {
    name,
    website,
    eventFormUrl: null,
    eventFormNeedsEmployerAccount: false,
    eventEmail: null,
    eventPhone: null,
    ...contacts,
  };
}

export const itmDirectory: Readonly<Record<CountyCode, ItmDirectoryEntry>> = {
  AB: inspectorate('Inspectoratul Teritorial de Muncă Alba', 'https://www.itmalba.ro/ro/', {
    eventFormUrl: siamc('alba'),
    eventFormNeedsEmployerAccount: true,
    registryAddress: 'Str. Frederik Mistral nr. 7, Alba Iulia, 510110',
    registryEmail: 'itmalba@itmalba.ro',
    registryPhone: '0258 818 591',
  }),
  AR: inspectorate('Inspectoratul Teritorial de Muncă Arad', 'https://www.itmarad.ro/ro/', {
    eventFormUrl: siamc('arad'),
    registryAddress: 'Str. Episcopiei nr. 11–13, Arad, 310010',
    registryEmail: 'itmarad@itmarad.ro',
    registryPhone: '0257 257 251',
  }),
  AG: inspectorate('Inspectoratul Teritorial de Muncă Argeș', 'https://www.itmarges.ro/ro/', {
    eventFormUrl: siamc('arges'),
    registryAddress: 'Bd. Republicii nr. 11, Pitești, 110062',
    registryEmail: 'itmarges@itmarges.ro',
    registryPhone: '0248 223 408',
  }),
  BC: inspectorate(
    'Inspectoratul Teritorial de Muncă Bacău',
    'https://www.inspectiamuncii.ro/web/itm-bacau',
    {
      eventFormUrl: siamc('bacau'),
      // The national directory lists the postcode alongside nr. 78, while ITM Bacău lists nr. 63A.
      registryAddress: 'Str. Ioniță Sandu Sturza nr. 63A, Bacău, 600269',
      registryEmail: 'itmbacau@itmbacau.ro',
      registryPhone: '0234 581 800',
    }
  ),
  BH: inspectorate('Inspectoratul Teritorial de Muncă Bihor', 'https://www.itmbihor.ro/ro/', {
    eventFormUrl: siamc('bihor'),
    registryAddress: 'Str. Armatei Române nr. 1B, Oradea, 410087',
    registryEmail: 'itmbihor@itmbihor.ro',
    registryPhone: '0259 437 804',
  }),
  BN: inspectorate(
    'Inspectoratul Teritorial de Muncă Bistrița-Năsăud',
    'https://www.itmbistrita.ro/ro/',
    {
      eventFormUrl: siamc('bistrita-nasaud'),
      registryAddress: 'Str. Constantin Roman Vivu nr. 60–64, Bistrița, 420024',
      registryEmail: 'itmbistrita@itmbistrita.ro',
      registryPhone: '0263 235 054',
    }
  ),
  BT: inspectorate('Inspectoratul Teritorial de Muncă Botoșani', 'https://itmbotosani.ro/ro/', {
    eventFormUrl: siamc('botosani'),
    registryAddress: 'Aleea General Gheorghe Avrămescu nr. 26A, Botoșani, 710061',
    registryEmail: 'itmbotosani@itmbotosani.ro',
    registryPhone: '0231 514 854',
  }),
  BV: inspectorate('Inspectoratul Teritorial de Muncă Brașov', 'https://www.itmbrasov.ro/ro/', {
    eventFormUrl: siamc('brasov'),
    registryAddress: 'Str. Ion Rațiu nr. 17, Brașov, 500080',
    registryEmail: 'itmbrasov@itmbrasov.ro',
    registryPhone: '0268 472 200',
  }),
  BR: inspectorate(
    'Inspectoratul Teritorial de Muncă Brăila',
    'https://www.inspectiamuncii.ro/web/itm-braila',
    {
      eventFormUrl: siamc('braila'),
      registryAddress: 'Str. Dimitrie Bolintineanu nr. 7, Brăila, 810022',
      registryEmail: 'itmbraila@itmbraila.ro',
      registryPhone: '0239 611 586',
    }
  ),
  B: inspectorate(
    'Inspectoratul Teritorial de Muncă al Municipiului București',
    'https://www.itmbucuresti.ro/ro/',
    {
      eventFormUrl: siamc('bucuresti'),
      registryAddress: 'Str. Radu Vodă nr. 26–26A, Sector 4, București, 040275',
      registryEmail: 'itmbucuresti@itmbucuresti.ro',
      registryPhone: '021 330 16 16',
    }
  ),
  BZ: inspectorate('Inspectoratul Teritorial de Muncă Buzău', 'https://www.itmbuzau.ro/ro/', {
    eventFormUrl: siamc('buzau'),
    registryAddress: 'Str. Mesteacănului nr. 43, Buzău, 120099',
    registryEmail: 'itmbuzau@itmbuzau.ro',
    registryPhone: '0238 713 047',
  }),
  CS: inspectorate(
    'Inspectoratul Teritorial de Muncă Caraș-Severin',
    'https://www.itmcaras.ro/ro/',
    {
      eventFormUrl: siamc('caras-severin'),
      registryAddress: 'Str. Traian Lalescu nr. 22, Reșița, 320050',
      registryEmail: 'itmcaras@itmcaras.ro',
      registryPhone: '0255 214 419',
    }
  ),
  CL: inspectorate('Inspectoratul Teritorial de Muncă Călărași', 'https://www.itmcalarasi.ro/ro/', {
    eventFormUrl: siamc('calarasi'),
    registryAddress: 'Str. Flacăra nr. 109, Călărași, 910002',
    registryEmail: 'itmcalarasi@itmcalarasi.ro',
    registryPhone: '0242 306 350',
  }),
  CJ: inspectorate('Inspectoratul Teritorial de Muncă Cluj', 'https://www.itmcluj.ro/ro/', {
    eventFormUrl: siamc('cluj'),
    registryAddress: 'Str. George Coșbuc nr. 2, Cluj-Napoca, 400375',
    registryEmail: 'itmcluj@itmcluj.ro',
    registryPhone: '0264 598 407',
  }),
  CT: inspectorate(
    'Inspectoratul Teritorial de Muncă Constanța',
    'https://www.itmconstanta.ro/ro/',
    {
      eventFormUrl: siamc('constanta'),
      registryAddress: 'Str. Decebal nr. 13C, Constanța, 900665',
      registryEmail: 'itmconstanta@itmconstanta.ro',
      eventEmail: 'itmconstanta@itmconstanta.ro',
      registryPhone: '0241 481 309',
    }
  ),
  CV: inspectorate('Inspectoratul Teritorial de Muncă Covasna', 'https://www.itmcovasna.ro/ro/', {
    eventFormUrl: siamc('covasna'),
    registryAddress: 'Str. Muncitorilor nr. 12–14, Sfântu Gheorghe, 520032',
    registryEmail: 'itmcovasna@itmcovasna.ro',
    registryPhone: '0267 310 598',
  }),
  DB: inspectorate(
    'Inspectoratul Teritorial de Muncă Dâmbovița',
    'https://www.itmdambovita.ro/ro/',
    {
      eventFormUrl: siamc('dambovita'),
      registryAddress: 'Str. Revoluției nr. 8, Târgoviște, 130110',
      registryEmail: 'itmdambovita@itmdambovita.ro',
      registryPhone: '0245 612 021',
    }
  ),
  DJ: inspectorate('Inspectoratul Teritorial de Muncă Dolj', 'https://www.itmdolj.ro/', {
    eventFormUrl: siamc('dolj'),
    registryAddress: 'Str. Nicolae Bălcescu nr. 51, Craiova, 200676',
    registryEmail: 'itmdolj@itmdolj.ro',
    registryPhone: '0251 406 710',
  }),
  GL: inspectorate(
    'Inspectoratul Teritorial de Muncă Galați',
    'https://www.inspectiamuncii.ro/web/itm-galati',
    {
      eventFormUrl: siamc('galati'),
      registryAddress: 'Str. Regiment 11 Siret nr. 46A, Galați, 800302',
      registryEmail: 'itmgalati@itmgalati.ro',
      registryPhone: '0336 880 170',
      eventPhone: '0793 944 405',
    }
  ),
  GR: inspectorate('Inspectoratul Teritorial de Muncă Giurgiu', 'https://www.itmgiurgiu.ro/ro/', {
    eventFormUrl: siamc('giurgiu'),
    registryAddress: 'Bd. Independenței, bl. 111, sc. C, parter și mezanin, Giurgiu, 080127',
    registryEmail: 'itmgiurgiu@itmgiurgiu.ro',
    registryPhone: '0246 218 754',
  }),
  GJ: inspectorate('Inspectoratul Teritorial de Muncă Gorj', 'https://www.itmgorj.ro/ro/', {
    eventFormUrl: siamc('gorj'),
    registryAddress: 'Str. 14 Octombrie nr. 154, Târgu Jiu, 210164',
    registryEmail: 'itmgorj@itmgorj.ro',
    registryPhone: '0253 237 933',
  }),
  HR: inspectorate('Inspectoratul Teritorial de Muncă Harghita', 'https://www.itmharghita.ro/ro/', {
    eventFormUrl: siamc('harghita'),
    registryAddress: 'Str. Kossuth Lajos nr. 26, Miercurea-Ciuc, 530230',
    registryEmail: 'itmharghita@itmharghita.ro',
    registryPhone: '0266 371 141',
  }),
  HD: inspectorate(
    'Inspectoratul Teritorial de Muncă Hunedoara',
    'https://www.itmhunedoara.ro/ro/',
    {
      eventFormUrl: siamc('hunedoara'),
      registryAddress: 'Str. Aleea Muncii nr. 2, Deva, 330094',
      registryEmail: 'itmhunedoara@itmhunedoara.ro',
      registryPhone: '0254 216 157',
    }
  ),
  IL: inspectorate('Inspectoratul Teritorial de Muncă Ialomița', 'https://www.itmialomita.ro/ro/', {
    eventFormUrl: siamc('ialomita'),
    registryAddress: 'Str. Constantin Dobrogeanu Gherea nr. 1A, Slobozia, 920033',
    registryEmail: 'itmialomita@itmialomita.ro',
    registryPhone: '0243 215 146',
  }),
  IS: inspectorate('Inspectoratul Teritorial de Muncă Iași', 'https://www.itmiasi.ro/ro/', {
    eventFormUrl: siamc('iasi'),
    registryAddress: 'Șos. Moara de Foc nr. 31, Iași, 700520',
    registryEmail: 'itmiasi@itmiasi.ro',
    eventEmail: 'itmiasi@itmiasi.ro',
    registryPhone: '0232 257 100',
  }),
  IF: inspectorate(
    'Inspectoratul Teritorial de Muncă Ilfov',
    'https://www.inspectiamuncii.ro/web/itm-ilfov',
    {
      eventFormUrl: siamc('ilfov'),
      registryAddress: 'Calea Giulești nr. 6–8, Sector 6, București, 060274',
      registryEmail: 'itmilfov@itmilfov.ro',
      registryPhone: '021 316 25 60',
    }
  ),
  MM: inspectorate(
    'Inspectoratul Teritorial de Muncă Maramureș',
    'https://www.inspectiamuncii.ro/web/itm-maramures',
    {
      eventFormUrl: siamc('maramures'),
      registryAddress: 'Str. George Coșbuc nr. 50, Baia Mare, 430032',
      registryEmail: 'itmmaramures@itmmaramures.ro',
      registryPhone: '0262 218 921',
    }
  ),
  MH: inspectorate('Inspectoratul Teritorial de Muncă Mehedinți', 'https://itmmehedinti.ro/ro/', {
    eventFormUrl: siamc('mehedinti'),
    registryAddress: 'Bd. Carol I nr. 3, Drobeta-Turnu Severin, 220099',
    registryEmail: 'itmmehedinti@itmmehedinti.ro',
    registryPhone: '0252 314 907',
  }),
  MS: inspectorate('Inspectoratul Teritorial de Muncă Mureș', 'https://www.itmmures.ro/ro/', {
    eventFormUrl: siamc('mures'),
    registryAddress: 'Str. Iuliu Maniu nr. 2, Târgu Mureș, 540027',
    registryEmail: 'itmmures@itmmures.ro',
    registryPhone: '0265 262 698',
  }),
  NT: inspectorate('Inspectoratul Teritorial de Muncă Neamț', 'https://www.itmneamt.ro/ro/', {
    eventFormUrl: siamc('neamt'),
    registryAddress: 'Str. Dr. Gheorghe Iacomi nr. 8, Piatra Neamț, 610150',
    registryEmail: 'itmneamt@itmneamt.ro',
    registryPhone: '0233 215 589',
  }),
  OT: inspectorate('Inspectoratul Teritorial de Muncă Olt', 'https://www.itmolt.ro/ro/', {
    eventFormUrl: siamc('olt'),
    registryAddress: 'Aleea Tineretului nr. 1A, Slatina, 230053',
    registryEmail: 'itmolt@itmolt.ro',
    registryPhone: '0249 439 283',
  }),
  PH: inspectorate('Inspectoratul Teritorial de Muncă Prahova', 'https://www.itmprahova.ro/ro/', {
    eventFormUrl: siamc('prahova'),
    registryAddress: 'Bd. Independenței nr. 12, Ploiești, 100028',
    registryEmail: 'itmprahova@itmprahova.ro',
    registryPhone: '0244 510 372',
    eventPhone: '0745 121 565',
  }),
  SM: inspectorate(
    'Inspectoratul Teritorial de Muncă Satu Mare',
    'https://www.itmsatumare.ro/ro/',
    {
      eventFormUrl: siamc('satu-mare'),
      registryAddress: 'Bd. Lucian Blaga nr. 41, Satu Mare, 440237',
      registryEmail: 'itmsatumare@itmsatumare.ro',
      registryPhone: '0374 432 290',
    }
  ),
  SJ: inspectorate('Inspectoratul Teritorial de Muncă Sălaj', 'https://www.itmsalaj.ro/ro/', {
    // The county SIAMC URL returns 404.
    registryAddress: 'Bd. Mihai Viteazul nr. 85, Zalău, 450135',
    registryEmail: 'itmsalaj@itmsalaj.ro',
    registryPhone: '0260 614 504',
  }),
  SB: inspectorate(
    'Inspectoratul Teritorial de Muncă Sibiu',
    'https://www.inspectiamuncii.ro/web/itm-sibiu',
    {
      eventFormUrl: siamc('sibiu'),
      registryAddress: 'Calea Dumbrăvii nr. 17, Sibiu, 550324',
      registryEmail: 'itmsibiu@itmsibiu.ro',
      registryPhone: '0269 217 516',
    }
  ),
  SV: inspectorate('Inspectoratul Teritorial de Muncă Suceava', 'https://www.itmsuceava.ro/ro/', {
    eventFormUrl: siamc('suceava'),
    registryAddress: 'Str. Bistriței nr. 9, Suceava, 720273',
    registryEmail: 'itmsuceava@itmsuceava.ro',
    registryPhone: '0230 520 060',
  }),
  TR: inspectorate(
    'Inspectoratul Teritorial de Muncă Teleorman',
    'https://www.inspectiamuncii.ro/web/itm-teleorman',
    {
      eventFormUrl: siamc('teleorman'),
      registryAddress: 'Str. Dunării nr. 1, Alexandria, 140002',
      registryEmail: 'itmteleorman@itmteleorman.ro',
      registryPhone: '0247 311 175',
    }
  ),
  TM: inspectorate('Inspectoratul Teritorial de Muncă Timiș', 'https://www.itmtimis.ro/ro/', {
    eventFormUrl: siamc('timis'),
    eventFormNeedsEmployerAccount: true,
    registryAddress: 'Calea Timișoarei nr. 72, Giroc, 307221',
    registryEmail: 'itmtimis@itmtimis.ro',
    registryPhone: '0256 407 959',
  }),
  TL: inspectorate('Inspectoratul Teritorial de Muncă Tulcea', 'https://www.itmtulcea.ro/ro/', {
    eventFormUrl: siamc('tulcea'),
    registryAddress: 'Str. Babadag nr. 118, Tulcea, 820126',
    registryEmail: 'itmtulcea@itmtulcea.ro',
    registryPhone: '0240 531 064',
  }),
  VS: inspectorate('Inspectoratul Teritorial de Muncă Vaslui', 'https://www.itmvaslui.ro/ro/', {
    eventFormUrl: siamc('vaslui'),
    registryAddress: 'Str. Radu Negru, bl. 274, Vaslui, 730150',
    registryEmail: 'itmvaslui@itmvaslui.ro',
    registryPhone: '0235 319 067',
  }),
  VL: inspectorate(
    'Inspectoratul Teritorial de Muncă Vâlcea',
    'https://www.inspectiamuncii.ro/web/itm-valcea',
    {
      eventFormUrl: siamc('valcea'),
      registryAddress: 'Str. Regina Maria nr. 2, Râmnicu Vâlcea, 240481',
      registryEmail: 'itmvalcea@itmvalcea.ro',
      registryPhone: '0250 735 804',
    }
  ),
  VN: inspectorate('Inspectoratul Teritorial de Muncă Vrancea', 'https://www.itmvrancea.ro/ro/', {
    eventFormUrl: siamc('vrancea'),
    registryAddress: 'Bd. Dimitrie Cantemir nr. 10, Focșani, 620036',
    registryEmail: 'itmvrancea@itmvrancea.ro',
    registryPhone: '0237 615 805',
  }),
};
