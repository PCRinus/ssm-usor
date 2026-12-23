import { useLingui } from '@lingui/react/macro';

import { useTrainingTitle } from '@/features/training/training-items';
import { romanianDayOf } from '@/lib/format';
import { testSheetTitleMessage } from '@/lib/labels';

import type { PortalSignatureRequest, SigningItem } from './signing-items';

export const documentKeyOf = (request: PortalSignatureRequest) =>
  request.record?.id ?? request.testSheet?.id ?? request.id;

// A person who signs one document in two roles has a request for each.
export const documentCountOf = (items: SigningItem[]) =>
  new Set(items.map((item) => (item.kind === 'request' ? documentKeyOf(item.request) : item.key)))
    .size;

// The API's `label` is Romanian; it names the document only when neither payload came.
export function useRequestDocument() {
  const { i18n } = useLingui();
  const trainingTitle = useTrainingTitle();
  return (request: PortalSignatureRequest): { title: string; day: string } => {
    const { record, testSheet } = request;
    if (record) return { title: trainingTitle(record), day: record.heldOn };
    if (testSheet) {
      return {
        title: i18n._(testSheetTitleMessage(testSheet.domain, testSheet.test)),
        day: testSheet.takenOn,
      };
    }
    return { title: request.label, day: romanianDayOf(request.issuedAt) };
  };
}
