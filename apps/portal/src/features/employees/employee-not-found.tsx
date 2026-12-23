import { useLingui } from '@lingui/react/macro';

import { BackHeader } from '@/components/page';

export function EmployeeNotFound() {
  const { t } = useLingui();
  return (
    <BackHeader
      to="/angajati"
      backLabel={t`Înapoi la Lucrători`}
      replayCopy
      title={t`Lucrătorul nu a fost găsit`}
      description={t`Poate a fost scos din evidența firmei.`}
    />
  );
}
