import {
  deepEqual,
  type HistoryState,
  linkOptions,
  type ParsedLocation,
} from '@tanstack/react-router';
import { z } from 'zod';

import { keepEntry, keepOpener } from '@/app/opener';
import { type ProfileFocus, profileFocus } from '@/features/missing-data/focus';

export const settingsSections = [
  'profil',
  'securitate',
  'confidentialitate',
  'documente',
  'ghiduri',
] as const;

export type SettingsSection = (typeof settingsSections)[number];

// An admin acting as a member would read and change their own security or privacy settings,
// not the member's. While `/me` has not confirmed impersonation status, fail closed.
export const visibleSettingsSections = (
  impersonating: boolean | undefined
): readonly SettingsSection[] =>
  settingsSections.filter(
    (section) =>
      impersonating === false || (section !== 'confidentialitate' && section !== 'securitate')
  );

// `camp` is not the pages' own `focus`: the page under the settings still reads that one.
export const settingsSearch = z.object({
  setari: z.enum(settingsSections).optional().catch(undefined),
  camp: z.enum(profileFocus).optional().catch(undefined),
});

const overPage = (current: ParsedLocation['state']): HistoryState => ({
  ...keepOpener(current),
  settingsOver: current.settingsOver ?? current.__TSR_index,
});

// Every way into the settings goes through here, so moving them to addresses of their own later
// changes this file and the shell. The page's hash is dropped: kept, it would scroll the page
// under the settings again.
export const settingsLink = (section: SettingsSection, field?: ProfileFocus) =>
  linkOptions({
    to: '.',
    search: (previous) => ({ ...previous, setari: section, camp: field }),
    state: overPage,
    resetScroll: false,
  });

export const settingsSectionLink = (section: SettingsSection) =>
  linkOptions({ ...settingsLink(section), state: keepEntry, replace: true });

// An editor asks before its page is left, and the settings only open over it. Any other parameter
// that changes along with them can still close the editor.
export function onlySettingsChange({
  current,
  next,
}: {
  current: { pathname: string; search: object };
  next: { pathname: string; search: object };
}) {
  return (
    current.pathname === next.pathname &&
    (opensSettings(current) || opensSettings(next)) &&
    deepEqual(pageSearch(current.search), pageSearch(next.search))
  );
}

const pageSearch = (search: object) => ({ ...search, setari: undefined, camp: undefined });

export const opensSettings = ({ search }: { search: object }) =>
  settingsSearch.parse(search).setari !== undefined;
