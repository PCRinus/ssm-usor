import { buildWorkAccidentDocumentData } from '@ssm-usor/document-engine';
import { describe, expect, it } from 'vitest';

import { loadedStatement } from './statement.fixture';
import { blankDeclaredFields, copyContext, statementContext } from './statement-document';

const statement = loadedStatement;

describe('the statement’s merge data', () => {
  it('prints only the series of an identity card after „seria”, and the CNP they gave', () => {
    const { declarant } = buildWorkAccidentDocumentData(statementContext(statement())).statement;
    expect(declarant.identity).toMatchObject({ series: 'CJ', number: '482913' });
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

  it('names a passport beside its number, with no series', () => {
    const data = buildWorkAccidentDocumentData(
      statementContext(
        statement({
          id_document_type: 'passport',
          id_document_series: null,
          id_document_issuer: null,
          id_document_issued_on: null,
          declared_details: {
            birthCounty: 'Cluj',
            domicile: { county: 'Cluj', locality: 'Cluj-Napoca' },
            notApplicable: ['idIssuer', 'idIssuedOn'],
          },
        })
      )
    );
    expect(data.statement.declarant.identity).toEqual({
      series: '–',
      number: '482913 (pașaport)',
      issuedOn: '–',
    });
  });

  it('prints the employer, the event and the event’s workplace as the case documents do', () => {
    const {
      client,
      event,
      statement: printed,
    } = buildWorkAccidentDocumentData(statementContext(statement()));
    expect(client.identification).toBe(
      'Sediul: Str. Depozitului 3, Cluj-Napoca, Cluj · CUI RO12345678 · Nr. Reg. Com. J12/345/2015'
    );
    expect(event.place).toBe('rampa 2, Depozit Cluj, Str. Depozitului 3, Cluj-Napoca, Cluj');
    expect(printed.workplace).toBe('Depozit Cluj');
  });

  it('names the outside company where the event happened outside the client, which the case documents name as the place’s owner', () => {
    const row = statement();
    row.work_accident_cases = {
      ...row.work_accident_cases,
      client_workplaces: null,
      outside_company_name: 'Beta Construct S.A.',
      outside_address: 'Bd. Muncii 7, Cluj-Napoca',
    };
    const context = statementContext(row);
    const { event, statement: printed } = buildWorkAccidentDocumentData(context);
    expect(event.place).toBe('rampa 2, Beta Construct S.A., Bd. Muncii 7, Cluj-Napoca');
    expect(printed.workplace).toBe('Beta Construct S.A.');

    const caseDocument = buildWorkAccidentDocumentData({ ...context, statement: undefined });
    expect(caseDocument.event.place).toBe('rampa 2, Bd. Muncii 7, Cluj-Napoca');
    expect(caseDocument.sceneEmployer.legalName).toBe('Beta Construct S.A.');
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

  it('prints the domicile box by box as the declarant gave it', () => {
    const { declarant } = buildWorkAccidentDocumentData(statementContext(statement())).statement;
    expect(declarant.birthCounty).toBe('Cluj');
    expect(declarant.domicile).toMatchObject({
      county: 'Cluj',
      locality: 'Cluj-Napoca',
      street: 'Str. Fabricii',
      number: '12',
    });
  });

  it('prints a dash where the declarant ticked „nu e cazul”, a date box included', () => {
    const ticked = statement({
      parent_two_first_name: null,
      id_document_type: 'passport',
      id_document_issued_on: null,
      declared_details: {
        birthCounty: null,
        domicile: { county: 'Cluj', locality: 'Feleacu', street: null },
        notApplicable: ['parentTwo', 'birthCounty', 'idIssuedOn', 'domicileStreet'],
      },
    });
    const { declarant } = buildWorkAccidentDocumentData(statementContext(ticked)).statement;
    expect(declarant.mother).toBe('–');
    expect(declarant.birthCounty).toBe('–');
    expect(declarant.domicile.street).toBe('–');
    expect(declarant.identity.issuedOn).toBe('–, SPCLEP Cluj-Napoca');
    expect(blankDeclaredFields(ticked)).toEqual([]);
  });

  it('requires the CI series, issuer and issue date even on a draft with old omission flags', () => {
    const ci = statement({
      id_document_series: null,
      id_document_issuer: null,
      id_document_issued_on: null,
      declared_details: {
        ...(statement().declared_details as object),
        notApplicable: ['idIssuer', 'idIssuedOn'],
      },
    });
    expect(blankDeclaredFields(ci)).toEqual(['idSeries', 'idIssuer', 'idIssuedOn']);
  });

  it('names the annex 14 boxes left blank without „nu e cazul”', () => {
    const blank = statement({
      parent_one_first_name: null,
      id_document_issuer: null,
      declared_details: {},
      employees: { ...statement().employees!, qualification: null },
    });
    expect(blankDeclaredFields(blank)).toEqual([
      'parentOne',
      'idIssuer',
      'birthCounty',
      'domicileCounty',
      'domicileLocality',
      'profession',
    ]);
  });

  it('prints the record’s one-line address when the declarant filled no domicile box', () => {
    const older = statement({ declared_details: {} });
    const { declarant } = buildWorkAccidentDocumentData(statementContext(older)).statement;
    expect(declarant.domicile.street).toBe('Str. Fabricii 12, Cluj-Napoca');
    expect(declarant.domicile.county).toBe('');
  });
});
