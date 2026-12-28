import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ClientOverviewResponseOverview as ClientOverview } from '@/api/generated/api';
import { clientOverviewRecord } from '@/test/records';

import { isNewClient, newClientRowStates, rowStates, todoRows } from './client-home-model';
import { sectionNeighbours } from './client-sections';

const day = (iso: string) => iso.slice(0, 10);

describe('what is to do for a client', () => {
  it('is nothing for a client whose work is done', () => {
    expect(todoRows(clientOverviewRecord(), day)).toEqual([]);
  });

  it('puts the waiting import first, then the overdue, the to-do and the plain facts', () => {
    const rows = todoRows(
      clientOverviewRecord({
        pendingSignatureCount: 1,
        riskZoneSuggestionCount: 2,
        training: {
          employeeCount: 6,
          untrainedCount: 1,
          overdueCount: 2,
          dueCount: 0,
          attentionCount: 3,
          nextDueOn: null,
        },
        import: {
          id: '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f',
          status: 'ready',
          openPartCount: 0,
          expiresAt: '2026-12-12T10:00:00+00:00',
        },
      }),
      day
    );
    expect(rows.map((row) => [row.key, row.tone])).toEqual([
      ['import', 'todo'],
      ['to-train', 'late'],
      ['risk-zones', 'todo'],
      ['signatures', 'plain'],
    ]);
    expect(rows[1]).toMatchObject({
      strong: '3 lucrători de instruit',
      after: ', dintre care 2 lucrători cu termenul instruirii depășit',
      target: { kind: 'workers', attention: 'toTrain' },
    });
    expect(`${rows[0]!.before}${rows[0]!.strong}${rows[0]!.after}`).toBe(
      'Importul din documentația veche e gata de verificat până pe 2026-12-12'
    );
  });

  it('names the contract ending only to an owner, who alone gets the contract', () => {
    const owner = clientOverviewRecord({ contract: { state: 'signed', endingWithin60Days: true } });
    expect(todoRows(owner, day).map((row) => row.key)).toEqual(['contract-ending']);
    expect(rowStates(owner).contract).toEqual({ tone: 'todo', text: 'se încheie curând' });
    expect(rowStates(clientOverviewRecord()).contract).toBeUndefined();
  });
});

describe('the counts on a client home', () => {
  const sentence = (row: { before?: string; strong: string; after?: string } | undefined) =>
    `${row?.before ?? ''}${row?.strong}${row?.after ?? ''}`;
  const training = (attentionCount: number, dueCount = 0) => ({
    employeeCount: 40,
    untrainedCount: attentionCount,
    overdueCount: 0,
    dueCount,
    attentionCount,
    nextDueOn: null,
  });
  const set = (missingDataCount: number, behindCount: number, waitingDataCount = 0) => ({
    state: 'issued' as const,
    issuedCount: 20,
    totalCount: 20,
    missingDataCount,
    waitingDataCount,
    behindCount,
  });
  const sentences = (count: number) => {
    const overview = clientOverviewRecord({
      training: training(count, count),
      documentation: { occupationalSafety: set(count, count), fireSafety: set(0, 0) },
      fireChecks: {
        overdue: {
          equipmentCount: count,
          installationCount: count,
          since: '2026-11-01',
          workplaceName: 'Sediu',
        },
        nextOn: null,
      },
      riskZoneSuggestionCount: count,
      pendingSignatureCount: count,
      import: {
        id: '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f',
        status: 'confirmed',
        openPartCount: count,
        expiresAt: '2026-12-12T10:00:00+00:00',
      },
    });
    return Object.fromEntries(todoRows(overview, day).map((row) => [row.key, sentence(row)]));
  };

  it('agree with one', () => {
    expect(sentences(1)).toEqual({
      import: 'Importul din documentația veche are 1 parte de verificat până pe 2026-12-12',
      'fire-checks':
        '1 stingător și 1 instalație cu termenul de verificare depășit la Sediu, din 01.11.2026',
      'to-train': '1 lucrător neinstruit încă',
      'training-due': '1 lucrător cu instruirea scadentă în următoarele 30 de zile',
      'missing-ssm': '1 dată lipsă pentru Documentația SSM',
      'behind-ssm': '1 document SSM de actualizat',
      'risk-zones': '1 zonă de risc sugerată de verificat',
      signatures: '1 semnătură în așteptare în portal',
    });
  });

  it('agree with two to nineteen', () => {
    expect(sentences(2)).toEqual({
      import: 'Importul din documentația veche are 2 părți de verificat până pe 2026-12-12',
      'fire-checks':
        '2 stingătoare și 2 instalații cu termenul de verificare depășit la Sediu, din 01.11.2026',
      'to-train': '2 lucrători neinstruiți încă',
      'training-due': '2 lucrători cu instruirea scadentă în următoarele 30 de zile',
      'missing-ssm': '2 date lipsă pentru Documentația SSM',
      'behind-ssm': '2 documente SSM de actualizat',
      'risk-zones': '2 zone de risc sugerate de verificat',
      signatures: '2 semnături în așteptare în portal',
    });
  });

  it('put "de" before the noun from twenty on', () => {
    expect(sentences(20)).toEqual({
      import: 'Importul din documentația veche are 20 de părți de verificat până pe 2026-12-12',
      'fire-checks':
        '20 de stingătoare și 20 de instalații cu termenul de verificare depășit la Sediu, din 01.11.2026',
      'to-train': '20 de lucrători neinstruiți încă',
      'training-due': '20 de lucrători cu instruirea scadentă în următoarele 30 de zile',
      'missing-ssm': '20 de date lipsă pentru Documentația SSM',
      'behind-ssm': '20 de documente SSM de actualizat',
      'risk-zones': '20 de zone de risc sugerate de verificat',
      signatures: '20 de semnături în așteptare în portal',
    });
  });

  it('agree in the overdue part of the workers to train', () => {
    const overview = (overdueCount: number) =>
      clientOverviewRecord({ training: { ...training(25), overdueCount } });
    expect(sentence(todoRows(overview(1), day)[0])).toBe(
      '25 de lucrători de instruit, dintre care 1 lucrător cu termenul instruirii depășit'
    );
    expect(sentence(todoRows(overview(20), day)[0])).toBe(
      '25 de lucrători de instruit, dintre care 20 de lucrători cu termenul instruirii depășit'
    );
  });

  it('distinguishes blocking data from waiting documents (9.2 and 14) and keeps direct targets', () => {
    const waitingOnly = clientOverviewRecord({
      documentation: { occupationalSafety: set(0, 0, 4), fireSafety: set(0, 0) },
      missingData: { company: 1, workplaces: 1, jobPositions: 1, riskEvaluations: 1 },
      riskZoneSuggestionCount: 2,
    });
    const rows = todoRows(waitingOnly, day);
    expect(rows.find((row) => row.key === 'missing-ssm')).toMatchObject({
      strong: '4 date lipsă',
      after: ' pentru documentele SSM în așteptare',
      target: { kind: 'documents', focus: 'missing-data' },
    });
    expect(rows.find((row) => row.key === 'risk-zones')).toMatchObject({
      target: { kind: 'positions', hash: 'risk-zones' },
    });
    const states = rowStates(waitingOnly);
    expect(states.documents).toEqual({ tone: 'todo', text: 'date lipsă' });
    expect(states.company).toEqual({ tone: 'todo', text: '1 dată de completat' });
    expect(states.workplaces).toEqual({ tone: 'todo', text: '1 dată de completat' });

    const both = clientOverviewRecord({
      documentation: { occupationalSafety: set(2, 0, 3), fireSafety: set(0, 0) },
    });
    expect(sentence(todoRows(both, day).find((row) => row.key === 'missing-ssm'))).toBe(
      '2 date lipsă pentru Documentația SSM și 3 date pentru documentele în așteptare'
    );
  });

  it('agree in the states of the sections', () => {
    const states = (count: number) =>
      rowStates(
        clientOverviewRecord({
          currentEmployeeCount: count,
          fileCount: count,
          missingData: { company: count },
        })
      );
    expect(
      [1, 2, 20].map((count) => [
        states(count).workers?.text,
        states(count).files?.text,
        states(count).company?.text,
      ])
    ).toEqual([
      ['1 lucrător', '1 fișier', '1 dată de completat'],
      ['2 lucrători', '2 fișiere', '2 date de completat'],
      ['20 de lucrători', '20 de fișiere', '20 de date de completat'],
    ]);
  });
});

describe('the work accidents row on a client home', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts the open cases and colours the nearest deadline by how close it is', () => {
    // Friday 27 November 2026; 30 November and 1 December are public holidays.
    vi.useFakeTimers({ now: new Date('2026-11-27T10:00:00+02:00'), toFake: ['Date'] });
    const state = (workAccidents: ClientOverview['workAccidents']) =>
      rowStates(clientOverviewRecord({ workAccidents })).workAccidents;
    const nearest = (dueOn: string, overdue = false) => ({
      openCount: 2,
      nearest: { step: 'investigation' as const, dueOn, dueAt: null, overdue },
    });
    expect(state(null)).toEqual({ tone: 'fact', text: 'niciun eveniment în lucru' });
    expect(state({ openCount: 1, nearest: null })).toEqual({ tone: 'fact', text: '1 în lucru' });
    expect(state(nearest('2026-12-10'))).toEqual({
      tone: 'fact',
      text: '2 în lucru · cercetarea comisiei până pe 10.12.2026',
    });
    expect(state(nearest('2026-12-03'))).toEqual({
      tone: 'todo',
      text: '2 în lucru · cercetarea comisiei până pe 03.12.2026',
    });
    expect(state(nearest('2026-11-26', true))).toEqual({
      tone: 'late',
      text: '2 în lucru · cercetarea comisiei, termen depășit: 26.11.2026',
    });
  });

  it('keeps a client with an open case from reading as new', () => {
    expect(
      isNewClient(
        clientOverviewRecord({
          currentEmployeeCount: 0,
          lastTrainingHeldOn: null,
          workAccidents: { openCount: 1, nearest: null },
        })
      )
    ).toBe(false);
  });
});

describe('a new client', () => {
  const fresh = clientOverviewRecord({
    currentEmployeeCount: 0,
    lastTrainingHeldOn: null,
    workAccidents: null,
    documentation: {
      occupationalSafety: {
        state: 'none',
        issuedCount: 0,
        totalCount: 20,
        missingDataCount: 3,
        waitingDataCount: 0,
        behindCount: 0,
      },
      fireSafety: {
        state: 'none',
        issuedCount: 0,
        totalCount: 24,
        missingDataCount: 0,
        waitingDataCount: 0,
        behindCount: 0,
      },
    },
    missingData: { company: 1 },
  });

  it('is one with nothing filled in, whatever data is still missing', () => {
    expect(isNewClient(fresh)).toBe(true);
    expect(isNewClient({ ...fresh, fileCount: 1 })).toBe(false);
    expect(isNewClient(clientOverviewRecord())).toBe(false);
  });

  it('is not one when something besides its empty data is to be done', () => {
    expect(isNewClient({ ...fresh, pendingSignatureCount: 1 })).toBe(false);
    expect(isNewClient({ ...fresh, riskZoneSuggestionCount: 1 })).toBe(false);
    expect(isNewClient({ ...fresh, contract: { state: 'signed', endingWithin60Days: true } })).toBe(
      false
    );
    expect(
      isNewClient({ ...fresh, contract: { state: 'signed', endingWithin60Days: false } })
    ).toBe(true);
  });

  it('is not one with an overdue extinguisher, though it has no worker yet', () => {
    const overdue = {
      ...fresh,
      fireChecks: {
        overdue: {
          equipmentCount: 1,
          installationCount: 0,
          since: '2026-11-01',
          workplaceName: 'Sediu',
        },
        nextOn: null,
      },
    };
    expect(isNewClient(overdue)).toBe(false);
    const [row] = todoRows(overdue, day);
    expect(row).toMatchObject({ key: 'fire-checks', tone: 'late' });
    expect(`${row!.strong}${row!.after}`).toBe(
      '1 stingător cu termenul de verificare depășit la Sediu, din 01.11.2026'
    );
    expect(rowStates(overdue).fireSafetyMeans).toEqual({ tone: 'late', text: 'termen depășit' });
  });

  it('shows what is still empty in grey, not as a warning', () => {
    const states = newClientRowStates(fresh);
    expect(states.company).toEqual({ tone: 'blank', text: 'de completat' });
    expect(states.documents).toEqual({ tone: 'blank', text: 'de completat' });
    expect(states.workers).toEqual({ tone: 'fact', text: 'niciun lucrător' });
  });
});

describe('the neighbours of a client section', () => {
  it('lead from a data section to the rows beside it, the workplaces on the company page', () => {
    const { previous, next } = sectionNeighbours('fireSafetyMeans', true);
    expect(previous).toMatchObject({
      label: 'Puncte de lucru',
      page: 'details',
      hash: 'puncte-de-lucru',
    });
    expect(next).toMatchObject({ label: 'Posturi și riscuri' });
  });

  it('pass over the company page as one, though two rows lead to it', () => {
    const { previous, next } = sectionNeighbours('details', true);
    expect(previous).toBeNull();
    expect(next).toMatchObject({ label: 'Mijloace de apărare' });
  });

  it('are there for a specialist who opens the contract by its address', () => {
    const { previous, next } = sectionNeighbours('contract', false);
    expect(previous).toMatchObject({ label: 'Documentație SU' });
    expect(next).toMatchObject({ label: 'Alte documente' });
  });

  it('skip the contract for a specialist', () => {
    expect(sectionNeighbours('fireSafetyDocuments', false).next).toMatchObject({
      label: 'Alte documente',
    });
    expect(sectionNeighbours('fireSafetyDocuments', true).next).toMatchObject({
      label: 'Contract',
    });
  });
});
