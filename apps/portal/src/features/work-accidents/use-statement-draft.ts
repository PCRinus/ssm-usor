import type { StatementDeclaredField } from '@ssm-usor/contracts';
import { type SetStateAction, useEffect, useEffectEvent, useRef, useState } from 'react';

import { savePortalStatementDraft } from '@/api/generated/api';
import { apiErrorReason, ApiHttpError, isClientOutdatedError } from '@/api/http';
import { useApiRequest } from '@/lib/request';

import type { StatementIdReadFields } from './statement-id-photo';
import {
  draftOf,
  hasPartialCnp,
  type PortalStatement,
  type StatementValues,
  valuesOf,
  withEmptyMarked,
} from './statement-values';

const saveDelayMs = 1200;

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

const noLongerAwaits = (cause: unknown) =>
  apiErrorReason(cause) === 'statement_not_awaiting' ||
  (cause instanceof ApiHttpError && cause.status === 404);

export type StatementChange = (
  update: Partial<StatementValues> | ((current: StatementValues) => Partial<StatementValues>)
) => void;

export function useStatementDraft(
  participantId: string,
  statement: PortalStatement,
  onStatement: (update: SetStateAction<PortalStatement>) => void,
  /** The statement stopped waiting for the worker, so nothing more can be saved. */
  onClosed: () => void
) {
  const apiRequest = useApiRequest();
  const [values, setValues] = useState(() => valuesOf(statement));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const pending = useRef<StatementValues | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<PortalStatement | null> | null>(null);
  const closed = useRef(false);
  const [opened] = useState(() => JSON.stringify(draftOf(values)));
  const kept = useRef({ draft: opened, statement });

  /** The statement as last kept, or null when the save failed. */
  async function persist(): Promise<PortalStatement | null> {
    // Several can wait for one save, and the first to go on starts the next.
    while (inFlight.current) await inFlight.current;
    if (closed.current) return null;
    const next = pending.current;
    if (!next) return kept.current.statement;
    pending.current = null;
    setSaveState('saving');
    inFlight.current = savePortalStatementDraft(
      participantId,
      statement.id,
      draftOf(next),
      apiRequest
    )
      .then(({ statement: saved }) => {
        onStatement(saved);
        kept.current = { draft: JSON.stringify(draftOf(next)), statement: saved };
        setSaveState(pending.current ? 'saving' : hasPartialCnp(saved, next) ? 'idle' : 'saved');
        return saved;
      })
      .catch((cause: unknown) => {
        if (noLongerAwaits(cause)) {
          closed.current = true;
          pending.current = null;
          onClosed();
          return null;
        }
        if (!isClientOutdatedError(cause)) setSaveState('failed');
        if (pending.current === null) pending.current = next;
        return null;
      })
      .finally(() => {
        inFlight.current = null;
      });
    return inFlight.current;
  }

  const persistNow = useEffectEvent(() => void persist());
  const isUnsaved = useEffectEvent(
    () =>
      !closed.current &&
      (pending.current !== null || inFlight.current !== null || hasPartialCnp(statement, values))
  );
  useEffect(() => {
    // A phone that switches to another app may never come back to this page; a computer asks
    // before it closes one with something unsaved.
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') persistNow();
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (isUnsaved()) event.preventDefault();
    };
    document.addEventListener('visibilitychange', saveHidden);
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('visibilitychange', saveHidden);
      window.removeEventListener('beforeunload', warn);
      if (timer.current) clearTimeout(timer.current);
      persistNow();
    };
  }, []);

  const change: StatementChange = (update) => {
    setValues((current) => {
      const patch = typeof update === 'function' ? update(current) : update;
      const next = withEmptyMarked(
        {
          ...current,
          ...patch,
          missing: { ...current.missing, ...patch.missing },
          domicile: { ...current.domicile, ...patch.domicile },
        },
        statement
      );
      pending.current = next;
      return next;
    });
    setSaveState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), saveDelayMs);
  };

  /** `always` also when nothing changed, to hear what the record holds now. */
  function saveMarked(alsoMark: (field: StatementDeclaredField) => boolean, always = false) {
    const next = withEmptyMarked(values, statement, alsoMark);
    setValues(next);
    // Saving an untouched draft could write an old one over what another tab saved since.
    if (always || pending.current || JSON.stringify(draftOf(next)) !== kept.current.draft)
      pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    return persist();
  }

  function fillFromPhoto(fields: StatementIdReadFields) {
    const fill = (current: string, previous: string, result: string | null) =>
      current === previous ? (result ?? current) : current;
    change((current) => {
      if (current.idType !== fields.documentType) return {};
      return {
        idSeries: fill(
          current.idSeries,
          values.idSeries,
          fields.format === 'electronic' ? '' : fields.series
        ),
        idNumber: fill(current.idNumber, values.idNumber, fields.number),
        idIssuer: fill(current.idIssuer, values.idIssuer, fields.issuer),
        idIssuedOn: fill(current.idIssuedOn, values.idIssuedOn, fields.issuedOn),
      };
    });
    onStatement((current) => ({
      ...current,
      idPhotoUploaded: true,
      idReadsRemaining: fields.remainingReads,
    }));
  }

  return { values, change, saveState, persist, saveMarked, fillFromPhoto };
}
