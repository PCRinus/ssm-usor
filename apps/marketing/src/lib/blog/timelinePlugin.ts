import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTimeline } from '@ssm-usor/blog/timeline';

import { timelineFence, timelineHtml } from './timeline';

interface CodeNode {
  lang?: string | null;
  value: string;
}

interface VisitContext {
  replaceNode(node: CodeNode, replacement: { type: 'html'; value: string }): void;
}

export function timelinePlugin({ fileURL }: { fileURL: URL | undefined }) {
  const slug = fileURL ? basename(fileURLToPath(fileURL), '.md') : 'unknown';
  return {
    name: 'blog-timeline',
    code(node: CodeNode, ctx: VisitContext) {
      if (node.lang !== timelineFence) return;
      const result = parseTimeline(node.value);
      if (!result.ok) {
        throw new Error(
          `Blog post "${slug}": a timeline does not match its format:\n- ${result.errors.join('\n- ')}`
        );
      }
      ctx.replaceNode(node, { type: 'html', value: timelineHtml(result.timeline) });
    },
  };
}
