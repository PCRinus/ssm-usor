import type { CountyCode } from './counties';

interface SourcedItmValue {
  readonly value: string;
  readonly sourceUrl: string;
}

export interface ItmDirectoryEntry {
  readonly name: SourcedItmValue;
  readonly website: SourcedItmValue;
  readonly eventFormUrl: SourcedItmValue | null;
  readonly eventFormNeedsEmployerAccount: boolean;
  readonly registryAddress: SourcedItmValue | null;
  readonly registryEmail: SourcedItmValue | null;
  readonly eventEmail: SourcedItmValue | null;
  readonly registryPhone: SourcedItmValue;
  readonly eventPhone: SourcedItmValue | null;
}

type ItmContacts = Pick<ItmDirectoryEntry, 'registryPhone'> &
  Partial<Omit<ItmDirectoryEntry, 'name' | 'website' | 'registryPhone'>>;

export const itmDirectoryCheckedOn = '2026-12-08';

const nationalDirectory = 'https://www.inspectiamuncii.ro/contact';

function sourced(value: string, sourceUrl = value): SourcedItmValue {
  return { value, sourceUrl };
}

function siamc(countySlug: string): SourcedItmValue {
  return sourced(
    `https://www.inspectiamuncii.ro/web/itm-${countySlug}/zona-privata-angajator-comunicare-eveniment`
  );
}

function inspectorate(name: string, website: string, contacts: ItmContacts): ItmDirectoryEntry {
  return {
    name: sourced(name, website),
    website: sourced(website),
    eventFormUrl: null,
    eventFormNeedsEmployerAccount: false,
    registryAddress: null,
    registryEmail: null,
    eventEmail: null,
    eventPhone: null,
    ...contacts,
  };
}

export const itmDirectory: Readonly<Record<CountyCode, ItmDirectoryEntry>> = {
  AB: inspectorate('Inspectoratul Teritorial de Muncă Alba', 'https://www.itmalba.ro/ro/', {
    eventFormUrl: siamc('alba'),
    eventFormNeedsEmployerAccount: true,
    registryAddress: sourced(
      'Str. Frederik Mistral nr. 7, Alba Iulia, 510110',
      'https://www.itmalba.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmalba@itmalba.ro',
      'https://www.itmalba.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0258 818 591',
      'https://www.itmalba.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  AR: inspectorate('Inspectoratul Teritorial de Muncă Arad', 'https://www.itmarad.ro/ro/', {
    eventFormUrl: siamc('arad'),
    registryAddress: sourced(
      'Str. Episcopiei nr. 11–13, Arad, 310010',
      'https://www.itmarad.ro/ro/contact/coordonate-de-contact/'
    ),
    registryEmail: sourced('itmarad@itmarad.ro', nationalDirectory),
    registryPhone: sourced(
      '0257 257 251',
      'https://www.itmarad.ro/ro/contact/coordonate-de-contact/'
    ),
  }),
  AG: inspectorate('Inspectoratul Teritorial de Muncă Argeș', 'https://www.itmarges.ro/ro/', {
    eventFormUrl: siamc('arges'),
    registryAddress: sourced(
      'Bd. Republicii nr. 11, Pitești, 110062',
      'https://www.itmarges.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmarges@itmarges.ro',
      'https://www.inspectiamuncii.ro/web/itm-arges/contact'
    ),
    registryPhone: sourced(
      '0248 223 408',
      'https://www.itmarges.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  BC: inspectorate(
    'Inspectoratul Teritorial de Muncă Bacău',
    'https://www.inspectiamuncii.ro/web/itm-bacau',
    {
      eventFormUrl: siamc('bacau'),
      // The national directory lists the postcode alongside nr. 78, while ITM Bacău lists nr. 63A.
      registryAddress: sourced(
        'Str. Ioniță Sandu Sturza nr. 63A, Bacău, 600269',
        'https://www.inspectiamuncii.ro/web/itm-bacau/contact'
      ),
      registryEmail: sourced(
        'itmbacau@itmbacau.ro',
        'https://www.inspectiamuncii.ro/web/itm-bacau/contact'
      ),
      registryPhone: sourced(
        '0234 581 800',
        'https://www.inspectiamuncii.ro/web/itm-bacau/contact'
      ),
    }
  ),
  BH: inspectorate('Inspectoratul Teritorial de Muncă Bihor', 'https://www.itmbihor.ro/ro/', {
    eventFormUrl: siamc('bihor'),
    registryAddress: sourced(
      'Str. Armatei Române nr. 1B, Oradea, 410087',
      'https://www.itmbihor.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmbihor@itmbihor.ro',
      'https://www.itmbihor.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0259 437 804',
      'https://www.itmbihor.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  BN: inspectorate(
    'Inspectoratul Teritorial de Muncă Bistrița-Năsăud',
    'https://www.itmbistrita.ro/ro/',
    {
      eventFormUrl: siamc('bistrita-nasaud'),
      registryAddress: sourced(
        'Str. Constantin Roman Vivu nr. 60–64, Bistrița, 420024',
        'https://www.itmbistrita.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryEmail: sourced(
        'itmbistrita@itmbistrita.ro',
        'https://www.itmbistrita.ro/ro/contact/23program-de-lucru-cu-publicul/'
      ),
      registryPhone: sourced(
        '0263 235 054',
        'https://www.itmbistrita.ro/ro/contact/22coordonate-de-contact/'
      ),
    }
  ),
  BT: inspectorate('Inspectoratul Teritorial de Muncă Botoșani', 'https://itmbotosani.ro/ro/', {
    eventFormUrl: siamc('botosani'),
    registryAddress: sourced(
      'Aleea General Gheorghe Avrămescu nr. 26A, Botoșani, 710061',
      'https://itmbotosani.ro/ro/contact/coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmbotosani@itmbotosani.ro',
      'https://itmbotosani.ro/ro/contact/program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0231 514 854',
      'https://itmbotosani.ro/ro/contact/coordonate-de-contact/'
    ),
  }),
  BV: inspectorate('Inspectoratul Teritorial de Muncă Brașov', 'https://www.itmbrasov.ro/ro/', {
    eventFormUrl: siamc('brasov'),
    registryAddress: sourced(
      'Str. Ion Rațiu nr. 17, Brașov, 500080',
      'https://www.itmbrasov.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmbrasov@itmbrasov.ro',
      'https://www.itmbrasov.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced('0268 472 200', nationalDirectory),
  }),
  BR: inspectorate(
    'Inspectoratul Teritorial de Muncă Brăila',
    'https://www.inspectiamuncii.ro/web/itm-braila',
    {
      eventFormUrl: siamc('braila'),
      registryAddress: sourced(
        'Str. Dimitrie Bolintineanu nr. 7, Brăila, 810022',
        'https://www.inspectiamuncii.ro/web/itm-braila/contact'
      ),
      registryEmail: sourced(
        'itmbraila@itmbraila.ro',
        'https://www.inspectiamuncii.ro/web/itm-braila/contact'
      ),
      registryPhone: sourced(
        '0239 611 586',
        'https://www.inspectiamuncii.ro/web/itm-braila/contact'
      ),
    }
  ),
  B: inspectorate(
    'Inspectoratul Teritorial de Muncă al Municipiului București',
    'https://www.itmbucuresti.ro/ro/',
    {
      eventFormUrl: siamc('bucuresti'),
      registryAddress: sourced(
        'Str. Radu Vodă nr. 26–26A, Sector 4, București, 040275',
        nationalDirectory
      ),
      registryEmail: sourced(
        'itmbucuresti@itmbucuresti.ro',
        'https://www.itmbucuresti.ro/ro/contact/23program-de-lucru-cu-publicul/'
      ),
      registryPhone: sourced('021 330 16 16', nationalDirectory),
    }
  ),
  BZ: inspectorate('Inspectoratul Teritorial de Muncă Buzău', 'https://www.itmbuzau.ro/ro/', {
    eventFormUrl: siamc('buzau'),
    registryAddress: sourced('Str. Mesteacănului nr. 43, Buzău, 120099', nationalDirectory),
    registryEmail: sourced(
      'itmbuzau@itmbuzau.ro',
      'https://www.itmbuzau.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced('0238 713 047', nationalDirectory),
  }),
  CS: inspectorate(
    'Inspectoratul Teritorial de Muncă Caraș-Severin',
    'https://www.itmcaras.ro/ro/',
    {
      eventFormUrl: siamc('caras-severin'),
      registryAddress: sourced(
        'Str. Traian Lalescu nr. 22, Reșița, 320050',
        'https://www.itmcaras.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryEmail: sourced('itmcaras@itmcaras.ro', nationalDirectory),
      registryPhone: sourced(
        '0255 214 419',
        'https://www.itmcaras.ro/ro/contact/22coordonate-de-contact/'
      ),
    }
  ),
  CL: inspectorate('Inspectoratul Teritorial de Muncă Călărași', 'https://www.itmcalarasi.ro/ro/', {
    eventFormUrl: siamc('calarasi'),
    registryAddress: sourced(
      'Str. Flacăra nr. 109, Călărași, 910002',
      'https://www.itmcalarasi.ro/ro/coordonate-de-contact/'
    ),
    registryEmail: sourced('itmcalarasi@itmcalarasi.ro', nationalDirectory),
    registryPhone: sourced('0242 306 350', 'https://www.itmcalarasi.ro/ro/coordonate-de-contact/'),
  }),
  CJ: inspectorate('Inspectoratul Teritorial de Muncă Cluj', 'https://www.itmcluj.ro/ro/', {
    eventFormUrl: siamc('cluj'),
    registryAddress: sourced(
      'Str. George Coșbuc nr. 2, Cluj-Napoca, 400375',
      'https://www.itmcluj.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmcluj@itmcluj.ro',
      'https://www.itmcluj.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0264 598 407',
      'https://www.itmcluj.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  CT: inspectorate(
    'Inspectoratul Teritorial de Muncă Constanța',
    'https://www.itmconstanta.ro/ro/',
    {
      eventFormUrl: siamc('constanta'),
      registryAddress: sourced(
        'Str. Decebal nr. 13C, Constanța, 900665',
        'https://www.itmconstanta.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryEmail: sourced(
        'itmconstanta@itmconstanta.ro',
        'https://www.itmconstanta.ro/ro/contact/23program-de-lucru-cu-publicul/'
      ),
      eventEmail: sourced(
        'itmconstanta@itmconstanta.ro',
        'https://www.itmconstanta.ro/ro/activitatea-itm/securitate-si-sanatate-in-munca-ssm/ssm-accidente-de-munca/'
      ),
      registryPhone: sourced(
        '0241 481 309',
        'https://www.itmconstanta.ro/ro/contact/22coordonate-de-contact/'
      ),
    }
  ),
  CV: inspectorate('Inspectoratul Teritorial de Muncă Covasna', 'https://www.itmcovasna.ro/ro/', {
    eventFormUrl: siamc('covasna'),
    registryAddress: sourced(
      'Str. Muncitorilor nr. 12–14, Sfântu Gheorghe, 520032',
      'https://www.itmcovasna.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmcovasna@itmcovasna.ro',
      'https://www.itmcovasna.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryPhone: sourced(
      '0267 310 598',
      'https://www.itmcovasna.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  DB: inspectorate(
    'Inspectoratul Teritorial de Muncă Dâmbovița',
    'https://www.itmdambovita.ro/ro/',
    {
      eventFormUrl: siamc('dambovita'),
      registryAddress: sourced(
        'Str. Revoluției nr. 8, Târgoviște, 130110',
        'https://www.itmdambovita.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryEmail: sourced(
        'itmdambovita@itmdambovita.ro',
        'https://www.itmdambovita.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryPhone: sourced(
        '0245 612 021',
        'https://www.itmdambovita.ro/ro/contact/22coordonate-de-contact/'
      ),
    }
  ),
  DJ: inspectorate('Inspectoratul Teritorial de Muncă Dolj', 'https://www.itmdolj.ro/', {
    eventFormUrl: siamc('dolj'),
    registryAddress: sourced(
      'Str. Nicolae Bălcescu nr. 51, Craiova, 200676',
      'https://www.itmdolj.ro/petitii.html'
    ),
    registryEmail: sourced('itmdolj@itmdolj.ro', 'https://www.itmdolj.ro/petitii.html'),
    registryPhone: sourced('0251 406 710', 'https://www.itmdolj.ro/petitii.html'),
  }),
  GL: inspectorate(
    'Inspectoratul Teritorial de Muncă Galați',
    'https://www.inspectiamuncii.ro/web/itm-galati',
    {
      eventFormUrl: siamc('galati'),
      registryAddress: sourced(
        'Str. Regiment 11 Siret nr. 46A, Galați, 800302',
        'https://www.inspectiamuncii.ro/web/itm-galati/contact'
      ),
      registryEmail: sourced(
        'itmgalati@itmgalati.ro',
        'https://www.inspectiamuncii.ro/web/itm-galati/contact'
      ),
      registryPhone: sourced(
        '0336 880 170',
        'https://www.inspectiamuncii.ro/web/itm-galati/contact'
      ),
      eventPhone: sourced('0793 944 405', 'https://www.inspectiamuncii.ro/web/itm-galati/contact'),
    }
  ),
  GR: inspectorate('Inspectoratul Teritorial de Muncă Giurgiu', 'https://www.itmgiurgiu.ro/ro/', {
    eventFormUrl: siamc('giurgiu'),
    registryAddress: sourced(
      'Bd. Independenței, bl. 111, sc. C, parter și mezanin, Giurgiu, 080127',
      'https://www.itmgiurgiu.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmgiurgiu@itmgiurgiu.ro',
      'https://www.itmgiurgiu.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0246 218 754',
      'https://www.itmgiurgiu.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  GJ: inspectorate('Inspectoratul Teritorial de Muncă Gorj', 'https://www.itmgorj.ro/ro/', {
    eventFormUrl: siamc('gorj'),
    registryAddress: sourced(
      'Str. 14 Octombrie nr. 154, Târgu Jiu, 210164',
      'https://www.itmgorj.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmgorj@itmgorj.ro',
      'https://www.itmgorj.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0253 237 933',
      'https://www.itmgorj.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  HR: inspectorate('Inspectoratul Teritorial de Muncă Harghita', 'https://www.itmharghita.ro/ro/', {
    eventFormUrl: siamc('harghita'),
    registryAddress: sourced(
      'Str. Kossuth Lajos nr. 26, Miercurea-Ciuc, 530230',
      'https://www.itmharghita.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmharghita@itmharghita.ro',
      'https://www.itmharghita.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0266 371 141',
      'https://www.itmharghita.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  HD: inspectorate(
    'Inspectoratul Teritorial de Muncă Hunedoara',
    'https://www.itmhunedoara.ro/ro/',
    {
      eventFormUrl: siamc('hunedoara'),
      registryAddress: sourced(
        'Str. Aleea Muncii nr. 2, Deva, 330094',
        'https://www.itmhunedoara.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryEmail: sourced('itmhunedoara@itmhunedoara.ro', nationalDirectory),
      registryPhone: sourced(
        '0254 216 157',
        'https://www.itmhunedoara.ro/ro/contact/22coordonate-de-contact/'
      ),
    }
  ),
  IL: inspectorate('Inspectoratul Teritorial de Muncă Ialomița', 'https://www.itmialomita.ro/ro/', {
    eventFormUrl: siamc('ialomita'),
    registryAddress: sourced(
      'Str. Constantin Dobrogeanu Gherea nr. 1A, Slobozia, 920033',
      'https://www.itmialomita.ro/ro/contact/'
    ),
    registryEmail: sourced('itmialomita@itmialomita.ro', nationalDirectory),
    registryPhone: sourced('0243 215 146', 'https://www.itmialomita.ro/ro/contact/'),
  }),
  IS: inspectorate('Inspectoratul Teritorial de Muncă Iași', 'https://www.itmiasi.ro/ro/', {
    eventFormUrl: siamc('iasi'),
    registryAddress: sourced(
      'Șos. Moara de Foc nr. 31, Iași, 700520',
      'https://www.itmiasi.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryEmail: sourced(
      'itmiasi@itmiasi.ro',
      'https://www.itmiasi.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    eventEmail: sourced(
      'itmiasi@itmiasi.ro',
      'https://itmiasi.ro/media/filer_public/e8/c2/e8c2b251-0325-4703-b49a-51b828179368/procedura_comunicare_evenimente_angajator.pdf'
    ),
    registryPhone: sourced('0232 257 100', nationalDirectory),
  }),
  IF: inspectorate(
    'Inspectoratul Teritorial de Muncă Ilfov',
    'https://www.inspectiamuncii.ro/web/itm-ilfov',
    {
      eventFormUrl: siamc('ilfov'),
      registryAddress: sourced(
        'Calea Giulești nr. 6–8, Sector 6, București, 060274',
        'https://www.inspectiamuncii.ro/web/itm-ilfov/contact'
      ),
      registryEmail: sourced(
        'itmilfov@itmilfov.ro',
        'https://www.inspectiamuncii.ro/web/itm-ilfov/contact'
      ),
      registryPhone: sourced(
        '021 316 25 60',
        'https://www.inspectiamuncii.ro/web/itm-ilfov/contact'
      ),
    }
  ),
  MM: inspectorate(
    'Inspectoratul Teritorial de Muncă Maramureș',
    'https://www.inspectiamuncii.ro/web/itm-maramures',
    {
      eventFormUrl: siamc('maramures'),
      registryAddress: sourced(
        'Str. George Coșbuc nr. 50, Baia Mare, 430032',
        'https://www.inspectiamuncii.ro/web/itm-maramures/contact'
      ),
      registryEmail: sourced('itmmaramures@itmmaramures.ro', nationalDirectory),
      registryPhone: sourced(
        '0262 218 921',
        'https://www.inspectiamuncii.ro/web/itm-maramures/contact'
      ),
    }
  ),
  MH: inspectorate('Inspectoratul Teritorial de Muncă Mehedinți', 'https://itmmehedinti.ro/ro/', {
    eventFormUrl: siamc('mehedinti'),
    registryAddress: sourced('Bd. Carol I nr. 3, Drobeta-Turnu Severin, 220099', nationalDirectory),
    registryEmail: sourced(
      'itmmehedinti@itmmehedinti.ro',
      'https://itmmehedinti.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0252 314 907',
      'https://itmmehedinti.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  MS: inspectorate('Inspectoratul Teritorial de Muncă Mureș', 'https://www.itmmures.ro/ro/', {
    eventFormUrl: siamc('mures'),
    registryAddress: sourced('Str. Iuliu Maniu nr. 2, Târgu Mureș, 540027', nationalDirectory),
    registryEmail: sourced(
      'itmmures@itmmures.ro',
      'https://www.itmmures.ro/ro/pagina-contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced('0265 262 698', nationalDirectory),
  }),
  NT: inspectorate('Inspectoratul Teritorial de Muncă Neamț', 'https://www.itmneamt.ro/ro/', {
    eventFormUrl: siamc('neamt'),
    registryAddress: sourced(
      'Str. Dr. Gheorghe Iacomi nr. 8, Piatra Neamț, 610150',
      'https://www.itmneamt.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmneamt@itmneamt.ro',
      'https://www.itmneamt.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0233 215 589',
      'https://www.itmneamt.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  OT: inspectorate('Inspectoratul Teritorial de Muncă Olt', 'https://www.itmolt.ro/ro/', {
    eventFormUrl: siamc('olt'),
    registryAddress: sourced('Aleea Tineretului nr. 1A, Slatina, 230053', nationalDirectory),
    registryEmail: sourced('itmolt@itmolt.ro', nationalDirectory),
    registryPhone: sourced('0249 439 283', nationalDirectory),
  }),
  PH: inspectorate('Inspectoratul Teritorial de Muncă Prahova', 'https://www.itmprahova.ro/ro/', {
    eventFormUrl: siamc('prahova'),
    registryAddress: sourced(
      'Bd. Independenței nr. 12, Ploiești, 100028',
      'https://www.itmprahova.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmprahova@itmprahova.ro',
      'https://www.itmprahova.ro/ro/contact/petitii-sesizari-si-reclamatii/'
    ),
    registryPhone: sourced(
      '0244 510 372',
      'https://www.itmprahova.ro/ro/contact/22coordonate-de-contact/'
    ),
    eventPhone: sourced(
      '0745 121 565',
      'https://www.itmprahova.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  SM: inspectorate(
    'Inspectoratul Teritorial de Muncă Satu Mare',
    'https://www.itmsatumare.ro/ro/',
    {
      eventFormUrl: siamc('satu-mare'),
      registryAddress: sourced(
        'Bd. Lucian Blaga nr. 41, Satu Mare, 440237',
        'https://www.itmsatumare.ro/ro/contact/22coordonate-de-contact/'
      ),
      registryEmail: sourced(
        'itmsatumare@itmsatumare.ro',
        'https://www.itmsatumare.ro/ro/contact/23program-de-lucru-cu-publicul/'
      ),
      registryPhone: sourced(
        '0374 432 290',
        'https://www.itmsatumare.ro/ro/contact/22coordonate-de-contact/'
      ),
    }
  ),
  SJ: inspectorate('Inspectoratul Teritorial de Muncă Sălaj', 'https://www.itmsalaj.ro/ro/', {
    // The county SIAMC URL returns 404.
    registryAddress: sourced(
      'Bd. Mihai Viteazul nr. 85, Zalău, 450135',
      'https://www.itmsalaj.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmsalaj@itmsalaj.ro',
      'https://www.itmsalaj.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0260 614 504',
      'https://www.itmsalaj.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  SB: inspectorate(
    'Inspectoratul Teritorial de Muncă Sibiu',
    'https://www.inspectiamuncii.ro/web/itm-sibiu',
    {
      eventFormUrl: siamc('sibiu'),
      registryAddress: sourced('Calea Dumbrăvii nr. 17, Sibiu, 550324', nationalDirectory),
      registryEmail: sourced('itmsibiu@itmsibiu.ro', nationalDirectory),
      registryPhone: sourced(
        '0269 217 516',
        'https://www.inspectiamuncii.ro/web/itm-sibiu/contact'
      ),
    }
  ),
  SV: inspectorate('Inspectoratul Teritorial de Muncă Suceava', 'https://www.itmsuceava.ro/ro/', {
    eventFormUrl: siamc('suceava'),
    registryAddress: sourced(
      'Str. Bistriței nr. 9, Suceava, 720273',
      'https://www.itmsuceava.ro/ro/contact/date-de-contact/'
    ),
    registryEmail: sourced('itmsuceava@itmsuceava.ro', nationalDirectory),
    registryPhone: sourced('0230 520 060', 'https://www.itmsuceava.ro/ro/contact/date-de-contact/'),
  }),
  TR: inspectorate(
    'Inspectoratul Teritorial de Muncă Teleorman',
    'https://www.inspectiamuncii.ro/web/itm-teleorman',
    {
      eventFormUrl: siamc('teleorman'),
      registryAddress: sourced('Str. Dunării nr. 1, Alexandria, 140002', nationalDirectory),
      registryEmail: sourced('itmteleorman@itmteleorman.ro', nationalDirectory),
      registryPhone: sourced('0247 311 175', nationalDirectory),
    }
  ),
  TM: inspectorate('Inspectoratul Teritorial de Muncă Timiș', 'https://www.itmtimis.ro/ro/', {
    eventFormUrl: siamc('timis'),
    eventFormNeedsEmployerAccount: true,
    registryAddress: sourced(
      'Calea Timișoarei nr. 72, Giroc, 307221',
      'https://www.itmtimis.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmtimis@itmtimis.ro',
      'https://www.itmtimis.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0256 407 959',
      'https://www.itmtimis.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  TL: inspectorate('Inspectoratul Teritorial de Muncă Tulcea', 'https://www.itmtulcea.ro/ro/', {
    eventFormUrl: siamc('tulcea'),
    registryAddress: sourced('Str. Babadag nr. 118, Tulcea, 820126', nationalDirectory),
    registryEmail: sourced(
      'itmtulcea@itmtulcea.ro',
      'https://www.itmtulcea.ro/ro/contact/petitii/'
    ),
    registryPhone: sourced(
      '0240 531 064',
      'https://www.itmtulcea.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
  VS: inspectorate('Inspectoratul Teritorial de Muncă Vaslui', 'https://www.itmvaslui.ro/ro/', {
    eventFormUrl: siamc('vaslui'),
    registryAddress: sourced(
      'Str. Radu Negru, bl. 274, Vaslui, 730150',
      'https://www.itmvaslui.ro/ro/contact/'
    ),
    registryEmail: sourced('itmvaslui@itmvaslui.ro', 'https://www.itmvaslui.ro/ro/contact/'),
    registryPhone: sourced('0235 319 067', 'https://www.itmvaslui.ro/ro/contact/'),
  }),
  VL: inspectorate(
    'Inspectoratul Teritorial de Muncă Vâlcea',
    'https://www.inspectiamuncii.ro/web/itm-valcea',
    {
      eventFormUrl: siamc('valcea'),
      registryAddress: sourced(
        'Str. Regina Maria nr. 2, Râmnicu Vâlcea, 240481',
        nationalDirectory
      ),
      registryEmail: sourced('itmvalcea@itmvalcea.ro', nationalDirectory),
      registryPhone: sourced('0250 735 804', nationalDirectory),
    }
  ),
  VN: inspectorate('Inspectoratul Teritorial de Muncă Vrancea', 'https://www.itmvrancea.ro/ro/', {
    eventFormUrl: siamc('vrancea'),
    registryAddress: sourced(
      'Bd. Dimitrie Cantemir nr. 10, Focșani, 620036',
      'https://www.itmvrancea.ro/ro/contact/22coordonate-de-contact/'
    ),
    registryEmail: sourced(
      'itmvrancea@itmvrancea.ro',
      'https://www.itmvrancea.ro/ro/contact/23program-de-lucru-cu-publicul/'
    ),
    registryPhone: sourced(
      '0237 615 805',
      'https://www.itmvrancea.ro/ro/contact/22coordonate-de-contact/'
    ),
  }),
};
