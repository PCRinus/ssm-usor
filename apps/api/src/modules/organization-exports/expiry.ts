import { type AccessLevel, organizationExportRetentionDays } from '@ssm-usor/contracts';

import { deletesAtOf } from '../billing/rules';

const dayMs = 86_400_000;

export function accessAt(accessUntil: string | null, now: Date): AccessLevel {
  if (!accessUntil || now.getTime() < Date.parse(accessUntil)) return 'full';
  return 'read_only';
}

export function deletionDateOf(accessUntil: string | null, access: AccessLevel) {
  return deletesAtOf(accessUntil, access);
}

export function retentionExpiresAt(readyAt: string) {
  return new Date(Date.parse(readyAt) + organizationExportRetentionDays * dayMs).toISOString();
}

export function effectiveExpiresAt(
  readyAt: string,
  storedExpiresAt: string | null,
  deletesAt: string | null
) {
  const retentionMs = Date.parse(storedExpiresAt ?? retentionExpiresAt(readyAt));
  if (!deletesAt) return new Date(retentionMs).toISOString();
  return new Date(Math.min(retentionMs, Date.parse(deletesAt))).toISOString();
}

export function isExpiredAt(expiresAt: string, now: Date) {
  return Date.parse(expiresAt) <= now.getTime();
}
