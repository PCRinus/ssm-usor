import { cuiControlDigit } from '@ssm-usor/contracts';

import type { Database } from '../../src/database.types';
import type { SeedClient } from './seed-organization';

type Tables = Database['public']['Tables'];
type OrganizationInsert = Tables['radar_organizations']['Insert'];
type SignalInsert = Tables['radar_signals']['Insert'];
type LocalityInsert = Tables['radar_localities']['Insert'];

const localities = [
  { name: 'Suceava', key: 'suceava', lat: 47.6514, lon: 26.2556 },
  { name: 'Rădăuți', key: 'radauti', lat: 47.8425, lon: 25.9192 },
  { name: 'Fălticeni', key: 'falticeni', lat: 47.4597, lon: 26.3 },
  { name: 'Câmpulung Moldovenesc', key: 'campulung moldovenesc', lat: 47.5308, lon: 25.5514 },
  { name: 'Vatra Dornei', key: 'vatra dornei', lat: 47.3461, lon: 25.3594 },
  { name: 'Gura Humorului', key: 'gura humorului', lat: 47.5536, lon: 25.8875 },
  { name: 'Siret', key: 'siret', lat: 47.9531, lon: 26.0656 },
] as const;

type LocalityName = (typeof localities)[number]['name'];

const cui = (body: string) => `${body}${cuiControlDigit(body)}`;

const day = 24 * 60 * 60 * 1000;
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const daysBefore = (today: Date, days: number) => isoDate(new Date(today.getTime() - days * day));
const daysAfter = (today: Date, days: number) => isoDate(new Date(today.getTime() + days * day));
const yearAfter = (date: string) => `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;

interface InventedOrganization {
  cui: string;
  name: string;
  legalForm: string;
  caenCode: string | null;
  locality: LocalityName;
  addressLine: string | null;
  // Null: no place of its own was matched, and it sits at the locality's centre.
  exact: { dLat: number; dLon: number } | null;
  phone: string | null;
  email: string | null;
  website: string | null;
}

const organizations: InventedOrganization[] = [
  {
    cui: cui('4710001'),
    name: 'BRUTĂRIA DE PE DEAL S.R.L.',
    legalForm: 'SRL',
    caenCode: '1071',
    locality: 'Rădăuți',
    addressLine: 'Str. Ștefan cel Mare nr. 12',
    exact: { dLat: 0.004, dLon: -0.006 },
    phone: '0230 561 204',
    email: 'comenzi@brutariadepedeal.example',
    website: 'https://brutariadepedeal.example',
  },
  {
    cui: cui('4710002'),
    name: 'TÂMPLĂRIA BUCOVINA LEMN S.R.L.',
    legalForm: 'SRL',
    caenCode: '1623',
    locality: 'Gura Humorului',
    addressLine: 'Str. Câmpului nr. 7',
    exact: { dLat: -0.003, dLon: 0.005 },
    phone: '0230 231 118',
    email: null,
    website: null,
  },
  {
    cui: cui('4710003'),
    name: 'DORNA TRANS LOGISTIC S.R.L.',
    legalForm: 'SRL',
    caenCode: '4941',
    locality: 'Vatra Dornei',
    addressLine: null,
    exact: null,
    phone: '0230 371 450',
    email: 'office@dornatrans.example',
    website: null,
  },
  {
    cui: cui('4710004'),
    name: 'CONSTRUCȚII MORARU ȘI FIII S.R.L.',
    legalForm: 'SRL',
    caenCode: '4120',
    locality: 'Suceava',
    addressLine: 'Bd. 1 Mai nr. 3, bl. A, ap. 2',
    exact: { dLat: 0.008, dLon: 0.011 },
    phone: '0330 401 777',
    email: 'ofertare@constructiimoraru.example',
    website: 'https://constructiimoraru.example',
  },
  {
    cui: cui('4710005'),
    name: 'HOTEL PIATRA CRAIULUI S.A.',
    legalForm: 'SA',
    caenCode: '5510',
    locality: 'Câmpulung Moldovenesc',
    addressLine: 'Calea Transilvaniei nr. 40',
    exact: { dLat: 0.002, dLon: 0.003 },
    phone: '0230 314 900',
    email: 'rezervari@piatracraiului.example',
    website: 'https://piatracraiului.example',
  },
  {
    cui: cui('4710006'),
    name: 'FERMA VERDE SIRET S.R.L.',
    legalForm: 'SRL',
    caenCode: '0150',
    locality: 'Siret',
    addressLine: null,
    exact: null,
    phone: null,
    email: 'contact@fermaverde.example',
    website: null,
  },
  {
    cui: cui('4710007'),
    name: 'SPITALUL MUNICIPAL DIN EXEMPLU',
    legalForm: 'institutie_publica',
    caenCode: '8610',
    locality: 'Fălticeni',
    addressLine: 'Str. Spitalului nr. 1',
    exact: { dLat: -0.005, dLon: -0.002 },
    phone: '0230 541 301',
    email: 'secretariat@spitalexemplu.example',
    website: 'https://spitalexemplu.example',
  },
  {
    cui: cui('4710008'),
    name: 'CROITORIA MODERNĂ S.R.L.',
    legalForm: 'SRL',
    caenCode: '1413',
    locality: 'Suceava',
    addressLine: 'Str. Universității nr. 22',
    exact: { dLat: -0.007, dLon: 0.004 },
    phone: '0230 520 315',
    email: null,
    website: null,
  },
];

// Seated in Timiș and hiring in Suceava: Radar lists it to a Suceava zone, at the work site.
const newSiteEmployer: OrganizationInsert = {
  cui: cui('4710009'),
  name: 'MONTAJ INDUSTRIAL VEST S.R.L.',
  legal_form: 'SRL',
  caen_code: '4321',
  county_code: 'TM',
  locality: 'Timișoara',
  address_line: 'Calea Aradului nr. 5',
  lat: 45.7537,
  lon: 21.2257,
  position_precision: 'locality',
  phone: '0256 220 410',
  phone_source: 'overture',
  email: 'office@montajvest.example',
  email_source: 'overture',
};

function organizationRow(organization: InventedOrganization): OrganizationInsert {
  const locality = localities.find((row) => row.name === organization.locality)!;
  const source = (value: string | null, from: string) => (value ? from : null);
  return {
    cui: organization.cui,
    name: organization.name,
    legal_form: organization.legalForm,
    caen_code: organization.caenCode,
    county_code: 'SV',
    locality: organization.locality,
    address_line: organization.addressLine,
    lat: locality.lat + (organization.exact?.dLat ?? 0),
    lon: locality.lon + (organization.exact?.dLon ?? 0),
    position_precision: organization.exact ? 'exact' : 'locality',
    phone: organization.phone,
    phone_source: source(organization.phone, 'overture'),
    email: organization.email,
    email_source: source(organization.email, 'overture'),
    website: organization.website,
    website_source: source(organization.website, 'onrc'),
  };
}

function signalRows(today: Date): SignalInsert[] {
  const [bakery, joinery, transport, builder, hotel, farm, hospital, tailor] = organizations;
  const job = (
    organization: InventedOrganization,
    offerId: number,
    occupation: string,
    openPositions: number,
    happenedDaysAgo: number,
    employer?: {
      employees: number | null;
      employeesYear: number | null;
      registeredOn: string | null;
      registeredCountyCode: string | null;
    }
  ): SignalInsert => ({
    cui: organization.cui,
    kind: 'angajeaza',
    happened_on: daysBefore(today, happenedDaysAgo),
    expires_on: daysAfter(today, 30),
    strength: employer ? 2 : 1,
    facts: {
      occupation,
      openPositions,
      workLocality: organization.locality,
      workCountyCode: 'SV',
      offerId,
      ...employer,
    },
    source: 'anofm',
    source_ref: String(offerId),
    source_url: null,
  });
  const dated = (
    organization: InventedOrganization,
    kind: string,
    happenedDaysAgo: number,
    facts: SignalInsert['facts'],
    source: string,
    sourceRef: string,
    strength = 1
  ): SignalInsert => {
    const happenedOn = daysBefore(today, happenedDaysAgo);
    return {
      cui: organization.cui,
      kind,
      happened_on: happenedOn,
      expires_on: yearAfter(happenedOn),
      strength,
      facts,
      source,
      source_ref: sourceRef,
      source_url: null,
    };
  };
  return [
    job(bakery!, 9_100_001, 'brutar', 2, 3, {
      employees: 2,
      employeesYear: 2025,
      registeredOn: '2018-05-02',
      registeredCountyCode: 'SV',
    }),
    dated(
      bakery!,
      'crestere',
      160,
      { yearFrom: 2024, employeesFrom: 4, yearTo: 2025, employeesTo: 11 },
      'mf',
      `seed-${bakery!.cui}-2025`
    ),
    job(joinery!, 9_100_002, 'dulgher', 3, 9, {
      employees: 1,
      employeesYear: 2025,
      registeredOn: '2019-03-14',
      registeredCountyCode: 'SV',
    }),
    dated(
      transport!,
      'firma_noua',
      20,
      { registeredOn: daysBefore(today, 20), caenCode: '4941' },
      'onrc',
      `seed-${transport!.cui}`
    ),
    job(builder!, 9_100_003, 'zidar rosar-tencuitor', 5, 1, {
      employees: null,
      employeesYear: 2025,
      registeredOn: daysBefore(today, 240),
      registeredCountyCode: 'SV',
    }),
    job(builder!, 9_100_004, 'muncitor necalificat la demolarea clădirilor', 4, 6),
    job(hotel!, 9_100_005, 'cameristă hotel', 2, 14),
    dated(
      farm!,
      'firma_noua',
      45,
      { registeredOn: daysBefore(today, 45), caenCode: '0150' },
      'onrc',
      `seed-${farm!.cui}`
    ),
    dated(
      hospital!,
      'achizitie',
      250,
      {
        domain: 'ssm',
        cpvCode: '71317200-5',
        title: 'Servicii de sănătate și securitate în muncă',
        valueRon: 18_000,
      },
      'seap',
      'seed-DA-0001'
    ),
    dated(
      tailor!,
      'crestere',
      120,
      { yearFrom: 2024, employeesFrom: 0, yearTo: 2025, employeesTo: 3 },
      'mf',
      `seed-${tailor!.cui}-2025`,
      2
    ),
    {
      cui: newSiteEmployer.cui,
      kind: 'angajeaza',
      happened_on: daysBefore(today, 4),
      expires_on: daysAfter(today, 30),
      strength: 2,
      facts: {
        occupation: 'electrician în construcții',
        openPositions: 6,
        workLocality: 'Fălticeni',
        workCountyCode: 'SV',
        offerId: 9_100_006,
        employees: 48,
        employeesYear: 2025,
        registeredOn: '2009-09-21',
        registeredCountyCode: 'TM',
      },
      source: 'anofm',
      source_ref: '9100006',
      source_url: null,
    },
  ];
}

function localityRows(): LocalityInsert[] {
  return localities.map((row) => ({
    county_code: 'SV',
    name: row.name,
    name_key: row.key,
    lat: row.lat,
    lon: row.lon,
  }));
}

export function inventedRadar(today: Date) {
  return {
    organizations: [...organizations.map(organizationRow), newSiteEmployer],
    signals: signalRows(today),
    localities: localityRows(),
  };
}

// The seeded organization's company details are in Timiș; the zone is set to Suceava, where the
// invented organisations are or hire, unless an owner has chosen one already. The hotel's only
// signal is an ordinary job offer, which Radar stores but does not list. One of the seeded leads is
// also an organisation Radar finds, so the page shows one that is already an offer.
export async function seedRadar(db: SeedClient, organizationId: string, today = new Date()) {
  const rows = inventedRadar(today);
  const lead = await db
    .from('clients')
    .select('cui, legal_name')
    .eq('organization_id', organizationId)
    .eq('stage', 'lead')
    .order('legal_name')
    .limit(1)
    .maybeSingle();
  if (lead.error) throw new Error(`Could not read a seeded lead: ${lead.error.message}`);
  if (lead.data) {
    rows.organizations.push({
      cui: lead.data.cui,
      name: lead.data.legal_name,
      legal_form: 'SRL',
      county_code: 'SV',
      locality: 'Suceava',
      lat: localities[0].lat,
      lon: localities[0].lon,
      position_precision: 'locality',
      phone: '0230 210 600',
      phone_source: 'overture',
    });
    rows.signals.push({
      cui: lead.data.cui,
      kind: 'angajeaza',
      happened_on: daysBefore(today, 2),
      expires_on: daysAfter(today, 30),
      strength: 2,
      facts: {
        occupation: 'lucrător comercial',
        openPositions: 1,
        workLocality: 'Suceava',
        workCountyCode: 'SV',
        offerId: 9_100_099,
        employees: 1,
        employeesYear: 2025,
        registeredCountyCode: 'SV',
      },
      source: 'anofm',
      source_ref: '9100099',
      source_url: null,
    });
  }

  const steps = [
    db.from('radar_localities').upsert(rows.localities, { onConflict: 'county_code,name_key' }),
    db.from('radar_organizations').upsert(rows.organizations, { onConflict: 'cui' }),
  ];
  for (const step of steps) {
    const { error } = await step;
    if (error) throw new Error(`Could not seed Radar: ${error.message}`);
  }
  const signals = await db
    .from('radar_signals')
    .upsert(rows.signals, { onConflict: 'source,source_ref' });
  if (signals.error) throw new Error(`Could not seed the Radar signals: ${signals.error.message}`);
  const suceava = localities[0];
  const zone = { county_codes: ['SV'], office_lat: suceava.lat, office_lon: suceava.lon };
  const settings = await db
    .from('radar_settings')
    .upsert(
      { organization_id: organizationId, ...zone },
      { onConflict: 'organization_id', ignoreDuplicates: true }
    );
  if (settings.error) throw new Error(`Could not seed the Radar zone: ${settings.error.message}`);
  const unsaved = await db
    .from('radar_settings')
    .update(zone)
    .eq('organization_id', organizationId)
    .is('county_codes', null);
  if (unsaved.error) throw new Error(`Could not seed the Radar zone: ${unsaved.error.message}`);
  return {
    organizations: rows.organizations.length,
    signals: rows.signals.length,
    localities: rows.localities.length,
    lead: lead.data?.legal_name ?? null,
  };
}
