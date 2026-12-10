// Written by tools/import/build_itm_reports.py.

export type ItmWorkbookFormat = 'timis' | 'bihor';

/** Each slot's signature field (ADR 051), in a Word template's form and in a workbook's PDF. */
export const itmReportSignatureFields = {
  legal_representative: 'itm_sig_legal_representative',
  head_of_service: 'itm_sig_head_of_service',
} as const;

/**
 * Where a workbook's signatures go once it is converted to PDF (ADR 051): a field of
 * `fieldWidth` by `fieldHeight` points under each slot's label, kept above `bottomMargin`, points
 * from the foot of the page. `labelsRow` is the template's row of the labels, before which the
 * workbook breaks the page when the fields find no room.
 */
export type ItmWorkbookSignatureLayout = {
  labelsRow: number;
  bottomMargin: number;
  fieldWidth: number;
  fieldHeight: number;
  labels: { legal_representative: string; head_of_service: string };
};

export const itmWorkbookSignatureLayouts: Record<ItmWorkbookFormat, ItmWorkbookSignatureLayout> = {
  timis: {
    labelsRow: 19,
    bottomMargin: 36,
    fieldWidth: 170,
    fieldHeight: 40,
    labels: {
      legal_representative: 'Titularul certificatului *3)',
      head_of_service: 'Conducătorul serviciului extern',
    },
  },
  bihor: {
    labelsRow: 19,
    bottomMargin: 36,
    fieldWidth: 170,
    fieldHeight: 40,
    labels: {
      legal_representative: 'Titularul certificatului *3)',
      head_of_service: 'de prevenire şi protecţie *4)',
    },
  },
};

const encoded: Record<ItmWorkbookFormat, string> = {
  timis:
    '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' +
    'AAA=',
  bihor:
    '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',
};

export function itmWorkbookTemplate(format: ItmWorkbookFormat): Uint8Array {
  return Uint8Array.from(atob(encoded[format]), (char) => char.charCodeAt(0));
}

/**
 * Each format's two signature labels as its template prints them, line by line: the
 * certificate holder's and the head of the external service's.
 */
export const itmReportSignatureLabels = {
  standard: {
    holder: ['Titularul certificatului*3)'],
    head: ['Conducătorul serviciului extern', 'de prevenire și protecție*4)'],
  },
  timis: {
    holder: ['Titularul certificatului *3)'],
    head: ['Conducătorul serviciului extern'],
  },
  bihor: {
    holder: ['Titularul certificatului *3)'],
    head: ['Conducătorul serviciului extern', 'de prevenire şi protecţie *4)'],
  },
  caras_severin: {
    holder: ['Titularul certificatului*2),'],
    head: ['Conducătorul serviciului extern de prevenire şi protecţie*3),'],
  },
  brasov: {
    holder: ['Titularul certificatului:*3)'],
    head: ['Conducătorul serviciului extern de prevenire şi protecţie,*4)'],
  },
} as const;
