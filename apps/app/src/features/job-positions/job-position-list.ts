import { byRomanianName, countOf, staffCategories, type StaffCategory } from '@ssm-usor/contracts';
import { ListTodo, Users } from 'lucide-react';

import type { DataTableSort } from '@/components/data-table/columns';
import type { ListFilterFacet } from '@/components/list-filters/types';
import { filterSearchSchema } from '@/components/list-filters/url';
import { listSortSearchSchema } from '@/components/list-filters/use-list-search';
import type { RiskEvaluationSummary } from '@/features/risk-evaluations/risk-evaluation-schema';

import {
  type JobPosition,
  staffCategoryLabels,
  staffCategoryShortLabels,
} from './job-position-schema';

export const jobPositionSortKeys = ['name', 'employees', 'risk'] as const;
export type JobPositionSortKey = (typeof jobPositionSortKeys)[number];

export const defaultJobPositionSort: DataTableSort & { sort: JobPositionSortKey } = {
  sort: 'name',
  order: 'asc',
};

// What a post can still lack, in the order its page lists the sections.
export const jobPositionGaps = [
  'equipment',
  'instructions',
  'fireInstructions',
  'riskEvaluation',
  'riskFactorSheet',
] as const;
export type JobPositionGap = (typeof jobPositionGaps)[number];

export const jobPositionFilterKeys = ['staffCategory', 'missing'] as const;
export type JobPositionFilterKey = (typeof jobPositionFilterKeys)[number];

// A client's posts are few and read whole, so they sort and filter here; the address keeps the
// choice as on every list.
export const jobPositionListSearch = {
  ...listSortSearchSchema(jobPositionSortKeys).shape,
  staffCategory: filterSearchSchema(staffCategories),
  missing: filterSearchSchema(jobPositionGaps),
};

export type JobPositionListSearch = {
  sort?: JobPositionSortKey;
  order?: DataTableSort['order'];
  staffCategory?: StaffCategory[];
  missing?: JobPositionGap[];
};

const categoryOrder: StaffCategory[] = ['execution', 'technical_administrative'];

export const jobPositionFacets: ListFilterFacet<JobPositionFilterKey>[] = [
  {
    key: 'staffCategory',
    label: 'Categorie de personal',
    icon: Users,
    column: 'left',
    options: categoryOrder.map((category) => ({
      value: category,
      label: staffCategoryLabels[category],
      short: staffCategoryShortLabels[category],
    })),
  },
  {
    key: 'missing',
    label: 'De completat',
    icon: ListTodo,
    column: 'right',
    options: [
      { value: 'equipment', label: 'Echipament de protecție', short: 'EIP' },
      { value: 'instructions', label: 'Instrucțiuni SSM' },
      { value: 'fireInstructions', label: 'Instrucțiuni SU' },
      {
        value: 'riskEvaluation',
        label: 'Fișa de evaluare a riscurilor',
        short: 'Fișa de evaluare',
      },
      { value: 'riskFactorSheet', label: 'Medicina muncii' },
    ],
  },
];

export const positionNoun = (count: number) => countOf(count, 'post', 'posturi');

export type PositionEvaluation = Pick<
  RiskEvaluationSummary,
  'id' | 'factorCount' | 'globalRiskLevel'
>;

export interface JobPositionRow {
  position: JobPosition;
  // Undefined while the evaluations load, null for a post not evaluated yet.
  evaluation: PositionEvaluation | null | undefined;
}

function riskRank(evaluation: PositionEvaluation | null | undefined) {
  if (!evaluation) return 2;
  return evaluation.factorCount === 0 || evaluation.globalRiskLevel === null ? 1 : 0;
}

export function shownJobPositions(rows: readonly JobPositionRow[], search: JobPositionListSearch) {
  const categories = search.staffCategory;
  const gaps = search.missing;
  const kept = rows.filter(
    (row) =>
      (!categories || categories.includes(row.position.staffCategory)) &&
      (!gaps || gaps.some((gap) => isMissing[gap](row)))
  );
  const sort = search.sort ?? defaultJobPositionSort.sort;
  const direction = (search.order ?? defaultJobPositionSort.order) === 'asc' ? 1 : -1;
  const names = (a: JobPositionRow, b: JobPositionRow) => byRomanianName(a.position, b.position);
  return kept.sort((a, b) => {
    if (sort === 'name') return names(a, b) * direction;
    if (sort === 'employees') {
      const counted = a.position.employeeCount - b.position.employeeCount;
      return counted * direction || names(a, b);
    }
    const ranked = riskRank(a.evaluation) - riskRank(b.evaluation);
    if (ranked !== 0) return ranked;
    const levels = (a.evaluation?.globalRiskLevel ?? 0) - (b.evaluation?.globalRiskLevel ?? 0);
    return levels * direction || names(a, b);
  });
}

// A level over the limit is a finding about the post, not a decision still to take.
export const isMissing: Record<JobPositionGap, (row: JobPositionRow) => boolean> = {
  equipment: ({ position }) => position.needsProtectiveEquipment === null,
  instructions: ({ position }) => position.instructionCount === 0,
  fireInstructions: ({ position }) => position.fireInstructionCount === 0,
  riskEvaluation: ({ evaluation }) => riskRank(evaluation) > 0,
  riskFactorSheet: ({ position }) => position.riskSheetUnansweredCount > 0,
};

export function isUndecided(row: JobPositionRow) {
  return jobPositionGaps.some((gap) => isMissing[gap](row));
}
