import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { markdownToMdast } from 'satteri';

import { cleanDrawing, UnsafeDrawingError } from './drawingSvg';

export const drawingFolder = '../../assets/blog/posts/';

export interface DrawingImage {
  url: string;
  alt?: string | null;
  title?: string | null;
}

export interface Drawing {
  name: string;
  alt: string;
  caption?: string;
  wide: string;
  narrow?: string;
}

const escapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => escapes[char]!);

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function drawingName(slug: string, url: string): string | null {
  const pattern = new RegExp(`^${escapeRegExp(drawingFolder)}(${escapeRegExp(slug)}-\\d)\\.svg$`);
  return pattern.exec(url)?.[1] ?? null;
}

function postError(slug: string, file: string, reason: string) {
  return new Error(`Blog post "${slug}": drawing ${file}: ${reason}`);
}

function readSvg(slug: string, path: string, idPrefix: string): string {
  const file = basename(path);
  if (!existsSync(path)) throw postError(slug, file, 'the file does not exist');
  try {
    return cleanDrawing(readFileSync(path, 'utf8'), idPrefix).svg;
  } catch (error) {
    if (error instanceof UnsafeDrawingError) throw postError(slug, file, error.message);
    throw error;
  }
}

export function readDrawing(postFile: string, slug: string, image: DrawingImage): Drawing | null {
  const name = drawingName(slug, image.url);
  if (!name) return null;
  const alt = image.alt?.trim();
  if (!alt) throw postError(slug, `${name}.svg`, 'the drawing has no alt text');
  const wide = resolve(dirname(postFile), image.url);
  const narrow = wide.replace(/\.svg$/, '-narrow.svg');
  return {
    name,
    alt,
    caption: image.title?.trim() || undefined,
    wide: readSvg(slug, wide, `${name}--w`),
    narrow: existsSync(narrow) ? readSvg(slug, narrow, `${name}--n`) : undefined,
  };
}

function marked(svg: string, className: string): string {
  return svg.replace(/^<svg/, `<svg class="${className}" aria-hidden="true"`);
}

// The name sits on the wrapper, not the figure: role="img" makes its children presentational,
// and on the figure it would hide the caption, which names the articles the drawing rests on.
export function drawingHtml(drawing: Drawing): string {
  const art = drawing.narrow
    ? marked(drawing.wide, 'drawing-wide') + marked(drawing.narrow, 'drawing-narrow')
    : marked(drawing.wide, 'drawing-only');
  const caption = drawing.caption ? `<figcaption>${escape(drawing.caption)}</figcaption>` : '';
  return `<figure class="drawing"><div class="drawing-art" role="img" aria-label="${escape(drawing.alt)}">${art}</div>${caption}</figure>`;
}

interface Node {
  type: string;
  value?: string;
  url?: string;
  alt?: string | null;
  title?: string | null;
  children?: Node[];
}

interface VisitContext {
  replaceNode(node: Node, replacement: { type: 'html'; value: string }): void;
}

function soleImage(paragraph: Node): (Node & { url: string }) | null {
  const [image, ...rest] = (paragraph.children ?? []).filter(
    (child) => !(child.type === 'text' && !child.value?.trim())
  );
  return rest.length === 0 && image?.type === 'image' && image.url
    ? { ...image, url: image.url }
    : null;
}

export function drawingsPlugin({ fileURL }: { fileURL: URL | undefined }) {
  const postFile = fileURL ? fileURLToPath(fileURL) : undefined;
  const slug = postFile ? basename(postFile, '.md') : undefined;
  return {
    name: 'blog-drawings',
    paragraph(node: Node, ctx: VisitContext) {
      if (!postFile || !slug) return;
      const image = soleImage(node);
      const drawing = image && readDrawing(postFile, slug, image);
      if (drawing) ctx.replaceNode(node, { type: 'html', value: drawingHtml(drawing) });
    },
  };
}

function drawingImages(markdown: string): (Node & { url: string })[] {
  const images: (Node & { url: string })[] = [];
  const walk = (node: Node) => {
    const image = node.type === 'paragraph' ? soleImage(node) : null;
    if (image?.url.endsWith('.svg')) images.push(image);
    node.children?.forEach(walk);
  };
  walk(markdownToMdast(markdown) as Node);
  return images;
}

export function postDrawings(postFile: string, slug: string, markdown: string): Drawing[] {
  return drawingImages(markdown).flatMap((image) => readDrawing(postFile, slug, image) ?? []);
}

// Astro keeps a post's rendered HTML until the Markdown file changes, so a post's digest takes in
// the drawings it names too: otherwise a redrawn or unsafe SVG would ship the old rendering.
export function withDrawings(postDirectory: string, markdown: string): string {
  const files = drawingImages(markdown).flatMap(({ url }) => {
    const wide = resolve(postDirectory, url);
    return [wide, wide.replace(/\.svg$/, '-narrow.svg')];
  });
  return [
    markdown,
    ...files.map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : '')),
  ].join('\0');
}
