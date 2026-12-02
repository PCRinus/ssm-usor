import { XMLParser, XMLValidator } from 'fast-xml-parser';

const elements = new Set([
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

// The frame gives the drawing its accessible name, so a title or description inside would only
// add a hover tooltip.
const droppedElements = new Set(['title', 'desc']);

const attributes = new Set([
  'id',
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
  'fr',
  'width',
  'height',
  'd',
  'points',
  'viewBox',
  'preserveAspectRatio',
  'transform',
  'dx',
  'dy',
  'rotate',
  'textLength',
  'lengthAdjust',
  'pathLength',
  'offset',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'stop-color',
  'stop-opacity',
  'clipPathUnits',
  'clip-path',
  'clip-rule',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient',
  'marker-start',
  'marker-mid',
  'marker-end',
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
  'color',
  'display',
  'visibility',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'word-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'text-decoration',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'text-rendering',
  'xml:space',
]);

const referenceAttributes = new Set(['href', 'xlink:href']);
const referencingElements = new Set(['use', 'linearGradient', 'radialGradient']);

// Accepted because models and editors write them, but dropped: the page sets the drawing's size,
// name and namespace itself, and a class would let the site's stylesheet reach into the drawing.
const droppedAttributes = new Set(['class', 'role', 'focusable', 'version']);
const rootOnlyAttributes = new Set(['xmlns', 'xmlns:xlink']);

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  allowBooleanAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  commentPropName: '#comment',
  cdataPropName: '#cdata',
  processEntities: true,
  htmlEntities: false,
  ignoreDeclaration: false,
  ignorePiTags: false,
});

type XmlNode = Record<string, unknown> & { ':@'?: Record<string, string> };

export class UnsafeDrawingError extends Error {}

function fail(reason: string): never {
  throw new UnsafeDrawingError(reason);
}

const localUrl = /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/gi;

function checkValue(element: string, name: string, value: string) {
  const urls = value.match(/url\s*\(/gi)?.length ?? 0;
  const local = value.match(localUrl)?.length ?? 0;
  if (urls !== local) fail(`<${element}> ${name} points outside the drawing: ${value}`);
  if (/[\\@]|expression\s*\(|javascript:|data:/i.test(value)) {
    fail(`<${element}> ${name} carries something other than a drawing value: ${value}`);
  }
}

function checkAttribute(element: string, name: string, value: string, root: boolean) {
  if (/^on/i.test(name)) fail(`<${element}> has an event handler, ${name}`);
  if (referenceAttributes.has(name)) {
    if (!referencingElements.has(element)) fail(`<${element}> may not carry ${name}`);
    if (!/^#[^\s#]+$/.test(value))
      fail(`<${element}> ${name} is not a reference inside the drawing: ${value}`);
    return;
  }
  if (rootOnlyAttributes.has(name)) {
    if (!root) fail(`<${element}> declares a namespace, ${name}`);
    return;
  }
  if (droppedAttributes.has(name) || /^aria-/.test(name)) return;
  if (!attributes.has(name))
    fail(`<${element}> has an attribute a plain drawing does not need, ${name}`);
  checkValue(element, name, value);
}

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (text: string) => escapeText(text).replace(/"/g, '&quot;');

function tagOf(node: XmlNode): string {
  const keys = Object.keys(node).filter((key) => key !== ':@');
  if (keys.length !== 1) fail('the drawing could not be read as one tree');
  return keys[0]!;
}

interface Found {
  ids: Set<string>;
  references: Set<string>;
}

function check(node: XmlNode, root: boolean, found: Found) {
  const tag = tagOf(node);
  if (tag === '#text') return;
  if (tag === '#comment') return;
  if (tag === '#cdata') fail('the drawing has a CDATA section');
  if (tag.startsWith('?') || tag.startsWith('!'))
    fail(`the drawing has a processing instruction, ${tag}`);
  if (!elements.has(tag)) fail(`the drawing has a <${tag}> element`);
  if (root !== (tag === 'svg'))
    fail(root ? `the drawing's root is <${tag}>, not <svg>` : 'the drawing nests an <svg>');
  const attrs = node[':@'] ?? {};
  for (const [name, value] of Object.entries(attrs)) {
    checkAttribute(tag, name, String(value), root);
    if (referenceAttributes.has(name)) found.references.add(String(value).slice(1));
    for (const [, , id] of String(value).matchAll(localUrl)) found.references.add(id!);
  }
  if (attrs.id !== undefined) {
    const id = String(attrs.id);
    if (found.ids.has(id)) fail(`the drawing uses the id "${id}" twice`);
    found.ids.add(id);
  }
  for (const child of node[tag] as XmlNode[]) check(child, false, found);
}

function rewriteReferences(value: string, prefix: string): string {
  return value.replace(localUrl, (_, _quote: string, id: string) => `url(#${prefix}${id})`);
}

const textElements = new Set(['text', 'tspan']);

function serialize(node: XmlNode, parent: string | null, prefix: string): string {
  const tag = tagOf(node);
  const root = parent === null;
  if (tag === '#text') {
    const text = String(node[tag]);
    return textElements.has(parent ?? '') || text.trim() ? escapeText(text) : '';
  }
  if (tag === '#comment' || droppedElements.has(tag)) return '';
  const parts: string[] = [];
  for (const [name, raw] of Object.entries(node[':@'] ?? {})) {
    const value = String(raw);
    if (droppedAttributes.has(name) || rootOnlyAttributes.has(name) || /^aria-/.test(name))
      continue;
    if (root && (name === 'width' || name === 'height')) continue;
    if (name === 'id') {
      parts.push(`id="${escapeAttribute(prefix + value)}"`);
    } else if (referenceAttributes.has(name)) {
      parts.push(`href="${escapeAttribute(`#${prefix}${value.slice(1)}`)}"`);
    } else {
      parts.push(`${name}="${escapeAttribute(rewriteReferences(value, prefix))}"`);
    }
  }
  const children = (node[tag] as XmlNode[]).map((child) => serialize(child, tag, prefix));
  return `<${[tag, ...parts].join(' ')}>${children.join('')}</${tag}>`;
}

// Ids are prefixed because the wide and narrow drawings sit in one document, and a shared id would
// make one drawing's arrows or gradients come from the other, hidden one.
export function cleanDrawing(source: string, idPrefix: string): { svg: string; viewBox: string } {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) fail('the drawing declares a document type or entities');
  const valid = XMLValidator.validate(source);
  if (valid !== true)
    fail(`the drawing is not well-formed XML: ${valid.err.msg} (line ${valid.err.line})`);
  const top = (parser.parse(source) as XmlNode[]).filter((node) => {
    const tag = tagOf(node);
    return tag !== '?xml' && tag !== '#comment' && !(tag === '#text' && !String(node[tag]).trim());
  });
  if (top.length !== 1) fail('the drawing has more than one root element');
  const [svg] = top as [XmlNode];
  const found: Found = { ids: new Set(), references: new Set() };
  check(svg, true, found);
  for (const id of found.references) {
    if (!found.ids.has(id)) fail(`the drawing points to "#${id}", which it does not define`);
  }
  const viewBox = svg[':@']?.viewBox;
  if (!viewBox) fail('the drawing has no viewBox, so it cannot scale to its frame');
  return { svg: serialize(svg, null, `${idPrefix}-`), viewBox };
}
