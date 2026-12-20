import { countOf, organizationExportErrorReasons } from '@ssm-usor/contracts';

import { apiErrorReason, ApiHttpError } from '@/api/http';
import { formatFileSize } from '@/features/client-files/client-file-format';
import { daysUntil } from '@/features/subscription/subscription-copy';
import { commonFailure } from '@/lib/api-errors';
import { dayMonthFormat, timeFormat } from '@/lib/dates';

const gigabytes = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });

export function formatArchiveSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${gigabytes.format(bytes / 1024 ** 3)} GB`;
  return formatFileSize(bytes);
}

export function formatRequestedLine(
  requestedByName: string | null,
  requestedAt: string,
  sizeBytes: number
) {
  const requested = new Date(requestedAt);
  const when = `pe ${dayMonthFormat.format(requested)}, la ${timeFormat.format(requested)}`;
  const who = requestedByName ? `Cerută de ${requestedByName}` : 'Cerută';
  return `${who} ${when} · ${formatArchiveSize(sizeBytes)}`;
}

export function formatExpiryLine(expiresAt: string, now = new Date()) {
  const expires = new Date(expiresAt);
  const days = daysUntil(expiresAt, now);
  if (days <= 0) return `Expiră azi, la ${timeFormat.format(expires)}.`;
  if (days === 1) return `Expiră mâine, pe ${dayMonthFormat.format(expires)}.`;
  return `Expiră peste ${countOf(days, 'zi', 'zile')}, pe ${dayMonthFormat.format(expires)}.`;
}

export function exportErrorMessage(cause: unknown, action: 'request' | 'download') {
  const common = commonFailure(cause);
  if (common) return common;
  const reason = apiErrorReason(cause);
  if (reason === organizationExportErrorReasons.inProgress) {
    return 'O arhivă se pregătește deja.';
  }
  if (reason === organizationExportErrorReasons.expired) {
    return 'Arhiva a expirat. Poți pregăti una nouă.';
  }
  if (reason === organizationExportErrorReasons.notReady) {
    return 'Arhiva nu este încă gata.';
  }
  if (cause instanceof ApiHttpError && cause.status === 403) {
    return 'Doar adminii organizației pot descărca datele organizației.';
  }
  if (!(cause instanceof ApiHttpError)) {
    return action === 'request'
      ? 'Nu am putut porni pregătirea arhivei. Verifică conexiunea și încearcă din nou.'
      : 'Nu am putut descărca arhiva. Verifică conexiunea și încearcă din nou.';
  }
  return action === 'request'
    ? 'Nu am putut porni pregătirea arhivei. Încearcă din nou.'
    : 'Nu am putut descărca arhiva. Încearcă din nou.';
}
