import { parseTimeline, type Timeline, timelineBlocks } from '@ssm-usor/blog/timeline';

export { timelineFence } from '@ssm-usor/blog/timeline';

interface Span {
  from: number;
  to: number;
}

// Spans that only touch at a step share a lane; shorter spans sit nearest the line so a long one
// arches over them.
export function assignLanes(spans: readonly Span[]): number[] {
  const order = spans
    .map((span, index) => ({ ...span, index }))
    .sort((a, b) => a.to - a.from - (b.to - b.from) || a.from - b.from);
  const lanes: Span[][] = [];
  const assigned = new Array<number>(spans.length);
  for (const span of order) {
    let lane = lanes.findIndex((taken) =>
      taken.every((other) => span.to <= other.from || other.to <= span.from)
    );
    if (lane === -1) lane = lanes.push([]) - 1;
    lanes[lane]!.push(span);
    assigned[span.index] = lane;
  }
  return assigned;
}

export interface TimelineLayout {
  lanes: number;
  steps: {
    label: string;
    detail?: string;
    highlighted: boolean;
    across: { column: string; row: string };
    down: { column: string; row: string };
  }[];
  spans: {
    label: string;
    range: string;
    lane: number;
    across: { column: string; labelRow: number; bracketRow: number };
    down: { bracketColumn: number; row: string; listRow: number };
  }[];
}

/**
 * Across, each step owns two grid columns and its dot sits on the line between them, so a span
 * runs between even column lines. Down, each step owns one row and a span's bracket is shifted
 * to the dots by margins in the stylesheet.
 */
export function layoutTimeline(timeline: Timeline): TimelineLayout {
  const lanes = assignLanes(timeline.spans);
  const laneCount = lanes.length ? Math.max(...lanes) + 1 : 0;
  const count = timeline.steps.length;
  const markerRow = 2 * laneCount + 1;
  const markerColumn = laneCount + 1;
  return {
    lanes: laneCount,
    steps: timeline.steps.map((step, index) => ({
      label: step.label,
      detail: step.detail,
      highlighted: timeline.highlight === index + 1,
      across: {
        column: `${2 * index + 1} / ${2 * index + 3}`,
        row: `${markerRow} / ${markerRow + 2}`,
      },
      down: { column: `${markerColumn} / ${markerColumn + 2}`, row: `${index + 1}` },
    })),
    spans: timeline.spans.map((span, index) => {
      const lane = lanes[index]!;
      const labelRow = 2 * (laneCount - 1 - lane) + 1;
      return {
        label: span.label,
        range: `${timeline.steps[span.from - 1]!.label} – ${timeline.steps[span.to - 1]!.label}`,
        lane,
        across: { column: `${2 * span.from} / ${2 * span.to}`, labelRow, bracketRow: labelRow + 1 },
        down: {
          bracketColumn: laneCount - lane,
          row: `${span.from} / ${span.to}`,
          listRow: count + 1 + index,
        },
      };
    }),
  };
}

const escapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => escapes[char]!);

function figureStyle({ lanes, steps }: TimelineLayout): string {
  const across = `repeat(${2 * steps.length}, minmax(0, 1fr))`;
  const down = [...Array<string>(lanes).fill('14px'), '24px', 'minmax(0, 1fr)'].join(' ');
  return [
    `--across:${across}`,
    `--down:${down}`,
    `--axis-row:${2 * lanes + 1}`,
    `--axis-column:${lanes + 1}`,
    `--axis-rows:1 / ${steps.length + 1}`,
  ].join(';');
}

export function timelineHtml(timeline: Timeline): string {
  const layout = layoutTimeline(timeline);
  const spans = layout.spans
    .map(
      (span) =>
        `<p class="tl-span" style="--hc:${span.across.column};--hr:${span.across.labelRow};--vr:${span.down.listRow}"><span class="tl-range">${escape(span.range)}: </span>${escape(span.label)}</p>` +
        `<span class="tl-bracket" aria-hidden="true" style="--hc:${span.across.column};--hr:${span.across.bracketRow};--vc:${span.down.bracketColumn};--vr:${span.down.row}"></span>`
    )
    .join('');
  const steps = layout.steps
    .map(
      (step) =>
        `<li class="tl-step${step.highlighted ? ' tl-now' : ''}" style="--hc:${step.across.column};--hr:${step.across.row};--vc:${step.down.column};--vr:${step.down.row}"><span class="tl-dot" aria-hidden="true"></span><span class="tl-text"><strong>${escape(step.label)}</strong>${step.detail ? `<span>${escape(step.detail)}</span>` : ''}</span></li>`
    )
    .join('');
  return (
    `<figure class="tl" style="${figureStyle(layout)}">` +
    `<div class="tl-chart">${spans}<span class="tl-axis" aria-hidden="true"></span><ol class="tl-steps">${steps}</ol></div>` +
    `<figcaption>${escape(timeline.caption)}</figcaption></figure>`
  );
}

export function postTimelines(slug: string, markdown: string): Timeline[] {
  return timelineBlocks(markdown).map((block, index) => {
    const result = parseTimeline(block);
    if (result.ok) return result.timeline;
    throw new Error(
      `Blog post "${slug}": timeline ${index + 1} does not match its format:\n- ${result.errors.join('\n- ')}`
    );
  });
}
