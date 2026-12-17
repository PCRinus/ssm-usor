import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { openedHere } from '@/app/opener';

import { ClientPicker } from './client-picker';

export type NewImportWay = 'new' | 'complete' | 'employees';

const pickerTitles = {
  complete: 'Client existent din documente',
  employees: 'Lucrători din fișe de instruire',
} as const;

export function useNewImport() {
  const navigate = useNavigate();
  const [pickerWay, setPickerWay] = useState<keyof typeof pickerTitles | null>(null);

  function start(way: NewImportWay) {
    if (way === 'new') {
      void navigate({ to: '/clienti/import/nou', state: openedHere });
    } else {
      setPickerWay(way);
    }
  }

  const dialogs = (
    <ClientPicker
      open={pickerWay !== null}
      title={pickerTitles[pickerWay ?? 'complete']}
      onClose={() => setPickerWay(null)}
      onPick={(client) => {
        void navigate({
          to:
            pickerWay === 'employees'
              ? '/clienti/$clientId/angajati/import/nou'
              : '/clienti/$clientId/import',
          params: { clientId: client.id },
          state: openedHere,
        });
      }}
    />
  );
  return { start, dialogs };
}
