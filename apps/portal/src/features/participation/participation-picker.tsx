import { useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { Building2, ChevronRight } from 'lucide-react';

import { PublicFrame } from '@/app/public-frame';
import { ParticipantLanguagePicker } from '@/features/language/language-picker';
import { participationKindMessages } from '@/lib/labels';

import { type Participation, useParticipations } from './participation-context';

export function ParticipationPicker() {
  const { t, i18n } = useLingui();
  const { participations, participation: current, choose } = useParticipations();
  const navigate = useNavigate();
  // A firm that changed its provider appears twice, and only the provider tells the two apart.
  const sameName = (item: Participation) =>
    participations.filter(({ clientName }) => clientName === item.clientName).length > 1;

  return (
    <PublicFrame
      testId="participation-picker"
      languagePicker={current ? <ParticipantLanguagePicker participation={current} /> : undefined}
      title={t`Alege firma`}
      description={t`Ai acces la mai multe firme. Alege una; o poți schimba oricând din meniu.`}
    >
      <ul className="grid gap-2.5">
        {participations.map((item) => (
          <li key={item.participantId}>
            <button
              type="button"
              data-testid="participation-option"
              aria-current={item.participantId === current?.participantId ? 'true' : undefined}
              className="flex w-full items-center gap-3 rounded-[0.625rem] border border-input bg-card px-4 py-3.5 text-left transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=true]:border-primary"
              onClick={() => {
                choose(item.participantId);
                void navigate({ to: '/', replace: true });
              }}
            >
              <Building2 aria-hidden="true" className="size-5.5 shrink-0" />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-semibold wrap-anywhere">{item.clientName}</span>
                <span className="text-sm text-muted-foreground">
                  {i18n._(participationKindMessages[item.kind])}
                </span>
                {sameName(item) && (
                  <span className="text-sm wrap-anywhere text-muted-foreground">
                    {t`Prestator SSM: ${item.organizationName}`}
                  </span>
                )}
              </span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </PublicFrame>
  );
}
