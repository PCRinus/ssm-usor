import { parseTimeline, type Timeline } from '@ssm-usor/blog/timeline';
import { describe, expect, it } from 'vitest';

import { assignLanes, layoutTimeline, postTimelines, timelineHtml } from './timeline';

const accreditation = `steps:
  - label: Anunțul
    detail: comisiei
  - label: Trimiți dosarul
    detail: prin poștă, cu confirmare
  - label: Întrunirea
    detail: comisiei
  - label: Certificatul
    detail: îți este trimis prin poștă
highlight: 3
spans:
  - from: 1
    to: 3
    label: cel puțin 15 zile înainte
  - from: 2
    to: 3
    label: cel puțin 10 zile înainte
  - from: 3
    to: 4
    label: în 10 zile de la întrunire
caption: De la anunțul comisiei la certificat, după art. 38 și 39 din norme.
`;

function parsed(source: string): Timeline {
  const result = parseTimeline(source);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.timeline;
}

const overlaps = (a: { from: number; to: number }, b: { from: number; to: number }) =>
  a.from < b.to && b.from < a.to;

function* everySpanSet(steps: number) {
  const spans: { from: number; to: number }[] = [];
  for (let from = 1; from < steps; from++) {
    for (let to = from + 1; to <= steps; to++) spans.push({ from, to });
  }
  for (const a of spans) {
    yield [a];
    for (const b of spans) {
      yield [a, b];
      for (const c of spans) yield [a, b, c];
    }
  }
}

describe('assignLanes', () => {
  it('draws the accreditation timeline as on the canvas: the long span above two that touch', () => {
    expect(assignLanes(parsed(accreditation).spans)).toEqual([1, 0, 0]);
  });

  it('never puts two overlapping spans in one lane, for any valid timeline', () => {
    for (let steps = 2; steps <= 6; steps++) {
      for (const spans of everySpanSet(steps)) {
        const lanes = assignLanes(spans);
        const used = new Set(lanes);
        expect(used.size).toBe(Math.max(...lanes) + 1);
        spans.forEach((a, i) =>
          spans.forEach((b, j) => {
            if (i < j && lanes[i] === lanes[j]) expect(overlaps(a, b)).toBe(false);
          })
        );
        const maxOverlap = Math.max(
          ...spans.map((a) => spans.filter((b) => b === a || overlaps(a, b)).length)
        );
        expect(used.size).toBeLessThanOrEqual(maxOverlap);
      }
    }
  });
});

describe('layoutTimeline', () => {
  it('runs each span between the dots of its steps, with lanes stacked above the line', () => {
    const layout = layoutTimeline(parsed(accreditation));
    expect(layout.lanes).toBe(2);
    expect(layout.steps.map((step) => step.across.column)).toEqual([
      '1 / 3',
      '3 / 5',
      '5 / 7',
      '7 / 9',
    ]);
    expect(layout.steps.map((step) => step.highlighted)).toEqual([false, false, true, false]);
    expect(layout.spans.map((span) => span.across)).toEqual([
      { column: '2 / 6', labelRow: 1, bracketRow: 2 },
      { column: '4 / 6', labelRow: 3, bracketRow: 4 },
      { column: '6 / 8', labelRow: 3, bracketRow: 4 },
    ]);
    expect(layout.steps[0]!.across.row).toBe('5 / 7');
    expect(layout.spans.map((span) => span.down)).toEqual([
      { bracketColumn: 1, row: '1 / 3', listRow: 5 },
      { bracketColumn: 2, row: '2 / 3', listRow: 6 },
      { bracketColumn: 2, row: '3 / 4', listRow: 7 },
    ]);
    expect(layout.spans[0]!.range).toBe('Anunțul – Întrunirea');
  });

  it('keeps every element inside the grid for any valid timeline', () => {
    for (let steps = 2; steps <= 6; steps++) {
      for (const spans of everySpanSet(steps)) {
        const timeline: Timeline = {
          steps: Array.from({ length: steps }, (_, i) => ({ label: `Pasul ${i + 1}` })),
          spans: spans.map((span) => ({ ...span, label: 'termen' })),
          caption: 'Legenda.',
        };
        const layout = layoutTimeline(timeline);
        const axisRow = 2 * layout.lanes + 1;
        for (const span of layout.spans) {
          const [start, end] = span.across.column.split(' / ').map(Number);
          expect(start).toBeGreaterThanOrEqual(2);
          expect(end).toBeLessThanOrEqual(2 * steps);
          expect(span.across.bracketRow).toBeLessThan(axisRow);
          expect(span.down.bracketColumn).toBeGreaterThanOrEqual(1);
          expect(span.down.bracketColumn).toBeLessThanOrEqual(layout.lanes);
          expect(span.down.listRow).toBeGreaterThan(steps);
        }
      }
    }
  });
});

describe('timelineHtml', () => {
  it('escapes the text it was given', () => {
    const html = timelineHtml(
      parsed('steps:\n  - label: "<b>A</b>"\n  - label: B & C\ncaption: "Art. 1 \\"x\\""\n')
    );
    expect(html).toContain('&lt;b&gt;A&lt;/b&gt;');
    expect(html).toContain('B &amp; C');
    expect(html).toContain('Art. 1 &quot;x&quot;');
  });
});

describe('postTimelines', () => {
  it('names the post and the errors of a block that does not match the format', () => {
    const body = '```timeline\nsteps:\n  - label: A\ncaption: X\n```\n';
    expect(() => postTimelines('abilitarea', body)).toThrow(/Blog post "abilitarea".*\n- steps/);
  });

  it('reads a valid block', () => {
    expect(postTimelines('abilitarea', `\`\`\`timeline\n${accreditation}\`\`\`\n`)).toHaveLength(1);
  });
});
