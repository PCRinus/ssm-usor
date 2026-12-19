import { Compass, FileText, KeyRound, type LucideIcon, ShieldCheck, UserRound } from 'lucide-react';

import type { SettingsSection } from './settings-search';

export const settingsSectionCopy: Record<SettingsSection, { label: string; icon: LucideIcon }> = {
  profil: { label: 'Profil', icon: UserRound },
  securitate: { label: 'Securitate', icon: KeyRound },
  confidentialitate: { label: 'Confidențialitate', icon: ShieldCheck },
  documente: { label: 'Documente', icon: FileText },
  ghiduri: { label: 'Ghiduri', icon: Compass },
};

export const settingsGroups: readonly {
  id: string;
  label: string;
  sections: readonly SettingsSection[];
}[] = [
  {
    id: 'account',
    label: 'Contul tău',
    sections: ['profil', 'securitate', 'confidentialitate', 'ghiduri'],
  },
  { id: 'organization', label: 'Organizația ta', sections: ['documente'] },
];
