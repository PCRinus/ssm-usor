import {
  lockFieldsOf,
  missingSheetDataLabels,
  rowCapacity,
  sheetFieldNames,
  type SheetRowKey,
  type SheetSignerSlot,
  signatureFieldOf,
  tableCapacity,
  tableRowKey,
  tableRowOf,
  type TrainingDomain,
  trainingSheetTypeKeys,
  transcriptionLineField,
} from '@ssm-usor/contracts';
import type { Context } from 'hono';

import { type AdminClient, createLastingAdminClient } from '../../lib/admin-db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, failureLabel } from '../../lib/errors';
import { sha256 } from '../../lib/hash';
import {
  arrayBufferOf,
  type FinalizeSignature,
  type PdfSigningServices,
  pdfSigningServicesFor,
  rewriteVersioned,
  signField,
} from '../../lib/pdf-signing';
import { printedNames } from '../../lib/printed-names';
import { mergeBuiltIn } from '../../lib/templates';
import { backupProducer, type EnqueueBackup } from '../signing/pdf-publication';
import { loadSheetFacts } from '../trainings/employee-sheets';
import {
  chronological,
  chronologicalResults,
  materialOf,
  missingSheetDataOf,
  placeOfWork,
  type SheetIdentity,
  type TrainingSheetData,
  transcriptionLine,
} from '../trainings/sheet';
import {
  drawnSheetForm,
  type HiringMaterials,
  type PrintedRow,
  printedSheets,
  resultRowValues,
  rowKindOf,
  rowValues,
  sheetForms,
  type SheetTrainingRecord,
  signatureFieldsOf,
  signatureReason,
  signedSheetData,
  voidedNote,
} from './form';
import {
  type NewRow,
  type RecordOwner,
  type SheetChanges,
  type SheetResult,
  type SignedSheetStore,
  type StoredRow,
  type StoredSheet,
  supabaseSheetStore,
} from './store';

export { currentSheetPdf } from './stored';

export type SignedSheetContext = PdfSigningServices & {
  store: SignedSheetStore;
  sheetFacts(clientId: string, employeeId: string): Promise<SheetIdentity>;
  drawForm(domain: TrainingDomain, data: TrainingSheetData): Promise<Uint8Array>;
};

/** With the secret key and no request signal, as `pdfSigningServices`. */
export const signedSheetContext = (c: Context<ApiEnv>) =>
  signedSheetContextFor(c.env, createLastingAdminClient(c), backupProducer(c));

export function signedSheetContextFor(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  enqueue: EnqueueBackup
): SignedSheetContext {
  const services = pdfSigningServicesFor(env);
  const { files } = services;
  return {
    ...services,
    store: supabaseSheetStore(db, enqueue),
    sheetFacts: (clientId, employeeId) => loadSheetFacts(db, clientId, employeeId),
    async drawForm(domain, data) {
      const typeKey = trainingSheetTypeKeys[domain];
      const printing = domain === 'ssm' ? printedNames : undefined;
      return (await mergeBuiltIn(db, files.readTemplate, typeKey, data, 'training sheet', printing))
        .bytes;
    },
  };
}

const signerUnavailable = () =>
  new ApiError(
    'service_unavailable',
    'The signing service could not be reached. Nothing was signed; try again in a moment.',
    undefined,
    'signer_unavailable'
  );

const pdfUnavailable = () =>
  new ApiError(
    'service_unavailable',
    'The PDF could not be made. Nothing was issued; try again in a moment.',
    undefined,
    'pdf_unavailable'
  );

function need<T>(service: T | null, unavailable: () => ApiError): T {
  if (!service) throw unavailable();
  return service;
}

/** SHA-256 of a row's values, the same whatever order they were built in. */
export function rowDigest(values: Record<string, string>) {
  const sorted = Object.keys(values)
    .sort()
    .map((key) => [key, values[key]]);
  return sha256(new TextEncoder().encode(JSON.stringify(sorted)));
}

function storagePathOf(
  sheet: Pick<StoredSheet, 'organizationId' | 'clientId' | 'employeeId' | 'domain' | 'sequence'>,
  version: number
) {
  const nonce = crypto.randomUUID().slice(0, 8);
  return `${sheet.organizationId}/signed-sheets/${sheet.clientId}/${sheet.employeeId}/${sheet.domain}-${sheet.sequence}/v${version}-${nonce}.pdf`;
}

const sheetBusy = () =>
  ApiError.conflict(
    'sheet_busy',
    'The training sheet changed while it was being written. Try again.'
  );

const notOnSheet = () =>
  ApiError.conflict('record_not_on_sheet', 'The training record has no row on a signed sheet.');

const rowLocked = () =>
  ApiError.conflict(
    'row_locked',
    "A signature on the sheet holds the record's row as it was; void the record's signatures to correct it."
  );

async function forget(ctx: SignedSheetContext, path: string) {
  try {
    await ctx.files.removeDocument(path);
  } catch {
    // An orphaned version costs storage, not correctness: no row points at it.
  }
}

type Rewrite = {
  bytes: Uint8Array;
  signature?: { finalize: FinalizeSignature; signedAt: Date; rowId: string };
  changes?: Pick<SheetChanges, 'rowsUsed'>;
  keepRows?: () => void;
};

const notesToWrite = (sheet: StoredSheet, rows: StoredRow[]) =>
  rows.flatMap((row) => {
    if (!row.voidedAt || row.voidNotedAt || row.printedAsText) return [];
    const note = sheetFieldNames(sheet.domain, row.rowKey).note;
    return note ? [{ row, note }] : [];
  });

/**
 * Makes the sheet's next version from its current bytes. A voided row whose note does not say
 * "anulat" yet gets it first, in the same version, so a void reaches the PDF with the sheet's next
 * write whatever that write is.
 */
async function rewriteSheet(
  ctx: SignedSheetContext,
  sheetId: string,
  rewrite: (sheet: StoredSheet, bytes: Uint8Array, rows: StoredRow[]) => Promise<Rewrite>
): Promise<{ before: StoredSheet; after: StoredSheet }> {
  return rewriteVersioned(ctx.files, {
    async read() {
      const sheet = await ctx.store.sheet(sheetId);
      if (!sheet) throw new ApiError('not_found', 'The signed sheet does not exist.');
      return sheet;
    },
    pathOf: (sheet) => sheet.storagePath,
    nextPathOf: (sheet) => storagePathOf(sheet, sheet.version + 1),
    unverified(sheet) {
      console.error(
        `Signed sheet ${sheet.id} does not match its digest at version ${sheet.version}.`
      );
      return new ApiError('internal_error', 'The stored training sheet could not be verified.');
    },
    async rewrite(sheet, stored) {
      let bytes = stored;
      const rows = await ctx.store.rowsOf(sheet.id);
      const notes = notesToWrite(sheet, rows);
      if (notes.length > 0) {
        const values = Object.fromEntries(notes.map(({ note }) => [note, voidedNote]));
        bytes = new Uint8Array(
          await need(ctx.signer, signerUnavailable).fillFields(arrayBufferOf(bytes), values)
        );
      }
      return { ...(await rewrite(sheet, bytes, rows)), notes };
    },
    async advance(sheet, next, { path, digest, sizeBytes }) {
      const notedRows = next.notes.map(({ row }) => row.id);
      if (next.signature) {
        const { finalize, rowId, signedAt } = next.signature;
        const committed = await finalize({
          documentId: sheet.id,
          version: sheet.version,
          path,
          sizeBytes,
          digestBefore: sheet.digest,
          digestAfter: digest,
          signedAt,
          rowId,
          notedRows,
        });
        return committed
          ? {
              ...sheet,
              storagePath: path,
              digest,
              version: sheet.version + 1,
              certifiedAt: sheet.certifiedAt ?? signedAt.toISOString(),
            }
          : null;
      }
      let rejected = false;
      const after = await ctx.store
        .advance(
          sheet,
          {
            ...next.changes,
            storagePath: path,
            digest,
            sizeBytes,
          },
          async () => {
            rejected = true;
            await forget(ctx, path);
          }
        )
        .catch((error: unknown) => {
          if (!rejected) next.keepRows?.();
          throw error;
        });
      if (after) {
        next.keepRows?.();
        await ctx.store.markVoidNoted(notedRows, ctx.now().toISOString());
      }
      return after;
    },
    busy: sheetBusy,
  });
}

async function createSheet(
  ctx: SignedSheetContext,
  owner: RecordOwner,
  employeeId: string,
  domain: TrainingDomain,
  sequence: number,
  printed: PrintedRow[],
  materials: HiringMaterials = {}
): Promise<StoredSheet> {
  const facts = await ctx.sheetFacts(owner.clientId, employeeId);
  const missing = missingSheetDataOf({ ...facts, domain });
  if (missing.length > 0) {
    throw ApiError.conflict(
      'missing_sheet_data',
      `The sheet cannot be drawn up without: ${missing.map((code) => missingSheetDataLabels[code]).join(', ')}.`
    );
  }
  const docx = await ctx.drawForm(
    domain,
    signedSheetData(facts, domain, sequence, printed, materials)
  );
  const form = drawnSheetForm(docx);
  const pdf = await need(ctx.pdf, pdfUnavailable).convertForm(docx);
  const signer = need(ctx.signer, signerUnavailable);
  let prepared = new Uint8Array(
    await signer.prepareSheet(arrayBufferOf(pdf), signatureFieldsOf(domain, printed))
  );
  if (printed.length > 0 && form >= sheetForms.transcribing) {
    prepared = new Uint8Array(
      await signer.fillFields(arrayBufferOf(prepared), {
        [transcriptionLineField]: transcriptionLine,
      })
    );
  }
  const placement = {
    clientId: owner.clientId,
    organizationId: owner.organizationId,
    employeeId,
    domain,
    sequence,
  };
  const path = storagePathOf(placement, 1);
  await ctx.files.writeDocument(path, prepared, { replace: false });
  const periodic = printed.flatMap((row) => {
    const table = tableRowOf(row.rowKey);
    return table?.table === 'p' ? [table.index] : [];
  });
  const sheet = await ctx.store.createSheet(
    {
      ...placement,
      storagePath: path,
      digest: await sha256(prepared),
      sizeBytes: prepared.byteLength,
      rowCapacity: rowCapacity(domain),
      rowsUsed: Math.max(0, ...periodic),
      form,
    },
    () => forget(ctx, path)
  );
  if (!sheet) {
    await forget(ctx, path);
    const made = (await ctx.store.sheets(employeeId, domain)).find(
      (each) => each.sequence === sequence
    );
    if (!made) throw sheetBusy();
    return made;
  }
  if (printed.length > 0) {
    await ctx.store.addRows(
      printed.map((row) => ({
        signedSheetId: sheet.id,
        clientId: sheet.clientId,
        rowKey: row.rowKey,
        trainingRecordId: row.record.id,
        printedAsText: true,
      }))
    );
  }
  return sheet;
}

async function ownerOf(ctx: SignedSheetContext, employeeId: string) {
  const owner = await ctx.store.employee(employeeId);
  if (!owner) throw new ApiError('not_found', 'This employee does not exist.');
  return owner;
}

/** The sheet's own hiring row is the newest training of its phase; an older one takes no row. */
function placeable(domain: TrainingDomain, records: SheetTrainingRecord[]) {
  const newestHiring = new Set(
    (['h1', 'h2'] as const).flatMap((kind) => {
      const newest = records
        .filter((record) => rowKindOf(domain, record.training.phase) === kind)
        .sort(chronological)
        .at(-1);
      return newest ? [newest.id] : [];
    })
  );
  return records.filter((record) => {
    const kind = rowKindOf(domain, record.training.phase);
    return (kind !== 'h1' && kind !== 'h2') || newestHiring.has(record.id);
  });
}

/**
 * The employee's current sheet of the domain, the one of the highest sequence while its periodic
 * table has a free row; else a new one. An employee's first sheet prints the records from paper as
 * text in the rows they take first, and every other record of the domain then takes the next rows
 * as filled fields: none can be signed electronically before the sheet exists, so all of them are
 * on the sheet from its first version, those nobody is asked to sign marked signed on paper.
 */
export async function ensureSignedSheet(
  ctx: SignedSheetContext,
  employeeId: string,
  domain: TrainingDomain
): Promise<StoredSheet> {
  const owner = await ownerOf(ctx, employeeId);
  const current = (await ctx.store.sheets(employeeId, domain)).at(-1);
  if (current) {
    if (current.rowsUsed < current.rowCapacity) return current;
    return createSheet(ctx, owner, employeeId, domain, current.sequence + 1, []);
  }
  const records = await ctx.store.records(employeeId, domain);
  const plan = printedSheets(domain, records);
  const printed = new Set(plan.flat().map((row) => row.record.id));
  const rest = placeable(domain, records)
    .filter((record) => !printed.has(record.id))
    .sort(chronological);
  const materials: HiringMaterials = Object.fromEntries(
    rest.flatMap((record) => {
      const kind = rowKindOf(domain, record.training.phase);
      return kind === 'h1' || kind === 'h2' ? [[kind, materialOf(record)]] : [];
    })
  );
  for (const [index, printed] of plan.entries()) {
    await createSheet(ctx, owner, employeeId, domain, index + 1, printed, materials);
  }
  const results = (await ctx.store.results(employeeId, domain)).sort(chronologicalResults);
  await placeNewRows(
    ctx,
    inSheetOrder([
      ...rest.map((record): Placeable => ({ kind: 'record', item: { ...record, ...owner } })),
      ...results.map((result): Placeable => ({ kind: 'result', item: { ...result, ...owner } })),
    ])
  );
  return (await ctx.store.sheets(employeeId, domain)).at(-1)!;
}

type StoreResult = SheetResult & RecordOwner;

type Placeable = { kind: 'record'; item: StoreRecord } | { kind: 'result'; item: StoreResult };

const dayOf = (placeable: Placeable) =>
  placeable.kind === 'record' ? placeable.item.training.heldOn : placeable.item.takenOn;
const createdOf = (placeable: Placeable) =>
  placeable.kind === 'record' ? placeable.item.training.createdAt : placeable.item.createdAt;

// The fire-safety sheet prints a pass among the periodic trainings, in the order they happened.
const inSheetOrder = (placeables: Placeable[]) =>
  [...placeables].sort(
    (a, b) => dayOf(a).localeCompare(dayOf(b)) || createdOf(a).localeCompare(createdOf(b))
  );

const kindOf = (placeable: Placeable) =>
  placeable.kind === 'record'
    ? rowKindOf(placeable.item.domain, placeable.item.training.phase)
    : resultTable(placeable.item.domain);

const resultTable = (domain: TrainingDomain) => (domain === 'ssm' ? 't' : 'p');

const sourceOf = (placeable: Placeable): Pick<NewRow, 'trainingRecordId' | 'testResultId'> =>
  placeable.kind === 'record'
    ? { trainingRecordId: placeable.item.id }
    : { testResultId: placeable.item.id };

export type PlacedRow = StoredRow & { sheet: StoredSheet };

type StoreRecord = SheetTrainingRecord & RecordOwner;

async function freeKey(
  ctx: SignedSheetContext,
  sheet: StoredSheet,
  kind: ReturnType<typeof rowKindOf>
): Promise<SheetRowKey | null> {
  const rows = await ctx.store.rowsOf(sheet.id);
  if (kind === 'h1' || kind === 'h2') {
    return rows.some((row) => row.rowKey === kind) ? null : kind;
  }
  const taken = rows.flatMap((row) => {
    const table = tableRowOf(row.rowKey);
    return table?.table === kind ? [table.index] : [];
  });
  const index = Math.max(kind === 'p' ? sheet.rowsUsed : 0, 0, ...taken) + 1;
  const capacity = kind === 't' ? tableCapacity(sheet.domain, 't') : sheet.rowCapacity;
  return index > capacity ? null : tableRowKey(kind, index);
}

async function valuesOf(
  ctx: SignedSheetContext,
  record: StoreRecord,
  rowKey: SheetRowKey,
  sheet: Pick<StoredSheet, 'form'>
) {
  const [place, electronic] = await Promise.all([
    rowKey === 'h2'
      ? ctx.sheetFacts(record.clientId, record.employeeId).then(placeOfWork)
      : Promise.resolve(''),
    ctx.store.electronicRequested(record.id),
  ]);
  const byHand = !electronic;
  return rowValues(record.domain, rowKey, record, place, { byHand, form: sheet.form });
}

async function resultValuesOf(ctx: SignedSheetContext, result: StoreResult, rowKey: SheetRowKey) {
  const occupation =
    result.domain === 'su'
      ? (await ctx.sheetFacts(result.clientId, result.employeeId)).employee.position.name.trim()
      : '';
  return resultRowValues(result.domain, rowKey, result, occupation);
}

async function currentValues(
  ctx: SignedSheetContext,
  placeable: Placeable,
  rowKey: SheetRowKey,
  sheet: StoredSheet
) {
  if (placeable.kind === 'result') {
    const result = await ctx.store.result(placeable.item.id);
    return resultValuesOf(ctx, result ?? placeable.item, rowKey);
  }
  const record = await ctx.store.record(placeable.item.id);
  return valuesOf(ctx, record ?? placeable.item, rowKey, sheet);
}

/**
 * One version for any number of rows of one sheet; each row's digest once the version stands. The
 * values are read after the version they go on: of two writes that overlap, the one that lands
 * last has then read last, and an edit is never undone by the write of the save before it. A row
 * voided meanwhile is left out: filling it would write over its "anulat".
 */
async function fillRows(
  ctx: SignedSheetContext,
  sheetId: string,
  rows: { row: StoredRow; placeable: Placeable }[],
  keepRows?: () => void
) {
  const signer = need(ctx.signer, signerUnavailable);
  let filled: { row: StoredRow; values: Record<string, string> }[] = [];
  const periodic = rows.flatMap(({ row }) => {
    const table = tableRowOf(row.rowKey);
    return table?.table === 'p' ? [table.index] : [];
  });
  const { after } = await rewriteSheet(ctx, sheetId, async (sheet, bytes, stored) => {
    const live = new Set(stored.flatMap((row) => (row.voidedAt ? [] : [row.id])));
    const standing = rows.filter(({ row }) => live.has(row.id));
    if (standing.length === 0) throw sheetBusy();
    filled = await Promise.all(
      standing.map(async ({ row, placeable }) => ({
        row,
        values: await currentValues(ctx, placeable, row.rowKey, sheet),
      }))
    );
    const values = Object.assign({}, ...filled.map((each) => each.values)) as Record<
      string,
      string
    >;
    return {
      bytes: new Uint8Array(await signer.fillFields(arrayBufferOf(bytes), values)),
      keepRows,
      changes:
        periodic.length > 0 ? { rowsUsed: Math.max(sheet.rowsUsed, ...periodic) } : undefined,
    };
  });
  for (const { row, values } of filled) {
    await ctx.store.setFilledDigest(row.id, await rowDigest(values));
  }
  return after;
}

/**
 * Gives each record the next free row of its kind, `h1` and `h2` for the hiring trainings, the
 * workplace one filling the admission block too, the next `p` or `s` row for the others, and each
 * test result the next `t` row, or `p` on the fire-safety sheet; on a continuation sheet when the
 * current one is full. The rows of each sheet are filled in one version.
 */
async function placeNewRows(ctx: SignedSheetContext, placeables: Placeable[]) {
  const placed: { row: StoredRow; placeable: Placeable; sheet: StoredSheet }[] = [];
  for (const placeable of placeables) {
    const { employeeId, domain } = placeable.item;
    const kind = kindOf(placeable);
    let row: StoredRow | undefined;
    let sheet: StoredSheet | undefined;
    for (let attempt = 0; attempt < 3 && !row; attempt++) {
      sheet = (await ctx.store.sheets(employeeId, domain)).at(-1)!;
      let rowKey = await freeKey(ctx, sheet, kind);
      if (!rowKey) {
        sheet = await createSheet(ctx, placeable.item, employeeId, domain, sheet.sequence + 1, []);
        rowKey = await freeKey(ctx, sheet, kind);
      }
      if (!rowKey) continue;
      [row] =
        (await ctx.store.addRows([
          {
            signedSheetId: sheet.id,
            clientId: sheet.clientId,
            rowKey,
            ...sourceOf(placeable),
          } as NewRow,
        ])) ?? [];
    }
    if (!row || !sheet) throw sheetBusy();
    placed.push({ row, placeable, sheet });
  }
  const bySheet = new Map<string, typeof placed>();
  for (const each of placed) {
    bySheet.set(each.row.signedSheetId, [...(bySheet.get(each.row.signedSheetId) ?? []), each]);
  }
  const sheets = new Map<string, StoredSheet>();
  const failures: unknown[] = [];
  for (const [sheetId, rows] of bySheet) {
    // A lost response can leave the row in a committed PDF. Keep its slot for the next sync.
    let published = false;
    try {
      sheets.set(sheetId, await fillRows(ctx, sheetId, rows, () => (published = true)));
    } catch (error) {
      // The other sheets are still filled: nothing places their rows again after a first sheet.
      failures.push(error);
      if (!published) for (const { row } of rows) await ctx.store.removeRow(row.id);
    }
  }
  if (failures.length > 0) throw failures[0];
  return placed.map(({ row }) => ({ ...row, sheet: sheets.get(row.signedSheetId)! }));
}

const fitsRow = (kind: ReturnType<typeof rowKindOf>, rowKey: SheetRowKey) =>
  kind === 'h1' || kind === 'h2' ? rowKey === kind : tableRowOf(rowKey)?.table === kind;

/**
 * Fills the row again from the record as it is now, when what it holds differs from that and no
 * live electronic signature holds it. A signature's lock makes the signer refuse a refill: when
 * the row's digest shows that another write filled it with these values meanwhile, that is the
 * row as wanted, else the row is held as signed.
 */
async function refreshRow(
  ctx: SignedSheetContext,
  row: StoredRow,
  record: StoreRecord,
  sheet: StoredSheet
): Promise<StoredSheet> {
  if (row.printedAsText) return sheet;
  const digest = await rowDigest(await valuesOf(ctx, record, row.rowKey, sheet));
  if (row.filledDigest === digest) return sheet;
  try {
    return await fillRows(ctx, row.signedSheetId, [
      { row, placeable: { kind: 'record', item: record } },
    ]);
  } catch (error) {
    if (!(error instanceof ApiError) || error.reason !== 'locked_field') throw error;
    const again = (await ctx.store.rowsOf(row.signedSheetId)).find((each) => each.id === row.id);
    if (again?.filledDigest === digest) return (await ctx.store.sheet(row.signedSheetId))!;
    throw rowLocked();
  }
}

/**
 * The record's live row, made to match the record. A row the record outgrew is voided first: one
 * whose electronic signatures were all voided, which the corrected record may not refill under
 * their locks, and one on a sheet or of a kind the record no longer is, after its training's
 * domain or phase changed. Then the record takes a new row if it has none, or its row is filled
 * again while nobody has signed it. With `create`, the employee's first sheet is drawn up when
 * they have none; without, a record of an employee with no sheet is left alone.
 */
export async function syncRecordRow(
  ctx: SignedSheetContext,
  recordId: string,
  { create }: { create: boolean }
): Promise<PlacedRow | null> {
  const record = await ctx.store.record(recordId);
  if (!record) throw new ApiError('not_found', 'This training record does not exist.');
  const { employeeId, domain } = record;
  const sheets = await ctx.store.sheets(employeeId, domain);
  if (sheets.length === 0) {
    if (!create) return null;
    await ensureSignedSheet(ctx, employeeId, domain);
  }
  const kind = rowKindOf(domain, record.training.phase);
  let live = await ctx.store.liveRowOf(recordId);
  let liveSheet: StoredSheet | null = null;
  let signed = false;
  if (live) {
    const { signedSheetId } = live;
    liveSheet =
      sheets.find((sheet) => sheet.id === signedSheetId) ?? (await ctx.store.sheet(signedSheetId))!;
    const signatures = await ctx.store.signaturesSince(recordId, live.filledAt);
    signed = signatures.live > 0;
    const outgrown =
      liveSheet.domain !== domain ||
      !fitsRow(kind, live.rowKey) ||
      (signatures.voided > 0 && signatures.live === 0);
    if (outgrown) {
      await ctx.store.voidRow(live.id, ctx.now().toISOString());
      live = null;
    }
  }
  if (!live || !liveSheet) {
    const [placed] = await placeNewRows(ctx, [{ kind: 'record', item: record }]);
    return placed!;
  }
  const sheet = signed ? liveSheet : await refreshRow(ctx, live, record, liveSheet);
  return { ...live, sheet };
}

/**
 * Gives the record its row before a signature, drawing up the employee's first sheet when they
 * have none. A row holding another record's content than the record's own is filled again only
 * while no live signature holds it (`syncRecordRow`).
 */
export const placeRecord = (ctx: SignedSheetContext, recordId: string) =>
  syncRecordRow(ctx, recordId, { create: true }) as Promise<PlacedRow>;

/**
 * Brings the rows of a saved training's records up to date on the stored sheets of their
 * employees, one record at a time; an employee without a stored sheet of the domain is left
 * alone. Best effort: a row a failed write left behind is filled again before its next signature.
 */
export async function syncTrainingRows(ctx: SignedSheetContext, recordIds: string[]) {
  for (const recordId of await ctx.store.recordsWithSheet(recordIds)) {
    try {
      await syncRecordRow(ctx, recordId, { create: false });
    } catch (error) {
      console.error(
        `Signed sheet row of ${recordId} not brought up to date: ${failureLabel(error)}`
      );
    }
  }
}

/**
 * The result's row on the employee's stored sheet of its domain, filled from the result as it is
 * now: the next `t` row of the occupational safety sheet, or the next periodic row of the
 * fire-safety one, as a training record takes its row when it is saved. Nobody signs the row, so
 * it is filled again whenever the result changes. An employee with no stored sheet is left alone:
 * drawing up their first sheet places every result they have.
 */
export async function syncResultRow(
  ctx: SignedSheetContext,
  resultId: string
): Promise<PlacedRow | null> {
  const result = await ctx.store.result(resultId);
  if (!result) throw new ApiError('not_found', 'This test result does not exist.');
  if ((await ctx.store.sheets(result.employeeId, result.domain)).length === 0) return null;
  const live = await ctx.store.liveRowOfResult(resultId);
  if (!live) {
    const [placed] = await placeNewRows(ctx, [{ kind: 'result', item: result }]);
    return placed!;
  }
  const values = await resultValuesOf(ctx, result, live.rowKey);
  if (live.filledDigest !== (await rowDigest(values))) {
    await fillRows(ctx, live.signedSheetId, [
      { row: live, placeable: { kind: 'result', item: result } },
    ]);
  }
  return { ...live, sheet: (await ctx.store.sheet(live.signedSheetId))! };
}

/** Best effort, as `syncTrainingRows`: a row a failed write left behind is filled at the next change. */
export async function syncResultRows(ctx: SignedSheetContext, resultIds: string[]) {
  for (const resultId of resultIds) {
    try {
      await syncResultRow(ctx, resultId);
    } catch (error) {
      console.error(
        `Signed sheet row of test result ${resultId} not brought up to date: ${failureLabel(error)}`
      );
    }
  }
}

/**
 * Marks the record's voided rows anulat on their sheets, as a pen strikes a paper row: the note
 * says so, the signatures stay, and the corrected record takes another row when it is placed
 * again. A live row whose electronic signatures were all voided is voided first.
 */
export async function voidRow(ctx: SignedSheetContext, recordId: string): Promise<StoredRow[]> {
  const record = await ctx.store.record(recordId);
  if (!record) throw new ApiError('not_found', 'This training record does not exist.');
  const live = await ctx.store.liveRowOf(recordId);
  if (live) {
    const signatures = await ctx.store.signaturesSince(recordId, live.filledAt);
    if (signatures.voided > 0 && signatures.live === 0) {
      await ctx.store.voidRow(live.id, ctx.now().toISOString());
    }
  }
  const rows = await ctx.store.rowsOfRecord(recordId);
  if (rows.length === 0) throw notOnSheet();
  const pending = rows.filter((row) => row.voidedAt && !row.voidNotedAt && !row.printedAsText);
  for (const sheetId of new Set(pending.map((row) => row.signedSheetId))) {
    await rewriteSheet(ctx, sheetId, async (_, bytes) => ({ bytes }));
  }
  return ctx.store.rowsOfRecord(recordId);
}

export type SheetSigner = {
  certificatePem: string;
  /** The certificates above the signer's, up to the app's authority. */
  chainPem: string[];
  name: string;
  jobTitle: string;
};

/**
 * Signs `slot` of the record on its sheet row, in two phases around `sign`, which makes the raw
 * ECDSA P-256 signature over `toSign` (r||s, as WebCrypto answers) after checking it against the
 * `prepared` PDF. The first signature on a sheet certifies it. `sign` runs again if another write
 * moved the sheet on, under a signing moment taken anew, which the answer carries.
 */
export async function applySignature(
  ctx: SignedSheetContext,
  recordId: string,
  slot: SheetSignerSlot,
  signer: SheetSigner,
  sign: (toSign: ArrayBuffer, prepared: ArrayBuffer) => Promise<ArrayBuffer>,
  finalize: FinalizeSignature
): Promise<{
  digestBefore: string;
  digestAfter: string;
  sheetId: string;
  version: number;
  signedAt: Date;
}> {
  const record = await ctx.store.record(recordId);
  if (!record) throw new ApiError('not_found', 'This training record does not exist.');
  const live = await ctx.store.liveRowOf(recordId);
  if (!live) throw notOnSheet();
  const field = signatureFieldOf(record.domain, live.rowKey, slot);
  if (!field) {
    throw ApiError.conflict(
      'slot_not_on_sheet',
      `The ${record.domain} sheet has no signature for the ${slot} of this record.`
    );
  }
  const service = need(ctx.signer, signerUnavailable);
  let signedAt = ctx.now();
  const { before, after } = await rewriteSheet(ctx, live.signedSheetId, async (sheet, bytes) => {
    signedAt = ctx.now();
    const signed = await signField(
      service,
      bytes,
      {
        field,
        certificatePem: signer.certificatePem,
        chainPem: signer.chainPem,
        reason: signatureReason(record, slot),
        signedAt,
        certify: sheet.certifiedAt === null,
        lockFields: lockFieldsOf(record.domain, live.rowKey),
        name: signer.name,
      },
      sign
    );
    return {
      bytes: signed,
      signature: { finalize, signedAt, rowId: live.id },
    };
  });
  return {
    digestBefore: before.digest,
    digestAfter: after.digest,
    sheetId: after.id,
    version: after.version,
    signedAt,
  };
}
