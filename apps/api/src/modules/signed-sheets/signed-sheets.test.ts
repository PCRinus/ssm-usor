import {
  rowCapacity,
  type SignerService,
  type TrainingDomain,
  transcriptionLineField,
} from '@ssm-usor/contracts';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import type { PdfConverter } from '../../lib/pdf';
import type { FinalizeSignature } from '../../lib/pdf-signing';
import { type TrainingSheetData, transcriptionLine } from '../trainings/sheet';
import type { SheetTrainingRecord } from './form';
import { sheetFacts, sheetRecord, sheetResult } from './form.fixture';
import {
  applySignature,
  currentSheetPdf,
  ensureSignedSheet,
  placeRecord,
  type SignedSheetContext,
  syncRecordRow,
  syncResultRow,
  syncResultRows,
  syncTrainingRows,
  voidRow,
} from './signed-sheets';
import type { RecordOwner, SheetResult, SignedSheetStore, StoredRow, StoredSheet } from './store';

const owner: RecordOwner = {
  clientId: 'c1c1c1c1-0000-4000-8000-000000000001',
  organizationId: '11111111-0000-4000-8000-000000000001',
};
const employeeId = 'e1e1e1e1-0000-4000-8000-000000000001';

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: ArrayBuffer | Uint8Array) => new TextDecoder().decode(bytes);
const buffer = (text: string) => encode(text).buffer as ArrayBuffer;

class MemoryStore implements SignedSheetStore {
  recordList: (SheetTrainingRecord & RecordOwner)[] = [];
  resultList: (SheetResult & RecordOwner)[] = [];
  sheetRows: StoredSheet[] = [];
  rows: StoredRow[] = [];
  /** Electronic signatures, `createdAt` on the same clock as a row's `filledAt`. */
  signatures: { recordId: string; createdAt: string; voided: boolean }[] = [];
  requested = new Set<string>();
  private clock = 0;
  /** How many writes to refuse, as if another write had moved the sheet on first. */
  raceAdvances = 0;
  private ids = 0;

  private id() {
    this.ids += 1;
    return `00000000-0000-4000-8000-${String(this.ids).padStart(12, '0')}`;
  }

  /** The database's clock, a second further on each call. */
  tick() {
    this.clock += 1;
    return new Date(Date.UTC(2026, 9, 18, 9, 0, this.clock)).toISOString();
  }

  sign(recordId: string, voided = false) {
    this.signatures.push({ recordId, createdAt: this.tick(), voided });
  }

  async employee(id: string) {
    return id === employeeId ? owner : null;
  }
  async record(id: string) {
    return this.recordList.find((record) => record.id === id) ?? null;
  }
  async records(employee: string, domain: TrainingDomain) {
    return this.recordList.filter((r) => r.employeeId === employee && r.domain === domain);
  }
  async recordsWithSheet(ids: string[]) {
    return this.recordList
      .filter(
        (record) =>
          ids.includes(record.id) &&
          this.sheetRows.some(
            (sheet) => sheet.employeeId === record.employeeId && sheet.domain === record.domain
          )
      )
      .map((record) => record.id);
  }
  async result(id: string) {
    return this.resultList.find((result) => result.id === id) ?? null;
  }
  async results(employee: string, domain: TrainingDomain) {
    return this.resultList.filter((r) => r.employeeId === employee && r.domain === domain);
  }
  async liveRowOfResult(resultId: string) {
    return this.rows.find((row) => row.testResultId === resultId && !row.voidedAt) ?? null;
  }
  async sheets(employee: string, domain: TrainingDomain, clientId?: string) {
    return this.sheetRows
      .filter(
        (sheet) =>
          sheet.employeeId === employee &&
          sheet.domain === domain &&
          (!clientId || sheet.clientId === clientId)
      )
      .sort((a, b) => a.sequence - b.sequence);
  }
  async sheet(id: string) {
    return this.sheetRows.find((sheet) => sheet.id === id) ?? null;
  }
  async rowsOf(sheetId: string) {
    return this.rows.filter((row) => row.signedSheetId === sheetId);
  }
  async liveRowOf(recordId: string) {
    return this.rows.find((row) => row.trainingRecordId === recordId && !row.voidedAt) ?? null;
  }
  async rowsOfRecord(recordId: string) {
    return this.rows.filter((row) => row.trainingRecordId === recordId);
  }
  async createSheet(sheet: Parameters<SignedSheetStore['createSheet']>[0]) {
    if (
      this.sheetRows.some(
        (each) =>
          each.employeeId === sheet.employeeId &&
          each.domain === sheet.domain &&
          each.sequence === sheet.sequence
      )
    ) {
      return null;
    }
    const created: StoredSheet = {
      ...sheet,
      id: this.id(),
      version: 1,
      certifiedAt: null,
      createdAt: '2026-10-18T09:00:00.000Z',
    };
    this.sheetRows.push(created);
    return created;
  }
  async addRows(rows: Parameters<SignedSheetStore['addRows']>[0]) {
    for (const row of rows) {
      const taken = this.rows.some(
        (each) =>
          (each.signedSheetId === row.signedSheetId && each.rowKey === row.rowKey) ||
          (row.trainingRecordId !== undefined &&
            each.trainingRecordId === row.trainingRecordId &&
            !each.voidedAt) ||
          (row.testResultId !== undefined &&
            each.testResultId === row.testResultId &&
            !each.voidedAt)
      );
      if (taken) return null;
    }
    const added: StoredRow[] = rows.map((row) => ({
      signedSheetId: row.signedSheetId,
      rowKey: row.rowKey,
      trainingRecordId: row.trainingRecordId ?? null,
      testResultId: row.testResultId ?? null,
      id: this.id(),
      filledAt: this.tick(),
      voidedAt: null,
      filledDigest: null,
      printedAsText: row.printedAsText ?? false,
      voidNotedAt: null,
    }));
    this.rows.push(...added);
    return added;
  }
  async removeRow(id: string) {
    this.rows = this.rows.filter((row) => row.id !== id || row.filledDigest);
  }
  async advance(sheet: StoredSheet, changes: Parameters<SignedSheetStore['advance']>[1]) {
    const index = this.sheetRows.findIndex((each) => each.id === sheet.id);
    if (this.raceAdvances > 0) {
      this.raceAdvances -= 1;
      return null;
    }
    if (this.sheetRows[index]!.version !== sheet.version) return null;
    const next = { ...this.sheetRows[index]!, ...changes, version: sheet.version + 1 };
    this.sheetRows[index] = next;
    return next;
  }
  async voidRow(id: string, at: string) {
    const row = this.rows.find((each) => each.id === id)!;
    row.voidedAt = at;
  }
  async setFilledDigest(id: string, digest: string) {
    this.rows.find((each) => each.id === id)!.filledDigest = digest;
  }
  async markVoidNoted(ids: string[], at: string) {
    for (const row of this.rows) if (ids.includes(row.id)) row.voidNotedAt ??= at;
  }
  async signaturesSince(recordId: string, since: string) {
    const made = this.signatures.filter(
      (each) => each.recordId === recordId && each.createdAt >= since
    );
    const voided = made.filter((each) => each.voided).length;
    return { live: made.length - voided, voided };
  }
  async electronicRequested(recordId: string) {
    return this.requested.has(recordId);
  }
}

// The PDF is a log of what was done to it, which the fakes append to.
const signer = {
  prepareSheet: vi.fn(async (pdf: ArrayBuffer, fields: string[]) =>
    buffer(`${decode(pdf)}|prepared ${fields.length}`)
  ),
  addSignatureFields: vi.fn(async (pdf: ArrayBuffer) => pdf),
  fillFields: vi.fn(async (pdf: ArrayBuffer, values: Record<string, string>) =>
    buffer(`${decode(pdf)}|fill ${JSON.stringify(values)}`)
  ),
  beginSignature: vi.fn(async (pdf: ArrayBuffer, options: { field: string; signedAt: string }) => ({
    prepared: buffer(`${decode(pdf)}|begin ${options.field}`),
    toSign: buffer(`attributes of ${options.field}`),
    sessionToken: 'session',
  })),
  finishSignature: vi.fn(async (prepared: ArrayBuffer, _token: string, signature: ArrayBuffer) =>
    buffer(`${decode(prepared)}|signed ${decode(signature)}`)
  ),
  validate: vi.fn(),
  stampPages: vi.fn(async (pdf: ArrayBuffer, text: string) =>
    buffer(`${decode(pdf)}|stamp ${text}`)
  ),
} satisfies SignerService;

const pdf: PdfConverter = {
  convertDocx: vi.fn(),
  convertDocuments: vi.fn(),
  convertForm: vi.fn(async () => encode('%PDF form')),
  mergePdfs: vi.fn(async (files: Uint8Array[]) => encode(files.map(decode).join(' + '))),
  convertXlsx: vi.fn(),
};

let memory: MemoryStore;
let files: Map<string, Uint8Array>;
let drawn: TrainingSheetData[];
let templateFields: string;
const transcribingTemplate = `<w:alias w:val="${transcriptionLineField}"/><w:alias w:val="p1_note"/>`;
let ctx: SignedSheetContext;

beforeEach(() => {
  vi.clearAllMocks();
  memory = new MemoryStore();
  files = new Map();
  drawn = [];
  templateFields = transcribingTemplate;
  ctx = {
    store: memory,
    files: {
      readTemplate: vi.fn(),
      readDocument: async (path) => files.get(path)!,
      async writeDocument(path, bytes, options) {
        if (files.has(path) && !options.replace) throw new Error('exists');
        files.set(path, bytes);
      },
      removeDocument: async (path) => {
        files.delete(path);
      },
    },
    pdf,
    signer,
    sheetFacts: async () => sheetFacts,
    drawForm: async (_domain, data) => {
      drawn.push(data);
      return zipSync({ 'word/document.xml': strToU8(templateFields) });
    },
    now: () => new Date('2026-10-18T10:00:00Z'),
  };
});

const add = (record: SheetTrainingRecord) => {
  memory.recordList.push({ ...record, ...owner });
  return record;
};

const stored = async (sheet: StoredSheet) => decode(files.get(sheet.storagePath)!);

describe('ensureSignedSheet', () => {
  it('draws the material field of a hiring training recorded in the app as tall as its text', async () => {
    const material = 'Legislația de securitate și sănătate în muncă; '.repeat(5).trim();
    add(sheetRecord('introductory_general', '2026-03-01', { training: { material } }));

    await ensureSignedSheet(ctx, employeeId, 'ssm');

    const { h1, h2 } = drawn[0]!.form;
    expect(h1.materialPlaceholder.split('\n')).toHaveLength(3);
    expect(h2.materialPlaceholder.split('\n')).toHaveLength(5);
  });

  it('stores a new sheet with the paper rows printed, and fills every other record into the next rows', async () => {
    const paper = add(sheetRecord('periodic', '2025-04-01', { source: 'paper' }));
    const recorded = add(sheetRecord('periodic', '2026-04-01'));

    const sheet = await ensureSignedSheet(ctx, employeeId, 'ssm');

    expect(sheet).toMatchObject({
      ...owner,
      employeeId,
      domain: 'ssm',
      sequence: 1,
      version: 2,
      rowCapacity: rowCapacity('ssm'),
      rowsUsed: 2,
    });
    expect(sheet.storagePath).toMatch(
      new RegExp(
        `^${owner.organizationId}/signed-sheets/${owner.clientId}/${employeeId}/ssm-1/v2-[0-9a-f]{8}\\.pdf$`
      )
    );
    expect(drawn[0]!.form.rows).toMatchObject({ p1: false, p2: true });
    expect(drawn[0]!.periodic.map((row) => row.heldOn)).toEqual(['01.04.2025']);
    const [, fields] = signer.prepareSheet.mock.calls[0]!;
    expect(fields).toContain('p2_sig_trainee');
    expect(fields).not.toContain('p1_sig_trainee');
    expect(await stored(sheet)).toMatch(
      new RegExp(`^%PDF form\\|prepared ${fields.length}\\|fill .*transcription_line.*\\|fill `)
    );
    expect(sheet.form).toBe(2);
    expect(memory.rows).toMatchObject([
      { rowKey: 'p1', trainingRecordId: paper.id, printedAsText: true, filledDigest: null },
      { rowKey: 'p2', trainingRecordId: recorded.id, printedAsText: false },
    ]);
    expect(memory.rows[1]!.filledDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(signer.fillFields.mock.calls[0]![1]).toEqual({
      [transcriptionLineField]: transcriptionLine,
    });
    expect(signer.fillFields.mock.calls[1]![1]).toMatchObject({
      p2_date: '01.04.2026',
      p2_note: 'semnat pe\nhârtie',
    });
  });

  it('reads the sheet once for every row it fills on it', async () => {
    add(sheetRecord('periodic', '2025-04-01', { source: 'paper' }));
    add(sheetRecord('periodic', '2026-04-01'));
    add(sheetRecord('periodic', '2026-07-01'));
    add(sheetRecord('periodic', '2026-10-01', { source: 'paper' }));
    const reads = vi.spyOn(memory, 'sheet');

    await ensureSignedSheet(ctx, employeeId, 'ssm');

    expect(signer.fillFields.mock.calls.at(-1)![1]).toMatchObject({
      p3_date: '01.04.2026',
      p4_date: '01.07.2026',
    });
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('leaves the note empty for a record somebody is asked to sign electronically', async () => {
    const record = add(sheetRecord('periodic', '2026-04-01'));
    memory.requested.add(record.id);

    await ensureSignedSheet(ctx, employeeId, 'ssm');

    expect(signer.fillFields.mock.calls[0]![1]).toMatchObject({ p1_note: '' });
  });

  it('gives the hiring blocks to the newest training of each phase only', async () => {
    const older = add(sheetRecord('introductory_general', '2025-01-05'));
    const newer = add(sheetRecord('introductory_general', '2026-01-05'));

    await ensureSignedSheet(ctx, employeeId, 'ssm');

    expect(memory.rows.map((row) => [row.rowKey, row.trainingRecordId])).toEqual([
      ['h1', newer.id],
    ]);
    expect(await ctx.store.liveRowOf(older.id)).toBeNull();
  });

  it('answers the current sheet while it has room, and a continuation once it is full', async () => {
    const first = await ensureSignedSheet(ctx, employeeId, 'su');
    expect(await ensureSignedSheet(ctx, employeeId, 'su')).toEqual(first);

    memory.sheetRows[0]!.rowsUsed = rowCapacity('su');
    const next = await ensureSignedSheet(ctx, employeeId, 'su');
    expect(next.sequence).toBe(2);
    expect(drawn[1]!.form.continuation).toBe('Fișa nr. 2, în continuarea fișei nr. 1');
  });

  it('refuses while the sheet lacks what it prints', async () => {
    ctx.sheetFacts = async () => ({
      ...sheetFacts,
      employee: { ...sheetFacts.employee, commuteRoute: null },
    });
    await expect(ensureSignedSheet(ctx, employeeId, 'ssm')).rejects.toMatchObject({
      code: 'conflict',
      reason: 'missing_sheet_data',
    });
    expect(memory.sheetRows).toEqual([]);
  });

  it('answers the sheet another request made first, and drops its own file', async () => {
    const theirs = await ensureSignedSheet(ctx, employeeId, 'ssm');
    vi.spyOn(memory, 'sheets').mockResolvedValueOnce([]);
    expect(await ensureSignedSheet(ctx, employeeId, 'ssm')).toEqual(theirs);
    expect([...files.keys()]).toEqual([theirs.storagePath]);
  });
});

describe('placeRecord', () => {
  it('fills the next periodic row and moves the sheet to its next version', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(
      sheetRecord('periodic', '2026-04-03', { training: { durationMinutes: 90 } })
    );
    memory.requested.add(record.id);

    const placed = await placeRecord(ctx, record.id);

    expect(placed.rowKey).toBe('p1');
    expect(placed.sheet).toMatchObject({ version: 2, rowsUsed: 1 });
    const [, values] = signer.fillFields.mock.calls[0]!;
    expect(values).toMatchObject({ p1_date: '03.04.2026', p1_duration: '1,5', p1_note: '' });
    expect(await stored(placed.sheet)).toContain('|fill {"p1_date":"03.04.2026"');
  });

  it('keeps a placed record on its row, filling it again only when it changed and nobody has signed it', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const placed = await placeRecord(ctx, record.id);
    const again = await placeRecord(ctx, record.id);
    expect(again.id).toBe(placed.id);
    expect(again.sheet.version).toBe(placed.sheet.version);

    memory.recordList[0]!.occupation = 'Lăcătuș';
    const refilled = await placeRecord(ctx, record.id);
    expect(refilled.sheet.version).toBe(placed.sheet.version + 1);
    expect(signer.fillFields.mock.calls.at(-1)![1]).toMatchObject({ p1_occupation: 'Lăcătuș' });

    memory.sign(record.id);
    memory.recordList[0]!.occupation = 'Sudor';
    const signed = await placeRecord(ctx, record.id);
    expect(signed.sheet.version).toBe(refilled.sheet.version);
    expect(signer.fillFields).toHaveBeenCalledTimes(2);
  });

  it("takes a signature's lock refusing a refill as the row filled, when another write filled it so", async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const placed = await placeRecord(ctx, record.id);
    memory.recordList[0]!.occupation = 'Lăcătuș';
    const wanted = (await syncRecordRow(ctx, record.id, { create: false }))!.filledDigest;
    memory.rows[0]!.filledDigest = 'stale';
    signer.fillFields.mockImplementationOnce(async () => {
      memory.rows[0]!.filledDigest = wanted;
      throw new ApiError('conflict', undefined, undefined, 'locked_field');
    });

    await expect(placeRecord(ctx, record.id)).resolves.toMatchObject({ id: placed.id });

    memory.rows[0]!.filledDigest = 'stale';
    signer.fillFields.mockRejectedValueOnce(
      new ApiError('conflict', undefined, undefined, 'locked_field')
    );
    await expect(placeRecord(ctx, record.id)).rejects.toMatchObject({ reason: 'row_locked' });
  });

  it('puts the hiring trainings on their blocks, the admission with the workplace one', async () => {
    const workplace = add(
      sheetRecord('workplace', '2026-01-06', {
        admission: { admittedOn: '2026-01-06', name: 'Ion POP', jobTitle: 'Șef atelier' },
      })
    );
    const placed = await placeRecord(ctx, workplace.id);
    expect(placed.rowKey).toBe('h2');
    expect(signer.fillFields.mock.calls[0]![1]).toMatchObject({
      h2_place: 'Punct de lucru Str. Fabricii 3 – Atelier',
      adm_name: 'Ion POP',
    });
  });

  it("puts a supplementary training in the occupational safety sheet's own table", async () => {
    const supplementary = add(
      sheetRecord('supplementary', '2026-05-18', {
        training: { supplementaryReason: 'after_accident' },
      })
    );
    expect((await placeRecord(ctx, supplementary.id)).rowKey).toBe('s1');
    const fire = add(
      sheetRecord('supplementary', '2026-05-18', {
        domain: 'su',
        training: { supplementaryReason: 'after_accident', verifier: null },
      })
    );
    expect((await placeRecord(ctx, fire.id)).rowKey).toBe('p1');
  });

  it('starts a continuation sheet when the table is full', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    memory.sheetRows[0]!.rowsUsed = rowCapacity('ssm') - 1;
    const last = add(sheetRecord('periodic', '2026-04-03'));
    const next = add(sheetRecord('periodic', '2026-10-03'));
    expect((await placeRecord(ctx, last.id)).rowKey).toBe(`p${rowCapacity('ssm')}`);
    const placed = await placeRecord(ctx, next.id);
    expect(placed).toMatchObject({ rowKey: 'p1', sheet: { sequence: 2 } });
  });

  it('moves a record whose electronic signatures were all voided to a new row, and notes the old one anulat', async () => {
    const first = add(sheetRecord('introductory_general', '2026-01-05'));
    const original = await placeRecord(ctx, first.id);
    memory.sign(first.id, true);

    const placed = await placeRecord(ctx, first.id);

    expect(placed).toMatchObject({ rowKey: 'h1', sheet: { sequence: 2 } });
    const old = memory.rows.find((row) => row.id === original.id)!;
    expect(old.voidedAt).not.toBeNull();
    expect(old.voidNotedAt).toBeNull();

    await voidRow(ctx, first.id);

    expect(signer.fillFields.mock.calls.at(-1)![1]).toEqual({ h1_note: 'anulat' });
    expect(old.voidNotedAt).not.toBeNull();
    expect((await ctx.store.liveRowOf(first.id))?.id).toBe(placed.id);
  });

  it('moves a record to a row of its kind after its training changed phase', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const original = await placeRecord(ctx, record.id);
    memory.recordList[0]!.training = {
      ...memory.recordList[0]!.training,
      phase: 'supplementary',
      supplementaryReason: 'after_accident',
    };

    const placed = await placeRecord(ctx, record.id);

    expect(placed.rowKey).toBe('s1');
    expect(memory.rows.find((row) => row.id === original.id)!.voidedAt).not.toBeNull();
  });

  it('notes a record from paper placed after its sheet was made as transcribed, with the line', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const late = add(sheetRecord('periodic', '2024-04-03', { source: 'paper' }));
    await placeRecord(ctx, late.id);
    expect(signer.fillFields.mock.calls[0]![1]).toMatchObject({
      p1_note: 'transcris;\nsemnat pe hârtie',
      [transcriptionLineField]: transcriptionLine,
    });
  });

  it('keeps the old note and no line on a sheet stored before the transcription form', async () => {
    const sheet = await ensureSignedSheet(ctx, employeeId, 'ssm');
    memory.sheetRows.find((each) => each.id === sheet.id)!.form = 1;
    const late = add(sheetRecord('periodic', '2024-04-03', { source: 'paper' }));
    await placeRecord(ctx, late.id);
    const values = signer.fillFields.mock.calls[0]![1];
    expect(values).toMatchObject({ p1_note: 'semnat pe hârtie' });
    expect(values).not.toHaveProperty(transcriptionLineField);
  });

  it('keeps a sheet drawn from a template registered before the transcription form as the earlier form, for good', async () => {
    templateFields = '<w:alias w:val="p1_note"/>';
    add(sheetRecord('periodic', '2026-04-01'));
    const sheet = await ensureSignedSheet(ctx, employeeId, 'ssm');
    expect(sheet.form).toBe(1);

    templateFields = transcribingTemplate;
    signer.fillFields.mockClear();
    const late = add(sheetRecord('periodic', '2024-04-03', { source: 'paper' }));
    await placeRecord(ctx, late.id);
    const values = signer.fillFields.mock.calls[0]![1];
    expect(values).toMatchObject({ p2_note: 'semnat pe hârtie' });
    expect(values).not.toHaveProperty(transcriptionLineField);
  });

  it('fills no line on a sheet with paper rows drawn from a template without its field', async () => {
    templateFields = '<w:alias w:val="p1_note"/>';
    add(sheetRecord('periodic', '2025-04-01', { source: 'paper' }));
    const sheet = await ensureSignedSheet(ctx, employeeId, 'ssm');
    expect(sheet.form).toBe(1);
    expect(signer.fillFields).not.toHaveBeenCalled();
  });

  it('releases the reserved row after two lost publication races', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03', { source: 'paper' }));
    memory.raceAdvances = 2;
    await expect(placeRecord(ctx, record.id)).rejects.toMatchObject({ reason: 'sheet_busy' });
    expect(memory.rows).toEqual([]);
    expect(files.size).toBe(1);
  });

  it('releases the row if the second fill fails before it can publish', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03'));
    memory.raceAdvances = 1;
    signer.fillFields
      .mockResolvedValueOnce(buffer('candidate'))
      .mockRejectedValueOnce(new ApiError('service_unavailable'));
    await expect(placeRecord(ctx, record.id)).rejects.toBeInstanceOf(ApiError);
    expect(memory.rows).toEqual([]);
  });

  it('discards the candidate and frees a reserved row after a confirmed rejection', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03'));
    vi.spyOn(ctx.store, 'advance').mockImplementationOnce(async (_sheet, _changes, discard) => {
      await discard!();
      throw new ApiError('validation_error');
    });
    await expect(placeRecord(ctx, record.id)).rejects.toMatchObject({ code: 'validation_error' });
    expect(memory.rows).toEqual([]);
    expect(files.size).toBe(1);
  });

  it('keeps the file and reserved row when a publication response is lost', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03'));
    vi.spyOn(memory, 'advance').mockRejectedValueOnce(new ApiError('service_unavailable'));
    await expect(placeRecord(ctx, record.id)).rejects.toBeInstanceOf(ApiError);
    expect(files.size).toBe(2);
    expect(memory.rows).toHaveLength(1);
    const reserved = memory.rows[0]!.id;
    expect((await placeRecord(ctx, record.id)).id).toBe(reserved);
  });

  it('frees the row again when the fill fails', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03'));
    signer.fillFields.mockRejectedValueOnce(new ApiError('service_unavailable'));
    await expect(placeRecord(ctx, record.id)).rejects.toBeInstanceOf(ApiError);
    expect(memory.rows).toEqual([]);
  });
});

describe('syncTrainingRows', () => {
  it('fills the rows of records whose employee has a sheet, leaves the others, and swallows a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const onSheet = add(sheetRecord('periodic', '2026-04-03'));
    const fire = add(sheetRecord('periodic', '2026-04-03', { domain: 'su' }));

    vi.spyOn(memory, 'recordsWithSheet').mockResolvedValueOnce(['missing', onSheet.id, fire.id]);
    await syncTrainingRows(ctx, [onSheet.id, fire.id, 'missing']);

    expect((await ctx.store.liveRowOf(onSheet.id))?.rowKey).toBe('p1');
    expect(await ctx.store.liveRowOf(fire.id)).toBeNull();
    expect(memory.sheetRows.filter((sheet) => sheet.domain === 'su')).toEqual([]);
  });

  it('keeps an edit when the write of the save before it lands last', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03', { occupation: 'Sudor' }));
    const write = ctx.files.writeDocument;
    vi.spyOn(ctx.files, 'writeDocument').mockImplementationOnce(async (...args) => {
      const at = memory.recordList.findIndex((each) => each.id === record.id);
      memory.recordList[at] = { ...memory.recordList[at]!, occupation: 'Lăcătuș' };
      memory.raceAdvances = 1;
      return write(...args);
    });

    await placeRecord(ctx, record.id);

    expect(signer.fillFields.mock.lastCall?.[1]).toMatchObject({ p1_occupation: 'Lăcătuș' });
    const filled = signer.fillFields.mock.calls.length;
    await placeRecord(ctx, record.id);
    expect(signer.fillFields).toHaveBeenCalledTimes(filled);
  });

  it('fills the other rows of a first sheet when one is voided while it is drawn up', async () => {
    add(sheetRecord('periodic', '2026-04-03'));
    add(sheetRecord('periodic', '2026-07-03', { occupation: 'Lăcătuș' }));
    const write = ctx.files.writeDocument;
    vi.spyOn(ctx.files, 'writeDocument')
      .mockImplementationOnce(write)
      .mockImplementationOnce(async (...args) => {
        memory.rows[0]!.voidedAt = '2026-07-04T10:00:00.000Z';
        memory.raceAdvances = 1;
        return write(...args);
      });

    await ensureSignedSheet(ctx, employeeId, 'ssm');

    const filled = signer.fillFields.mock.lastCall![1];
    expect(filled).toMatchObject({ p2_occupation: 'Lăcătuș' });
    expect(filled).not.toHaveProperty('p1_occupation');
    expect(memory.rows.map((row) => row.filledDigest !== null)).toEqual([false, true]);
  });

  it("fills the continuation when the first sheet's only new row is voided while it is drawn up", async () => {
    for (let day = 1; day < rowCapacity('ssm'); day++) {
      add(sheetRecord('periodic', `2026-01-${String(day).padStart(2, '0')}`, { source: 'paper' }));
    }
    const voided = add(sheetRecord('periodic', '2026-04-03'));
    const other = add(sheetRecord('periodic', '2026-07-03', { occupation: 'Lăcătuș' }));
    const write = ctx.files.writeDocument;
    vi.spyOn(ctx.files, 'writeDocument')
      .mockImplementationOnce(write)
      .mockImplementationOnce(write)
      .mockImplementationOnce(async (...args) => {
        memory.rows.find((row) => row.trainingRecordId === voided.id)!.voidedAt =
          '2026-07-04T10:00:00.000Z';
        memory.raceAdvances = 1;
        return write(...args);
      });

    await expect(ensureSignedSheet(ctx, employeeId, 'ssm')).rejects.toMatchObject({
      reason: 'sheet_busy',
    });

    expect(await ctx.store.liveRowOf(other.id)).toMatchObject({ rowKey: 'p1' });
    expect((await ctx.store.liveRowOf(other.id))!.filledDigest).not.toBeNull();
    expect(signer.fillFields.mock.lastCall![1]).toMatchObject({ p1_occupation: 'Lăcătuș' });
  });

  it('leaves a row voided while it was being written as anulat', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03', { occupation: 'Sudor' }));
    await placeRecord(ctx, record.id);
    memory.recordList[0] = { ...memory.recordList[0]!, occupation: 'Lăcătuș' };
    const write = ctx.files.writeDocument;
    vi.spyOn(ctx.files, 'writeDocument').mockImplementationOnce(async (...args) => {
      memory.rows[0]!.voidedAt = '2026-04-04T10:00:00.000Z';
      memory.raceAdvances = 1;
      return write(...args);
    });

    await expect(placeRecord(ctx, record.id)).rejects.toMatchObject({ reason: 'sheet_busy' });

    expect(signer.fillFields.mock.lastCall?.[1]).toEqual({ p1_note: 'anulat' });
    expect(memory.rows).toHaveLength(1);
  });

  it('leaves a row that another write filled and a signature locked in the meantime', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const record = add(sheetRecord('periodic', '2026-04-03'));
    signer.fillFields.mockImplementationOnce(async () => {
      memory.rows[0]!.filledDigest = 'f'.repeat(64);
      throw new ApiError('conflict', undefined, undefined, 'locked_field');
    });

    await expect(placeRecord(ctx, record.id)).rejects.toMatchObject({ reason: 'locked_field' });

    expect(memory.rows).toHaveLength(1);
  });

  it('reads no record of an employee without a stored sheet', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const read = vi.spyOn(memory, 'record');

    await syncTrainingRows(ctx, [record.id]);

    expect(read).not.toHaveBeenCalled();
  });
});

describe('voidRow', () => {
  it('voids the live row of a record whose signatures were voided, writes anulat in its note and keeps the bytes before it', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const placed = await placeRecord(ctx, record.id);
    memory.sign(record.id, true);

    const [voided] = await voidRow(ctx, record.id);

    expect(voided).toMatchObject({ voidedAt: '2026-10-18T10:00:00.000Z' });
    expect(voided!.voidNotedAt).not.toBeNull();
    expect(signer.fillFields.mock.calls.at(-1)![1]).toEqual({ p1_note: 'anulat' });
    expect(await ctx.store.liveRowOf(record.id)).toBeNull();
    expect(files.get(placed.sheet.storagePath)).toBeDefined();
  });

  it('publishes the bytes of the prepared sheet, the fill and the void under separate paths', async () => {
    const create = vi.spyOn(memory, 'createSheet');
    const advance = vi.spyOn(memory, 'advance');
    const record = add(sheetRecord('periodic', '2026-04-03'));
    await placeRecord(ctx, record.id);
    memory.rows[0]!.voidedAt = '2026-10-18T09:59:00.000Z';
    await voidRow(ctx, record.id);
    const versions = [create.mock.calls[0]![0], ...advance.mock.calls.map(([, change]) => change)];
    expect(versions).toHaveLength(3);
    expect(files.size).toBe(3);
    for (const [index, version] of versions.entries()) {
      expect(version.storagePath).toContain(`/ssm-1/v${index + 1}-`);
      const bytes = files.get(version.storagePath)!;
      expect(version.sizeBytes).toBe(bytes.byteLength);
      expect(version.digest).toBe(await sha256(bytes));
    }
  });

  it('notes a row the database voided, and leaves a row nobody voided', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    await placeRecord(ctx, record.id);
    const calls = signer.fillFields.mock.calls.length;

    await voidRow(ctx, record.id);
    expect(signer.fillFields).toHaveBeenCalledTimes(calls);

    memory.rows[0]!.voidedAt = '2026-10-18T09:59:00.000Z';
    await voidRow(ctx, record.id);
    expect(signer.fillFields.mock.calls.at(-1)![1]).toEqual({ p1_note: 'anulat' });
  });

  it('refuses a record that has no row', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    await expect(voidRow(ctx, record.id)).rejects.toMatchObject({
      reason: 'record_not_on_sheet',
    });
  });
});

describe('applySignature', () => {
  const finalize: FinalizeSignature = async ({
    documentId,
    version,
    path,
    digestAfter,
    sizeBytes,
    signedAt,
    notedRows,
  }) => {
    expect(sizeBytes).toBe(files.get(path)!.byteLength);
    const sheet = await ctx.store.sheet(documentId);
    if (!sheet || sheet.version !== version) return false;
    const after = await ctx.store.advance(sheet, {
      storagePath: path,
      digest: digestAfter,
      sizeBytes,
    });
    if (after) after.certifiedAt ??= signedAt.toISOString();
    if (after) await ctx.store.markVoidNoted(notedRows ?? [], signedAt.toISOString());
    return Boolean(after);
  };

  const trainee = {
    certificatePem: '-----BEGIN CERTIFICATE-----',
    chainPem: ['-----BEGIN CERTIFICATE----- CA'],
    name: 'Ana Ștefănescu',
    jobTitle: 'Sudor',
  };
  const sign = vi.fn<(toSign: ArrayBuffer, prepared: ArrayBuffer) => Promise<ArrayBuffer>>(
    async (toSign) => buffer(`r||s over ${decode(toSign)}`)
  );

  it('signs the slot on the row in two phases, certifying the sheet with the first signature', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const placed = await placeRecord(ctx, record.id);

    const result = await applySignature(ctx, record.id, 'trainee', trainee, sign, finalize);

    const [, options] = signer.beginSignature.mock.calls[0]!;
    expect(options).toMatchObject({
      field: 'p1_sig_trainee',
      certify: true,
      lockFields: ['p1_date', 'p1_duration', 'p1_occupation', 'p1_material'],
      appearanceLines: ['Ana Ștefănescu', 'semnat electronic', '18.10.2026'],
      signedAt: '2026-10-18T10:00:00.000Z',
      reason: 'Instruirea din 03.04.2026: semnătura celui instruit',
    });
    expect(decode(sign.mock.calls[0]![0])).toBe('attributes of p1_sig_trainee');
    expect(decode(sign.mock.calls[0]![1])).toMatch(/\|begin p1_sig_trainee$/);
    expect(result.digestBefore).toBe(placed.sheet.digest);
    expect(result.signedAt.toISOString()).toBe('2026-10-18T10:00:00.000Z');
    const sheet = (await ctx.store.sheet(result.sheetId))!;
    expect(result).toMatchObject({ digestAfter: sheet.digest, version: sheet.version });
    expect(sheet.certifiedAt).toBe('2026-10-18T10:00:00.000Z');
    expect(await stored(sheet)).toMatch(/\|begin p1_sig_trainee\|signed r\|\|s over attributes/);

    await applySignature(ctx, record.id, 'trainer', trainee, sign, finalize);
    expect(signer.beginSignature.mock.calls[1]![1]).toMatchObject({
      field: 'p1_sig_trainer',
      certify: false,
    });
  });

  it("signs the workplace record's admission on the admission block", async () => {
    const record = add(
      sheetRecord('workplace', '2026-01-06', {
        admission: { admittedOn: '2026-01-06', name: 'Ion POP', jobTitle: 'Șef atelier' },
      })
    );
    await placeRecord(ctx, record.id);
    await applySignature(ctx, record.id, 'admitter', trainee, sign, finalize);
    expect(signer.beginSignature.mock.calls[0]![1]).toMatchObject({
      field: 'adm_sig',
      lockFields: expect.arrayContaining(['h2_material', 'adm_name']),
    });
  });

  it('signs again on the newer bytes, at a moment taken anew, when another write moved the sheet on first', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    await placeRecord(ctx, record.id);
    const files_before = files.size;
    memory.raceAdvances = 1;
    let minute = 0;
    ctx.now = () => new Date(Date.UTC(2026, 9, 18, 10, minute++));

    const result = await applySignature(ctx, record.id, 'trainee', trainee, sign, finalize);

    expect(sign).toHaveBeenCalledTimes(2);
    const moments = signer.beginSignature.mock.calls.map(([, options]) => options.signedAt);
    expect(moments[1]).not.toBe(moments[0]);
    expect(result.signedAt.toISOString()).toBe(moments[1]);
    expect(files.size).toBe(files_before + 1);
  });

  it('gives up after a second lost race, leaving the sheet as it was', async () => {
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const placed = await placeRecord(ctx, record.id);
    memory.raceAdvances = 2;
    await expect(
      applySignature(ctx, record.id, 'trainee', trainee, sign, finalize)
    ).rejects.toMatchObject({
      reason: 'sheet_busy',
    });
    expect((await ctx.store.sheet(placed.sheet.id))!.version).toBe(placed.sheet.version);
  });

  it('refuses a slot the form has no signature for, and a record without a row', async () => {
    const fire = add(sheetRecord('periodic', '2026-04-03', { domain: 'su' }));
    await placeRecord(ctx, fire.id);
    await expect(
      applySignature(ctx, fire.id, 'verifier', trainee, sign, finalize)
    ).rejects.toMatchObject({
      reason: 'slot_not_on_sheet',
    });
    const unplaced = add(sheetRecord('periodic', '2026-05-03', { domain: 'su' }));
    await expect(
      applySignature(ctx, unplaced.id, 'trainee', trainee, sign, finalize)
    ).rejects.toMatchObject({
      reason: 'record_not_on_sheet',
    });
    expect(sign).not.toHaveBeenCalled();
  });

  it('refuses bytes that do not match the digest of their version', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const record = add(sheetRecord('periodic', '2026-04-03'));
    const placed = await placeRecord(ctx, record.id);
    files.set(placed.sheet.storagePath, encode('tampered'));
    await expect(
      applySignature(ctx, record.id, 'trainee', trainee, sign, finalize)
    ).rejects.toMatchObject({
      code: 'internal_error',
    });
  });
});

describe('currentSheetPdf', () => {
  it('answers nothing before signing, the stored sheet, then the sheets merged into a stamped copy', async () => {
    expect(await currentSheetPdf(ctx, employeeId, 'ssm')).toBeNull();
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const single = (await currentSheetPdf(ctx, employeeId, 'ssm'))!;
    expect(single).toMatchObject({ copy: false, sequence: 1 });
    expect(decode(single.pdf)).toMatch(/^%PDF form/);

    memory.sheetRows[0]!.rowsUsed = rowCapacity('ssm');
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const merged = (await currentSheetPdf(ctx, employeeId, 'ssm'))!;
    expect(merged).toMatchObject({ copy: true, sequence: null });
    expect(decode(merged.pdf).split(' + ')).toHaveLength(2);
    expect(decode(merged.pdf)).toMatch(
      /\|stamp Copie de citire – semnăturile se verifică pe fișele originale$/
    );

    const second = (await currentSheetPdf(ctx, employeeId, 'ssm', { sequence: 2 }))!;
    expect(second).toMatchObject({ copy: false, sequence: 2 });
    await expect(currentSheetPdf(ctx, employeeId, 'ssm', { sequence: 3 })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await currentSheetPdf(ctx, employeeId, 'ssm', { clientId: 'another' })).toBeNull();
  });
});

// The signer does not wrap, so the fields come broken into lines at the box width.
const unwrapped = (values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, value.replace(/\n/g, ' ')])
  );

describe('the rows of test results', () => {
  let results = 0;
  const addResult = (
    domain: TrainingDomain,
    takenOn: string,
    overrides: Parameters<typeof sheetResult>[2] = {}
  ) => {
    results += 1;
    const result = {
      ...sheetResult(domain === 'su' ? 'annual' : 'hiring', takenOn, overrides),
      id: `7e7e7e7e-0000-4000-8000-${String(results).padStart(12, '0')}`,
      employeeId,
      domain,
      ...owner,
    };
    memory.resultList.push(result);
    return result;
  };

  it('leaves an employee without a stored sheet alone', async () => {
    const result = addResult('ssm', '2026-01-06');
    expect(await syncResultRow(ctx, result.id)).toBeNull();
    expect(memory.sheetRows).toEqual([]);
  });

  it("fills the next row of the occupational safety sheet's test block, with no signature field", async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const first = addResult('ssm', '2026-01-06');
    const second = addResult('ssm', '2026-03-02', { examiner: null });

    await syncResultRows(ctx, [first.id, second.id]);

    expect(memory.rows.map((row) => [row.rowKey, row.testResultId])).toEqual([
      ['t1', first.id],
      ['t2', second.id],
    ]);
    expect(unwrapped(signer.fillFields.mock.calls.at(-2)![1])).toEqual({
      t1_date: '06.01.2026',
      t1_material: 'Test de verificare a cunoștințelor la angajare (TASSM)',
      t1_grade: 'Admis',
      t1_examiner: 'Dan MARIN, Inspector SSM',
      t1_note: '',
    });
    expect(signer.fillFields.mock.calls.at(-1)![1]).toMatchObject({ t2_examiner: '' });
    expect(memory.sheetRows[0]!.rowsUsed).toBe(0);
  });

  it('fills the next periodic row of the fire-safety sheet, after the trainings before it', async () => {
    add(sheetRecord('periodic', '2026-02-01', { domain: 'su' }));
    await ensureSignedSheet(ctx, employeeId, 'su');
    const result = addResult('su', '2026-05-04', {
      examiner: { name: 'Radu STAN', jobTitle: 'Cadru tehnic PSI' },
    });

    const placed = await syncResultRow(ctx, result.id);

    expect(placed).toMatchObject({ rowKey: 'p2', testResultId: result.id });
    expect(placed!.sheet.rowsUsed).toBe(2);
    const values = signer.fillFields.mock.calls.at(-1)![1];
    expect(values).toMatchObject({ p2_date: '04.05.2026', p2_duration: '', p2_note: '' });
    expect(values.p2_material!.replace(/\n/g, ' ')).toBe(
      'Verificare anuală pe bază de test (TPSU): admis (examinator: Radu STAN, Cadru tehnic PSI)'
    );
    expect(values).not.toHaveProperty('p2_sig_trainee');
  });

  it('places the results an employee has when their first sheet is drawn up, among the trainings by date', async () => {
    const later = add(sheetRecord('periodic', '2026-06-01', { domain: 'su' }));
    const result = addResult('su', '2026-03-01');
    const earlier = add(sheetRecord('periodic', '2026-02-01', { domain: 'su' }));

    await ensureSignedSheet(ctx, employeeId, 'su');

    expect(
      memory.rows.map((row) => [row.rowKey, row.trainingRecordId ?? row.testResultId])
    ).toEqual([
      ['p1', earlier.id],
      ['p2', result.id],
      ['p3', later.id],
    ]);
  });

  it('fills the row again when the result changes, and leaves it while it is the same', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const result = addResult('ssm', '2026-01-06');
    await syncResultRow(ctx, result.id);
    const fills = signer.fillFields.mock.calls.length;

    await syncResultRow(ctx, result.id);
    expect(signer.fillFields.mock.calls).toHaveLength(fills);

    result.examiner = { name: 'Elena VOICU', jobTitle: 'Inspector SSM' };
    const placed = await syncResultRow(ctx, result.id);
    expect(placed!.rowKey).toBe('t1');
    expect(unwrapped(signer.fillFields.mock.calls.at(-1)![1])).toMatchObject({
      t1_examiner: 'Elena VOICU, Inspector SSM',
    });
    expect(memory.rows).toHaveLength(1);
  });

  it('runs on to a continuation sheet once the five rows of the test block are taken', async () => {
    await ensureSignedSheet(ctx, employeeId, 'ssm');
    const all = Array.from({ length: 6 }, (_, index) => addResult('ssm', `2026-0${index + 1}-10`));

    await syncResultRows(
      ctx,
      all.map((result) => result.id)
    );

    expect(memory.sheetRows.map((sheet) => sheet.sequence)).toEqual([1, 2]);
    expect(memory.rows.at(-1)).toMatchObject({
      rowKey: 't1',
      signedSheetId: memory.sheetRows[1]!.id,
      testResultId: all[5]!.id,
    });
  });
});
