import { readFileSync } from 'node:fs';

import {
  documentSetGroups,
  fireDecisionNumber,
  fireSafetyMissingDocumentData,
  isDatedDocumentType,
  type MissingDocumentData,
} from '@ssm-usor/contracts';
import {
  renderAnnex,
  renderDocument,
  renderTemplate,
  type TemplateSet,
} from '@ssm-usor/document-engine';
import {
  buildDutiesAcknowledgementData,
  dutiesAcknowledgementTypeKey,
  type PrintedDutyAnnex,
} from '@ssm-usor/document-engine/ssm-duties';
import {
  belongsToSet,
  manifestEntries,
  templatesUrl,
} from '@ssm-usor/document-engine/template-store';
import {
  onCurrentForm,
  workerRiskFactorSheetTypeKey,
} from '@ssm-usor/document-engine/worker-risk-factor-sheets';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import type { Json } from '../../src/database';
import { printedDataChanged } from '../../src/lib/branding';
import { ApiError } from '../../src/lib/errors';
import { printedNames } from '../../src/lib/printed-names';
import { merge } from '../../src/lib/templates';
import {
  buildDocumentContext,
  buildPartialDocumentContext,
  decisionNumberOf,
  documentData,
  type DocumentFacts,
  documentGapConcerns,
  documentGapRefuses,
  missingDocumentData,
} from '../../src/modules/documents/context';
import { facts, workshopId } from '../../src/modules/documents/context.fixture';
import {
  buildFireSafetyContext,
  buildPartialFireSafetyContext,
  type FireSafetyContext,
  fireSafetyDocumentData,
  fireSafetyGapConcerns,
  fireSafetyGapRefuses,
  missingFireSafetyData,
} from '../../src/modules/documents/fire-safety';
import { snapshotPaths } from '../../src/modules/documents/gaps';
import { presentDocuments } from '../../src/modules/documents/present';
import type { DocumentRow } from '../../src/modules/documents/rows';
import { rulesOf } from '../../src/modules/documents/sets';
import {
  annexedVersionIds,
  annexesData,
  retainedSnapshotPaths,
  snapshotAnnexes,
} from '../../src/modules/documents/snapshot';
import { dutyFingerprintsOf } from '../../src/modules/documents/ssm-duties';
import {
  copiesData,
  type IssuedSheets,
  type WorkerRow,
} from '../../src/modules/risk-sheet-copies/copies';
import { trainingProposal } from '../../src/modules/trainings/proposal';
import { buildEventRegisters } from '../../src/modules/work-accidents/registers';
import { registerCaseFixture } from '../../src/modules/work-accidents/registers.fixture';

const fireData = (context: Partial<FireSafetyContext>, typeKey: string) =>
  fireSafetyDocumentData(context, typeKey, fireDecisionNumber(typeKey, facts.firstDecisionNumber));

const entries = manifestEntries();
const setEntries = (set: TemplateSet) =>
  entries.filter((entry) => entry.set === set && belongsToSet(entry));
const ssmEntries = setEntries('ssm');
const fireEntries = setEntries('fire');

const readTemplate = (path: string) => new Uint8Array(readFileSync(new URL(path, templatesUrl)));

const datedFor = (typeKey: string, source: DocumentFacts): DocumentFacts => ({
  ...source,
  period: isDatedDocumentType(typeKey) ? 20262 : null,
});

const baseFacts: DocumentFacts = {
  ...facts,
  eventRegisters: buildEventRegisters([registerCaseFixture()]),
  decisionsInRun: [],
  decisionDocuments: {
    decision_imminent_danger: {
      number: facts.firstDecisionNumber + 3,
      issueDate: facts.issueDate,
    },
    decision_workers_representative: {
      number: facts.firstDecisionNumber + 4,
      issueDate: facts.issueDate,
    },
  },
};

function mergeSetDocument(
  set: 'ssm' | 'fire',
  typeKey: string,
  path: string,
  source: DocumentFacts,
  project = true
) {
  const data =
    set === 'ssm'
      ? documentData(buildDocumentContext(source), typeKey)
      : fireData(buildFireSafetyContext(datedFor(typeKey, source)), typeKey);
  const template = readTemplate(path);
  const merged = merge(template, data, typeKey, {
    printing: printedNames,
    project,
    retain: retainedSnapshotPaths(typeKey),
  });
  return { ...merged, data };
}

function renderedXml(bytes: Uint8Array): string {
  const zip = new PizZip(bytes);
  return Object.keys(zip.files)
    .filter((name) => /^word\/(document|header\d+|footer\d+)\.xml$/.test(name))
    .sort()
    .map((name) => `${name}:${zip.file(name)!.asText()}`)
    .join('\n');
}

describe('projected snapshots across all 59 real SSM and SU templates', () => {
  const baseline = [
    ...ssmEntries.map((entry) => ({
      set: 'ssm' as const,
      entry,
      ...mergeSetDocument('ssm', entry.typeKey, entry.path, baseFacts, true),
    })),
    ...fireEntries.map((entry) => ({
      set: 'fire' as const,
      entry,
      ...mergeSetDocument('fire', entry.typeKey, entry.path, baseFacts, true),
    })),
  ];

  it('round-trips every projected snapshot through JSON with zero staleness and cuts snapshot size by >60%', () => {
    let projectedBytes = 0;
    let fullBytes = 0;

    for (const item of baseline) {
      const roundTripped = JSON.parse(JSON.stringify(item.snapshot)) as Record<string, unknown>;
      expect(printedDataChanged(roundTripped, item.data), item.entry.typeKey).toBe(false);
      projectedBytes += JSON.stringify(roundTripped).length;

      const full = mergeSetDocument(
        item.set,
        item.entry.typeKey,
        item.entry.path,
        baseFacts,
        false
      );
      fullBytes += JSON.stringify(full.snapshot).length;
    }

    expect(baseline).toHaveLength(59);
    expect(projectedBytes).toBeLessThan(fullBytes * 0.4);
  }, 30_000);

  it('produces zero staleness through rulesOf().printedData across fact variants (including substances: none and mobile_site)', () => {
    const variants: [string, DocumentFacts][] = [
      ['base fixture', baseFacts],
      [
        'substances none and smoking forbidden',
        {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            card: {
              ...baseFacts.fireSafety.card!,
              smokingPolicy: 'forbidden_everywhere',
              smokingPlace: null,
            },
            substances: { state: 'none', entries: [] },
          },
        },
      ],
      [
        'mobile site',
        {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId
              ? { ...workplace, kind: 'mobile_site', floorAreaM2: null, extinguisherNorm: null }
              : workplace
          ),
        },
      ],
      [
        '12 employees with workers representative',
        {
          ...baseFacts,
          currentEmployeeCount: 12,
          responsiblePersons: [
            ...baseFacts.responsiblePersons,
            {
              employeeId: null,
              fullName: 'Mihai POPESCU',
              jobTitle: 'Sudor',
              roles: ['workers_representative'],
              currentEmployee: true,
              workplaceId: null,
            },
          ],
        },
      ],
    ];

    for (const [label, variant] of variants) {
      const ssmContext = buildDocumentContext(variant);
      for (const entry of ssmEntries) {
        if (
          entry.typeKey === 'decision_workers_representative' &&
          variant.currentEmployeeCount < 10
        ) {
          continue;
        }
        const decisionNumber = decisionNumberOf(ssmContext, entry.typeKey);
        const merged = mergeSetDocument('ssm', entry.typeKey, entry.path, variant, true);
        const roundTripped = JSON.parse(JSON.stringify(merged.snapshot)) as Record<string, unknown>;
        const rebuilt = rulesOf(
          { ...variant, set: 'occupational_safety', clientArchived: false },
          { issueDate: variant.issueDate, firstDecisionNumber: 1, period: null }
        ).printedData(entry.typeKey, decisionNumber, snapshotPaths(roundTripped));
        expect(printedDataChanged(roundTripped, rebuilt), `${label} / ${entry.typeKey}`).toBe(
          false
        );
      }

      for (const entry of fireEntries) {
        const dated = datedFor(entry.typeKey, variant);
        const merged = mergeSetDocument('fire', entry.typeKey, entry.path, variant, true);
        const roundTripped = JSON.parse(JSON.stringify(merged.snapshot)) as Record<string, unknown>;
        const rebuilt = rulesOf(
          { ...dated, set: 'fire_safety', clientArchived: false },
          {
            issueDate: variant.issueDate,
            firstDecisionNumber: variant.firstDecisionNumber,
            period: dated.period,
          }
        ).printedData(
          entry.typeKey,
          fireDecisionNumber(entry.typeKey, facts.firstDecisionNumber),
          snapshotPaths(roundTripped)
        );
        expect(printedDataChanged(roundTripped, rebuilt), `${label} / ${entry.typeKey}`).toBe(
          false
        );
      }
    }
  }, 60_000);

  describe('targeted domain mutations mark only documents that print or retain the changed fact', () => {
    const mutations: {
      name: string;
      mutate: (source: DocumentFacts) => DocumentFacts;
      expectedNotMarked: string[];
      expectedMarkedSubset?: string[];
      exactMarked?: string[];
    }[] = [
      {
        name: 'adding a waste kind marks only fire_decision_waste',
        mutate: (source) => ({
          ...source,
          fireSafety: {
            ...source.fireSafety,
            card: {
              ...source.fireSafety.card!,
              wasteKinds: [...source.fireSafety.card!.wasteKinds, 'Resturi de cauciuc'],
            },
          },
        }),
        exactMarked: ['fire_decision_waste'],
        expectedNotMarked: [
          'fire_decision_smoking',
          'fire_decision_training',
          'fire_training_themes',
        ],
      },
      {
        name: 'changing workplace combustible materials marks only fire_decision_instructions and fire_workplace_organization',
        mutate: (source) => ({
          ...source,
          workplaces: source.workplaces.map((workplace) =>
            workplace.id === workshopId
              ? { ...workplace, combustibleMaterials: 'Hârtie, uleiuri hidraulice și solvenți' }
              : workplace
          ),
        }),
        exactMarked: ['fire_decision_instructions', 'fire_workplace_organization'],
        expectedNotMarked: [
          'fire_decision_training',
          'fire_decision_seasons',
          'fire_decision_smoking',
          'fire_decision_waste',
          'fire_training_themes',
        ],
      },
      {
        name: 'changing technician certificate marks only documents that print or derive from it',
        mutate: (source) => ({
          ...source,
          organization: {
            ...source.organization,
            fireSafetyTechnicianCertificate: 'CT 9999/2026',
          },
        }),
        exactMarked: ['fire_decision_technician', 'fire_site_sheet', 'fire_annual_report'],
        expectedNotMarked: [
          'fire_cover_decisions',
          'fire_own_instructions',
          'fire_training_themes',
          'fire_extinguisher_register',
        ],
      },
      {
        name: 'changing client representative name skips registers and forms that print only client.legalName',
        mutate: (source) => ({
          ...source,
          client: { ...source.client, representativeName: 'Mihai GEORGESCU' },
        }),
        expectedNotMarked: [
          'event_registers',
          'fire_extinguisher_register',
          'fire_installation_register',
          'fire_outside_staff_training',
        ],
      },
      {
        name: 'changing provider representative role skips documents that print only provider.legalName',
        mutate: (source) => ({
          ...source,
          organization: { ...source.organization, representativeRole: 'Director general' },
        }),
        expectedNotMarked: [
          'decision_training',
          'decision_evaluation_team',
          'risk_assessment',
          'signing_regulation_annex',
        ],
      },
      {
        name: 'changing periodic training duration does not mark protective_equipment_list',
        mutate: (source) => ({
          ...source,
          client: { ...source.client, periodicTrainingMinutes: 180 },
        }),
        expectedMarkedSubset: ['decision_training', 'employer_briefing', 'own_instructions'],
        expectedNotMarked: ['protective_equipment_list'],
      },
      {
        name: 'changing specialist professional title does not mark training_themes',
        mutate: (source) => ({
          ...source,
          specialist: { ...source.specialist!, professionalTitle: 'Inginer SSM' },
        }),
        expectedNotMarked: ['training_themes'],
      },
      {
        name: 'changing job position activities marks only protective_equipment_list and risk_assessment',
        mutate: (source) => ({
          ...source,
          jobPositions: source.jobPositions.map((position, index) =>
            index === 0
              ? { ...position, activities: 'Sudură MIG/MAG și tăiere cu plasmă' }
              : position
          ),
        }),
        exactMarked: ['protective_equipment_list', 'risk_assessment'],
        expectedNotMarked: ['own_instructions', 'training_themes', 'ssm_duties'],
      },
      {
        name: 'changing risk evaluation work-system text marks risk_assessment but not prevention_plan',
        mutate: (source) => ({
          ...source,
          riskEvaluations: source.riskEvaluations.map((evaluation, index) =>
            index === 0
              ? { ...evaluation, workTask: 'Operațiuni modificate de sudură în atelier' }
              : evaluation
          ),
        }),
        expectedMarkedSubset: ['risk_assessment'],
        expectedNotMarked: ['prevention_plan'],
      },
    ];

    it.each(mutations)(
      '$name — and misses zero rendered XML changes',
      ({ mutate, exactMarked, expectedMarkedSubset, expectedNotMarked }) => {
        const mutatedFacts = mutate(baseFacts);
        const marked: string[] = [];
        const xmlChanged: string[] = [];

        for (const item of baseline) {
          const updated = mergeSetDocument(
            item.set,
            item.entry.typeKey,
            item.entry.path,
            mutatedFacts,
            true
          );
          const isStale = printedDataChanged(item.snapshot, updated.data);
          if (isStale) marked.push(item.entry.typeKey);
          if (renderedXml(item.bytes) !== renderedXml(updated.bytes)) {
            xmlChanged.push(item.entry.typeKey);
            expect(isStale, `missed XML change on ${item.entry.typeKey}`).toBe(true);
          }
        }

        if (exactMarked) {
          expect(marked.sort()).toEqual([...exactMarked].sort());
        }
        for (const typeKey of expectedMarkedSubset ?? []) {
          expect(marked).toContain(typeKey);
        }
        for (const typeKey of expectedNotMarked) {
          expect(marked).not.toContain(typeKey);
        }
        expect(xmlChanged.length).toBeGreaterThan(0);
      },
      30_000
    );
  });

  it('is exhaustively sound across all 59 templates without retention: mutating every unrecorded leaf (including nulls) changes zero XML', () => {
    const mutatedScalar = (value: unknown): unknown => {
      if (value === null) return 'MUTATED_NULL';
      if (typeof value === 'string') return value ? `${value} [X]` : 'MUTATED';
      if (typeof value === 'number') return value + 7;
      if (typeof value === 'boolean') return !value;
      return value;
    };

    const mutateUnrecorded = (
      current: unknown,
      recorded: unknown,
      topKey?: string
    ): { value: unknown; count: number } => {
      if (topKey === 'branding') return { value: current, count: 0 };
      if (Array.isArray(current)) {
        const recordedArray = Array.isArray(recorded) ? recorded : undefined;
        let count = 0;
        const next = current.map((item, index) => {
          const result = mutateUnrecorded(item, recordedArray?.[index]);
          count += result.count;
          return result.value;
        });
        return { value: next, count };
      }
      if (current !== null && typeof current === 'object') {
        const recordedObj =
          recorded !== null && typeof recorded === 'object' && !Array.isArray(recorded)
            ? (recorded as Record<string, unknown>)
            : undefined;
        let count = 0;
        const next: Record<string, unknown> = {};
        for (const [key, child] of Object.entries(current as Record<string, unknown>)) {
          const hasRecorded = recordedObj !== undefined && key in recordedObj;
          const result = mutateUnrecorded(
            child,
            hasRecorded ? recordedObj[key] : undefined,
            topKey === undefined ? key : topKey
          );
          count += result.count;
          next[key] = result.value;
        }
        return { value: next, count };
      }
      if (recorded === undefined) {
        return { value: mutatedScalar(current), count: 1 };
      }
      return { value: current, count: 0 };
    };

    let totalUnrecordedMutated = 0;
    for (const item of baseline) {
      const baseXml = renderedXml(item.bytes);
      const template = readTemplate(item.entry.path);
      const unretained = merge(template, item.data, item.entry.typeKey, {
        printing: printedNames,
        project: true,
        retain: [],
      }).snapshot;
      const { value: mutatedData, count } = mutateUnrecorded(item.data, unretained);
      totalUnrecordedMutated += count;
      const mutated = mutatedData as Record<string, unknown>;
      expect(printedDataChanged(unretained, mutated), item.entry.typeKey).toBe(false);
      const mutatedBytes = renderTemplate(template, printedNames(mutated)).document;
      expect(renderedXml(mutatedBytes), `missed read on ${item.entry.typeKey}`).toBe(baseXml);
    }
    expect(totalUnrecordedMutated).toBeGreaterThan(1000);
  }, 30_000);

  it('drives presentDocuments dataChanged accurately from real projected snapshots', async () => {
    const smokingItem = baseline.find((each) => each.entry.typeKey === 'fire_decision_smoking')!;
    const wasteItem = baseline.find((each) => each.entry.typeKey === 'fire_decision_waste')!;
    const asRow = (
      id: string,
      typeKey: string,
      snapshot: Record<string, unknown>
    ): DocumentRow => ({
      id,
      client_id: 'client-1',
      type_key: typeKey,
      title: typeKey,
      decision_number: fireDecisionNumber(typeKey, baseFacts.firstDecisionNumber),
      period: null,
      document_group: 'fire_safety_set',
      document_revisions: [
        {
          id: `${id}-rev-1`,
          revision: 1,
          status: 'draft',
          docx_path: `${id}.docx`,
          pdf_path: null,
          generation_id: 'gen-1',
          data_snapshot: JSON.parse(JSON.stringify(snapshot)) as Json,
          edited_at: null,
          issued_at: null,
          created_at: '2026-01-19T00:00:00Z',
          document_generations: {
            issue_date: baseFacts.issueDate,
          },
          document_template_versions: null,
          document_signed_copies: null,
        },
      ],
    });
    const rows = [
      asRow('doc-smoking', 'fire_decision_smoking', smokingItem.snapshot),
      asRow('doc-waste', 'fire_decision_waste', wasteItem.snapshot),
    ];
    const unchanged = await presentDocuments(null as never, rows, {
      ...baseFacts,
      set: 'fire_safety',
      clientArchived: false,
    });
    expect(unchanged.map((doc) => [doc.typeKey, doc.draft?.dataChanged])).toEqual([
      ['fire_decision_smoking', false],
      ['fire_decision_waste', false],
    ]);

    const wasteEdited = await presentDocuments(null as never, rows, {
      ...baseFacts,
      fireSafety: {
        ...baseFacts.fireSafety,
        card: {
          ...baseFacts.fireSafety.card!,
          wasteKinds: [...baseFacts.fireSafety.card!.wasteKinds, 'Resturi de sticlă'],
        },
      },
      set: 'fire_safety',
      clientArchived: false,
    });
    expect(wasteEdited.map((doc) => [doc.typeKey, doc.draft?.dataChanged])).toEqual([
      ['fire_decision_smoking', false],
      ['fire_decision_waste', true],
    ]);
  });

  describe('downstream snapshot consumers work from real projected merge() snapshots', () => {
    const roundTrip = (snapshot: Record<string, unknown>) =>
      JSON.parse(JSON.stringify(snapshot)) as Json;

    it('own_instructions and fire_own_instructions snapshots render annexes and expose versionIds', () => {
      const body = { blocks: [{ kind: 'article' as const, paragraphs: ['Regulă de probă.'] }] };
      for (const [set, typeKey, domain] of [
        ['ssm', 'own_instructions', 'ssm'],
        ['fire', 'fire_own_instructions', 'su'],
      ] as const) {
        const item = baseline.find((each) => each.entry.typeKey === typeKey)!;
        const snapshot = roundTrip(item.snapshot);
        expect(annexedVersionIds(snapshot).length).toBeGreaterThan(0);
        expect(snapshotAnnexes(snapshot)?.length).toBeGreaterThan(0);
        const annexes = annexesData(snapshot);
        expect(annexes.length).toBeGreaterThan(0);
        for (const annex of annexes) {
          const bytes = renderAnnex(domain, body, printedNames(annex.data));
          expect(bytes.byteLength).toBeGreaterThan(0);
        }

        const withoutModules: DocumentFacts = {
          ...baseFacts,
          jobPositions: baseFacts.jobPositions.map((position) => ({
            ...position,
            instructions: [],
          })),
        };
        const emptySnapshot = roundTrip(
          mergeSetDocument(set, typeKey, item.entry.path, withoutModules, true).snapshot
        );
        expect(annexedVersionIds(emptySnapshot)).toEqual([]);
        expect(snapshotAnnexes(emptySnapshot)).toEqual([]);
      }
    });

    it('training_themes and fire_training_themes snapshots feed documents_behind and trainingProposal', () => {
      const ssmThemes = roundTrip(
        baseline.find((each) => each.entry.typeKey === 'training_themes')!.snapshot
      ) as Record<string, unknown>;
      expect(
        (ssmThemes.themes as { ownInstructionsRevision?: { versionIds?: string[] } })
          .ownInstructionsRevision?.versionIds?.length
      ).toBeGreaterThan(0);

      const ssmProposal = trainingProposal({
        domain: 'ssm',
        phase: 'periodic',
        heldOn: '2026-03-10',
        position: {
          name: baseFacts.jobPositions[0]!.name,
          staffCategory: baseFacts.jobPositions[0]!.staffCategory,
        },
        themes: { id: 'rev-ssm', snapshot: ssmThemes },
        people: {
          specialist: { name: 'Dan MARIN', jobTitle: 'Evaluator' },
          workplaceManager: { name: 'Ion POP', jobTitle: 'Manager' },
          legalRepresentative: { name: 'Florin TALOȘ', jobTitle: 'Administrator' },
          fireSafetyTechnician: null,
        },
        periodicMinutes: 120,
      });
      expect(ssmProposal.themesRevisionId).toBe('rev-ssm');
      expect(ssmProposal.material).toBeTruthy();

      const fireThemes = roundTrip(
        baseline.find((each) => each.entry.typeKey === 'fire_training_themes')!.snapshot
      ) as Record<string, unknown>;
      expect(
        (fireThemes.fireThemes as { ownInstructionsRevision?: { versionIds?: string[] } })
          .ownInstructionsRevision?.versionIds?.length
      ).toBeGreaterThan(0);

      for (const phase of ['workplace', 'periodic'] as const) {
        const suProposal = trainingProposal({
          domain: 'su',
          phase,
          heldOn: '2026-03-10',
          position: {
            name: baseFacts.jobPositions[0]!.name,
            staffCategory: baseFacts.jobPositions[0]!.staffCategory,
          },
          themes: { id: 'rev-su', snapshot: fireThemes },
          people: {
            specialist: null,
            workplaceManager: { name: 'Ion POP', jobTitle: 'Manager' },
            legalRepresentative: { name: 'Florin TALOȘ', jobTitle: 'Administrator' },
            fireSafetyTechnician: { name: 'Radu STAN', jobTitle: 'Cadru tehnic PSI' },
          },
          periodicMinutes: 120,
        });
        expect(suProposal.themesRevisionId).toBe('rev-su');
        expect(suProposal.material).toBeTruthy();
      }
    });

    it('ssm_duties snapshot produces identical fingerprints, keeps employeeIds, and renders worker sheets', async () => {
      const item = baseline.find((each) => each.entry.typeKey === 'ssm_duties')!;
      const full = mergeSetDocument('ssm', 'ssm_duties', item.entry.path, baseFacts, false);
      const snapshot = roundTrip(item.snapshot) as Record<string, unknown>;

      expect(await dutyFingerprintsOf('ssm_duties', snapshot)).toEqual(
        await dutyFingerprintsOf('ssm_duties', full.snapshot)
      );

      const annexes = snapshot.dutyAnnexes as (PrintedDutyAnnex & {
        workplaceManagerDuties: { employeeIds: string[] } | null;
      })[];
      expect(annexes.length).toBeGreaterThanOrEqual(2);
      expect(annexes[0]!.positionId).toBe(baseFacts.jobPositions[0]!.id);
      expect(annexes[0]!.workplaceManagerDuties).toBeNull();
      expect(annexes[1]!.positionId).toBe(baseFacts.jobPositions[1]!.id);
      expect(annexes[1]!.workplaceManagerDuties?.employeeIds).toEqual([
        'e1e1e1e1-0000-4000-8000-000000000002',
      ]);

      const sheetEntry = entries.find((each) => each.typeKey === dutiesAcknowledgementTypeKey)!;
      const sheetData = buildDutiesAcknowledgementData({
        branding: true,
        issueDate: snapshot.issueDate as string,
        client: { legalName: (snapshot.client as { legalName: string }).legalName },
        employee: { name: 'Ioana PETRE' },
        annex: annexes[1]!,
        roles: ['workplace_manager'],
      });
      expect(
        renderDocument(readTemplate(sheetEntry.path), printedNames(sheetData)).byteLength
      ).toBeGreaterThan(0);
    });

    it('risk_factor_sheets snapshot satisfies onCurrentForm and renders worker copies', () => {
      const item = baseline.find((each) => each.entry.typeKey === 'risk_factor_sheets')!;
      const snapshot = roundTrip(item.snapshot) as NonNullable<IssuedSheets['issued']>['snapshot'];

      expect(snapshot.riskFactorSheets.sheets.length).toBeGreaterThan(0);
      for (const sheet of snapshot.riskFactorSheets.sheets) {
        expect(onCurrentForm(sheet)).toBe(true);
        expect(sheet.positionId).toBeTruthy();
        expect(Array.isArray(sheet.workplaceIds)).toBe(true);
      }

      const issuedSheets: IssuedSheets = {
        branding: true,
        archived: false,
        client: {
          legal_name: baseFacts.client.legalName.trim(),
          legal_representative_name: baseFacts.client.representativeName,
          legal_representative_role: baseFacts.client.representativeRole,
          county_code: baseFacts.client.countyCode,
          locality: baseFacts.client.locality,
          address_line: baseFacts.client.addressLine,
          contact_phone: baseFacts.client.contactPhone,
          caen_code: baseFacts.client.caenCode,
        },
        workplaces: baseFacts.workplaces.map((workplace) => ({
          id: workplace.id,
          name: workplace.name,
          registeredOffice: workplace.registeredOffice,
          officeHasActivity: workplace.officeHasActivity,
        })),
        issued: { issueDate: baseFacts.issueDate, snapshot },
      };
      const worker: WorkerRow = {
        id: 'emp-1',
        last_name: 'Popescu',
        first_name: 'Ion',
        cnp: '1850512123456',
        birth_date: '1985-05-12',
        qualification: 'Sudor',
        job_title: baseFacts.jobPositions[0]!.name,
        commute_minutes: 20,
        status: 'active',
        job_positions: { id: baseFacts.jobPositions[0]!.id, name: baseFacts.jobPositions[0]!.name },
        client_workplaces: {
          id: workshopId,
          name: 'Atelier Ghiroda',
          is_registered_office: false,
          archived_at: null,
        },
      };

      const copyData = copiesData(issuedSheets, [worker], { exam: 'periodic', withRequest: true });
      const copyEntry = entries.find((each) => each.typeKey === workerRiskFactorSheetTypeKey)!;
      expect(
        renderDocument(readTemplate(copyEntry.path), printedNames(copyData)).byteLength
      ).toBeGreaterThan(0);
    });

    it('event_registers snapshot retains caseId on real rows and omits it on blank padding rows', () => {
      const item = baseline.find((each) => each.entry.typeKey === 'event_registers')!;
      const snapshot = roundTrip(item.snapshot) as {
        eventRegisters: Record<string, { caseId?: string; cells: string[] }[]>;
      };
      const allRows = Object.values(snapshot.eventRegisters).flat();
      const realRows = allRows.filter((row) => typeof row.caseId === 'string');
      const blankRows = allRows.filter((row) => !('caseId' in row));

      expect(realRows.length).toBeGreaterThan(0);
      expect(blankRows.length).toBeGreaterThan(0);
      expect(printedDataChanged(snapshot, item.data)).toBe(false);
    });
  });

  describe('clearing a field marks only the drafts that print or retain it via presentDocuments', () => {
    const ssmContext = buildDocumentContext(baseFacts);
    const rowsFor = (set: 'ssm' | 'fire'): DocumentRow[] =>
      baseline
        .filter(
          (item) =>
            item.set === set &&
            (set !== 'ssm' || item.entry.typeKey !== 'decision_workers_representative')
        )
        .map((item) => ({
          id: `doc-${item.entry.typeKey}`,
          client_id: 'client-1',
          type_key: item.entry.typeKey,
          title: item.entry.typeKey,
          decision_number:
            set === 'ssm'
              ? decisionNumberOf(ssmContext, item.entry.typeKey)
              : fireDecisionNumber(item.entry.typeKey, baseFacts.firstDecisionNumber),
          period: isDatedDocumentType(item.entry.typeKey) ? 20262 : null,
          document_group: documentSetGroups[set === 'ssm' ? 'occupational_safety' : 'fire_safety'],
          document_revisions: [
            {
              id: `rev-${item.entry.typeKey}`,
              revision: 1,
              status: 'draft',
              docx_path: `${item.entry.typeKey}.docx`,
              pdf_path: null,
              generation_id: 'gen-1',
              data_snapshot: JSON.parse(JSON.stringify(item.snapshot)) as Json,
              edited_at: null,
              issued_at: null,
              created_at: '2026-01-19T00:00:00Z',
              document_generations: {
                issue_date: baseFacts.issueDate,
              },
              document_template_versions: null,
              document_signed_copies: null,
            },
          ],
        }));

    const emptyAnnexDb = {
      from: () => ({
        select: () => ({
          in: () =>
            Object.assign(Promise.resolve({ data: [], error: null }), {
              order: async () => ({ data: [], error: null }),
            }),
        }),
      }),
    };

    const staleIn = async (set: 'ssm' | 'fire', cleared: DocumentFacts) => {
      const presented = await presentDocuments(emptyAnnexDb as never, rowsFor(set), {
        ...cleared,
        set: set === 'ssm' ? 'occupational_safety' : 'fire_safety',
        clientArchived: false,
      });
      return presented
        .filter((doc) => doc.draft?.dataChanged)
        .map((doc) => doc.typeKey)
        .sort();
    };

    it('clearing waste kinds marks only fire_decision_waste', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        fireSafety: {
          ...baseFacts.fireSafety,
          card: { ...baseFacts.fireSafety.card!, wasteKinds: [] },
        },
      };
      expect(await staleIn('fire', cleared)).toEqual(['fire_decision_waste']);
    });

    it('clearing technician certificate marks only fire_decision_technician, fire_site_sheet and fire_annual_report', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        organization: { ...baseFacts.organization, fireSafetyTechnicianCertificate: null },
      };
      expect(await staleIn('fire', cleared)).toEqual([
        'fire_annual_report',
        'fire_decision_technician',
        'fire_site_sheet',
      ]);
    });

    it('clearing combustible materials on one workplace marks only fire_decision_instructions and fire_workplace_organization', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        workplaces: baseFacts.workplaces.map((workplace) =>
          workplace.id === workshopId ? { ...workplace, combustibleMaterials: null } : workplace
        ),
      };
      expect(await staleIn('fire', cleared)).toEqual([
        'fire_decision_instructions',
        'fire_workplace_organization',
      ]);
    });

    it('clearing trainingDayTo in SSM marks only decision_training', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        client: { ...baseFacts.client, trainingDayTo: null },
      };
      expect(await staleIn('ssm', cleared)).toEqual(['decision_training']);
    });

    it('clearing workerTrainingIntervalMonths leaves own_instructions, training_themes and ssm_duties clean when every execution post has its own override', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        client: { ...baseFacts.client, workerTrainingIntervalMonths: null },
      };
      const stale = await staleIn('ssm', cleared);
      expect(stale).toEqual(['decision_training']);
    });

    it('unchanged substances state none leaves every SU draft clean via presentDocuments', async () => {
      const noneSubstances: DocumentFacts = {
        ...baseFacts,
        fireSafety: { ...baseFacts.fireSafety, substances: { state: 'none', entries: [] } },
      };
      const rows: DocumentRow[] = fireEntries.map((entry) => {
        const merged = mergeSetDocument('fire', entry.typeKey, entry.path, noneSubstances, true);
        return {
          id: `doc-none-${entry.typeKey}`,
          client_id: 'client-1',
          type_key: entry.typeKey,
          title: entry.typeKey,
          decision_number: fireDecisionNumber(entry.typeKey, baseFacts.firstDecisionNumber),
          period: isDatedDocumentType(entry.typeKey) ? 20262 : null,
          document_group: documentSetGroups.fire_safety,
          document_revisions: [
            {
              id: `rev-none-${entry.typeKey}`,
              revision: 1,
              status: 'draft',
              docx_path: `${entry.typeKey}.docx`,
              pdf_path: null,
              generation_id: 'gen-1',
              data_snapshot: JSON.parse(JSON.stringify(merged.snapshot)) as Json,
              edited_at: null,
              issued_at: null,
              created_at: '2026-01-19T00:00:00Z',
              document_generations: {
                issue_date: baseFacts.issueDate,
              },
              document_template_versions: null,
              document_signed_copies: null,
            },
          ],
        };
      });
      const presented = await presentDocuments(emptyAnnexDb as never, rows, {
        ...noneSubstances,
        set: 'fire_safety',
        clientArchived: false,
      });
      expect(presented.filter((doc) => doc.draft?.dataChanged).map((doc) => doc.typeKey)).toEqual(
        []
      );
    });

    it('removing workplace_manager on an administrative-only client leaves fire_site_sheet and fire_training_schedule clean', async () => {
      const adminOnly: DocumentFacts = {
        ...baseFacts,
        jobPositions: baseFacts.jobPositions.filter(
          (position) => position.staffCategory === 'technical_administrative'
        ),
      };
      const withoutManager: DocumentFacts = {
        ...adminOnly,
        responsiblePersons: adminOnly.responsiblePersons.map((person) => ({
          ...person,
          roles: person.roles.filter((role) => role !== 'workplace_manager'),
        })),
      };
      const rows: DocumentRow[] = (['fire_site_sheet', 'fire_training_schedule'] as const).map(
        (typeKey) => {
          const entry = fireEntries.find((each) => each.typeKey === typeKey)!;
          const merged = mergeSetDocument('fire', typeKey, entry.path, adminOnly, true);
          return {
            id: `doc-admin-${typeKey}`,
            client_id: 'client-1',
            type_key: typeKey,
            title: typeKey,
            decision_number: null,
            period: null,
            document_group: documentSetGroups.fire_safety,
            document_revisions: [
              {
                id: `rev-admin-${typeKey}`,
                revision: 1,
                status: 'draft',
                docx_path: `${typeKey}.docx`,
                pdf_path: null,
                generation_id: 'gen-1',
                data_snapshot: JSON.parse(JSON.stringify(merged.snapshot)) as Json,
                edited_at: null,
                issued_at: null,
                created_at: '2026-01-19T00:00:00Z',
                document_generations: {
                  issue_date: baseFacts.issueDate,
                },
                document_template_versions: null,
                document_signed_copies: null,
              },
            ],
          };
        }
      );
      const presented = await presentDocuments(emptyAnnexDb as never, rows, {
        ...withoutManager,
        set: 'fire_safety',
        clientArchived: false,
      });
      expect(presented.filter((doc) => doc.draft?.dataChanged).map((doc) => doc.typeKey)).toEqual(
        []
      );
    });

    it('clearing trainingDayTo in SU marks only fire_decision_training and fire_training_schedule', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        fireSafety: {
          ...baseFacts.fireSafety,
          card: { ...baseFacts.fireSafety.card!, trainingDayTo: null },
        },
      };
      expect(await staleIn('fire', cleared)).toEqual([
        'fire_decision_training',
        'fire_training_schedule',
      ]);
    });

    it('clearing a listed substance quantity leaves fire_workplace_organization clean and marks only fire_substances_list and fire_site_sheet', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        fireSafety: {
          ...baseFacts.fireSafety,
          substances: {
            state: 'listed',
            entries: baseFacts.fireSafety.substances.entries.map((entry, index) =>
              index === 0 ? { ...entry, quantity: null } : entry
            ),
          },
        },
      };
      expect(await staleIn('fire', cleared)).toEqual(['fire_site_sheet', 'fire_substances_list']);
    });

    it('clearing fireRiskEquipment on a mobile site leaves fire_site_sheet clean', async () => {
      const withMobileSite: DocumentFacts = {
        ...baseFacts,
        workplaces: baseFacts.workplaces.map((workplace) =>
          workplace.id === workshopId
            ? { ...workplace, kind: 'mobile_site', floorAreaM2: null, extinguisherNorm: null }
            : workplace
        ),
      };
      const mobileCleared: DocumentFacts = {
        ...withMobileSite,
        workplaces: withMobileSite.workplaces.map((workplace) =>
          workplace.id === workshopId ? { ...workplace, fireRiskEquipment: null } : workplace
        ),
      };
      const sheetItem = baseline.find((each) => each.entry.typeKey === 'fire_site_sheet')!;
      const sheetBefore = mergeSetDocument(
        'fire',
        'fire_site_sheet',
        sheetItem.entry.path,
        withMobileSite,
        true
      );
      const presented = await presentDocuments(
        emptyAnnexDb as never,
        [
          {
            id: 'doc-site-sheet',
            client_id: 'client-1',
            type_key: 'fire_site_sheet',
            title: 'fire_site_sheet',
            decision_number: null,
            period: null,
            document_group: documentSetGroups.fire_safety,
            document_revisions: [
              {
                id: 'rev-site-sheet',
                revision: 1,
                status: 'draft',
                docx_path: 'fire_site_sheet.docx',
                pdf_path: null,
                generation_id: 'gen-1',
                data_snapshot: JSON.parse(JSON.stringify(sheetBefore.snapshot)) as Json,
                edited_at: null,
                issued_at: null,
                created_at: '2026-01-19T00:00:00Z',
                document_generations: {
                  issue_date: baseFacts.issueDate,
                },
                document_template_versions: null,
                document_signed_copies: null,
              },
            ],
          },
        ],
        { ...mobileCleared, set: 'fire_safety', clientArchived: false }
      );
      expect(presented[0]?.draft?.dataChanged).toBe(false);
    });

    it('refuses fire_decision_organization when no workplace is listed and fire_decision_control when card is null', () => {
      const noListedWorkplaces: DocumentFacts = {
        ...baseFacts,
        workplaces: baseFacts.workplaces.map((workplace) => ({
          ...workplace,
          officeHasActivity: false,
        })),
      };
      const orgItem = baseline.find((each) => each.entry.typeKey === 'fire_decision_organization')!;
      const orgMissing = missingFireSafetyData(noListedWorkplaces, 'fire_decision_organization');
      expect(() =>
        merge(
          readTemplate(orgItem.entry.path),
          fireData(
            buildPartialFireSafetyContext(noListedWorkplaces, 'fire_decision_organization'),
            'fire_decision_organization'
          ),
          'fire_decision_organization',
          {
            printedGaps: (absentPaths) =>
              orgMissing.filter((gap) =>
                fireSafetyGapRefuses(gap, absentPaths, noListedWorkplaces)
              ),
          }
        )
      ).toThrowError(
        expect.objectContaining({ reason: 'missing_document_data', missing: ['fire.workplaces'] })
      );

      const withoutCard: DocumentFacts = {
        ...baseFacts,
        fireSafety: { ...baseFacts.fireSafety, card: null },
      };
      const controlItem = baseline.find((each) => each.entry.typeKey === 'fire_decision_control')!;
      const controlMissing = missingFireSafetyData(withoutCard, 'fire_decision_control');
      expect(() =>
        merge(
          readTemplate(controlItem.entry.path),
          fireData(
            buildPartialFireSafetyContext(withoutCard, 'fire_decision_control'),
            'fire_decision_control'
          ),
          'fire_decision_control',
          {
            printedGaps: (absentPaths) =>
              controlMissing.filter((gap) => fireSafetyGapRefuses(gap, absentPaths, withoutCard)),
          }
        )
      ).toThrowError(
        expect.objectContaining({
          reason: 'missing_document_data',
          missing: ['fire.trainingSchedule'],
        })
      );
    });

    it('does not attach unrelated fire.smokingPolicy when fire.workplaces is empty', () => {
      const bothMissing: DocumentFacts = {
        ...baseFacts,
        workplaces: [],
        fireSafety: {
          ...baseFacts.fireSafety,
          card: { ...baseFacts.fireSafety.card!, smokingPolicy: null },
        },
      };
      for (const typeKey of [
        'fire_decision_training',
        'fire_decision_seasons',
        'fire_means_list',
      ] as const) {
        const item = baseline.find((each) => each.entry.typeKey === typeKey)!;
        const missing = missingFireSafetyData(bothMissing, typeKey);
        expect(() =>
          merge(
            readTemplate(item.entry.path),
            fireData(buildPartialFireSafetyContext(bothMissing, typeKey), typeKey),
            typeKey,
            {
              printedGaps: (absentPaths) =>
                missing.filter((gap) => fireSafetyGapRefuses(gap, absentPaths, bothMissing)),
            }
          )
        ).toThrowError(
          expect.objectContaining({
            reason: 'missing_document_data',
            missing: ['fire.workplaces'],
          })
        );
      }
    });

    it('documentData handles narrow partial contexts without decisionNumbers', () => {
      const narrow = buildPartialDocumentContext(baseFacts, 'cover_decisions', [
        'client.legalName',
      ]);
      expect(() => documentData(narrow, 'cover_decisions')).not.toThrow();
    });

    it('clearing specialist professionalTitle leaves training_themes clean', async () => {
      const cleared: DocumentFacts = {
        ...baseFacts,
        specialist: { ...baseFacts.specialist!, professionalTitle: null },
      };
      const stale = await staleIn('ssm', cleared);
      expect(stale).not.toContain('training_themes');
      expect(stale).toContain('risk_assessment');
    });

    it('lazy printedData for fire_decision_waste builds only the fire paths its snapshot carries', () => {
      const wasteItem = baseline.find((each) => each.entry.typeKey === 'fire_decision_waste')!;
      const printed = snapshotPaths(wasteItem.snapshot);
      const rebuilt = rulesOf(
        { ...baseFacts, set: 'fire_safety', clientArchived: false },
        {
          issueDate: baseFacts.issueDate,
          firstDecisionNumber: baseFacts.firstDecisionNumber,
          period: null,
        }
      ).printedData('fire_decision_waste', 11, printed);
      const fire = rebuilt.fire as Record<string, unknown>;
      expect(fire).toHaveProperty('waste');
      expect(rebuilt).toHaveProperty('decisionNumber', 11);
      expect(fire).toHaveProperty('designated');
      expect(fire).toHaveProperty('representativeRoleRunOn');
      expect(fire).not.toHaveProperty('workplaces');
      expect(fire).not.toHaveProperty('siteSheet');
      expect(fire).not.toHaveProperty('schedules');
      expect(fire).not.toHaveProperty('substances');
      expect(fire).not.toHaveProperty('annualReport');
      expect(printedDataChanged(wasteItem.snapshot, rebuilt)).toBe(false);
    });
  });

  describe('single-gap regeneration matrix across all 59 real templates', () => {
    const withTenWorkers: DocumentFacts = {
      ...baseFacts,
      currentEmployeeCount: 12,
      responsiblePersons: [
        ...baseFacts.responsiblePersons,
        {
          employeeId: null,
          fullName: 'Mihai POPESCU',
          jobTitle: 'Sudor',
          roles: ['workers_representative'],
          currentEmployee: true,
          workplaceId: null,
        },
      ],
    };

    const ssmSingleGaps: { label: string; code: MissingDocumentData; facts: DocumentFacts }[] = [
      {
        label: 'provider.legalName',
        code: 'provider.legalName',
        facts: {
          ...withTenWorkers,
          organization: { ...withTenWorkers.organization, legalName: null },
        },
      },
      {
        label: 'provider.representativeName',
        code: 'provider.representativeName',
        facts: {
          ...withTenWorkers,
          organization: { ...withTenWorkers.organization, representativeName: null },
        },
      },
      {
        label: 'provider.representativeRole',
        code: 'provider.representativeRole',
        facts: {
          ...withTenWorkers,
          organization: { ...withTenWorkers.organization, representativeRole: null },
        },
      },
      {
        label: 'specialist.name (no separate risk evaluator)',
        code: 'specialist.name',
        facts: { ...withTenWorkers, specialist: { ...withTenWorkers.specialist!, fullName: null } },
      },
      {
        label: 'specialist.name (with separate risk evaluator)',
        code: 'specialist.name',
        facts: {
          ...withTenWorkers,
          organization: {
            ...withTenWorkers.organization,
            riskEvaluatorName: 'Mihai IONESCU',
            riskEvaluatorTitle: 'Evaluator riscuri',
          },
          specialist: { ...withTenWorkers.specialist!, fullName: null },
        },
      },
      {
        label: 'specialist.professionalTitle',
        code: 'specialist.professionalTitle',
        facts: {
          ...withTenWorkers,
          specialist: { ...withTenWorkers.specialist!, professionalTitle: null },
        },
      },
      {
        label: 'client.representativeName',
        code: 'client.representativeName',
        facts: {
          ...withTenWorkers,
          client: { ...withTenWorkers.client, representativeName: null },
        },
      },
      {
        label: 'client.representativeRole',
        code: 'client.representativeRole',
        facts: {
          ...withTenWorkers,
          client: { ...withTenWorkers.client, representativeRole: null },
        },
      },
      {
        label: 'client.trainingSchedule (only periodicTrainingMinutes)',
        code: 'client.trainingSchedule',
        facts: {
          ...withTenWorkers,
          client: { ...withTenWorkers.client, periodicTrainingMinutes: null },
        },
      },
      {
        label: 'client.trainingSchedule (only trainingDayTo)',
        code: 'client.trainingSchedule',
        facts: { ...withTenWorkers, client: { ...withTenWorkers.client, trainingDayTo: null } },
      },
      {
        label: 'responsible.workplace_manager',
        code: 'responsible.workplace_manager',
        facts: {
          ...withTenWorkers,
          responsiblePersons: withTenWorkers.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'workplace_manager'),
          })),
        },
      },
      {
        label: 'responsible.first_aid',
        code: 'responsible.first_aid',
        facts: {
          ...withTenWorkers,
          responsiblePersons: withTenWorkers.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'first_aid'),
          })),
        },
      },
      {
        label: 'responsible.risk_evaluation_team',
        code: 'responsible.risk_evaluation_team',
        facts: {
          ...withTenWorkers,
          responsiblePersons: withTenWorkers.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'risk_evaluation_team'),
          })),
        },
      },
      {
        label: 'responsible.imminent_danger',
        code: 'responsible.imminent_danger',
        facts: {
          ...withTenWorkers,
          responsiblePersons: withTenWorkers.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'imminent_danger'),
          })),
        },
      },
      {
        label: 'responsible.workers_representative',
        code: 'responsible.workers_representative',
        facts: { ...baseFacts, currentEmployeeCount: 12 },
      },
      {
        label: 'responsible.workers_representatives_count',
        code: 'responsible.workers_representatives_count',
        facts: { ...withTenWorkers, currentEmployeeCount: 55 },
      },
      {
        label: 'responsible.workers_representative_is_legal_representative',
        code: 'responsible.workers_representative_is_legal_representative',
        facts: {
          ...baseFacts,
          currentEmployeeCount: 12,
          responsiblePersons: [
            ...baseFacts.responsiblePersons,
            {
              employeeId: null,
              fullName: baseFacts.client.representativeName!,
              jobTitle: 'Administrator',
              roles: ['workers_representative'],
              currentEmployee: true,
              workplaceId: null,
            },
          ],
        },
      },
      {
        label: 'positions.any',
        code: 'positions.any',
        facts: {
          ...withTenWorkers,
          jobPositions: [],
          riskEvaluations: [],
          riskZones: { state: 'none', zones: [] },
          client: { ...withTenWorkers.client, sensitiveGroupsState: 'none' },
        },
      },
      {
        label: 'positions.equipment',
        code: 'positions.equipment',
        facts: {
          ...withTenWorkers,
          jobPositions: withTenWorkers.jobPositions.map((position, index) =>
            index === 0 ? { ...position, needsProtectiveEquipment: null, equipment: [] } : position
          ),
        },
      },
      {
        label: 'positions.instructions',
        code: 'positions.instructions',
        facts: {
          ...withTenWorkers,
          jobPositions: withTenWorkers.jobPositions.map((position, index) =>
            index === 0 ? { ...position, needsInstructions: null, instructions: [] } : position
          ),
        },
      },
      {
        label: 'positions.risk_evaluation',
        code: 'positions.risk_evaluation',
        facts: {
          ...withTenWorkers,
          riskEvaluations: [],
          riskZones: { state: 'none', zones: [] },
        },
      },
      {
        label: 'risk_evaluations.sensitive_groups',
        code: 'risk_evaluations.sensitive_groups',
        facts: {
          ...withTenWorkers,
          client: { ...withTenWorkers.client, sensitiveGroupsState: 'undecided' },
        },
      },
      {
        label: 'risk_evaluations.measures',
        code: 'risk_evaluations.measures',
        facts: {
          ...withTenWorkers,
          riskEvaluations: withTenWorkers.riskEvaluations.map((evaluation, index) =>
            index === 0
              ? {
                  ...evaluation,
                  factors: evaluation.factors.map((factor, fIndex) =>
                    fIndex === 0
                      ? { ...factor, gravityClass: 5, probabilityClass: 4, measures: [] }
                      : factor
                  ),
                }
              : evaluation
          ),
        },
      },
      {
        label: 'risk_evaluations.plan',
        code: 'risk_evaluations.plan',
        facts: {
          ...withTenWorkers,
          riskEvaluations: withTenWorkers.riskEvaluations.map((evaluation, index) =>
            index === 0
              ? {
                  ...evaluation,
                  factors: evaluation.factors.map((factor, fIndex) =>
                    fIndex === 0
                      ? {
                          ...factor,
                          measures: factor.measures.map((measure, mIndex) =>
                            mIndex === 0 ? { ...measure, deadline: null } : measure
                          ),
                        }
                      : factor
                  ),
                }
              : evaluation
          ),
        },
      },
      {
        label: 'documents.own_instructions',
        code: 'documents.own_instructions',
        facts: { ...withTenWorkers, ownInstructions: null },
      },
      {
        label: 'risk_zones.decided',
        code: 'risk_zones.decided',
        facts: { ...withTenWorkers, riskZones: { state: 'undecided', zones: [] } },
      },
      {
        label: 'risk_zones.measures',
        code: 'risk_zones.measures',
        facts: {
          ...withTenWorkers,
          riskZones: {
            state: 'listed',
            zones: [
              {
                name: 'Zonă fără măsuri',
                workplace: null,
                location: null,
                measures: null,
                factors: [],
              },
            ],
          },
        },
      },
      {
        label: 'risk_factor_sheets.positions',
        code: 'risk_factor_sheets.positions',
        facts: {
          ...withTenWorkers,
          riskSheets: {
            ...withTenWorkers.riskSheets,
            answers: {
              ...withTenWorkers.riskSheets.answers,
              [withTenWorkers.jobPositions[0]!.id]: {
                ...withTenWorkers.riskSheets.answers[withTenWorkers.jobPositions[0]!.id]!,
                physicalEffort: null,
              },
            },
          },
        },
      },
      {
        label: 'risk_factor_sheets.workplaces',
        code: 'risk_factor_sheets.workplaces',
        facts: {
          ...withTenWorkers,
          riskSheets: {
            ...withTenWorkers.riskSheets,
            workplaces: {
              ...withTenWorkers.riskSheets.workplaces,
              [workshopId]: {
                ...withTenWorkers.riskSheets.workplaces[workshopId]!,
                sufficientLighting: null,
              },
            },
          },
        },
      },
      {
        label: 'client.address',
        code: 'client.address',
        facts: { ...withTenWorkers, client: { ...withTenWorkers.client, addressLine: null } },
      },
      {
        label: 'client.phone',
        code: 'client.phone',
        facts: { ...withTenWorkers, client: { ...withTenWorkers.client, contactPhone: null } },
      },
    ];

    const fireSingleGaps: {
      label: string;
      code: (typeof fireSafetyMissingDocumentData)[number];
      facts: DocumentFacts;
    }[] = [
      {
        label: 'provider.legalName',
        code: 'provider.legalName',
        facts: { ...baseFacts, organization: { ...baseFacts.organization, legalName: null } },
      },
      {
        label: 'provider.fireSafetyTechnician',
        code: 'provider.fireSafetyTechnician',
        facts: {
          ...baseFacts,
          organization: { ...baseFacts.organization, fireSafetyTechnicianName: null },
        },
      },
      {
        label: 'provider.fireSafetyTechnicianCertificate',
        code: 'provider.fireSafetyTechnicianCertificate',
        facts: {
          ...baseFacts,
          organization: { ...baseFacts.organization, fireSafetyTechnicianCertificate: null },
        },
      },
      {
        label: 'client.representativeName',
        code: 'client.representativeName',
        facts: { ...baseFacts, client: { ...baseFacts.client, representativeName: null } },
      },
      {
        label: 'client.representativeRole',
        code: 'client.representativeRole',
        facts: { ...baseFacts, client: { ...baseFacts.client, representativeRole: null } },
      },
      {
        label: 'fire.trainingSchedule (only periodicTrainingHours)',
        code: 'fire.trainingSchedule',
        facts: {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            card: { ...baseFacts.fireSafety.card!, periodicTrainingHours: null },
          },
        },
      },
      {
        label: 'fire.trainingSchedule (only trainingDayTo)',
        code: 'fire.trainingSchedule',
        facts: {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            card: { ...baseFacts.fireSafety.card!, trainingDayTo: null },
          },
        },
      },
      {
        label: 'fire.smokingPolicy',
        code: 'fire.smokingPolicy',
        facts: {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            card: { ...baseFacts.fireSafety.card!, smokingPolicy: null },
          },
        },
      },
      {
        label: 'fire.waste',
        code: 'fire.waste',
        facts: {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            card: { ...baseFacts.fireSafety.card!, wasteKinds: [] },
          },
        },
      },
      {
        label: 'responsible.workplace_manager',
        code: 'responsible.workplace_manager',
        facts: {
          ...baseFacts,
          responsiblePersons: baseFacts.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'workplace_manager'),
          })),
        },
      },
      {
        label: 'responsible.fire_safety_coordinator',
        code: 'responsible.fire_safety_coordinator',
        facts: {
          ...baseFacts,
          responsiblePersons: baseFacts.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'fire_safety_coordinator'),
          })),
        },
      },
      {
        label: 'responsible.fire_intervention_leader',
        code: 'responsible.fire_intervention_leader',
        facts: {
          ...baseFacts,
          responsiblePersons: baseFacts.responsiblePersons.map((person) => ({
            ...person,
            roles: person.roles.filter((role) => role !== 'fire_intervention_leader'),
          })),
        },
      },
      {
        label: 'positions.any',
        code: 'positions.any',
        facts: { ...baseFacts, jobPositions: [] },
      },
      {
        label: 'fire.instructions',
        code: 'fire.instructions',
        facts: {
          ...baseFacts,
          jobPositions: baseFacts.jobPositions.map((position, index) =>
            index === 0 ? { ...position, needsFireInstructions: null } : position
          ),
        },
      },
      {
        label: 'fire.workplaces (none listed)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) => ({
            ...workplace,
            officeHasActivity: false,
          })),
        },
      },
      {
        label: 'fire.workplaces (missing activity)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId ? { ...workplace, activity: null } : workplace
          ),
        },
      },
      {
        label: 'fire.workplaces (missing assemblyPoint)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId ? { ...workplace, assemblyPoint: null } : workplace
          ),
        },
      },
      {
        label: 'fire.workplaces (missing combustibleMaterials)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId ? { ...workplace, combustibleMaterials: null } : workplace
          ),
        },
      },
      {
        label: 'fire.workplaces (missing ignitionSources)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId ? { ...workplace, ignitionSources: null } : workplace
          ),
        },
      },
      {
        label: 'fire.workplaces (missing fireRiskEquipment)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId ? { ...workplace, fireRiskEquipment: null } : workplace
          ),
        },
      },
      {
        label: 'fire.workplaces (missing floorAreaM2)',
        code: 'fire.workplaces',
        facts: {
          ...baseFacts,
          workplaces: baseFacts.workplaces.map((workplace) =>
            workplace.id === workshopId ? { ...workplace, floorAreaM2: null } : workplace
          ),
        },
      },
      {
        label: 'fire.equipment',
        code: 'fire.equipment',
        facts: {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            equipment: baseFacts.fireSafety.equipment.filter(
              (unit) => unit.workplaceId !== workshopId || unit.kind !== 'extinguisher'
            ),
          },
        },
      },
      {
        label: 'fire.substances',
        code: 'fire.substances',
        facts: {
          ...baseFacts,
          fireSafety: {
            ...baseFacts.fireSafety,
            substances: { state: 'undecided', entries: [] },
          },
        },
      },
      {
        label: 'documents.fire_own_instructions',
        code: 'documents.fire_own_instructions',
        facts: { ...baseFacts, fireOwnInstructions: null },
      },
    ];

    it.each(ssmSingleGaps)(
      'SSM single gap "$label": every template either renders cleanly or refuses with 409 for that gap',
      ({ code, facts: variant }) => {
        for (const item of baseline.filter((each) => each.set === 'ssm')) {
          const typeKey = item.entry.typeKey;
          const missing = missingDocumentData(variant, typeKey);
          const printed = snapshotPaths(item.snapshot);
          const expectedRefusal = missing.filter((gap) =>
            documentGapConcerns(gap, printed, variant)
          );
          const template = readTemplate(item.entry.path);
          try {
            const merged = merge(
              template,
              documentData(buildPartialDocumentContext(variant, typeKey), typeKey),
              typeKey,
              {
                printing: printedNames,
                project: true,
                retain: retainedSnapshotPaths(typeKey),
                printedGaps: (absentPaths) =>
                  missing.filter((gap) => documentGapRefuses(gap, absentPaths, variant)),
              }
            );
            expect(expectedRefusal, `${typeKey} rendered despite expected refusal`).toEqual([]);
            const xml = renderedXml(merged.bytes);
            expect(xml, `${typeKey} leaked placeholder`).not.toMatch(/\{\{|\}\}|undefined|NaN/);
          } catch (error) {
            expect(error, `${typeKey} threw non-ApiError for ${code}`).toBeInstanceOf(ApiError);
            const apiError = error as ApiError;
            expect(apiError.reason, `${typeKey} wrong error reason`).toBe('missing_document_data');
            expect(apiError.missing, `${typeKey} wrong missing codes`).toEqual(expectedRefusal);
            expect(apiError.missing).toContain(code);
          }
        }
      },
      30_000
    );

    it.each(fireSingleGaps)(
      'SU single gap "$label": every template either renders cleanly or refuses with 409 for that gap',
      ({ code, facts: variant }) => {
        for (const item of baseline.filter((each) => each.set === 'fire')) {
          const typeKey = item.entry.typeKey;
          const dated = datedFor(typeKey, variant);
          const missing = missingFireSafetyData(dated, typeKey);
          const printed = snapshotPaths(item.snapshot);
          const expectedRefusal = missing.filter((gap) =>
            fireSafetyGapConcerns(gap, printed, dated)
          );
          const template = readTemplate(item.entry.path);
          try {
            const merged = merge(
              template,
              fireData(buildPartialFireSafetyContext(dated, typeKey), typeKey),
              typeKey,
              {
                printing: printedNames,
                project: true,
                retain: retainedSnapshotPaths(typeKey),
                printedGaps: (absentPaths) =>
                  missing.filter((gap) => fireSafetyGapRefuses(gap, absentPaths, dated)),
              }
            );
            expect(expectedRefusal, `${typeKey} rendered despite expected refusal`).toEqual([]);
            const xml = renderedXml(merged.bytes);
            expect(xml, `${typeKey} leaked placeholder`).not.toMatch(/\{\{|\}\}|undefined|NaN/);
          } catch (error) {
            expect(error, `${typeKey} threw non-ApiError for ${code}`).toBeInstanceOf(ApiError);
            const apiError = error as ApiError;
            expect(apiError.reason, `${typeKey} wrong error reason`).toBe('missing_document_data');
            expect(apiError.missing, `${typeKey} wrong missing codes`).toEqual(expectedRefusal);
            expect(apiError.missing).toContain(code);
          }
        }
      },
      30_000
    );
  });
});
