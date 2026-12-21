import { Button } from '@ssm-usor/ui/components/button';
import { toast } from '@ssm-usor/ui/lib/toast';

import { useSensitiveGroupsState } from './use-sensitive-groups-state';

export const noSensitiveGroupsLabel = 'Nu există grupuri sensibile';

export function SensitiveGroupsNoneButton({
  clientId,
  disabled,
  onPendingChange,
}: {
  clientId: string;
  disabled: boolean;
  onPendingChange: (pending: boolean) => void;
}) {
  const { declare, pending } = useSensitiveGroupsState(clientId);
  return (
    <Button
      type="button"
      variant="secondary"
      className="max-sm:w-full"
      size="sm"
      data-testid="sensitive-groups-none"
      disabled={disabled || pending}
      onClick={async () => {
        onPendingChange(true);
        try {
          const failure = await declare('none');
          if (failure) toast.error(failure);
        } finally {
          onPendingChange(false);
        }
      }}
    >
      {noSensitiveGroupsLabel}
    </Button>
  );
}
