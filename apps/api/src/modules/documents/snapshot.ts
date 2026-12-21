import type { BuiltInDocumentTypeKey, InstructionDomain } from '@ssm-usor/contracts';

import type { Json } from '../../database.types';

/**
 * Paths a set document's projected snapshot must keep beyond what its own `.docx` template
 * prints: unprinted ids and headers read later by SQL views (`documents_behind`,
 * `employee_duty_acknowledgement_states`), annex rendering, training proposals, worker copies
 * and event-register state.
 */
const retainedByType: Partial<Record<BuiltInDocumentTypeKey, readonly string[]>> = {
  own_instructions: [
    'branding',
    'issueDate',
    'client.legalName',
    'client.representativeName',
    'client.representativeRole',
    'provider.legalName',
    'provider.representativeName',
    'provider.representativeRole',
    'annexes[].number',
    'annexes[].title',
    'annexes[].versionId',
    'annexes[].versionDate',
  ],
  fire_own_instructions: [
    'branding',
    'issueDate',
    'client.legalName',
    'client.representativeName',
    'client.representativeRole',
    'provider.legalName',
    'fireSafetyTechnician.name',
    'annexes[].number',
    'annexes[].title',
    'annexes[].versionId',
    'annexes[].versionDate',
  ],
  training_themes: [
    'themes.ownInstructionsRevision',
    'themes.positions[].name',
    'themes.positions[].sessions[].month',
    'themes.positions[].sessions[].content',
    'themes.positions[].sessions[].duration',
    'themes.positions[].modules[].citation',
  ],
  fire_training_themes: [
    'fireThemes.ownInstructionsRevision',
    'fireThemes.categories[].staffCategory',
    'fireThemes.categories[].sessions[].month',
    'fireThemes.categories[].sessions[].content',
    'fireThemes.categories[].sessions[].duration',
    'fireThemes.categories[].modules[].citation',
    'fire.decisionNumbers.instructions',
  ],
  ssm_duties: [
    'issueDate',
    'client.legalName',
    'dutyAnnexes[].positionId',
    'dutyAnnexes[].number',
    'dutyAnnexes[].position',
    'dutyAnnexes[].instructions[].number',
    'dutyAnnexes[].instructions[].title',
    'dutyAnnexes[].hasInstructions',
    'dutyAnnexes[].equipment',
    'dutyAnnexes[].zones[].label',
    'dutyAnnexes[].hasZones',
    'dutyAnnexes[].trainingInterval',
    'dutyAnnexes[].workplaceManagerDuties',
    'dutyAnnexes[].firstAidDuties',
    'dutyAnnexes[].imminentDangerDuties',
    'dutyAnnexes[].workersRepresentativeDuties',
  ],
  risk_factor_sheets: [
    'issueDate',
    'provider.legalName',
    'specialist.name',
    'specialist.professionalTitle',
    'riskFactorSheets.sheets[]',
  ],
  event_registers: [
    'eventRegisters.annex15[].caseId',
    'eventRegisters.annex15[].cells',
    'eventRegisters.annex16[].caseId',
    'eventRegisters.annex16[].cells',
    'eventRegisters.annex17[].caseId',
    'eventRegisters.annex17[].cells',
    'eventRegisters.annex18[].caseId',
    'eventRegisters.annex18[].cells',
  ],
};

export const retainedSnapshotPaths = (typeKey: string): readonly string[] =>
  retainedByType[typeKey as BuiltInDocumentTypeKey] ?? [];

const annexDomains: Partial<Record<string, InstructionDomain>> = {
  own_instructions: 'ssm',
  fire_own_instructions: 'su',
};

/** Null for a document that annexes nothing, whatever its snapshot holds. */
export const annexDomainOf = (typeKey: string) => annexDomains[typeKey] ?? null;

const annexList = (snapshot: Json | null): unknown[] | null => {
  const annexes = (snapshot as { annexes?: unknown } | null)?.annexes;
  return Array.isArray(annexes) ? annexes : null;
};

/**
 * The version ids of the instruction modules a snapshot annexes (ADR 012), as either set's own
 * instructions list them under `annexes`. Any other document annexes nothing.
 */
export function annexedVersionIds(snapshot: Json | null): string[] {
  return annexedEntries(snapshot).map((annex) => annex.versionId);
}

const annexedEntries = (snapshot: Json | null) =>
  (annexList(snapshot) ?? []).filter(
    (annex): annex is Record<string, unknown> & { versionId: string } =>
      typeof (annex as { versionId?: unknown })?.versionId === 'string'
  );

/**
 * What each annex merges, in the order of `annexedVersionIds`: the own instructions' header and
 * the annex's number, title and version date. A value missing here is not checked: the engine
 * refuses to merge without it.
 */
export function annexesData(
  snapshot: Json | null
): { versionId: string; data: Record<string, unknown> }[] {
  const printed = (snapshot ?? {}) as Record<string, unknown>;
  return annexedEntries(snapshot).map((annex) => ({
    versionId: annex.versionId,
    data: {
      branding: printed.branding,
      issueDate: printed.issueDate,
      provider: printed.provider,
      client: printed.client,
      // Only the fire-safety annex prints it, where the other prints the provider.
      fireSafetyTechnician: printed.fireSafetyTechnician,
      number: annex.number,
      title: annex.title,
      versionDate: annex.versionDate,
    },
  }));
}

export type SnapshotAnnex = { number: number; title: string; versionId: string };

/** Null when the snapshot has no list of annexes: another document, or an uploaded file. */
export function snapshotAnnexes(snapshot: Json | null): SnapshotAnnex[] | null {
  return (
    annexList(snapshot)?.filter(
      (annex): annex is SnapshotAnnex =>
        typeof (annex as Partial<SnapshotAnnex> | null)?.versionId === 'string' &&
        typeof (annex as Partial<SnapshotAnnex>).number === 'number' &&
        typeof (annex as Partial<SnapshotAnnex>).title === 'string'
    ) ?? null
  );
}
