import {
  type DocumentSet,
  documentSetOf,
  type DocumentTypeKey,
  type FireSafetyDocumentTypeKey,
} from '@ssm-usor/contracts';
import { linkOptions } from '@tanstack/react-router';

import { type SectionIdOf, sectionOf } from './document-sections';

export function documentsLink<Set extends DocumentSet>(
  set: Set,
  clientId: string,
  section?: SectionIdOf<Set>
) {
  return set === 'fire_safety'
    ? linkOptions({
        to: '/clienti/$clientId/documente-su',
        params: { clientId },
        search: { section: section as SectionIdOf<'fire_safety'> | undefined },
      })
    : linkOptions({
        to: '/clienti/$clientId/documente-ssm',
        params: { clientId },
        search: { section: section as SectionIdOf<'occupational_safety'> | undefined },
      });
}

export function documentRowLink(clientId: string, typeKey: string) {
  return documentSetOf(typeKey) === 'fire_safety'
    ? linkOptions({
        to: '/clienti/$clientId/documente-su',
        params: { clientId },
        search: {
          section: sectionOf(typeKey, 'fire_safety'),
          focus: typeKey as FireSafetyDocumentTypeKey,
        },
      })
    : linkOptions({
        to: '/clienti/$clientId/documente-ssm',
        params: { clientId },
        search: { section: sectionOf(typeKey), focus: typeKey as DocumentTypeKey },
      });
}

export const documentRowId = (typeKey: string) => `document-${typeKey}`;

export function documentLink(set: DocumentSet, clientId: string, documentId: string) {
  return set === 'fire_safety'
    ? linkOptions({
        to: '/clienti/$clientId/documente-su/$documentId',
        params: { clientId, documentId },
      })
    : linkOptions({
        to: '/clienti/$clientId/documente-ssm/$documentId',
        params: { clientId, documentId },
      });
}

// Left out for the occupational safety set, the API's default, so that its query keys stay the
// ones every other reader of that list uses.
export const setParams = (set: DocumentSet) =>
  set === 'occupational_safety' ? undefined : { set };

export const documentSetCopy = {
  occupational_safety: {
    tab: 'Documentație SSM',
    backLabel: 'Înapoi la documentația SSM',
    name: 'SSM',
    emptyHint:
      'Generează documentația ca să obții deciziile, materialele de instruire, testele, registrele și celelalte documente, completate cu datele clientului.',
    templatesUnavailable: undefined,
  },
  fire_safety: {
    tab: 'Documentație SU',
    backLabel: 'Înapoi la documentația SU',
    name: 'SU',
    emptyHint:
      'Generează documentația ca să obții deciziile, instrucțiunile proprii, tematica de instruire, testele, registrele și celelalte documente SU, completate cu datele clientului.',
    templatesUnavailable:
      'Documentele SU nu pot fi generate încă: șabloanele lor nu sunt disponibile. Nu a fost generat niciun document.',
  },
} as const satisfies Record<
  DocumentSet,
  {
    tab: string;
    backLabel: string;
    name: string;
    emptyHint: string;
    templatesUnavailable: string | undefined;
  }
>;

export const builtFromDataNote = (typeKey: string) =>
  typeKey === 'risk_factor_sheets'
    ? 'Se generează din datele clientului; o fișă se schimbă din pagina postului și din datele locului de muncă.'
    : 'Se generează din datele clientului; o regulă a unui post se adaugă prin instrucțiunile proprii.';
