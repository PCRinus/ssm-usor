import type { StatementDeclaredField } from '@ssm-usor/contracts';
import { useEffect, useRef, useState } from 'react';

import { savePortalStatementDraft } from '@/api/generated/api';
import { isClientOutdatedError } from '@/api/http';
import { useApiRequest } from '@/lib/request';

import type { StatementIdReadFields } from './statement-id-photo';
import {
  draftOf,
  type PortalStatement,
  type StatementValues,
  valuesOf,
  withEmptyMarked,
} from './statement-values';

const saveDelayMs = 1200;

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

export type StatementUpdate = PortalStatement | ((current: PortalStatement) => PortalStatement);

export type StatementChange = (
  update: Partial<StatementValues> | ((current: StatementValues) => Partial<StatementValues>)
) => void;

export function useStatementDraft(
  participantId: string,
  statement: PortalStatement,
  onStatement: (update: StatementUpdate) => void
) {
  const apiRequest = useApiRequest();
  const [values, setValues] = useState(() => valuesOf(statement));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [photoKept, setPhotoKept] = useState(statement.idPhotoUploaded);
  const pending = useRef<StatementValues | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const [opened] = useState(() => JSON.stringify(draftOf(values)));
  const kept = useRef(opened);

  async function persist(): Promise<boolean> {
    // Several can wait for one save, and the first to go on starts the next.
    while (inFlight.current) await inFlight.current;
    const next = pending.current;
    if (!next) return true;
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
        kept.current = JSON.stringify(draftOf(next));
        setSaveState(pending.current ? 'saving' : 'saved');
        return true;
      })
      .catch((cause: unknown) => {
        if (!isClientOutdatedError(cause)) setSaveState('failed');
        if (pending.current === null) pending.current = next;
        return false;
      })
      .finally(() => {
        inFlight.current = null;
      });
    return inFlight.current;
  }

  const persistLatest = useRef(persist);
  useEffect(() => {
    persistLatest.current = persist;
  });
  useEffect(() => {
    // A phone that switches to another app may never come back to this page; a computer asks
    // before it closes one with something unsaved.
    const saveHidden = () => {
      if (document.visibilityState === 'hidden') void persistLatest.current();
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current || inFlight.current) event.preventDefault();
    };
    document.addEventListener('visibilitychange', saveHidden);
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('visibilitychange', saveHidden);
      window.removeEventListener('beforeunload', warn);
      if (timer.current) clearTimeout(timer.current);
      void persistLatest.current();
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
    if (always || pending.current || JSON.stringify(draftOf(next)) !== kept.current)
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
    setPhotoKept(true);
    onStatement((current) => ({
      ...current,
      idPhotoUploaded: true,
      idReadsRemaining: fields.remainingReads,
    }));
  }

  return { values, change, saveState, photoKept, persist, saveMarked, fillFromPhoto };
}
