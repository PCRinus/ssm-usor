import { countOf, organizationExportErrorReasons, romanianCalendarDay } from '@ssm-usor/contracts';

import { apiErrorReason, ApiHttpError } from '@/api/http';
import { formatFileSize } from '@/features/client-files/client-file-format';
import { commonFailure } from '@/lib/api-errors';

const timeZone = 'Europe/Bucharest';
const dayMs = 86_400_000;

const gigabytes = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });

const bucharestDayMonthFormat = new Intl.DateTimeFormat('ro-RO', {
  day: 'numeric',
  month: 'long',
  timeZone,
});

const bucharestTimeFormat = new Intl.DateTimeFormat('ro-RO', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone,
});

function romanianDaysUntil(timestamp: string, now: Date) {
  const start = new Date(`${romanianCalendarDay(now)}T00:00:00Z`).getTime();
  const end = new Date(`${romanianCalendarDay(timestamp)}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((end - start) / dayMs));
}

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
  const when = `pe ${bucharestDayMonthFormat.format(requested)}, la ${bucharestTimeFormat.format(requested)}`;
  const who = requestedByName ? `Cerută de ${requestedByName}` : 'Cerută';
  return `${who} ${when} · ${formatArchiveSize(sizeBytes)}`;
}

export function formatExpiryLine(expiresAt: string, now = new Date()) {
  const expires = new Date(expiresAt);
  const days = romanianDaysUntil(expiresAt, now);
  if (days <= 0) return `Expiră azi, la ${bucharestTimeFormat.format(expires)}.`;
  if (days === 1) return `Expiră mâine, pe ${bucharestDayMonthFormat.format(expires)}.`;
  return `Expiră peste ${countOf(days, 'zi', 'zile')}, pe ${bucharestDayMonthFormat.format(expires)}.`;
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
