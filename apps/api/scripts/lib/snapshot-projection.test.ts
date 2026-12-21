import { readFileSync } from 'node:fs';

import { isDatedDocumentType } from '@ssm-usor/contracts';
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

import type { Json } from '../../src/database.types';
import { printedDataChanged } from '../../src/lib/branding';
import { printedNames } from '../../src/lib/printed-names';
import { merge } from '../../src/lib/templates';
import {
  buildDocumentContext,
  documentData,
  type DocumentFacts,
} from '../../src/modules/documents/context';
import { facts, workshopId } from '../../src/modules/documents/context.fixture';
import {
  buildFireSafetyContext,
  fireSafetyDocumentData,
} from '../../src/modules/documents/fire-safety';
import { presentDocuments } from '../../src/modules/documents/present';
import type { DocumentRow } from '../../src/modules/documents/rows';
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
      : fireSafetyDocumentData(buildFireSafetyContext(datedFor(typeKey, source)), typeKey);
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
      decision_number: null,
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
            first_decision_number: baseFacts.firstDecisionNumber,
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
});
