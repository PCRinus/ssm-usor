import { useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Folder } from 'lucide-react';

import { rowClass, RowContent, Rows } from '@/components/rows';

export function DocumentsRow() {
  const { t } = useLingui();
  return (
    <Rows>
      <li>
        <Link to="/documente" data-testid="home-documents" className={rowClass}>
          <RowContent
            replayCopy
            icon={Folder}
            title={t`Documentele tale`}
            description={t`Fișe, teste și acorduri`}
          />
        </Link>
      </li>
    </Rows>
  );
}
