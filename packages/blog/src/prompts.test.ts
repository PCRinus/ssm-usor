import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parseTimeline, timelineBlocks, timelineLimits } from './timeline';

const writer = readFileSync(new URL('../prompts/writer.md', import.meta.url), 'utf8');

describe("the writer's timeline instructions", () => {
  it('show one example that matches the format', () => {
    const blocks = timelineBlocks(writer);
    expect(blocks).toHaveLength(1);
    expect(parseTimeline(blocks[0]!)).toMatchObject({ ok: true });
  });

  it('state the limits the format enforces', () => {
    expect(writer).toContain(`${timelineLimits.minSteps} to ${timelineLimits.maxSteps} steps`);
    expect(writer).toContain(`at most ${timelineLimits.maxSpans}. Each runs`);
    expect(writer).toContain(`A \`label\` has at most ${timelineLimits.label} characters`);
    expect(writer).toContain(`\`detail\` at most ${timelineLimits.detail}`);
    expect(writer).toContain(`(at most ${timelineLimits.spanLabel} characters)`);
    expect(writer).toContain(`required, at most ${timelineLimits.caption} characters`);
  });
});
