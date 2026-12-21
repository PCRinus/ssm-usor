import {
  type ClientDocumentJob,
  type ClientDocumentJobAction,
  countOf,
  documentNumberOf,
  type DocumentSet,
  numberedTitle,
} from '@ssm-usor/contracts';

import type { ClientDocument } from './document-labels';
import type { BehindRow } from './document-row';
import { documentSetCopy } from './document-sets';
import type { Pack, PackRow, PackSection } from './pack-status';

export type PackDocumentRow = Extract<PackRow, { kind: 'document' }>;

export interface PackBulkSummary {
  updateRows: PackDocumentRow[];
  actionableUpdate: PackDocumentRow[];
  editedUpdate: PackDocumentRow[];
  dependentThemesInUpdate: PackDocumentRow[];
  updateDataChanged: PackDocumentRow[];
  updateBehindDraft: PackDocumentRow[];
  updateBehindIssued: PackDocumentRow[];
  issueRows: PackDocumentRow[];
  actionableIssue: PackDocumentRow[];
  deferredAnnualReport: PackDocumentRow | null;
  coversInIssue: PackDocumentRow[];
  firstEditedSection: PackSection | null;
}

const isCoverTypeKey = (typeKey: string) =>
  typeKey.startsWith('cover_') || typeKey.startsWith('fire_cover_');

const dependentThemes: Partial<Record<string, string>> = {
  own_instructions: 'training_themes',
  fire_own_instructions: 'fire_training_themes',
};

export function analyzeRowsBulk(
  set: DocumentSet,
  rows: readonly PackRow[],
  behindRows: ReadonlyMap<string, BehindRow>,
  sections: readonly PackSection[] = [],
  allRows: readonly PackRow[] = rows
): PackBulkSummary {
  const docRows = rows.filter((row): row is PackDocumentRow => row.kind === 'document');
  const allDocRows = allRows.filter((row): row is PackDocumentRow => row.kind === 'document');
  const updateRows = docRows.filter((row) => row.status === 'update');
  const editedUpdate = updateRows.filter((row) => Boolean(row.document.draft?.editedAt));
  const actionableUpdate = updateRows.filter((row) => !row.document.draft?.editedAt);

  const actionableIds = new Set(actionableUpdate.map((row) => row.document.id));
  const dependentThemesInUpdate: PackDocumentRow[] = [];
  for (const row of actionableUpdate) {
    const themesKey = dependentThemes[row.document.typeKey];
    if (!themesKey) continue;
    const themes = allDocRows.find(
      (each) =>
        each.document.typeKey === themesKey &&
        each.document.draft &&
        !each.document.draft.editedAt &&
        !actionableIds.has(each.document.id)
    );
    if (themes) dependentThemesInUpdate.push(themes);
  }

  const updateDataChanged: PackDocumentRow[] = [];
  const updateBehindDraft: PackDocumentRow[] = [];
  const updateBehindIssued: PackDocumentRow[] = [];
  for (const row of actionableUpdate) {
    const doc = row.document;
    if (!doc.draft && doc.issued) {
      updateBehindIssued.push(row);
    } else if (doc.draft?.dataChanged) {
      updateDataChanged.push(row);
    } else if (behindRows.has(doc.id)) {
      updateBehindDraft.push(row);
    } else {
      updateDataChanged.push(row);
    }
  }

  const issueRows = docRows.filter((row) => row.status === 'draft');
  const hasOtherFireDraft =
    set === 'fire_safety' &&
    allDocRows.some(
      (row) => row.status === 'draft' && row.document.typeKey !== 'fire_annual_report'
    );
  const deferredAnnualReport = hasOtherFireDraft
    ? (issueRows.find((row) => row.document.typeKey === 'fire_annual_report') ?? null)
    : null;
  const actionableIssue = deferredAnnualReport
    ? issueRows.filter((row) => row.document.id !== deferredAnnualReport.document.id)
    : issueRows;
  const coversInIssue = actionableIssue.filter((row) => isCoverTypeKey(row.document.typeKey));

  const firstEditedId = editedUpdate[0]?.document.id;
  const firstEditedSection = firstEditedId
    ? (sections.find((section) => section.rows.some((row) => row.document?.id === firstEditedId)) ??
      null)
    : null;

  return {
    updateRows,
    actionableUpdate,
    editedUpdate,
    dependentThemesInUpdate,
    updateDataChanged,
    updateBehindDraft,
    updateBehindIssued,
    issueRows,
    actionableIssue,
    deferredAnnualReport,
    coversInIssue,
    firstEditedSection,
  };
}

export function analyzePackBulk(
  set: DocumentSet,
  pack: Pack,
  behindRows: ReadonlyMap<string, BehindRow>
): PackBulkSummary {
  return analyzeRowsBulk(
    set,
    pack.sections.flatMap((section) => section.rows),
    behindRows,
    pack.sections
  );
}

export function analyzeSectionBulk(
  set: DocumentSet,
  pack: Pack,
  section: PackSection,
  behindRows: ReadonlyMap<string, BehindRow>
): PackBulkSummary {
  return analyzeRowsBulk(
    set,
    section.rows,
    behindRows,
    [section],
    pack.sections.flatMap((each) => each.rows)
  );
}

export function updateButtonLabel(count: number) {
  return count === 1 ? 'Actualizează documentul (1)' : `Actualizează documentele (${count})`;
}

export function issueButtonLabel(count: number) {
  return count === 1 ? 'Emite ciorna (1)' : `Emite ciornele (${count})`;
}

export function updateStepHeading(totalUpdateCount: number) {
  return countOf(totalUpdateCount, 'document de actualizat', 'documente de actualizat');
}

export function issueStepHeading(count: number) {
  return countOf(count, 'ciornă de emis', 'ciorne de emis');
}

function shortList(rows: readonly PackDocumentRow[]) {
  const labels = rows.map(
    (row) =>
      documentNumberOf(row.document.typeKey) ?? numberedTitle(row.document.typeKey, row.title)
  );
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} și ${labels[1]}`;
  if (labels.length <= 5) return `${labels.slice(0, -1).join(', ')} și ${labels.at(-1)}`;
  return `${labels.slice(0, 4).join(', ')} și încă ${labels.length - 4}`;
}

function quotedTitle(doc: Pick<ClientDocument, 'typeKey' | 'title'>, title?: string) {
  return `„${numberedTitle(doc.typeKey, title ?? doc.title)}”`;
}

export function updateStepDescription(summary: PackBulkSummary): string {
  const { actionableUpdate, editedUpdate, updateBehindIssued } = summary;
  if (actionableUpdate.length === 0 && editedUpdate.length > 0) {
    if (editedUpdate.length === 1) {
      const only = editedUpdate[0]!;
      return `Ciorna ${quotedTitle(only.document, only.title)} e modificată de mână. Dacă o generezi din nou, modificările tale se pierd.`;
    }
    return `${countOf(editedUpdate.length, 'ciornă e modificată', 'ciorne sunt modificate')} de mână și rămân neatinse. Deschide secțiunea lor dacă vrei să le generezi din nou.`;
  }

  const parts: string[] = [];
  parts.push('S-au schimbat datele clientului sau șablonul.');
  if (updateBehindIssued.length > 0) {
    parts.push(
      updateBehindIssued.length === 1
        ? 'Documentul emis rămâne în vigoare și primește o ciornă nouă.'
        : 'Documentele emise rămân în vigoare și primesc o ciornă nouă.'
    );
  }
  if (editedUpdate.length === 1) {
    parts.push('O ciornă modificată de mână rămâne neatinsă.');
  } else if (editedUpdate.length > 1) {
    parts.push(
      `${countOf(editedUpdate.length, 'ciornă modificată', 'ciorne modificate')} de mână rămân neatinse.`
    );
  }
  return parts.join(' ');
}

export function issueStepDescription(
  set: DocumentSet,
  afterUnfilledSkip = false,
  deferredAnnualReport = false
): string {
  if (set === 'fire_safety') {
    const base = afterUnfilledSkip
      ? 'Completează textul care lipsește în editor, apoi emite ciornele.'
      : 'Ciornele care mai conțin „DE COMPLETAT” (de ex. 7.1, 7.2) sunt sărite, ca să le completezi.';
    return deferredAnnualReport ? `${base} Raportul 7.2 se emite separat, la final.` : base;
  }
  return 'Se face și PDF-ul fiecărui document. Documentele emise nu se mai modifică.';
}

export interface BulkConfirmLine {
  lead: string;
  rest: string;
  note?: string;
}

export interface BulkConfirmCopy {
  title: string;
  lead: string;
  lines: BulkConfirmLine[];
  confirmLabel: string;
  pendingLabel: string;
}

export function bulkConfirmCopy(
  action: ClientDocumentJobAction,
  set: DocumentSet,
  summary: PackBulkSummary,
  sectionTitle?: string
): BulkConfirmCopy {
  const setLabel = documentSetCopy[set].name;
  const scopePhrase = sectionTitle ? `din „${sectionTitle}”` : setLabel;
  if (action === 'update') {
    const count = summary.actionableUpdate.length;
    const docs = countOf(count, 'document', 'documente');
    const lines: BulkConfirmLine[] = [];

    if (summary.updateDataChanged.length > 0) {
      const n = summary.updateDataChanged.length;
      lines.push({
        lead: `${countOf(n, 'ciornă', 'ciorne')} cu „Date modificate”`,
        rest:
          n === 1
            ? ` preia datele noi: ${quotedTitle(summary.updateDataChanged[0]!.document, summary.updateDataChanged[0]!.title)}.`
            : ` preiau datele noi: ${shortList(summary.updateDataChanged)}.`,
      });
    }

    if (summary.updateBehindDraft.length > 0) {
      const n = summary.updateBehindDraft.length;
      lines.push({
        lead: `${countOf(n, 'ciornă', 'ciorne')} pe șablon sau instrucțiuni vechi`,
        rest:
          n === 1
            ? ` trece pe versiunea nouă: ${quotedTitle(summary.updateBehindDraft[0]!.document, summary.updateBehindDraft[0]!.title)}.`
            : ` trec pe versiunea nouă: ${shortList(summary.updateBehindDraft)}.`,
      });
    }

    if (summary.updateBehindIssued.length > 0) {
      const n = summary.updateBehindIssued.length;
      const hasEditableIssued = summary.updateBehindIssued.some((row) => row.document.editable);
      lines.push({
        lead: `${countOf(n, 'document emis', 'documente emise')} pe șablon sau instrucțiuni vechi`,
        rest:
          n === 1
            ? ` rămâne în vigoare și primește o ciornă nouă: ${quotedTitle(summary.updateBehindIssued[0]!.document, summary.updateBehindIssued[0]!.title)}.`
            : ` rămân în vigoare și primesc o ciornă nouă: ${shortList(summary.updateBehindIssued)}.`,
        ...(hasEditableIssued
          ? {
              note: 'Ciorna nouă pornește de la șablon. Ce ai scris de mână înainte de emitere rămâne doar în documentul emis.',
            }
          : {}),
      });
    }

    if (summary.dependentThemesInUpdate.length > 0) {
      for (const themes of summary.dependentThemesInUpdate) {
        lines.push({
          lead: numberedTitle(themes.document.typeKey, themes.title),
          rest: ' se actualizează odată cu instrucțiunile proprii, ca să preia noua lor versiune.',
        });
      }
    }

    if (summary.editedUpdate.length > 0) {
      const n = summary.editedUpdate.length;
      lines.push({
        lead: `${countOf(n, 'ciornă editată de mână', 'ciorne editate de mână')}`,
        rest:
          n === 1
            ? ` rămâne neatinsă, ca să nu pierzi ce ai scris în ea: ${quotedTitle(summary.editedUpdate[0]!.document, summary.editedUpdate[0]!.title)}.`
            : ` rămân neatinse, ca să nu pierzi ce ai scris în ele: ${shortList(summary.editedUpdate)}.`,
      });
    }

    return {
      title: `Actualizezi ${docs} ${scopePhrase}?`,
      lead: 'Le refacem cu datele de azi ale clientului și pe versiunea nouă a șabloanelor.',
      lines,
      confirmLabel: `Actualizează ${docs}`,
      pendingLabel: 'Se pornește…',
    };
  }

  const count = summary.actionableIssue.length;
  const drafts = countOf(count, 'ciornă', 'ciorne');
  const durationPhrase = count >= 6 ? 'câteva zeci de secunde' : 'câteva secunde';
  const lines: BulkConfirmLine[] = [];

  if (summary.coversInIssue.length === 1) {
    const coverNumber = documentNumberOf(summary.coversInIssue[0]!.document.typeKey);
    lines.push({
      lead: 'Se face și PDF-ul',
      rest: coverNumber
        ? ` fiecărui document, inclusiv al copertei ${coverNumber}, ceea ce poate dura ${durationPhrase}.`
        : ` fiecărui document, inclusiv al copertei, ceea ce poate dura ${durationPhrase}.`,
    });
  } else if (summary.coversInIssue.length > 1) {
    lines.push({
      lead: 'Se face și PDF-ul',
      rest: ` fiecărui document, inclusiv al copertelor, ceea ce poate dura ${durationPhrase}.`,
    });
  } else {
    lines.push({
      lead: 'Se face și PDF-ul',
      rest: ` fiecărui document, ceea ce poate dura ${durationPhrase}.`,
    });
  }

  if (summary.deferredAnnualReport) {
    lines.push({
      lead: numberedTitle(
        summary.deferredAnnualReport.document.typeKey,
        summary.deferredAnnualReport.title
      ),
      rest: ' rămâne pentru la final, pentru că afișează starea celorlalte documente SU.',
    });
  }

  if (summary.updateRows.length > 0) {
    const n = summary.updateRows.length;
    lines.push({
      lead: countOf(n, 'document de actualizat', 'documente de actualizat'),
      rest:
        n === 1
          ? ' nu se emite încă. Actualizează-l întâi, ca să nu emiți date vechi.'
          : ' nu se emit încă. Actualizează-le întâi, ca să nu emiți date vechi.',
    });
  }

  if (set === 'fire_safety') {
    lines.push({
      lead: 'Ciornele cu „DE COMPLETAT”',
      rest: ' vor fi sărite. La final vezi care sunt și le poți deschide.',
    });
  }

  return {
    title: `Emiți ${drafts} ${scopePhrase}?`,
    lead: 'Un document emis nu se mai modifică; o corectură este o ciornă nouă, care îl înlocuiește la emitere.',
    lines,
    confirmLabel: `Emite ${drafts}`,
    pendingLabel: 'Se pornește…',
  };
}

export function runningJobLabel(
  job: Pick<ClientDocumentJob, 'action' | 'set' | 'total' | 'done' | 'skipped' | 'failed'>
) {
  const setLabel = documentSetCopy[job.set].name;
  const handled = job.done + job.skipped + job.failed;
  const verb =
    job.action === 'update'
      ? `Se actualizează documentele ${setLabel}…`
      : `Se emit ciornele ${setLabel}…`;
  return `${verb} ${handled} din ${job.total}`;
}

export function runningJobHelper(action: ClientDocumentJobAction) {
  return action === 'update'
    ? 'Se refac documentele pe datele de azi. Poți părăsi pagina — actualizarea continuă în fundal.'
    : 'Se face și PDF-ul fiecărui document. Poți părăsi pagina — emiterea continuă în fundal.';
}
