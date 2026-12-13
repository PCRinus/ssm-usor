import { describe, expect, it } from 'vitest';

import {
  CANVAS_GRID,
  evacuationPlanSceneSchema,
  MAX_OCCUPANCY,
  parseEvacuationPlan,
} from './schema';
import { createStarterPlan, starterTemplateIds } from './templates';

describe('EvacuationPlanScene schema & starter templates', () => {
  it('validates all 4 starter templates, keeps draftedBy blank, and aligns symbols on the 20px grid', () => {
    for (const id of starterTemplateIds) {
      const plan = createStarterPlan(id);
      const parsed = parseEvacuationPlan(plan);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.data.version).toBe(1);
        expect(parsed.data.meta.draftedBy).toBe('');
        for (const sym of parsed.data.symbols) {
          expect(sym.x % CANVAS_GRID).toBe(0);
          expect(sym.y % CANVAS_GRID).toBe(0);
        }
        for (const pin of parsed.data.postingPoints) {
          expect(pin.x % CANVAS_GRID).toBe(0);
          expect(pin.y % CANVAS_GRID).toBe(0);
        }
      }
    }
  });

  it('enforces finite coordinate, dimension, and maxOccupancy bounds', () => {
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: { maxOccupancy: MAX_OCCUPANCY + 1 },
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: { maxOccupancy: 0 },
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: { maxOccupancy: MAX_OCCUPANCY },
      }).ok
    ).toBe(true);

    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        rooms: [{ id: 'r1', x: 0, y: 0, w: 50_000, h: 100, label: 'Huge', kind: 'office' }],
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        rooms: [{ id: 'r1', x: -20_000, y: 0, w: 100, h: 100, label: 'Far', kind: 'office' }],
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        openings: [
          {
            id: 'd1',
            x: 100,
            y: 100,
            orientation: 'v',
            width: 50,
            kind: 'single',
            isExit: false,
          },
        ],
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        openings: [
          {
            id: 'd1',
            x: 100,
            y: 100,
            angle: 0,
            width: 20_000,
            kind: 'single',
            isExit: false,
          },
        ],
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        routes: [
          {
            id: 'rt1',
            kind: 'primary',
            points: [
              { x: 0, y: 0 },
              { x: 15_000, y: 0 },
            ],
          },
        ],
      }).ok
    ).toBe(false);
  });

  it('parses serialized JSON strings safely', () => {
    const plan = createStarterPlan('birou_parter');
    const json = JSON.stringify(plan);
    const parsed = parseEvacuationPlan(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.rooms.length).toBe(plan.rooms.length);
      expect(parsed.data.postingPoints.length).toBe(2);
    }
  });

  it('rejects malformed JSON and invalid payloads without throwing', () => {
    expect(parseEvacuationPlan('{bad json').ok).toBe(false);
    expect(parseEvacuationPlan({ version: 99, meta: {} }).ok).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        routes: [{ id: 'r1', kind: 'primary', points: [{ x: 10, y: 10 }] }],
      }).ok
    ).toBe(false);
    expect(
      parseEvacuationPlan({
        version: 1,
        meta: {},
        postingPoints: [{ id: 'p1', x: 10, y: 10, label: 'A', facing: 45 }],
      }).ok
    ).toBe(false);
  });

  it('applies schema defaults when optional arrays and meta fields are omitted', () => {
    const parsed = evacuationPlanSceneSchema.parse({ meta: {} });
    expect(parsed.version).toBe(1);
    expect(parsed.meta.draftedBy).toBe('');
    expect(parsed.meta.paperFormat).toBe('A3');
    expect(parsed.meta.layout).toBe('romanian_3col');
    expect(parsed.meta.instructionStyle).toBe('detailed');
    expect(parsed.meta.bilingual).toBe(true);
    expect(parsed.meta.liftProhibition).toBe('auto');
    expect(parsed.meta.smokingRule).toBe('designated_places');
    expect(parsed.meta.maxOccupancy).toBeNull();
    expect(parsed.walls).toEqual([]);
    expect(parsed.pillars).toEqual([]);
    expect(parsed.ramps).toEqual([]);
    expect(parsed.labels).toEqual([]);

    const conciseLandscape = evacuationPlanSceneSchema.parse({
      meta: { paperFormat: 'A4_landscape', instructionStyle: 'concise' },
    });
    expect(conciseLandscape.meta.paperFormat).toBe('A4_landscape');
    expect(conciseLandscape.meta.instructionStyle).toBe('concise');
  });
});
