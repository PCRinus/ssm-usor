export type CapturePurpose = 'analytics' | 'replay';

interface StoredChoice {
  granted: boolean;
  noticeVersion: string;
}

export interface CaptureChoices {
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
  const choice = choices[purpose];
  // Versions are ISO dates, so they compare as text. A build older than the notice agreed to
  // collects no more than that notice says.
  return choice !== null && choice.granted && choice.noticeVersion >= currentNoticeVersion;
}

// What the person still has to answer: they never did, or they agreed to an earlier notice. A
// refusal stands under every notice. Choices that could not be read are not asked for.
export function unansweredPurposes(choices: CaptureChoices | null, currentNoticeVersion: string) {
  return (['analytics', 'replay'] as const).filter(
    (purpose) =>
      choices &&
      choices[purpose]?.granted !== false &&
      !choiceAllows(choices, purpose, currentNoticeVersion)
  );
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
