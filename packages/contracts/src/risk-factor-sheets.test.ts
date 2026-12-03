import { describe, expect, it } from 'vitest';

import {
  riskSheetLoadPreset,
  riskSheetPresetKeys,
  riskSheetPresets,
} from './risk-factor-sheet-presets';
import {
  emptyRiskSheetAnswers,
  type RiskSheetAnswers,
  riskSheetAnswersSchema,
  riskSheetQuestions,
  riskSheetSections,
  settledRiskSheetAnswers,
  unansweredRiskSheetQuestions,
  unansweredWorkplaceRiskSheetQuestions,
  updateRiskSheetRequestSchema,
} from './risk-factor-sheets';

const answersOf = (answers: Partial<RiskSheetAnswers>): RiskSheetAnswers => ({
  ...emptyRiskSheetAnswers,
  ...answers,
});

const leftToTheClient = {
  office: ['collectiveProtection'],
  retail: ['foodSector', 'heaviestLoadKg', 'collectiveProtection', 'workClothes'],
  warehouse: [
    'drivesOnPremisesOnly',
    'heaviestLoadKg',
    'microclimate',
    'temperatureVariations',
    'collectiveProtection',
    'workClothes',
  ],
  driver: ['licenceCategory', 'collectiveProtection', 'workClothes'],
  cleaning: ['heaviestLoadKg', 'biologicalAgents', 'collectiveProtection', 'workClothes'],
  construction: [
    'drivesCompanyVehicle',
    'drivesOnPremisesOnly',
    'heaviestLoadKg',
    'carcinogens',
    'collectiveProtection',
    'workClothes',
  ],
};

describe('riskSheetPresets', () => {
  it.each(riskSheetPresetKeys)('%s leaves only what the client alone knows', (key) => {
    const answers = riskSheetAnswersSchema.parse(answersOf(riskSheetPresets[key].answers));
    expect(unansweredRiskSheetQuestions(answers)).toEqual(leftToTheClient[key]);
    expect(settledRiskSheetAnswers(answers)).toEqual(answers);
  });

  it('offers the load answers on their own', () => {
    expect(Object.keys(riskSheetLoadPreset('office'))).toEqual([
      'physicalEffort',
      'posture',
      'forcedPostures',
      'professionalGestures',
      'overloads',
      'forcedMovements',
      'repetitiveMovements',
      'bodyZones',
      'handlingOperations',
    ]);
  });
});

describe('the questions', () => {
  it('each belong to one section', () => {
    expect(Object.values(riskSheetSections).flat().sort()).toEqual([...riskSheetQuestions].sort());
  });

  it('ask for the heaviest load only when loads are handled', () => {
    expect(unansweredRiskSheetQuestions(answersOf({ handlingOperations: [] }))).not.toContain(
      'heaviestLoadKg'
    );
    expect(unansweredRiskSheetQuestions(answersOf({ handlingOperations: ['lifting'] }))).toContain(
      'heaviestLoadKg'
    );
  });

  it('drop a follow-up answer its question no longer asks for', () => {
    expect(
      settledRiskSheetAnswers(answersOf({ fieldTrips: false, fieldTripsDescription: 'livrări' }))
        .fieldTripsDescription
    ).toBeNull();
  });

  it('never ask for remarks', () => {
    expect(unansweredRiskSheetQuestions(emptyRiskSheetAnswers)).not.toContain('remarks');
  });
});

describe('updateRiskSheetRequestSchema', () => {
  it('keeps what was not sent and clears what was sent as null', () => {
    expect(updateRiskSheetRequestSchema.parse({ teamWork: null })).toEqual({ teamWork: null });
    expect(updateRiskSheetRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('unansweredWorkplaceRiskSheetQuestions', () => {
  const nothing = {
    sanitaryFacilities: null,
    otherSanitaryFacilities: null,
    sufficientLighting: null,
    lightingKind: null,
    roomSizeVaries: null,
    roomLengthM: null,
    roomWidthM: null,
    roomHeightM: null,
  };

  it('asks a building for all three, and a mobile site never for its room', () => {
    expect(unansweredWorkplaceRiskSheetQuestions(nothing, { mobile: false })).toEqual([
      'sanitaryFacilities',
      'lighting',
      'roomSize',
    ]);
    expect(unansweredWorkplaceRiskSheetQuestions(nothing, { mobile: true })).toEqual([
      'sanitaryFacilities',
      'lighting',
    ]);
  });

  it('takes a room of three dimensions, or one that varies', () => {
    const room = { ...nothing, roomLengthM: 5.2, roomWidthM: 4, roomHeightM: 2.7 };
    expect(unansweredWorkplaceRiskSheetQuestions(room, { mobile: false })).not.toContain(
      'roomSize'
    );
    expect(
      unansweredWorkplaceRiskSheetQuestions({ ...nothing, roomSizeVaries: true }, { mobile: false })
    ).not.toContain('roomSize');
  });
});
