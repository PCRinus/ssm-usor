import { useLingui } from '@lingui/react/macro';
import { Moon, Smartphone, Sun } from 'lucide-react';

import { Picker, type PickerOption } from '@/components/picker';

import { chooseTheme, type Theme, useTheme } from './theme';

export function ThemePicker({ row }: { row?: boolean }) {
  const { t } = useLingui();
  const theme = useTheme();
  const options: PickerOption<Theme>[] = [
    { value: 'auto', label: t`Automat`, description: t`Ca pe dispozitivul tău`, icon: Smartphone },
    { value: 'light', label: t`Luminos`, icon: Sun },
    { value: 'dark', label: t`Întunecat`, icon: Moon },
  ];
  const name = options.find(({ value }) => value === theme)!.label;
  return (
    <Picker
      {...(row && { rowTitle: t`Aspectul` })}
      testId="theme"
      label={t`Aspect: ${name}`}
      title={t`Alege aspectul`}
      options={options}
      value={theme}
      onChoose={chooseTheme}
    >
      <Sun aria-hidden="true" className="size-5 dark:hidden" />
      <Moon aria-hidden="true" className="hidden size-5 dark:block" />
    </Picker>
  );
}
