import { replayMask } from '@/app/observability/replay-masking';

import type { FiamGap } from './fiam-data';

const places: Record<FiamGap['source'], string> = {
  fiam_case: 'De completat în datele comune FIAM',
  profile: 'De completat în profilul tău',
  fiam: 'De completat în datele formularului',
  case: 'De completat la datele cazului',
  worker: 'De completat la datele lucrătorului',
  client: 'De completat pe pagina clientului',
  organization: 'De completat la datele firmei tale',
};
const order: FiamGap['source'][] = [
  'fiam_case',
  'fiam',
  'case',
  'worker',
  'client',
  'profile',
  'organization',
];

export function FiamGaps({ gaps, testId }: { gaps: readonly FiamGap[]; testId: string }) {
  if (gaps.length === 0) return null;
  return (
    <div data-testid={testId} className="grid gap-1.5 text-sm">
      {order.map((source) => {
        const items = gaps.filter((gap) => gap.source === source);
        if (items.length === 0) return null;
        return (
          <p key={source} data-source={source} {...replayMask}>
            <span className="text-muted-foreground">{places[source]}: </span>
            {items.map((gap) => gap.label).join(', ')}.
          </p>
        );
      })}
    </div>
  );
}
