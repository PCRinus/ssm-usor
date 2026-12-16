import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { keepOpener } from '@/app/opener';

export const useSettingsSection = () =>
  useSearch({ from: '/_authenticated', select: (search) => search.setari });

export const useSettingsField = () =>
  useSearch({ from: '/_authenticated', select: (search) => search.camp });

// Back to the page's own entry when the settings were opened over it. An address that already
// had them open has no such entry, and neither has a link followed from it: going back would
// show the settings again.
export function useCloseSettings() {
  const router = useRouter();
  const navigate = useNavigate();
  const [openedAt] = useState(() => {
    const { settingsOver, __TSR_index: index } = router.history.location.state;
    return settingsOver === undefined ? index : null;
  });
  return () => {
    const { settingsOver, __TSR_index: index } = router.history.location.state;
    if (settingsOver !== undefined && settingsOver < index && settingsOver !== openedAt) {
      router.history.go(settingsOver - index);
      return;
    }
    void navigate({
      to: '.',
      search: (previous) => ({ ...previous, setari: undefined, camp: undefined }),
      state: keepOpener,
      replace: true,
      resetScroll: false,
    });
  };
}
