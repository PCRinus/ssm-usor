import type {
  ItmReport,
  ItmReportSignerSlot,
  ItmReportSigning,
  ItmReportSigningSlot,
  ItmReportVoidedSigning,
} from '@ssm-usor/contracts';

import { longDateFormat, timeFormat } from '@/lib/dates';

// Not the API's `complete`: it is true as soon as nothing waits, so it cannot tell a report
// signed by both from one still to be signed by hand on the printout (`paperDue`).
export type SigningStage = 'waiting' | 'signed' | 'paperDue' | 'stopped';

export function signingStage(signing: ItmReportSigning): SigningStage {
  const states = signing.slots.map((slot) => slot.state);
  if (states.includes('pending')) return 'waiting';
  if (states.every((state) => state === 'signed')) return 'signed';
  return states.includes('signed') ? 'paperDue' : 'stopped';
}

export const canStartOver = (signing: ItmReportSigning) => signingStage(signing) !== 'waiting';

const ofSlot: Record<ItmReportSignerSlot, string> = {
  legal_representative: 'titularului certificatului',
  head_of_service: 'conducătorului serviciului extern',
};

export function printedSignerName(report: ItmReport, slot: ItmReportSignerSlot) {
  const name =
    slot === 'legal_representative'
      ? report.header.legalRepresentativeName
      : report.header.headOfServiceName;
  return name?.trim() || null;
}

export const signerName = (report: ItmReport, slot: ItmReportSigningSlot) =>
  slot.signer?.name || printedSignerName(report, slot.slot);

export function dayAndTime(timestamp: string) {
  const moment = new Date(timestamp);
  return `${longDateFormat.format(moment)}, la ${timeFormat.format(moment)}`;
}

export const joined = (parts: readonly string[]) =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')} și ${parts.at(-1)}` : (parts[0] ?? '');

export function voidedSummary(voided: ItmReportVoidedSigning) {
  const parts = voided.slots.flatMap((slot) => {
    const name = slot.signer?.name;
    if (slot.state === 'signed') return [name ? `semnătura dată de ${name}` : 'o semnătură dată'];
    if (slot.state === 'pending') {
      return [name ? `cererea trimisă către ${name}` : 'o cerere de semnare'];
    }
    return [];
  });
  if (parts.length === 0) return null;
  return `${joined(parts)} nu mai ${parts.length === 1 ? 'este valabilă' : 'sunt valabile'}`;
}

export function paperSigners(report: ItmReport, signing: ItmReportSigning) {
  return signing.slots
    .filter((slot) => slot.state === 'paper')
    .map((slot) => {
      const name = printedSignerName(report, slot.slot);
      return `${ofSlot[slot.slot]}${name ? `, ${name}` : ''}`;
    });
}
