import {
  evaluationGlobalRiskLevel,
  type InstructionBody,
  type InstructionDomain,
  type InstructionModuleGroup,
  knowledgeTestCodeOf,
  knowledgeTestLabels,
  riskLevel,
  type TestQuestionOption,
  unfilledMark,
} from '@ssm-usor/contracts';

import type { Database, Json } from '../../../database.types';
import { printsBranding } from '../../../lib/branding';
import { everyRow, fromDatabaseError } from '../../../lib/db';
import { collator, printedDay } from '../../../lib/romanian';
import { fileNameOf } from '../../../lib/text';
import { renderInstructionAnnex } from '../../documents/annexes';
import { byGroupAndTitle } from '../../instruction-modules/handlers';
import {
  bySortOrder,
  preventionMeasureFieldColumns,
  type PreventionMeasureFields,
  riskFactorFieldColumns,
  type RiskFactorFields,
} from '../../risk-evaluations/evaluation';
import type { CsvCellValue } from '../archive/csv';
import { formatExportDateTime } from '../archive/dates';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import {
  csvFile,
  dateOf,
  documentsBucketMaxBytes,
  type PathRegistry,
  shouldSkipKey,
} from './paths';

type Tables = Database['public']['Tables'];

type InstructionModuleRow = Pick<
  Tables['instruction_modules']['Row'],
  'id' | 'title' | 'module_group' | 'domain' | 'archived_at' | 'updated_at'
>;

type InstructionVersionRow = Pick<
  Tables['instruction_module_versions']['Row'],
  'id' | 'module_id' | 'number' | 'body' | 'created_at'
>;

type EvaluationProfileRow = Pick<
  Tables['evaluation_profiles']['Row'],
  | 'id'
  | 'name'
  | 'archived_at'
  | 'means_of_production'
  | 'work_environment'
  | 'exposure'
  | 'updated_at'
> & {
  evaluation_profile_factors: (RiskFactorFields & {
    evaluation_profile_measures: PreventionMeasureFields[];
  })[];
};

type TestQuestionRow = Pick<
  Tables['test_questions']['Row'],
  | 'id'
  | 'organization_id'
  | 'domain'
  | 'test'
  | 'position'
  | 'text'
  | 'options'
  | 'explanation'
  | 'citation'
  | 'created_at'
>;

const domainFolder: Record<InstructionDomain, string> = {
  ssm: 'Biblioteca/Instrucțiuni proprii SSM',
  su: 'Biblioteca/Instrucțiuni proprii SU',
};

const placeholderClient = {
  legalName: 'Numele clientului',
  representativeName: 'Numele reprezentantului',
  representativeRole: 'Administrator',
};

const riskLibraryHeaders = [
  'Evaluare de risc',
  'Nivel de risc global',
  'Arhivat la',
  'Mijloace de producție',
  'Mediu de muncă',
  'Expunere',
  'Componentă sistem de muncă',
  'Grupă factor',
  'Factor de risc',
  'Clasă gravitate',
  'Clasă probabilitate',
  'Nivel risc',
  'Măsuri tehnice',
  'Măsuri organizatorice',
  'Măsuri igienico-sanitare',
  'Alte măsuri',
  'Acțiuni',
  'Termen',
  'Persoană responsabilă',
  'Observații',
] as const;

const testLibraryHeaders = [
  'Domeniu',
  'Test',
  'Cod test',
  'Poziție',
  'Sursă',
  'Ascunsă',
  'Întrebare',
  'Variante de răspuns',
  'Răspunsuri corecte',
  'Explicație',
  'Temei legal',
] as const;

const domainLabels: Record<InstructionDomain, string> = { ssm: 'SSM', su: 'SU' };

function measuresByKind(
  measures: readonly PreventionMeasureFields[],
  kind: PreventionMeasureFields['kind']
) {
  return [...measures]
    .filter((measure) => measure.kind === kind)
    .sort(bySortOrder)
    .map((measure) => measure.description)
    .join('\n');
}

function parseQuestionOptions(raw: Json): TestQuestionOption[] {
  return Array.isArray(raw) ? (raw as TestQuestionOption[]) : [];
}

export async function collectLibrary(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  exportRow: SliceExport,
  afterKey?: string
): Promise<SliceListing> {
  const organizationId = exportRow.organizationId;

  const [modules, versions, profiles, questions, hides] = await Promise.all([
    everyRow(
      (from, to) =>
        deps.db
          .from('instruction_modules')
          .select('id, title, module_group, domain, archived_at, updated_at')
          .eq('organization_id', organizationId)
          .order('id')
          .range(from, to)
          .returns<InstructionModuleRow[]>(),
      'list instruction modules for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('instruction_module_versions')
          .select('id, module_id, number, body, created_at')
          .eq('organization_id', organizationId)
          .order('number', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to)
          .returns<InstructionVersionRow[]>(),
      'list instruction module versions for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('evaluation_profiles')
          .select(
            `id, name, archived_at, means_of_production, work_environment, exposure, updated_at, evaluation_profile_factors(${riskFactorFieldColumns}, evaluation_profile_measures(${preventionMeasureFieldColumns}))`
          )
          .eq('organization_id', organizationId)
          .order('id')
          .range(from, to)
          .returns<EvaluationProfileRow[]>(),
      'list evaluation profiles for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('test_questions')
          .select(
            'id, organization_id, domain, test, position, text, options, explanation, citation, created_at'
          )
          .or(`organization_id.is.null,organization_id.eq.${organizationId}`)
          .order('domain')
          .order('test')
          .order('position')
          .order('organization_id', { nullsFirst: true })
          .order('created_at')
          .order('id')
          .range(from, to)
          .returns<TestQuestionRow[]>(),
      'list test questions for export'
    ),
    everyRow(
      (from, to) =>
        deps.db
          .from('test_question_hides')
          .select('question_id')
          .eq('organization_id', organizationId)
          .order('question_id')
          .range(from, to),
      'list hidden test questions for export'
    ),
  ]);

  const files: ArchiveFileSource[] = [];

  if (modules.length > 0) {
    const { data: organization, error: orgError } = await deps.db
      .from('organizations')
      .select(
        'legal_name, legal_representative_name, legal_representative_role, fire_safety_technician_name, prints_branding'
      )
      .eq('id', organizationId)
      .single();
    if (orgError) throw fromDatabaseError(orgError, 'read organization for library export');

    const latestVersionByModule = new Map<string, InstructionVersionRow>();
    for (const version of versions) {
      const existing = latestVersionByModule.get(version.module_id);
      if (!existing || version.number > existing.number) {
        latestVersionByModule.set(version.module_id, version);
      }
    }

    const sortedModules = [...modules].sort(
      (a, b) =>
        a.domain.localeCompare(b.domain) ||
        byGroupAndTitle(
          { group: a.module_group as InstructionModuleGroup, title: a.title },
          { group: b.module_group as InstructionModuleGroup, title: b.title }
        ) ||
        a.id.localeCompare(b.id)
    );

    const filled = (value: string | null) => value?.trim() || unfilledMark;
    const issueDate = printedDay(exportRow.requestedAt);

    for (const module of sortedModules) {
      const version = latestVersionByModule.get(module.id);
      if (!version) continue;
      const key = `instruction_modules:${module.id}:docx`;
      if (shouldSkipKey(key, afterKey)) continue;
      const annexData = {
        branding: printsBranding(organization),
        issueDate,
        provider: {
          legalName: filled(organization.legal_name),
          representativeName: filled(organization.legal_representative_name),
          representativeRole: filled(organization.legal_representative_role),
        },
        client: placeholderClient,
        fireSafetyTechnician: { name: filled(organization.fire_safety_technician_name) },
        number: 1,
        title: module.title.trim(),
        versionDate: printedDay(version.created_at),
      };
      const domain = module.domain;
      const body = version.body as InstructionBody;
      files.push({
        key,
        path: paths.file(domainFolder[domain], `${fileNameOf(module.title)}.docx`),
        size: null,
        maxBytes: documentsBucketMaxBytes,
        modifiedAt: dateOf(version.created_at, exportRow.requestedAt),
        read: async () => renderInstructionAnnex(domain, body, annexData),
      });
    }
  }

  const riskKey = `evaluation_profiles:${organizationId}:csv`;
  if (profiles.length > 0 && !shouldSkipKey(riskKey, afterKey)) {
    const sortedProfiles = [...profiles].sort(
      (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id)
    );
    const riskRows: CsvCellValue[][] = [];

    for (const profile of sortedProfiles) {
      const sortedFactors = [...profile.evaluation_profile_factors].sort(bySortOrder);
      const globalLevel = evaluationGlobalRiskLevel(
        sortedFactors.map((factor) => ({
          gravityClass: factor.gravity_class,
          probabilityClass: factor.probability_class,
        }))
      );

      if (sortedFactors.length === 0) {
        riskRows.push([
          profile.name,
          globalLevel,
          formatExportDateTime(profile.archived_at),
          profile.means_of_production,
          profile.work_environment,
          profile.exposure,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
        ]);
        continue;
      }

      for (const factor of sortedFactors) {
        const measures = factor.evaluation_profile_measures;
        riskRows.push([
          profile.name,
          globalLevel,
          formatExportDateTime(profile.archived_at),
          profile.means_of_production,
          profile.work_environment,
          profile.exposure,
          factor.component,
          factor.factor_group,
          factor.description,
          factor.gravity_class,
          factor.probability_class,
          riskLevel(factor.gravity_class, factor.probability_class),
          measuresByKind(measures, 'technical'),
          measuresByKind(measures, 'organizational'),
          measuresByKind(measures, 'hygienic_sanitary'),
          measuresByKind(measures, 'other'),
          factor.actions,
          factor.deadline,
          factor.responsible_person,
          factor.observations,
        ]);
      }
    }

    files.push(
      csvFile(
        riskKey,
        paths.file('Biblioteca', 'Evaluări de risc.csv'),
        riskLibraryHeaders,
        riskRows,
        exportRow.requestedAt
      )
    );
  }

  const questionsKey = `test_questions:${organizationId}:csv`;
  if (questions.length > 0 && !shouldSkipKey(questionsKey, afterKey)) {
    const hiddenSet = new Set(hides.map((row) => row.question_id));
    const questionRows: CsvCellValue[][] = questions.map((question) => {
      const options = parseQuestionOptions(question.options);
      const optionLines = options
        .map((option, index) => `${String.fromCharCode(97 + index)}) ${option.text}`)
        .join('\n');
      const correctLines = options
        .flatMap((option, index) =>
          option.correct ? [`${String.fromCharCode(97 + index)}) ${option.text}`] : []
        )
        .join('\n');
      return [
        domainLabels[question.domain],
        knowledgeTestLabels[question.test],
        knowledgeTestCodeOf(question.domain, question.test),
        question.position,
        question.organization_id === null ? 'Predefinită' : 'Proprie',
        hiddenSet.has(question.id) ? 'Da' : 'Nu',
        question.text,
        optionLines,
        correctLines,
        question.explanation,
        question.citation,
      ];
    });

    files.push(
      csvFile(
        questionsKey,
        paths.file('Biblioteca', 'Bancă de întrebări.csv'),
        testLibraryHeaders,
        questionRows,
        exportRow.requestedAt
      )
    );
  }

  return { files, omissions: [] };
}
