export type CapturePurpose = 'analytics' | 'replay';

interface StoredChoice {
  granted: boolean;
  noticeVersion: string;
}

export interface CaptureChoices {
  grantedByDefault: boolean;
  analytics: StoredChoice | null;
  replay: StoredChoice | null;
}

export type CaptureChoicesRead =
  { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; choices: CaptureChoices };

interface ChoicesQuery {
  isPending: boolean;
  isError: boolean;
  data: { analyticsChoices: CaptureChoices | null } | undefined;
}

export function captureChoicesRead({ isPending, isError, data }: ChoicesQuery): CaptureChoicesRead {
  // First: after a failed refetch the query still holds the earlier answer, which may be stale.
  if (isError) return { status: 'failed' };
  if (isPending) return { status: 'loading' };
  return data?.analyticsChoices
    ? { status: 'loaded', choices: data.analyticsChoices }
    : { status: 'failed' };
}

export function choiceAllows(
  choices: CaptureChoices,
  purpose: CapturePurpose,
  currentNoticeVersion: string
) {
  // The payload is trusted by its type, never checked: a purpose or a default that an API of
  // another version does not send must read as off, not as unanswered.
  const { grantedByDefault, [purpose]: choice } = choices as Partial<CaptureChoices>;
  if (choice === undefined) return false;
  if (choice === null) return grantedByDefault === true;
  // Versions are ISO dates, so they compare as text. A build older than the notice agreed to
  // collects no more than that notice says.
  return choice.granted && choice.noticeVersion >= currentNoticeVersion;
}

export function allowedCapture({
  read,
  currentNoticeVersion,
  impersonating,
}: {
  read: CaptureChoicesRead;
  currentNoticeVersion: string;
  impersonating: boolean;
}): Record<CapturePurpose, boolean> {
  if (impersonating || read.status !== 'loaded') return { analytics: false, replay: false };
  return {
    analytics: choiceAllows(read.choices, 'analytics', currentNoticeVersion),
    replay: choiceAllows(read.choices, 'replay', currentNoticeVersion),
  };
}
