import {
  type DocumentTypeKey,
  emptyRiskSheetAnswers,
  type MissingDocumentData,
  type RiskSheetAnswers,
  settledRiskSheetAnswers,
  unansweredRiskSheetQuestions,
  unansweredWorkplaceRiskSheetQuestions,
  type WorkplaceRiskSheetAnswers,
} from '@ssm-usor/contracts';
import {
  buildRiskFactorSheet,
  type PrintedRiskFactorSheets,
} from '@ssm-usor/document-engine/risk-factor-sheets';

import type { Database } from '../../database.types';
import { printedAddress } from '../../lib/address';
import { storedRiskSheetAnswers } from '../risk-factor-sheets/answers';
import type { DocumentFacts } from './context';
import { workplaceLabel } from './risk-assessment';

export const riskFactorSheetsTypeKey = 'risk_factor_sheets' as const satisfies DocumentTypeKey;

/** The answers behind document 14 (ADR 048), by position and workplace id. */
export type RiskSheetsFacts = {
  /** A position without a row answered nothing. */
  answers: Record<string, RiskSheetAnswers>;
  /** Where each position's current workers work, each workplace once; null for a worker without one. */
  workplacesOf: Record<string, (string | null)[]>;
  workplaces: Record<string, WorkplaceRiskSheetAnswers>;
};

type RiskSheetsInput = Pick<DocumentFacts, 'jobPositions' | 'workplaces' | 'riskSheets'>;
type ClientInput = { client: Pick<DocumentFacts['client'], ClientHeaderField> };
type ClientHeaderField = 'countyCode' | 'locality' | 'addressLine' | 'contactPhone';
type Workplace = DocumentFacts['workplaces'][number];

const unansweredWorkplace: WorkplaceRiskSheetAnswers = {
  sanitaryFacilities: null,
  otherSanitaryFacilities: null,
  sufficientLighting: null,
  lightingKind: null,
  roomSizeVaries: null,
  roomLengthM: null,
  roomWidthM: null,
  roomHeightM: null,
};

type Rows = Database['public']['Tables'];

export const riskSheetsFacts = (
  sheets: Pick<Rows['job_position_risk_sheets']['Row'], 'job_position_id' | 'answers'>[],
  positions: { id: string; employees: { workplace_id: string | null }[] }[],
  workplaces: Pick<
    Rows['client_workplaces']['Row'],
    | 'id'
    | 'sanitary_facilities'
    | 'other_sanitary_facilities'
    | 'sufficient_lighting'
    | 'lighting_kind'
    | 'room_size_varies'
    | 'room_length_m'
    | 'room_width_m'
    | 'room_height_m'
  >[]
): RiskSheetsFacts => ({
  answers: Object.fromEntries(
    sheets.map(({ job_position_id, answers }) => [
      job_position_id,
      settledRiskSheetAnswers(storedRiskSheetAnswers(answers)),
    ])
  ),
  workplacesOf: Object.fromEntries(
    positions.map(({ id, employees }) => [
      id,
      [...new Set(employees.map((employee) => employee.workplace_id))],
    ])
  ),
  workplaces: Object.fromEntries(
    workplaces.map((row) => [
      row.id,
      {
        sanitaryFacilities:
          row.sanitary_facilities as WorkplaceRiskSheetAnswers['sanitaryFacilities'],
        otherSanitaryFacilities: row.other_sanitary_facilities,
        sufficientLighting: row.sufficient_lighting,
        lightingKind: row.lighting_kind as WorkplaceRiskSheetAnswers['lightingKind'],
        roomSizeVaries: row.room_size_varies,
        roomLengthM: row.room_length_m,
        roomWidthM: row.room_width_m,
        roomHeightM: row.room_height_m,
      },
    ])
  ),
});

/**
 * Where a worker without a workplace, or a post without workers, counts: the registered office. A
 * client whose office has no activity has nothing to describe there, so its other workplaces
 * stand in. The current workplaces only.
 */
export function unassignedWorkplaces<
  Workplace extends { registeredOffice: boolean; officeHasActivity: boolean },
>(workplaces: readonly Workplace[]): Workplace[] {
  const office = workplaces.find(
    (workplace) => workplace.registeredOffice && workplace.officeHasActivity
  );
  return office ? [office] : workplaces.filter((each) => !each.registeredOffice);
}

type DescribedWorkplace = { id: string; registeredOffice: boolean; officeHasActivity: boolean };

/** The workplaces a post's sheet describes, from where its current workers work. */
export function describedWorkplaces<Workplace extends DescribedWorkplace>(
  workplaces: readonly Workplace[],
  named: readonly (string | null)[]
): Workplace[] {
  const unassigned = unassignedWorkplaces(workplaces);
  const used = new Set(
    (named.length > 0 ? named : [null]).flatMap((id) => {
      const workplace = workplaces.find((each) => each.id === id);
      return workplace ? [workplace] : unassigned;
    })
  );
  return workplaces.filter((workplace) => used.has(workplace));
}

const workplacesOfPosition = ({ workplaces, riskSheets }: RiskSheetsInput, positionId: string) =>
  describedWorkplaces(workplaces, riskSheets.workplacesOf[positionId] ?? []);

const answersOf = ({ riskSheets }: RiskSheetsInput, workplace: Workplace) =>
  riskSheets.workplaces[workplace.id] ?? unansweredWorkplace;
const isMobile = (workplace: Workplace) => workplace.kind === 'mobile_site';

/** The current positions and the workplaces their sheets describe that still have questions. */
export function unansweredRiskSheets(input: RiskSheetsInput) {
  const described = new Set(
    input.jobPositions.flatMap((position) => workplacesOfPosition(input, position.id))
  );
  return {
    positions: input.jobPositions
      .filter(
        ({ id }) =>
          unansweredRiskSheetQuestions(input.riskSheets.answers[id] ?? emptyRiskSheetAnswers)
            .length > 0
      )
      .map(({ id, name }) => ({ id, name: name.trim() })),
    workplaces: input.workplaces
      .filter(
        (workplace) =>
          described.has(workplace) &&
          unansweredWorkplaceRiskSheetQuestions(answersOf(input, workplace), {
            mobile: isMobile(workplace),
          }).length > 0
      )
      .map(({ id, name }) => ({ id, name: name.trim() })),
  };
}

export const exposedToIonizingRadiation = ({ jobPositions, riskSheets }: RiskSheetsInput) =>
  jobPositions.some((position) => riskSheets.answers[position.id]?.ionizingRadiation === true);

const filled = (value: string | null) => Boolean(value?.trim());

// Art. 8 (5) wants every rubric of the model filled in, the unit's address and phone among them,
// and a county alone does not say where the unit is.
export function clientHeaderGaps({ client }: ClientInput) {
  return [
    ...(filled(client.countyCode) && filled(client.locality) && filled(client.addressLine)
      ? []
      : (['client.address'] as const)),
    ...(filled(client.contactPhone) ? [] : (['client.phone'] as const)),
  ];
}

/** What document 14 waits for (ADR 048); nothing else in the set does. */
export function riskFactorSheetGaps(input: RiskSheetsInput & ClientInput): MissingDocumentData[] {
  const { positions, workplaces } = unansweredRiskSheets(input);
  const nowhere = input.jobPositions.some(
    (position) => workplacesOfPosition(input, position.id).length === 0
  );
  return [
    ...clientHeaderGaps(input),
    ...(positions.length > 0 ? (['risk_factor_sheets.positions'] as const) : []),
    ...(workplaces.length > 0 || nowhere ? (['risk_factor_sheets.workplaces'] as const) : []),
  ];
}

/** Null while a gap of `riskFactorSheetGaps` stands: a sheet is never printed with a blank. */
export function riskFactorSheets(
  input: RiskSheetsInput & Pick<DocumentFacts, 'client'>
): PrintedRiskFactorSheets | null {
  if (riskFactorSheetGaps(input).length > 0) return null;
  return {
    unit: {
      address: printedAddress(input.client),
      phone: input.client.contactPhone!.trim(),
    },
    sheets: input.jobPositions.map((position) => {
      const workplaces = workplacesOfPosition(input, position.id);
      return buildRiskFactorSheet({
        position,
        answers: input.riskSheets.answers[position.id]!,
        workplaces: workplaces.map((workplace) => ({
          label: workplaceLabel(workplace),
          mobile: isMobile(workplace),
          answers: answersOf(input, workplace),
        })),
        workplaceIds: workplaces.map((workplace) => workplace.id),
        equipment: position.equipment.map((entry) => entry.item),
      });
    }),
  };
}
