import { useLingui } from '@lingui/react/macro';
import { Moon, Smartphone, Sun } from 'lucide-react';

import { Picker, type PickerOption } from '@/components/picker';

import { chooseTheme, type Theme, useIsDark, useTheme } from './theme';

export function ThemePicker() {
  const { t } = useLingui();
  const theme = useTheme();
  const Icon = useIsDark() ? Moon : Sun;
  const options: PickerOption<Theme>[] = [
    { value: 'auto', label: t`Automat`, description: t`Ca pe dispozitivul tău`, icon: Smartphone },
    { value: 'light', label: t`Luminos`, icon: Sun },
    { value: 'dark', label: t`Întunecat`, icon: Moon },
  ];
  const name = options.find(({ value }) => value === theme)!.label;
  return (
    <Picker
      testId="theme"
      label={t`Aspect: ${name}`}
      title={t`Alege aspectul`}
      options={options}
      value={theme}
      onChoose={chooseTheme}
    >
      <Icon aria-hidden="true" className="size-5" />
    </Picker>
  );
}
