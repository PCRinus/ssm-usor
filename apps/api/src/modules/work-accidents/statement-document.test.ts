import { buildWorkAccidentDocumentData } from '@ssm-usor/document-engine';
import { describe, expect, it } from 'vitest';

import { copyContext, type LoadedStatement, statementContext } from './statement-document';

const statement = (overrides: Partial<LoadedStatement> = {}) =>
  ({
    id: 'd4d4d4d4-0000-4000-8000-000000000001',
    statement_text: 'Am văzut cum a alunecat pe rampă și l-am ajutat.',
    parent_one_first_name: 'Gheorghe',
    parent_two_first_name: 'Elena',
    id_document_type: 'ci',
    id_document_series: 'CJ',
    id_document_number: '482913',
    id_document_issuer: 'SPCLEP Cluj-Napoca',
    id_document_issued_on: '2021-03-04',
    missing_worker_fields: { cnp: '2910622125784' },
    outside_name: null,
    outside_employer_name: null,
    page_count: null,
    organizationName: 'Siguranța Muncii E2E',
    employees: {
      first_name: 'Ioana',
      last_name: 'Pătrașcu',
      cnp: null,
      birth_date: '1991-06-22',
      birth_place: 'Cluj-Napoca',
      home_address: 'Str. Fabricii 12, Cluj-Napoca',
      qualification: 'gestionar',
      job_title: 'Gestionar',
      hired_at: '2019-02-01',
      client_workplaces: {
        name: 'Depozit Cluj',
        address_line: 'Str. Depozitului 3',
        locality: 'Cluj-Napoca',
      },
    },
    work_accident_cases: {
      id: 'c3c3c3c3-0000-4000-8000-000000000001',
      kind: 'accident',
      occurred_at: '2026-11-14T08:40:00Z',
      description: 'A alunecat pe rampa de descărcare.',
      exact_place: 'rampa 2',
      outside_company_name: null,
      outside_address: null,
      suggested_route: 'itm',
      route_override: null,
      client_workplaces: {
        name: 'Depozit Cluj',
        address_line: 'Str. Depozitului 3',
        locality: 'Cluj-Napoca',
        county_code: 'CJ',
      },
      work_accident_victims: [
        {
          id: 'f1f1f1f1-0000-4000-8000-000000000001',
          outside_name: null,
          employees: { first_name: 'Andrei', last_name: 'Mihăilescu' },
        },
      ],
      work_accident_commission_members: [
        {
          name: 'Elena Dobre',
          job_title: 'Gestionar',
          role: 'member',
          sort_order: 2,
          user_id: null,
        },
        {
          name: 'Daniela Popescu',
          job_title: null,
          role: 'chair',
          sort_order: 0,
          user_id: '0d0d0d0d-0000-4000-8000-000000000001',
        },
        {
          name: 'Florin Stan',
          job_title: 'Șef de tură',
          role: 'member',
          sort_order: 1,
          user_id: null,
        },
      ],
      clients: {
        legal_name: 'Rapid Livrări E2E S.R.L.',
        cui: 'RO12345678',
        address_line: 'Str. Depozitului 3, Cluj-Napoca',
        contact_phone: null,
        caen_code: '4941',
        legal_representative_name: 'Dan Rusu',
        legal_representative_role: 'administrator',
      },
    },
    ...overrides,
  }) as unknown as LoadedStatement;

describe('the statement’s merge data', () => {
  it('prints the declarant’s ID document with its kind, and the CNP they gave', () => {
    const { declarant } = buildWorkAccidentDocumentData(statementContext(statement())).statement;
    expect(declarant.identity).toMatchObject({ series: 'CI CJ', number: '482913' });
    expect(declarant.identity.issuedOn).toContain('SPCLEP Cluj-Napoca');
    expect(declarant.cnp).toBe('2910622125784');
    expect(declarant.father).toBe('Gheorghe');
  });

  it('names the commission in its order, with its chair', () => {
    const data = buildWorkAccidentDocumentData(statementContext(statement()));
    expect(data.commission.memberNames).toBe(
      'Daniela Popescu (președinte); Florin Stan; Elena Dobre'
    );
  });

  it('names a passport as such', () => {
    const data = buildWorkAccidentDocumentData(
      statementContext(statement({ id_document_type: 'passport', id_document_series: null }))
    );
    expect(data.statement.declarant.identity.series).toBe('pașaport');
  });

  it('follows the route the specialist chose over the suggested one', () => {
    const row = statement();
    row.work_accident_cases.route_override = 'commission';
    expect(statementContext(row).route).toBe('commission');
  });

  it('certifies the typed copy without changing what was declared', () => {
    const printed = statementContext(statement());
    const copy = copyContext(printed, { certifiedBy: 'Daniela Popescu', takenOn: '2026-11-18' });
    expect(copy.statement).toMatchObject({
      text: printed.statement!.text,
      declarant: printed.statement!.declarant,
      certifiedBy: 'Daniela Popescu',
    });
  });
});
