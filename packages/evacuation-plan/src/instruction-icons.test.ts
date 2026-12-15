import { describe, expect, it } from 'vitest';

import { INSTRUCTION_ICONS } from './instruction-icons';
import { RULE_ICONS } from './poster-shared';
import { safetySigns } from './safety-signs';
import { ISO_COLORS } from './symbols';

const SIGN_FIELDS = [ISO_COLORS.red, ISO_COLORS.green, ISO_COLORS.blue, ISO_COLORS.yellow];

describe('instruction illustrations', () => {
  it('uses the selected catalogue artwork for the smoking, fire, access and telephone instructions', () => {
    expect(RULE_ICONS.noSmoke).toBe(safetySigns.P002);
    expect(RULE_ICONS.keepClear).toBe(safetySigns.P023);
    expect(RULE_ICONS.phone).toBe(safetySigns['PI PF 017']);
    expect(RULE_ICONS.smokeAllowed).toBe(safetySigns['PI PF 015']);
    expect(RULE_ICONS.noFireOrSmoking).toBe(safetySigns.P003);
    expect(RULE_ICONS.noFire).toBe(INSTRUCTION_ICONS.noFire);
  });

  it('draws every local illustration on a white tile, never a sign field or prohibition ring', () => {
    for (const [key, primitives] of Object.entries(INSTRUCTION_ICONS)) {
      const [background, ...rest] = primitives;
      expect(background, key).toMatchObject({ type: 'rect', fill: ISO_COLORS.white });
      expect(SIGN_FIELDS, key).not.toContain(background?.type === 'rect' && background.fill);
      expect(
        rest.some((p) => p.type === 'circle' && p.stroke !== undefined && p.r > 30),
        key
      ).toBe(false);
    }
  });
});
