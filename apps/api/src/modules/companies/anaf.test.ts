import { apiErrorResponseSchema, companyLookupResponseSchema } from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  fetchMock,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testUser as user,
} from '../../test/upstream';
import { anafIban, anafLookupUrl, anafPhone, normalizeDiacritics } from './anaf';

// Trimmed from a real ANAF v9 response.
const anafFound = {
  date_generale: {
    data: '2026-09-17',
    cui: 1590082,
    denumire: 'OMV PETROM SA',
    adresa: 'MUNICIPIUL BUCUREŞTI, SECTOR 1, STR. CORALILOR, NR.22, BL.PETROM CITY',
    stare_inregistrare: 'INREGISTRAT din data 23.10.1997',
    nrRegCom: 'J1997008302407',
    cod_CAEN: '610',
    iban: '',
  },
  inregistrare_scop_Tva: { scpTVA: true, perioade_TVA: [] },
  stare_inactiv: { dataInactivare: '', statusInactivi: false },
  adresa_sediu_social: {
    sdenumire_Localitate: 'Sector 1 Mun. Bucureşti',
    sdenumire_Strada: 'Str. Coralilor',
    snumar_Strada: '22',
    sdenumire_Judet: 'MUNICIPIUL BUCUREŞTI',
    scod_JudetAuto: 'B',
    sdetalii_Adresa: '(PETROM CITY)',
    scod_Postal: '13329',
  },
};

function mockUpstream(
  anaf: () => Response | Promise<Response>,
  { account = user as Record<string, unknown>, member = true } = {}
) {
  mockSignedInUpstream({
    '/auth/v1/user': () => account,
    '/rest/v1/rpc/current_membership': () => (member ? [membershipRow({ role: 'owner' })] : []),
    [new URL(anafLookupUrl).pathname]: ({ url }) => {
      if (String(url) !== anafLookupUrl) throw new Error(`Unexpected upstream request: ${url}`);
      return anaf();
    },
  });
}

const lookup = (cui: string) => apiRequest(`/companies/lookup?cui=${encodeURIComponent(cui)}`);

const anafCalls = () => fetchMock.mock.calls.filter(([input]) => String(input) === anafLookupUrl);

stubFetch();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /companies/lookup', () => {
  it('maps the ANAF record onto the client form fields', async () => {
    mockUpstream(() => Response.json({ found: [anafFound], notFound: [] }));
    const response = await lookup('RO1590082');
    expect(response.status).toBe(200);
    expect(companyLookupResponseSchema.parse(await response.json())).toEqual({
      company: {
        cui: '1590082',
        legalName: 'OMV PETROM SA',
        vatPayer: true,
        caenCode: '0610',
        tradeRegisterNumber: 'J1997008302407',
        countyCode: 'B',
        locality: 'Sector 1 Mun. București',
        addressLine: 'Str. Coralilor, nr. 22, (PETROM CITY)',
        phone: null,
        iban: null,
        registrationStatus: 'INREGISTRAT din data 23.10.1997',
        inactive: false,
      },
    });
    const [, init] = anafCalls()[0]!;
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual([
      { cui: 1590082, data: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    ]);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('maps the phone and the IBAN ANAF holds', async () => {
    mockUpstream(() =>
      Response.json({
        found: [
          {
            date_generale: {
              cui: 12345674,
              denumire: 'BRUTĂRIA FICTIVĂ SRL',
              nrRegCom: 'J35/123/2015',
              cod_CAEN: '1071',
              telefon: ' 0256 000 111 ',
              iban: 'ro49 aaaa 1b31 0075 9384 0000',
            },
          },
        ],
        notFound: [],
      })
    );
    const response = await lookup('12345674');
    expect(response.status).toBe(200);
    expect(companyLookupResponseSchema.parse(await response.json()).company).toMatchObject({
      phone: '0256 000 111',
      iban: 'RO49AAAA1B31007593840000',
    });
  });

  it('tolerates missing optional blocks', async () => {
    mockUpstream(() =>
      Response.json({
        found: [
          {
            date_generale: { cui: 1590082, denumire: 'FIRMA', nrRegCom: '', cod_CAEN: '' },
          },
        ],
        notFound: [],
      })
    );
    const response = await lookup('1590082');
    expect(response.status).toBe(200);
    expect(companyLookupResponseSchema.parse(await response.json()).company).toMatchObject({
      legalName: 'FIRMA',
      vatPayer: false,
      caenCode: null,
      tradeRegisterNumber: null,
      countyCode: null,
      locality: null,
      addressLine: null,
      phone: null,
      iban: null,
      inactive: false,
    });
  });

  it('returns not found when ANAF has no record', async () => {
    mockUpstream(() => Response.json({ found: [], notFound: [1590082] }));
    const response = await lookup('1590082');
    expect(response.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('not_found');
  });

  it('rejects an invalid CUI without calling ANAF', async () => {
    mockUpstream(() => Response.json({ found: [], notFound: [] }));
    const response = await lookup('1590083');
    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('validation_error');
    expect(anafCalls()).toHaveLength(0);
  });

  it.each([
    ['HTTP failure', () => new Response('Service Unavailable', { status: 503 })],
    ['non-JSON body', () => new Response('<html>rate limited</html>', { status: 200 })],
    ['unexpected shape', () => Response.json({ unexpected: true })],
    [
      'network error',
      () => {
        throw new TypeError('Sensitive connection details');
      },
    ],
  ])('reports ANAF unavailability (%s) without details', async (_, anaf) => {
    mockUpstream(anaf);
    const response = await lookup('1590082');
    expect(response.status).toBe(503);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.error).toBe('service_unavailable');
    expect(JSON.stringify(body)).not.toContain('Sensitive');
  });

  it('serves an account with a confirmed email before it has an organization', async () => {
    mockUpstream(() => Response.json({ found: [anafFound], notFound: [] }), {
      account: { ...user, email_confirmed_at: '2026-09-01T00:05:00Z' },
      member: false,
    });
    const response = await lookup('1590082');
    expect(response.status).toBe(200);
    expect(companyLookupResponseSchema.parse(await response.json()).company.cui).toBe('1590082');
  });

  it('asks Supabase Auth about the email only for a caller without a membership', async () => {
    mockUpstream(() => Response.json({ found: [anafFound], notFound: [] }));
    expect((await lookup('1590082')).status).toBe(200);
    expect(callsTo('/auth/v1/user')).toEqual([]);

    mockUpstream(() => Response.json({ found: [anafFound], notFound: [] }), {
      account: { ...user, email_confirmed_at: '2026-09-01T00:05:00Z' },
      member: false,
    });
    expect((await lookup('1590082')).status).toBe(200);
    const [asked] = callsTo('/auth/v1/user');
    expect(asked!.headers.get('Authorization')).toBe(`Bearer ${testAccessToken}`);
  });

  it('refuses a caller without a membership whose session has ended', async () => {
    mockSignedInUpstream({
      '/auth/v1/user': () =>
        Response.json(
          {
            code: 'session_not_found',
            message: 'Session from session_id claim in JWT does not exist',
          },
          { status: 403 }
        ),
      '/rest/v1/rpc/current_membership': () => [],
    });
    const response = await lookup('1590082');
    expect(response.status).toBe(401);
    expect(anafCalls()).toHaveLength(0);
  });

  it('refuses an account with neither a confirmed email nor a membership', async () => {
    mockUpstream(() => Response.json({ found: [anafFound], notFound: [] }), { member: false });
    const response = await lookup('1590082');
    expect(response.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await response.json()).error).toBe('forbidden');
    expect(anafCalls()).toHaveLength(0);
  });

  it('requires authentication', async () => {
    mockUpstream(() => Response.json({ found: [anafFound], notFound: [] }));
    const response = await apiRequest('/companies/lookup?cui=1590082', { token: null });
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it('normalizes cedilla diacritics to comma-below forms', () => {
  expect(normalizeDiacritics('Bucureşti Ţara Şoseaua ţ')).toBe('București Țara Șoseaua ț');
});

it.each([
  ['0256000111', '0256000111'],
  ['+40 256 000 111', '+40 256 000 111'],
  ['(0256) 000-111', '0256 000 111'],
  ['0256.000.111', '0256 000 111'],
  ['', null],
  ['0', null],
  ['0256000111 / 0745000222', null],
  ['tel 0256000111', null],
  ['0256+000111', null],
])('reads the ANAF phone %j as %j', (value, phone) => {
  expect(anafPhone(value)).toBe(phone);
});

it.each([
  ['RO49AAAA1B31007593840000', 'RO49AAAA1B31007593840000'],
  ['ro49 aaaa 1b31 0075 9384 0000', 'RO49AAAA1B31007593840000'],
  ['', null],
  ['RO49AAAA1B3100759384000', null],
  ['RO48AAAA1B31007593840000', null],
  ['DE89370400440532013000', null],
])('reads the ANAF IBAN %j as %j', (value, iban) => {
  expect(anafIban(value)).toBe(iban);
});
