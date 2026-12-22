import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { MissingSheetData } from '@ssm-usor/contracts';

import { useFormatConjunction } from '@/lib/format';
import { missingSheetDataMessages } from '@/lib/labels';

export function useMissingSheetDataSentence() {
  const { t, i18n } = useLingui();
  const conjunction = useFormatConjunction();
  return (missing: MissingSheetData[]) => {
    const count = missing.length;
    const items = conjunction(missing.map((item) => i18n._(missingSheetDataMessages[item])));
    return t({
      message: plural(count, {
        one: `Fișa nu poate fi întocmită încă: lipsește ${items}; spune-i specialistului.`,
        few: `Fișa nu poate fi întocmită încă: lipsesc ${items}; spune-i specialistului.`,
        other: `Fișa nu poate fi întocmită încă: lipsesc ${items}; spune-i specialistului.`,
      }),
    });
  };
}
