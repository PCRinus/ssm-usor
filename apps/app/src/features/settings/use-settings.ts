import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';

import { keepOpener } from '@/app/opener';

export const useSettingsSection = () =>
  useSearch({ from: '/_authenticated', select: (search) => search.setari });

export const useSettingsField = () =>
  useSearch({ from: '/_authenticated', select: (search) => search.camp });

// Back to the page's own entry when the settings were opened over it. An address that already
// had them open has no such entry.
export function useCloseSettings() {
  const router = useRouter();
  const navigate = useNavigate();
  return () => {
    const { settingsOver, __TSR_index: index } = router.history.location.state;
    if (settingsOver !== undefined && settingsOver < index) {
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
