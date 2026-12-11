import { describe, expect, it } from 'vitest';

import { evacuationPlanSceneSchema, parseEvacuationPlan } from './schema';
import { createStarterPlan, starterTemplateIds } from './templates';

describe('EvacuationPlanScene schema & starter templates', () => {
  it('validates all 4 starter templates and keeps draftedBy blank by default', () => {
    for (const id of starterTemplateIds) {
      const plan = createStarterPlan(id);
      const parsed = parseEvacuationPlan(plan);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.data.version).toBe(1);
        expect(parsed.data.meta.draftedBy).toBe('');
      }
    }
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
    expect(parsed.meta.bilingual).toBe(true);
    expect(parsed.meta.liftProhibition).toBe('auto');
    expect(parsed.meta.smokingRule).toBe('designated_places');
    expect(parsed.meta.maxOccupancy).toBeNull();
    expect(parsed.walls).toEqual([]);
    expect(parsed.pillars).toEqual([]);
    expect(parsed.ramps).toEqual([]);
    expect(parsed.labels).toEqual([]);
  });
});
