import { importStatuses } from './import-constants';

export const maxAdminImportPage = 100_000;

export const adminImportStatusFilters = [...importStatuses, 'row_deleted'] as const;

export const adminImportFileLinkSeconds = 60;
