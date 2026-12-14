import {
  type CompanyLookup,
  type ImportLibraryPart,
  importLibraryParts,
  isInstructionsPart,
} from '@ssm-usor/contracts';
import {
  discoverEvidence,
  employerOf,
  evidenceText,
  type FileTriage,
  foreignPassages,
  lookUpRegistrations,
  proposalSchema,
  purposesOf,
  type Reading,
  readingAnswer,
  readingMessages,
  readingModel,
  setAsideKinds,
  sortFiles,
  sortingAnswer,
  sortingMessages,
  sortingModel,
  toProposal,
  withChecks,
} from '@ssm-usor/import';

import type { ImportMessage } from '../../lib/env';
import { sha256 } from '../../lib/hash';
import {
  type Inventory,
  keepEvidence,
  keptAnswer,
  loadEvidence,
  scopedText,
  serves,
} from './evidence';
import { alertImport } from './import-alerts';
import type { RegisteredCompany } from './payload';
import {
  ask,
  characterCount,
  fileReasons,
  type FileToRead,
  identityOf,
  ImportFailure,
  importReasons,
  maxReadWaits,
  type PipelineDeps,
  readingCapBreach,
  readingOutputTokens,
  readPollSeconds,
  requireQueue,
  sortingOutputTokens,
  transition,
} from './pipeline';
import {
  encoder,
  fileToRead,
  folderOf,
  isImage,
  type LoadedFile,
  loadPrepared,
  pageLabel,
  pageReadingName,
  setAsideReason,
  sortedStates,
} from './pipeline-files';
import { clientReadingFlags } from './reading-flags';
import { checkSheets, keepSheets } from './sheet-steps';
import { asJson, type ImportFileRow, type ImportFileUpdate, type ImportRow } from './store';

function libraryPartsOf(files: ImportFileRow[], inventory: Inventory): ImportLibraryPart[] {
  return importLibraryParts.filter((part) => files.some((file) => serves(file, inventory, part)));
}

function fileCompany(triage: FileTriage | undefined) {
  const name = triage?.companyName?.trim().slice(0, 200) || null;
  const cui = triage?.companyCui?.replace(/\D/g, '') ?? '';
  return { company_name: name, company_cui: /^[1-9][0-9]{1,9}$/.test(cui) ? cui : null };
}

export async function sortImport(deps: PipelineDeps, importId: string) {
  const row = await deps.store.getImport(importId);
  if (!row || row.status !== 'sorting') return;
  if (row.kind === 'employees') {
    await keepSheets(deps, row);
    return;
  }
  const sortable = (await deps.store.listFiles(importId)).filter((file) =>
    sortedStates.has(file.state)
  );
  if (sortable.length === 0) throw new ImportFailure(importReasons.nothingPrepared);
  const loaded = await Promise.all(sortable.map((file) => loadPrepared(deps.objects, file)));
  const { provider, client } = await identityOf(deps, row);

  const discovery = await discoverEvidence(
    loaded.map((entry) => ({ path: entry.file.upload_path, text: entry.text })),
    { provider, client },
    async (files, more) => {
      const messages = sortingMessages({ provider, files });
      const request = () =>
        ask(deps, row, null, 'sorting', {
          model: sortingModel,
          messages,
          answer: sortingAnswer,
          reasoningEffort: 'low',
          maxCompletionTokens: sortingOutputTokens,
        });
      if (!more) return request();
      const hash = await sha256(
        encoder.encode(JSON.stringify([sortingModel, sortingAnswer.jsonSchema, messages]))
      );
      return keptAnswer(deps, row, `discovery-${hash}`, request);
    }
  );
  const { sorting } = discovery;
  const inventory: Inventory = {};
  for (const [index, entry] of loaded.entries()) {
    const { ranges, purposes, coverage, excluded } = discovery.files[index]!;
    const scans = entry.pages?.pages.filter((page) => page.isScan) ?? [];
    inventory[entry.file.id] = {
      ranges,
      excluded,
      purposes,
      coverage:
        !entry.text.trim() && !scans.length
          ? 'unreadable'
          : scans.length && entry.text.trim()
            ? 'partial'
            : coverage,
      ...(scans.length
        ? {
            pages: scans.map((page) => ({
              number: page.number,
              accepted: false,
              coverage: 'unexamined' as const,
            })),
          }
        : {}),
    };
  }
  await keepEvidence(deps.objects, row, inventory);
  if (discovery.incomplete === 'budget') throw new ImportFailure(importReasons.discoveryLimit);
  if (discovery.incomplete === 'missing')
    throw new ImportFailure(importReasons.incompleteDiscovery);
  const kept: FileToRead[] = [];
  const scans: string[] = [];
  let hasLibrary = false;
  for (const [index, outcome] of sorting.files.entries()) {
    const entry = loaded[index]!;
    const evidence = discovery.files[index]!;
    const triage = evidence.triage ?? undefined;
    const library = evidence.purposes.some((p) => p === 'risks' || p.startsWith('instructions_'));
    if (library && outcome.outcome !== 'other_company' && outcome.outcome !== 'employee_import')
      hasLibrary = true;
    const patch: ImportFileUpdate = {
      ...fileCompany(triage),
      document_kind: triage?.kind ?? null,
      document_domain: triage?.domain ?? null,
      reason: null,
    };
    const read = fileToRead({ ...entry, text: evidence.text });
    if (inventory[entry.file.id]?.coverage === 'unreadable') {
      patch.state = 'failed';
      patch.reason = 'Nu am putut extrage text. Încarcă o copie lizibilă.';
    } else if (
      outcome.outcome === 'read' ||
      (outcome.outcome !== 'other_company' && read.scannedPages > 0)
    ) {
      kept.push(read);
      if (read.scannedPages > 0) scans.push(entry.file.id);
      patch.state = read.scannedPages > 0 ? 'prepared' : 'read';
    } else if (outcome.outcome === 'set_aside') {
      patch.state = 'set_aside';
      patch.reason =
        triage?.carriesClientData === false && !setAsideKinds.includes(outcome.kind)
          ? fileReasons.noClientData
          : setAsideReason(outcome.kind);
    } else if (outcome.outcome === 'employee_import') {
      patch.state = 'for_employees';
      patch.reason = fileReasons.trainingSheet;
    } else {
      const company = outcome.company;
      patch.state = 'other_company';
      patch.company_name = company.name?.slice(0, 200) ?? patch.company_name;
      patch.company_cui = company.cui ?? patch.company_cui;
      patch.reason = `Este despre altă firmă: ${company.name ?? `CUI ${company.cui}`}.`.slice(
        0,
        1000
      );
    }
    await deps.store.updateFile(entry.file.id, patch);
  }
  await deps.store.advance(importId, 'sorting', { read_characters: characterCount(kept) });
  if (kept.length === 0 && !hasLibrary)
    throw new ImportFailure(
      Object.values(inventory).some((file) => file.coverage !== 'examined')
        ? importReasons.nothingPrepared
        : importReasons.nothingToRead
    );
  const breach = readingCapBreach(kept, row.kind);
  if (breach) {
    throw new ImportFailure(
      breach.cap === 'text' ? breach.reason : importReasons.tooManyScans[row.kind]
    );
  }

  const companyName = sorting.company?.name?.trim().slice(0, 200) ?? null;
  await transition(
    deps,
    importId,
    'sorting',
    {
      status: 'reading',
      company_name: companyName && companyName.length >= 2 ? companyName : null,
      company_cui: sorting.company?.cui ?? null,
    },
    [
      ...scans.map((fileId): ImportMessage => ({ type: 'scan', importId, fileId })),
      { type: 'read', importId, waits: 0 },
    ]
  );
}

async function clientScans(
  deps: PipelineDeps,
  row: ImportRow,
  loaded: LoadedFile[],
  inventory: Inventory,
  { provider, client }: Awaited<ReturnType<typeof identityOf>>
): Promise<Reading[]> {
  if (!loaded.some((entry) => entry.pages?.readings)) return [];
  const target =
    client ??
    (row.company_name || row.company_cui
      ? { legalName: row.company_name ?? '', cui: row.company_cui ?? '' }
      : undefined);
  const scans = loaded.flatMap((entry) =>
    Object.values(entry.pages?.readings ?? {}).flatMap((page) =>
      page && page.coverage !== 'unreadable' && page.triage.kind !== 'training_sheet' ? [page] : []
    )
  );
  const sortedPages = sortFiles(
    scans.map((page, index) => ({ path: String(index), triage: page.triage })),
    { provider, client: target }
  );
  const readings: Reading[] = [];
  for (const entry of loaded) {
    const { file } = entry;
    const evidence = inventory[file.id]!;
    const prepared = entry.pages;
    if (!prepared?.readings) continue;
    const pages = Object.values(prepared.readings);
    const readable = pages.flatMap((page) =>
      page && page.coverage !== 'unreadable' ? [page] : []
    );
    const candidates = readable.filter((page) => page.triage.kind !== 'training_sheet');
    const excluded = foreignPassages(
      candidates.map((page) => employerOf(page.triage, provider)),
      sortedPages.company
    );
    const documents = candidates.filter((_, at) => !excluded[at]);
    evidence.purposes = [
      ...new Set([...evidence.purposes, ...documents.flatMap((page) => purposesOf(page.triage))]),
    ];
    evidence.pages = prepared.pages
      .filter((page) => page.isScan)
      .map(({ number }) => {
        const reading = prepared.readings?.[pageLabel(file, number)];
        const coverage = reading?.coverage ?? 'unreadable';
        return {
          number,
          coverage:
            coverage === 'examined' && reading?.triage.purposes.includes('illegible')
              ? 'partial'
              : coverage,
          accepted: !!reading && documents.includes(reading),
        };
      });
    evidence.coverage =
      !readable.length && !entry.text.trim()
        ? 'unreadable'
        : evidence.pages.some((page) => page.coverage !== 'examined') ||
            evidence.purposes.includes('illegible')
          ? 'partial'
          : 'examined';
    const first =
      documents.find((page) => page.triage.carriesClientData)?.triage ??
      documents[0]?.triage ??
      readable[0]?.triage;
    const owner = documents.find((page) => employerOf(page.triage, provider))?.triage;
    const patch: ImportFileUpdate = {};
    if (first && !file.document_kind)
      Object.assign(patch, {
        document_kind: first.kind,
        document_domain:
          first.kind === 'own_instructions' || first.kind === 'training_themes'
            ? first.domain
            : null,
        ...fileCompany(owner),
      });
    if (!entry.text.trim()) {
      if (!readable.length)
        Object.assign(patch, { state: 'failed', reason: fileReasons.modelFailed });
      else if (!candidates.length)
        Object.assign(patch, { state: 'for_employees', reason: fileReasons.trainingSheet });
      else if (!documents.length) {
        const other = candidates.find((page) => employerOf(page.triage, provider))?.triage;
        Object.assign(patch, {
          state: 'other_company',
          ...fileCompany(other),
          reason: 'Documentul este despre altă firmă.',
        });
      }
    }
    if (Object.keys(patch).length) await deps.store.updateFile(file.id, patch, 'read');
    readings.push(
      ...documents.filter(
        (page) =>
          page.triage.carriesClientData ||
          Object.entries(page).some(
            ([field, values]) => field !== 'notes' && Array.isArray(values) && values.length > 0
          )
      )
    );
  }
  await keepEvidence(deps.objects, row, inventory);
  return readings;
}

/**
 * `waits` counts the polls since the scans last moved on, `progress` how far they had come: the
 * files no longer waiting on a scan and the scanned pages read.
 */
export async function readImport(
  deps: PipelineDeps,
  importId: string,
  waits: number,
  progress?: number
) {
  const row = await deps.store.getImport(importId);
  if (!row || row.status !== 'reading') return;
  const files = await deps.store.listFiles(importId);
  // The scans are read by messages of their own; this one comes back until they are done.
  if (files.some((file) => file.state === 'prepared')) {
    const now =
      files.filter((file) => file.state !== 'prepared').length +
      (await deps.objects.list(folderOf(row))).filter((name) => pageReadingName.test(name)).length;
    const still = now === progress ? waits + 1 : 0;
    if (still >= maxReadWaits) throw new ImportFailure(importReasons.scansUnfinished);
    await requireQueue(deps).send(
      { type: 'read', importId, waits: still, progress: now },
      { delaySeconds: readPollSeconds }
    );
    return;
  }
  if (row.kind === 'employees') {
    if (!files.some((file) => file.state === 'read')) {
      throw new ImportFailure(importReasons.noSheetRead);
    }
    await transition(deps, importId, 'reading', { status: 'checking' }, [
      { type: 'check', importId },
    ]);
    return;
  }
  const loaded = await Promise.all(
    files.filter((file) => file.state === 'read').map((file) => loadPrepared(deps.objects, file))
  );
  const inventory = await loadEvidence(deps.objects, row);
  const { provider, client } = await identityOf(deps, row);
  const readings = await clientScans(deps, row, loaded, inventory, { provider, client });
  const textual = loaded.flatMap(({ file, text, pages }) => {
    const { ranges, excluded } = inventory[file.id]!;
    const selected = ranges.length
      ? evidenceText(text, ranges)
      : pages?.readings
        ? ''
        : scopedText(text, excluded);
    return selected.trim() ? [{ path: file.upload_path, text: selected }] : [];
  });
  if (textual.length) {
    readings.unshift(
      await ask(deps, row, null, 'reading', {
        model: readingModel,
        messages: readingMessages({
          provider,
          client,
          target: row.company_name ?? undefined,
          files: textual,
        }),
        answer: readingAnswer,
        reasoningEffort: 'medium',
        maxCompletionTokens: readingOutputTokens,
      })
    );
  }
  if (!readings.length && !libraryPartsOf(await deps.store.listFiles(importId), inventory).length) {
    throw new ImportFailure(
      loaded.some((entry) => inventory[entry.file.id]?.coverage === 'unreadable')
        ? importReasons.nothingPrepared
        : importReasons.nothingToRead
    );
  }
  const proposal = toProposal(...readings);
  for (const entry of loaded) {
    const pages = inventory[entry.file.id]?.pages;
    const unclear = pages
      ?.filter((page) => page.coverage === 'partial' || page.coverage === 'unreadable')
      .map((page) => page.number);
    if (unclear?.length && inventory[entry.file.id]?.coverage === 'partial') {
      proposal.notes.push(
        `Verifică paginile neclare din „${entry.file.upload_path}” (${unclear.join(', ')}).`
      );
    }
  }
  await transition(deps, importId, 'reading', { status: 'checking', proposal: asJson(proposal) }, [
    { type: 'check', importId },
  ]);
}

export async function checkImport(deps: PipelineDeps, importId: string) {
  const row = await deps.store.getImport(importId);
  if (!row || row.status !== 'checking') return;
  if (row.kind === 'employees') {
    await checkSheets(deps, row);
    return;
  }
  const proposal = proposalSchema.parse(row.proposal);
  const all = await deps.store.listFiles(importId);
  const files = all.filter((file) => file.state === 'read');
  const texts: Record<string, string | null> = {};
  for (const entry of await Promise.all(files.map((file) => loadPrepared(deps.objects, file)))) {
    if (!isImage(entry.file)) {
      texts[entry.file.upload_path] = entry.text.trim() === '' ? null : entry.text;
    }
    for (const page of entry.pages?.pages.filter((each) => each.isScan) ?? []) {
      texts[pageLabel(entry.file, page.number)] = null;
    }
  }
  const setAsideFiles: Record<string, string> = {};
  // Only names are looked for in a set-aside file, so one that cannot be loaded never holds up
  // the check.
  const setAside = await Promise.allSettled(
    all
      .filter((file) => file.state === 'set_aside' && !isImage(file))
      .map((file) => loadPrepared(deps.objects, file))
  );
  for (const loaded of setAside) {
    if (loaded.status === 'fulfilled' && loaded.value.text.trim() !== '') {
      setAsideFiles[loaded.value.file.upload_path] = loaded.value.text;
    }
  }
  const registrations = await lookUpRegistrations(proposal, deps.registry);
  const checked = withChecks(proposal, {
    files: texts,
    setAsideFiles,
    clientExists: row.into_existing_client,
    registrations,
  });
  const found = proposal.client.cui.options
    .map((option) => registrations.get(option.value))
    .find((company) => company) as CompanyLookup | undefined;
  const registeredCompany: RegisteredCompany | null = found
    ? {
        cui: found.cui,
        legalName: found.legalName,
        vatPayer: found.vatPayer,
        inactive: found.inactive,
      }
    : null;
  // The library parts read once the posts they cite are proposed, and never hold up the client
  // (ADR 034).
  const inventory = await loadEvidence(deps.objects, row);
  const reading = await deps.store.openLibraryParts(row, libraryPartsOf(all, inventory));
  const ready = await transition(
    deps,
    importId,
    'checking',
    {
      status: 'ready',
      proposal: asJson({ ...checked, registeredCompany }),
      reading_flags: asJson(clientReadingFlags(all, checked, inventory)),
      ready_at: new Date().toISOString(),
    },
    reading.map(({ part, attempt }): ImportMessage =>
      isInstructionsPart(part)
        ? { type: 'read-instructions', importId, part, attempt }
        : { type: 'read-risks', importId, attempt }
    )
  );
  if (ready) await alertImport(deps, importId, null, ['read']);
}
