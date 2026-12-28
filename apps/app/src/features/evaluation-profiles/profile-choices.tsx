import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import type { EvaluationProfileChoicesResponse } from '@/api/generated/api';
import { LoadFailed } from '@/components/load-failed';

import { GlobalLevel } from './global-level';
import { profileTotalsLabel } from './profile-schema';

export function ProfileChoices({
  profiles,
  selected,
  disabled,
  onSelect,
}: {
  profiles: UseQueryResult<EvaluationProfileChoicesResponse, unknown>;
  selected: string;
  disabled: boolean;
  onSelect: (profileId: string) => void;
}) {
  if (profiles.isPending) return <Skeleton className="h-24 w-full" />;
  if (profiles.isError) {
    return <LoadFailed error={profiles.error}>Nu am putut încărca biblioteca.</LoadFailed>;
  }
  if (profiles.data.items.length === 0) {
    return (
      <Notice variant="info" data-testid="apply-profile-none">
        Biblioteca nu are încă evaluări cu factori. Salvează în bibliotecă o fișă de evaluare a
        riscurilor terminată sau pornește o evaluare din{' '}
        <Link to="/evaluari-de-risc" className="font-medium underline underline-offset-2">
          Evaluări de risc
        </Link>
        .
      </Notice>
    );
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Evaluarea aplicată</legend>
      <ul className="grid gap-2">
        {profiles.data.items.map((profile) => (
          <li key={profile.id}>
            <label
              data-testid="apply-profile-option"
              className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-muted/50"
            >
              <input
                type="radio"
                name="apply-profile"
                value={profile.id}
                checked={selected === profile.id}
                disabled={disabled}
                onChange={() => onSelect(profile.id)}
                className="mt-0.5 size-4 shrink-0 accent-primary"
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="font-medium wrap-anywhere">{profile.name}</span>
                <span className="flex flex-wrap gap-x-3 text-muted-foreground">
                  <span>{profileTotalsLabel(profile)}</span>
                  {profile.globalRiskLevel !== null && (
                    <GlobalLevel level={profile.globalRiskLevel} />
                  )}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
