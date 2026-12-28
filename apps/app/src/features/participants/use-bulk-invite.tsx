import { useState } from 'react';

import { BulkInviteDialog } from './bulk-invite-dialog';

export function useBulkInvite(clientId: string) {
  const [importId, setImportId] = useState<string | null>(null);
  return {
    openBulkInvite: (id: string) => setImportId(id),
    bulkInviteDialog: (
      <BulkInviteDialog
        clientId={clientId}
        source={importId ? { importId } : null}
        open={importId !== null}
        onClose={() => setImportId(null)}
      />
    ),
  };
}
