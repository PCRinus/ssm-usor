import { SaxesParser } from 'saxes';

export const drawingWidths = { wide: 680, narrow: 360 } as const;
export type Variant = keyof typeof drawingWidths;
export const variants = Object.keys(drawingWidths) as Variant[];

export const maxDrawingHeight: Record<Variant, number> = { wide: 1200, narrow: 1800 };
export const minFontSize: Record<Variant, number> = { wide: 14, narrow: 13 };
export const maxSvgBytes = 60_000;

// The marketing site sanitizes again at build with the same allowlist. title and desc are allowed
// but dropped with their words, so no text reaches the page that the legal review did not read.
export const allowedElements = new Set([
  'svg',
  'g',
  'defs',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'marker',
  'use',
]);
const droppedElements = new Set(['title', 'desc']);
const textElements = new Set(['text', 'tspan']);

export const allowedAttributes = new Set([
  'id',
  'viewBox',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'dx',
  'dy',
  'width',
  'height',
  'd',
  'points',
  'transform',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'opacity',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'clip-path',
  'clip-rule',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'offset',
  'stop-color',
  'stop-opacity',
  'clipPathUnits',
  'preserveAspectRatio',
  'href',
  'vector-effect',
  'paint-order',
]);

export class SvgRejected extends Error {
  override name = 'SvgRejected';
}

type Node = { name: string; attributes: [string, string][]; children: (Node | string)[] };

const idPattern = /^[A-Za-z][\w-]{0,63}$/;
const localUrl = /url\(\s*#([A-Za-z][\w-]{0,63})\s*\)/g;

function parse(svg: string): Node {
  const parser = new SaxesParser({ xmlns: false });
  const stack: Node[] = [];
  let root: Node | null = null;
  parser.on('doctype', () => {
    throw new SvgRejected('it declares a DOCTYPE');
  });
  parser.on('processinginstruction', () => {
    throw new SvgRejected('it holds a processing instruction');
  });
  parser.on('opentag', (tag) => {
    const node: Node = {
      name: tag.name,
      attributes: Object.entries(tag.attributes as Record<string, string>),
      children: [],
    };
    if (stack.length === 0) {
      if (root) throw new SvgRejected('it has more than one root element');
      root = node;
    } else {
      stack.at(-1)!.children.push(node);
    }
    stack.push(node);
  });
  parser.on('closetag', () => {
    stack.pop();
  });
  const text = (value: string) => {
    if (stack.length > 0) stack.at(-1)!.children.push(value);
  };
  parser.on('text', text);
  parser.on('cdata', text);
  try {
    parser.write(svg).close();
  } catch (error) {
    if (error instanceof SvgRejected) throw error;
    throw new SvgRejected(
      `it is not well-formed XML (${error instanceof Error ? error.message.split('\n')[0] : String(error)})`
    );
  }
  if (!root) throw new SvgRejected('it has no root element');
  return root;
}

export type SanitizeOptions = { variant: Variant; idPrefix: string };

export type SanitizedSvg = {
  svg: string;
  height: number;
  // Each <text> element's words, in document order.
  texts: string[];
  smallText: { text: string; size: number }[];
  dropped: string[];
};

function viewBoxHeight(value: string | undefined, variant: Variant) {
  const width = drawingWidths[variant];
  const numbers = (value ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (numbers.length !== 4 || numbers.some((number) => !Number.isFinite(number))) {
    throw new SvgRejected(`its viewBox „${value ?? ''}” is not four numbers`);
  }
  const [minX, minY, w, h] = numbers as [number, number, number, number];
  if (minX !== 0 || minY !== 0 || w !== width) {
    throw new SvgRejected(`its viewBox must be „0 0 ${width} <height>”, not „${value}”`);
  }
  if (h <= 0 || h > maxDrawingHeight[variant]) {
    throw new SvgRejected(`its height ${h} is outside 1–${maxDrawingHeight[variant]}`);
  }
  return h;
}

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const fontSizeOf = (value: string) => {
  const match = /^\s*([\d.]+)\s*(px)?\s*$/.exec(value);
  return match ? Number(match[1]) : null;
};

export function sanitizeSvg(input: string, { variant, idPrefix }: SanitizeOptions): SanitizedSvg {
  if (Buffer.byteLength(input, 'utf8') > maxSvgBytes) {
    throw new SvgRejected(`it is larger than ${maxSvgBytes / 1000} KB`);
  }
  const root = parse(input.trim());
  if (root.name !== 'svg') throw new SvgRejected(`its root is <${root.name}>, not <svg>`);
  const height = viewBoxHeight(root.attributes.find(([name]) => name === 'viewBox')?.[1], variant);
  const dropped = new Set<string>();
  const texts: string[] = [];
  const smallText: SanitizedSvg['smallText'] = [];
  const defined = definedIds(root);
  const localId = (id: string) => `${idPrefix}-${id}`;
  // A reference to an id the drawing lacks would reach the page's own ids once it is inlined.
  const reference = (node: Node, id: string) => {
    if (!defined.has(id)) throw new SvgRejected(`<${node.name}> refers to #${id}, which it lacks`);
    return localId(id);
  };

  function attributesOf(node: Node, isRoot: boolean): [string, string][] {
    const kept: [string, string][] = [];
    let linked = false;
    for (const [rawName, value] of node.attributes) {
      if (/^on/i.test(rawName)) throw new SvgRejected(`<${node.name}> has an ${rawName} handler`);
      const name = rawName === 'xlink:href' ? 'href' : rawName;
      if (name === 'href') {
        const target = /^#([A-Za-z][\w-]{0,63})$/.exec(value.trim());
        if (!target || node.name !== 'use') {
          throw new SvgRejected(`<${node.name}> links to „${value}”, not to an id of its own`);
        }
        const id = reference(node, target[1]!);
        if (!linked) kept.push(['href', `#${id}`]);
        linked = true;
        continue;
      }
      if (/url\s*\(/i.test(value.replace(localUrl, ''))) {
        throw new SvgRejected(`<${node.name}> ${name} points outside the drawing: „${value}”`);
      }
      if (/[\\@]|expression\s*\(|javascript:|data:/i.test(value)) {
        throw new SvgRejected(`<${node.name}> ${name} holds more than a drawing value: „${value}”`);
      }
      if (rawName === 'xmlns' || rawName === 'xmlns:xlink' || name === 'font-family') continue;
      if (isRoot && (name === 'width' || name === 'height' || name === 'viewBox')) continue;
      if (!allowedAttributes.has(name)) {
        dropped.add(`the ${rawName} attribute`);
        continue;
      }
      if (name === 'id') {
        if (!idPattern.test(value)) {
          dropped.add(`the id „${value}”`);
          continue;
        }
        kept.push(['id', localId(value)]);
        continue;
      }
      kept.push([name, value.replace(localUrl, (_, id: string) => `url(#${reference(node, id)})`)]);
    }
    return kept;
  }

  function serialize(node: Node, fontSize: number, depth: number, inText: boolean): string {
    if (!allowedElements.has(node.name)) {
      throw new SvgRejected(`it holds a <${node.name}> element`);
    }
    const isRoot = depth === 0;
    if (!isRoot && node.name === 'svg') throw new SvgRejected('it nests an <svg>');
    const attributes = attributesOf(node, isRoot);
    const ownSize = node.attributes.find(([name]) => name === 'font-size')?.[1];
    const size = (ownSize === undefined ? null : fontSizeOf(ownSize)) ?? fontSize;
    const isText = textElements.has(node.name);
    if (isText && !inText) {
      const words = textOf(node).replace(/\s+/g, ' ').trim();
      if (words) {
        texts.push(words);
        if (size < minFontSize[variant]) smallText.push({ text: words, size });
      }
    }
    const open = isRoot
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${drawingWidths[variant]} ${height}" font-family="inherit"`
      : `<${node.name}`;
    const head = `${open}${attributes.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join('')}`;
    const parts: string[] = [];
    for (const child of node.children) {
      if (typeof child === 'string') {
        if (isText) parts.push(escapeText(child.replace(/\s+/g, ' ')));
        else if (child.trim()) dropped.add('text outside <text>');
        continue;
      }
      if (droppedElements.has(child.name)) {
        dropped.add(`<${child.name}>`);
        continue;
      }
      if (isText && child.name !== 'tspan') {
        throw new SvgRejected(`<${node.name}> holds a <${child.name}>`);
      }
      parts.push(serialize(child, size, depth + 1, isText || inText));
    }
    if (parts.length === 0) return `${head}/>`;
    if (isText || inText) return `${head}>${parts.join('')}</${node.name}>`;
    const indent = '  '.repeat(depth + 1);
    return `${head}>\n${parts.map((part) => `${indent}${part}`).join('\n')}\n${'  '.repeat(depth)}</${node.name}>`;
  }

  const svg = `${serialize(root, 16, 0, false)}\n`;
  if (Buffer.byteLength(svg, 'utf8') > maxSvgBytes) {
    throw new SvgRejected(`it is larger than ${maxSvgBytes / 1000} KB`);
  }
  return { svg, height, texts, smallText, dropped: [...dropped] };
}

function definedIds(root: Node) {
  const ids = new Set<string>();
  const visit = (node: Node) => {
    if (droppedElements.has(node.name)) return;
    const id = node.attributes.find(([name]) => name === 'id')?.[1];
    if (id !== undefined && idPattern.test(id)) {
      if (ids.has(id)) throw new SvgRejected(`it defines the id „${id}” twice`);
      ids.add(id);
    }
    for (const child of node.children) if (typeof child !== 'string') visit(child);
  };
  visit(root);
  return ids;
}

function textOf(node: Node): string {
  return node.children
    .map((child) => (typeof child === 'string' ? child : ` ${textOf(child)} `))
    .join('');
}
