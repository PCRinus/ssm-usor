import {
  type ImportLibraryPart,
  type InstructionsPart,
  instructionsPartDomains,
  libraryPartDays,
} from '@ssm-usor/contracts';
import {
  type CompletionRequest,
  DocxReadError,
  instructionRequests,
  type InstructionsAnswer,
  instructionsCharacters,
  type InstructionsFile,
  InstructionsTooLargeError,
  judgements,
  libraryTitle,
  prepareInstructionsComparison,
  type Proposal,
  proposalSchema,
  proposeInstructions,
  proposeRisks,
  readInstructionsAnswer,
  readInstructionsDocx,
  readRisksAnswer,
  type RetypedAnswer,
  retypeSheets,
  type RisksAnswer,
  risksCharacters,
  type RisksProposal,
  risksRequest,
  type RisksTextFile,
  RisksTooLargeError,
  similarityRequest,
  squeezeLayout,
  withRetyped,
} from '@ssm-usor/import';

import {
  type Inventory,
  keptAnswer,
  loadEvidence,
  readBatches,
  scopedText,
  serves,
} from './evidence';
import { alertImport, importEnded } from './import-alerts';
import {
  failureReasonOf,
  ImportFailure,
  isTransient,
  meteredCompletion,
  type PipelineDeps,
} from './pipeline';
import { claimed, dataUrl, loadPrepared, pageImage, pageLabel } from './pipeline-files';
import { instructionsReadingFlags, risksReadingFlags } from './reading-flags';
import { readingVersion } from './reading-version';
import { existingByPostName } from './risk-sheets';
import { asJson, type ImportFileRow, type ImportRow } from './store';

const number = new Intl.NumberFormat('ro-RO');

export const libraryReasons = {
  noText: 'Nu am găsit textul instrucțiunilor proprii în fișierele importului.',
  tooLarge: (characters: number) =>
    `Instrucțiunile proprii și tematicile au ${number.format(characters)} de caractere, mai mult decât încap într-o citire (${number.format(instructionsCharacters)}).`,
  modelRefused: 'Modelul a refuzat să citească instrucțiunile proprii.',
  modelFailed:
    'Modelul nu a dat un răspuns pe care să-l putem folosi pentru instrucțiunile proprii.',
  failed: 'Citirea instrucțiunilor proprii s-a oprit din cauza unei erori.',
  stalled: 'Citirea instrucțiunilor proprii s-a oprit înainte să se termine.',
} as const;

export const riskReasons = {
  noText: 'Nu am găsit textul evaluării riscurilor în fișierele importului.',
  tooLarge: (characters: number) =>
    `Evaluarea riscurilor și planul de prevenire au ${number.format(characters)} de caractere, mai mult decât încap într-o citire (${number.format(risksCharacters)}).`,
  modelRefused: 'Modelul a refuzat să citească evaluarea riscurilor.',
  modelFailed: 'Modelul nu a dat un răspuns pe care să-l putem folosi pentru evaluarea riscurilor.',
  failed: 'Citirea evaluărilor de risc s-a oprit din cauza unei erori.',
  stalled: 'Citirea evaluărilor de risc s-a oprit înainte să se termine.',
} as const;

export const libraryPartExpiry = (clientConfirmedAt: string | null) =>
  clientConfirmedAt
    ? new Date(Date.parse(clientConfirmedAt) + libraryPartDays * 24 * 60 * 60 * 1000).toISOString()
    : null;

const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const pathOf = (row: Pick<ImportRow, 'organization_id' | 'id'>, name: string) =>
  `${row.organization_id}/${row.id}/${name}`;

// Word's printed numbers are needed to resolve citations (ADR 034).
async function instructionsFile(
  deps: PipelineDeps,
  file: ImportFileRow,
  inventory: Inventory
): Promise<InstructionsFile | null> {
  const word = file.mime_type === docxType ? file.storage_path : file.derived_path;
  if (file.mime_type === docxType || file.mime_type === 'application/msword') {
    if (!word) return null;
    const excluded = inventory[file.id]?.excluded;
    const scope = excluded?.length
      ? { text: (await loadPrepared(deps.objects, file)).text, excluded }
      : undefined;
    try {
      const read = readInstructionsDocx(await deps.objects.read(word), scope);
      if (scope && !read.paragraphs.length) return null;
      return { path: file.upload_path, ...read };
    } catch (error) {
      if (error instanceof DocxReadError) return null;
      throw error;
    }
  }
  const read = await instructionParagraphs(deps, file, inventory);
  if (!read.paragraphs.length) return null;
  return { path: file.upload_path, ...read, text: read.paragraphs.map((p) => p.text).join('\n') };
}

async function instructionParagraphs(
  deps: PipelineDeps,
  file: ImportFileRow,
  inventory: Inventory
) {
  const { text, pages } = await loadPrepared(deps.objects, file);
  const allowed = new Set(
    inventory[file.id]?.pages?.filter((page) => page.accepted).map((page) => page.number)
  );
  const paragraphs: { text: string }[] = [];
  const scannedParagraphs = new Map<number, string>();
  const excluded = inventory[file.id]?.excluded;
  const gaps = new Set<number>();
  let offset = 0;
  for (const page of pages?.pages ?? [{ text, isScan: false, number: 1 }]) {
    if (page.isScan && !allowed.has(page.number)) continue;
    const label = pageLabel(file, page.number);
    const body = page.isScan ? (pages?.readings?.[label]?.instructionText ?? '') : page.text;
    for (const line of body.split('\n')) {
      if (!page.isScan) {
        const start = offset;
        offset += line.length + 1;
        if (excluded?.some((range) => range.start < offset && range.end > start)) {
          gaps.add(paragraphs.length);
          continue;
        }
      }
      if (!line.trim()) continue;
      if (page.isScan) scannedParagraphs.set(paragraphs.length, label);
      paragraphs.push({ text: line.trim() });
    }
    if (!page.isScan) offset++;
  }
  return { paragraphs, scannedParagraphs, gaps };
}

function requestText(text: string, gaps?: Set<number>) {
  if (!gaps?.size) return text;
  return text
    .split('\n')
    .map((line, i) => (i && gaps.has(i) ? '…\n' + line : line))
    .join('\n');
}

async function themesFile(deps: PipelineDeps, file: ImportFileRow, inventory: Inventory) {
  if (inventory[file.id]?.excluded?.length) {
    const read = await instructionsFile(deps, file, inventory);
    return read ? { path: read.path, text: requestText(read.text, read.gaps) } : null;
  }
  const { paragraphs } = await instructionParagraphs(deps, file, inventory);
  return paragraphs.length
    ? { path: file.upload_path, text: paragraphs.map((p) => p.text).join('\n') }
    : null;
}

const askForPart = <T>(
  deps: PipelineDeps,
  row: ImportRow,
  part: ImportLibraryPart,
  request: Omit<CompletionRequest<T>, 'metadata'>
) =>
  meteredCompletion(
    deps,
    row,
    {
      subject: `library part ${part} of import ${row.id}`,
      record: (usage, cost) => deps.store.recordLibraryPartUsage(row.id, part, usage, cost),
      part,
    },
    request
  );

const companySuffix =
  /[\s,]+(?:S\.?\s?C\.?|S\.?\s?R\.?\s?L\.?(?:-?D)?|S\.?\s?A\.?|P\.?\s?F\.?\s?A\.?|I\.?\s?I\.?)\s*$/iu;

// "S.C. ROYAL HOTEL S.R.L." is "Royal Hotel" after a module's title the library already has.
function shortClientName(legalName: string) {
  let name = legalName.trim().replace(/^S\.?\s?C\.?\s+/iu, '');
  while (companySuffix.test(name)) name = name.replace(companySuffix, '');
  name = name.trim() || legalName.trim();
  return name === name.toUpperCase()
    ? name
        .toLowerCase()
        .replace(/(^|[\s-])(\p{L})/gu, (_, gap, letter) => gap + letter.toUpperCase())
    : name;
}

async function clientOf(deps: PipelineDeps, row: ImportRow) {
  const proposal = proposalSchema.safeParse(row.proposal);
  const existing = row.client_id ? await deps.store.client(row.client_id) : null;
  const legalName =
    existing?.legalName ??
    (proposal.success
      ? proposal.data.client.legalName.options.find((option) => !option.otherCompanyName)?.value
      : undefined) ??
    row.company_name ??
    '';
  return {
    posts: proposal.success
      ? proposal.data.jobPositions
          .filter((position) => !position.otherCompanyName)
          .map((position) => position.name)
      : [],
    client: { name: shortClientName(legalName), legalName },
    people: proposal.success ? clientPeople(proposal.data) : [],
  };
}

export function clientPeople(proposal: Proposal) {
  return [
    ...proposal.client.legalRepresentativeName.options.map((option) => String(option.value)),
    ...proposal.responsiblePersons.map((person) => person.fullName),
    ...proposal.employees.map((employee) =>
      [employee.firstName, employee.lastName].filter(Boolean).join(' ')
    ),
  ].filter((name) => name.trim() !== '');
}

async function claimReadingPart(
  deps: PipelineDeps,
  importId: string,
  part: ImportLibraryPart,
  attempt: number,
  owner: string
): Promise<ImportRow | null> {
  const row = await deps.store.getImport(importId);
  if (!row || (row.status !== 'ready' && row.status !== 'confirmed')) return null;
  const current = await deps.store.getLibraryPart(importId, part);
  if (!current || current.status !== 'reading' || current.attempt !== attempt) return null;
  return (await claimed(deps, pathOf(row, `${part}.${attempt}.claim.json`), owner)) ? row : null;
}

// Kept as it came, so a delivery that is retried after the answer, for the comparison, does not
// send the dearest request again.
const answerOf = <T>(
  deps: PipelineDeps,
  row: ImportRow,
  part: ImportLibraryPart,
  attempt: number,
  request: Omit<CompletionRequest<T>, 'metadata'>
) =>
  keptAnswer(deps, row, `${part}.${attempt}.answer`, async () => {
    await deps.store.chargeLibraryPart(row, part, attempt);
    return askForPart(deps, row, part, request);
  });

export async function readInstructions(
  deps: PipelineDeps,
  importId: string,
  part: InstructionsPart,
  attempt: number,
  owner: string
) {
  const row = await claimReadingPart(deps, importId, part, attempt, owner);
  if (!row) return;

  const domain = instructionsPartDomains[part];
  const all = await deps.store.listFiles(importId);
  const inventory = await loadEvidence(deps.objects, row);
  const files = all.filter(
    (file) => serves(file, inventory, part) || serves(file, inventory, `themes_${domain}`)
  );
  const instructions: InstructionsFile[] = [];
  const themes: { path: string; text: string }[] = [];
  for (const file of files) {
    if (serves(file, inventory, part)) {
      const read = await instructionsFile(deps, file, inventory);
      if (read) instructions.push(read);
    } else {
      const read = await themesFile(deps, file, inventory);
      if (read) themes.push(read);
    }
  }
  if (instructions.length === 0) throw new ImportFailure(libraryReasons.noText);

  const { posts, client } = await clientOf(deps, row);
  let requests;
  try {
    requests = instructionRequests({
      domain,
      instructions: instructions.map((file) => ({
        path: file.path,
        text: requestText(file.text, file.gaps),
      })),
      themes,
      posts,
      client: client.legalName,
    });
  } catch (error) {
    if (error instanceof InstructionsTooLargeError) {
      throw new ImportFailure(libraryReasons.tooLarge(error.characters));
    }
    throw error;
  }
  const answers = await readBatches<InstructionsAnswer>(
    deps,
    row,
    requests.map((request, index) => ({
      name: `${part}.${attempt}.answer${index === 0 ? '' : '-' + (index + 1)}`,
      ask: async () => {
        if (index === 0) await deps.store.chargeLibraryPart(row, part, attempt);
        return askForPart(deps, row, part, request);
      },
    })),
    { type: 'read-instructions', importId, part, attempt, owner }
  );
  if (!answers) return;
  const read = readInstructionsAnswer(domain, instructions, {
    instructions: answers.flatMap((a) => a.instructions),
    positions: answers.flatMap((a) => a.positions),
  });

  const library = await deps.store.libraryModules(row.organization_id);
  const prepared = await prepareInstructionsComparison(read, library);
  const { pairs } = prepared;
  let judged: Map<string, boolean> | undefined;
  if (pairs.length > 0) {
    const pack = read.instructions.map((instruction) => ({
      key: instruction.key,
      title: libraryTitle(instruction.title),
      body: instruction.body,
    }));
    try {
      judged = judgements(
        await askForPart(deps, row, part, similarityRequest(pairs, pack, library))
      );
    } catch (error) {
      // An unjudged pair is proposed as new rather than failing a reading already paid for.
      if (isTransient(error)) throw error;
      console.error(`The pairs of library part ${part} of import ${importId} were not judged.`);
    }
  }

  const proposal = await proposeInstructions({ read, library, client, judged, prepared });
  const done = await deps.store.updateLibraryPart(importId, part, attempt, {
    status:
      proposal.unread.length > 0 ||
      proposal.instructions.some(
        (instruction) =>
          instruction.status !== 'identical' ||
          instruction.flags.some(
            (flag) => flag.kind === 'possible_continuation' || flag.kind === 'excluded_passage'
          )
      )
        ? 'to_review'
        : 'nothing_new',
    proposal: asJson(proposal),
    reading_version: asJson(await readingVersion(part)),
    reading_flags: asJson(instructionsReadingFlags(all, domain, proposal, inventory)),
    read_at: new Date().toISOString(),
  });
  if (done) await alertImport(deps, importId, part, ['read']);
}

// A function, not a value made at load: pipeline.ts reaches this module through import-alerts.ts
// before its own exports are set.
export function libraryFailureReason(error: unknown) {
  return failureReasonOf(libraryReasons, error);
}

const risksPart = 'risk_evaluations' satisfies ImportLibraryPart;

// A Word file keeps its table rows for the request to point at; a PDF's text pages have none,
// and the client reading already charged for the scanned pages (ADR 036).
async function risksFile(
  deps: PipelineDeps,
  file: ImportFileRow,
  inventory: Inventory
): Promise<RisksTextFile | null> {
  const prepared = await loadPrepared(deps.objects, file);
  const scanned =
    inventory[file.id]?.pages?.filter((page) => page.accepted).map((page) => page.number) ?? [];
  const scans: NonNullable<RisksTextFile['scans']> = [];
  if (scanned.length > 0) {
    const image = await pageImage(deps, file);
    for (const page of scanned) {
      const picture = await image(page);
      scans.push({
        label: pageLabel(file, page),
        imageUrl: dataUrl(picture.bytes, picture.type),
      });
    }
  }
  if (prepared.text.trim() === '' && scans.length === 0) return null;
  const scoped = scopedText(prepared.text, inventory[file.id]?.excluded);
  const text = file.mime_type === 'application/pdf' ? squeezeLayout(scoped) : scoped;
  const word = file.mime_type === docxType || file.mime_type === 'application/msword';
  return {
    path: file.upload_path,
    text,
    riskRanges: word ? inventory[file.id]?.riskRanges : undefined,
    ...(scans.length ? { scans } : {}),
  };
}

// A sheet the library already has still writes its factors onto the client's sheets on confirm,
// which only the specialist's confirm does: "Nimic nou" would read as nothing left to do.
const asksForReview = (sheet: RisksProposal['sheets'][number]) =>
  sheet.status === 'new' ||
  sheet.status === 'similar' ||
  (sheet.factors.length > 0 && (sheet.kind !== 'job_position' || sheet.posts.length > 0));

export async function readRiskEvaluations(
  deps: PipelineDeps,
  importId: string,
  attempt: number,
  owner: string
) {
  const row = await claimReadingPart(deps, importId, risksPart, attempt, owner);
  if (!row) return;

  const files: RisksTextFile[] = [];
  const all = await deps.store.listFiles(importId);
  const inventory = await loadEvidence(deps.objects, row);
  for (const file of all.filter((file) => serves(file, inventory, risksPart))) {
    const read = await risksFile(deps, file, inventory);
    if (read) files.push(read);
  }
  if (files.length === 0) throw new ImportFailure(riskReasons.noText);

  const { posts, client, people } = await clientOf(deps, row);
  const provider = await deps.store.provider(row.organization_id);
  const input = { files, posts, client: client.legalName };
  let request;
  try {
    request = risksRequest(input);
  } catch (error) {
    if (error instanceof RisksTooLargeError) {
      throw new ImportFailure(riskReasons.tooLarge(error.characters));
    }
    throw error;
  }
  const first = await answerOf<RisksAnswer>(deps, row, risksPart, attempt, request);
  const later = await retypeSheets(input, first, (key, retype) =>
    keptAnswer<RetypedAnswer>(deps, row, `${risksPart}.${attempt}.retyped-${key}`, () =>
      askForPart(deps, row, risksPart, retype)
    )
  );
  const named = [...people, ...provider.people];
  const read = readRisksAnswer(files, withRetyped(first, later), { people: named, posts });

  const library = await deps.store.riskLibrary(row.organization_id);
  const existing = row.client_id
    ? existingByPostName(await deps.store.clientSheets(row.client_id), posts)
    : undefined;
  const proposal = proposeRisks({
    read,
    posts,
    library: library.entries,
    takenNames: library.names,
    client,
    people: named,
    existing,
  });
  const done = await deps.store.updateLibraryPart(importId, risksPart, attempt, {
    status:
      proposal.sheets.some(asksForReview) ||
      proposal.unplacedRows.length > 0 ||
      proposal.unmatchedPlanRows.length > 0
        ? 'to_review'
        : 'nothing_new',
    proposal: asJson(proposal),
    reading_version: asJson(await readingVersion(risksPart)),
    reading_flags: asJson(risksReadingFlags(all, proposal, inventory)),
    read_at: new Date().toISOString(),
  });
  if (done) await alertImport(deps, importId, risksPart, ['read']);
}

export function riskFailureReason(error: unknown) {
  return failureReasonOf(riskReasons, error);
}

export async function failLibraryPart(
  deps: PipelineDeps,
  importId: string,
  part: ImportLibraryPart,
  attempt: number,
  reason: string
) {
  const failed = await deps.store.updateLibraryPart(importId, part, attempt, {
    status: 'failed',
    failure_reason: reason,
    reading_version: asJson(await readingVersion(part)),
    failed_at: new Date().toISOString(),
  });
  if (failed) await importEnded(deps, importId, part, ['read', 'ended']);
}
