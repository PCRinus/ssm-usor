import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { FileLinkState } from '@ssm-usor/ui/components/file-link-button';
import { openPreview, PreviewBlockedError } from '@ssm-usor/ui/lib/save-file';
import { useState } from 'react';

// A stored file opens from a real link; one drawn up on the spot opens in a tab the click opens
// before the request.
export type DocumentOpening =
  | { kind: 'link'; link: FileLinkState }
  | { kind: 'drawn'; open: () => void; busy: boolean; failure: string | null };

export function usePreview({
  load,
  title,
  pending,
  failureOf,
  onOpened,
}: {
  load: () => Promise<Blob>;
  title: string;
  pending: string;
  failureOf: (cause: unknown) => MessageDescriptor;
  onOpened?: () => void;
}): Extract<DocumentOpening, { kind: 'drawn' }> {
  const { i18n } = useLingui();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<MessageDescriptor | null>(null);

  async function open() {
    setBusy(true);
    setFailure(null);
    try {
      await openPreview(load, { title, pending });
      onOpened?.();
    } catch (cause) {
      setFailure(
        cause instanceof PreviewBlockedError
          ? msg`Browserul a blocat fereastra nouă. Permite ferestrele noi pentru portal.`
          : failureOf(cause)
      );
    } finally {
      setBusy(false);
    }
  }

  return { kind: 'drawn', open: () => void open(), busy, failure: failure && i18n._(failure) };
}
