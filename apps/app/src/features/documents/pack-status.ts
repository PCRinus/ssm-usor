import {
  type BuiltInDocumentTypeKey,
  type DocumentSet,
  isDatedDocumentType,
  periodOfDay,
  previousPeriod,
} from '@ssm-usor/contracts';

import { type ClientDocument, datedTitle, notGeneratedTitles } from './document-labels';
import { setSections } from './document-sections';
import type { WaitingDocumentGroups } from './readiness-sections';

/**
 * A document counts once, under its most pressing state: to update (its draft's data changed, or
 * a newer template or newer instructions wait for it), then draft (also a newer draft over an
 * issued revision), then issued. A document of the pack that does not exist yet is missing.
 */
export type DocumentStatus = 'update' | 'draft' | 'issued' | 'missing';

export type StatusCounts = Record<DocumentStatus, number>;

export type PackRow =
  | {
      kind: 'document';
      key: string;
      title: string;
      document: ClientDocument;
      status: Exclude<DocumentStatus, 'missing'>;
      // A dated type's earlier half-years, newest first (ADR 020); only the newest counts.
      earlier?: ClientDocument[];
    }
  | {
      kind: 'missing';
      key: string;
      title: string;
      document: null;
      status: 'missing';
      earlier?: ClientDocument[];
    };

export type PackSection = {
  id: string;
  // Null for the section holding document types this build of the app does not know yet.
  number: string | null;
  title: string;
  rows: PackRow[];
  waiting: WaitingDocumentGroups[];
  counts: StatusCounts;
  // The annexes the current revisions of its documents carry: the own instructions' modules.
  annexes: number;
};

export type Pack = {
  sections: PackSection[];
  counts: StatusCounts;
};

export type BuildPackInput = {
  set: DocumentSet;
  items: readonly ClientDocument[];
  notApplicable: readonly string[];
  isBehind: (document: ClientDocument) => boolean;
  today: string;
  waiting?: WaitingDocumentGroups[];
};

export function documentStatus(
  document: ClientDocument,
  behind: boolean
): Exclude<DocumentStatus, 'missing'> {
  if (document.draft?.dataChanged || behind) return 'update';
  return document.draft ? 'draft' : 'issued';
}

function countRows(rows: readonly PackRow[]) {
  const counts: StatusCounts = { update: 0, draft: 0, issued: 0, missing: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

function countAnnexes(rows: readonly PackRow[]) {
  return rows.reduce(
    (sum, row) => sum + ((row.document?.draft ?? row.document?.issued)?.annexes.length ?? 0),
    0
  );
}

/**
 * A report on a half-year is written once the half has ended, so a dated type counts as made from
 * the half-year that ended last on. Must match the clients list's `client_list` view.
 */
export function madeForNow(document: Pick<ClientDocument, 'typeKey' | 'period'>, today: string) {
  return (
    !isDatedDocumentType(document.typeKey) ||
    (document.period !== null && document.period >= previousPeriod(periodOfDay(today)))
  );
}

export function buildPack({
  set,
  items,
  notApplicable,
  isBehind,
  today,
  waiting = [],
}: BuildPackInput): Pack {
  const { sections, other } = setSections[set];
  const documentRow = (
    document: ClientDocument,
    title: string,
    earlier?: ClientDocument[]
  ): PackRow => ({
    kind: 'document',
    key: document.typeKey,
    title,
    document,
    status: documentStatus(document, isBehind(document)),
    ...(earlier && { earlier }),
  });

  const rowsOf = (typeKey: string): PackRow[] => {
    // The API lists a dated type's newest half-year first.
    const [document, ...earlier] = items.filter((item) => item.typeKey === typeKey);
    const applies = !notApplicable.includes(typeKey);
    if (document && (madeForNow(document, today) || !applies)) {
      return [
        isDatedDocumentType(typeKey)
          ? documentRow(document, datedTitle(document), earlier)
          : documentRow(document, document.title),
      ];
    }
    if (!applies) return [];
    return [
      {
        kind: 'missing',
        key: typeKey,
        // The section lists hold only built-in types.
        title: notGeneratedTitles[typeKey as BuiltInDocumentTypeKey],
        document: null,
        status: 'missing',
        ...(document && { earlier: [document, ...earlier] }),
      },
    ];
  };

  const known = new Set(sections.flatMap((section) => section.typeKeys));
  const otherRows = items
    .filter((item) => !known.has(item.typeKey))
    .map((document) => documentRow(document, document.title));
  const packSection = (
    id: string,
    number: string | null,
    title: string,
    rows: PackRow[]
  ): PackSection => ({
    id,
    number,
    title,
    rows,
    waiting: waiting.filter((doc) =>
      rows.some((row) => row.kind === 'missing' && row.key === doc.typeKey)
    ),
    counts: countRows(rows),
    annexes: countAnnexes(rows),
  });
  const packSections = [
    ...sections.map((section) =>
      packSection(section.id, section.number, section.title, section.typeKeys.flatMap(rowsOf))
    ),
    packSection(other.id, null, other.title, otherRows),
  ].filter((section) => section.rows.length > 0);

  return {
    sections: packSections,
    counts: countRows(packSections.flatMap((section) => section.rows)),
  };
}
