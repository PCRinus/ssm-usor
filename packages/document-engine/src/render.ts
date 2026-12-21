import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

import { fitColumnsToContent } from './content-widths';
import { hangDashLines } from './dash-lines';
import { flowingRows, keepTablesTogether } from './table-keep';
import { isTextPart, replaceText } from './text';
import { fillTableOfContents } from './toc';

// Merges data into a Word template (ADR 005). Templates carry `{{ }}` placeholders:
//
//   {{client.legalName}}                       a value, by dotted path
//   {{#firstAiders}} … {{name}} … {{/firstAiders}}   a repeated block. With both tags in one
//                                              table row it repeats the row; with each tag
//                                              alone in its own paragraph it repeats the
//                                              paragraphs between them; otherwise inline
//   {{#flag}} … {{/flag}}                      once for true, a text or an object; never for
//                                              false, null or an empty list
//   {{^plan}} … {{/plan}}                      once for false, null or an empty list
//   {{.}}                                      the current item of a list of strings
//   {{$index}}                                 the item's number in its list, from 1
//   {{#$last}} … {{/$last}}                    only for the last item of its list, so the
//                                              last item can end with a full stop
//
// A placeholder without a value is an error, never a blank: a generated document must not
// leave a gap where a name belongs.

export type TemplateData = Record<string, unknown>;

export type PathSegment = string | number;

export type TemplateRead =
  | { path: readonly PathSegment[]; kind: 'value' }
  | { path: readonly PathSegment[]; kind: 'object' }
  | { path: readonly PathSegment[]; kind: 'array' };

/** `missing` lists the placeholders without a value; `missingPaths` gives their candidate data paths. */
export class TemplateError extends Error {
  constructor(
    message: string,
    readonly missing: string[] = [],
    readonly missingPaths: string[] = missing
  ) {
    super(message);
    this.name = 'TemplateError';
  }
}

interface ScopeContext {
  scopeList: unknown[];
  scopePath: string[];
  // docxtemplater passes scopeTypes at runtime (scope-manager.js) though its .d.ts omits it.
  scopeTypes?: (string | boolean)[];
  scopePathItem: number[];
}

interface ParserContext extends ScopeContext {
  scopePathLength: number[];
  num: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const arrayIndexPattern = /^(0|[1-9]\d*)$/;

function lookupWithPath(
  scope: unknown,
  keys: readonly string[]
): {
  value: unknown;
  segments: PathSegment[];
  arrayLength?: true;
  blocked?: { segments: PathSegment[]; kind: 'value' | 'array' };
} {
  let value = scope;
  const segments: PathSegment[] = [];
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index]!;
    if (value === null) {
      return {
        value: undefined,
        segments: [],
        blocked: segments.length > 0 ? { segments, kind: 'value' } : undefined,
      };
    }
    if (typeof value !== 'object') return { value: undefined, segments: [] };
    if (Array.isArray(value)) {
      if (key === 'length' && index === keys.length - 1) {
        return { value: value.length, segments, arrayLength: true };
      }
      if (!arrayIndexPattern.test(key)) return { value: undefined, segments: [] };
      const numeric = Number(key);
      if (numeric >= value.length) {
        return {
          value: undefined,
          segments: [],
          blocked: segments.length > 0 ? { segments, kind: 'array' } : undefined,
        };
      }
      value = value[numeric];
      segments.push(numeric);
    } else {
      value = (value as Record<string, unknown>)[key];
      segments.push(key);
    }
  }
  return { value, segments };
}

function lookup(scope: unknown, path: string[]): unknown {
  return lookupWithPath(scope, path).value;
}

// Replays `scopeList` from the root to `targetNum`. Boolean, text and inverted sections push
// their enclosing scope again without descending into a child, so `scopePath` alone cannot be
// joined into a data path.
function scopePathAt(context: ScopeContext, targetNum: number): PathSegment[] {
  const paths: PathSegment[][] = [[]];
  for (let level = 1; level <= targetNum; level++) {
    const step = level - 1;
    const type = context.scopeTypes?.[step];
    const scope = context.scopeList[level];
    if (type !== 'object' && type !== 'array') {
      paths.push(paths[level - 1]!);
      continue;
    }
    const tag = context.scopePath[step]!.trim();
    if (tag === '.') {
      const parent = paths[level - 1]!;
      paths.push(type === 'array' ? [...parent, context.scopePathItem[step]!] : parent);
      continue;
    }
    const keys = tag.split('.');
    let resolved: PathSegment[] | null = null;
    for (let parent = level - 1; parent >= 0; parent--) {
      const { value, segments } = lookupWithPath(context.scopeList[parent], keys);
      if (value == null) continue;
      if (type === 'object' && value === scope) {
        resolved = [...paths[parent]!, ...segments];
        break;
      }
      if (
        type === 'array' &&
        Array.isArray(value) &&
        value[context.scopePathItem[step]!] === scope
      ) {
        resolved = [...paths[parent]!, ...segments, context.scopePathItem[step]!];
        break;
      }
    }
    paths.push(resolved ?? paths[level - 1]!);
  }
  return paths[targetNum]!;
}

function wildcardPath(segments: readonly PathSegment[]): string {
  let out = '';
  for (const segment of segments) {
    if (typeof segment === 'number') {
      out += '[]';
    } else {
      out = out ? `${out}.${segment}` : segment;
    }
  }
  return out;
}

// Attributes a missing tag to its data path(s) without blindly prefixing outer references with an
// enclosing loop (e.g. `fire.smoking.place` inside `{{#fire.workplaces}}`). When a dotted tag's
// first segment exists on an enclosing scope as a non-null object/array, attribute unambiguously to
// that innermost scope; otherwise return deduplicated candidates across all enclosing scopes.
function missingCandidatePaths(
  context: ScopeContext | undefined,
  keys: readonly string[]
): string[] {
  if (!context || context.scopeList.length === 0) return [keys.join('.')];
  if (keys.length > 1) {
    const head = keys[0]!;
    for (let level = context.scopeList.length - 1; level >= 0; level--) {
      const scope = context.scopeList[level];
      if (isPlainObject(scope) && head in scope && scope[head] != null) {
        return [wildcardPath([...scopePathAt(context, level), ...keys])];
      }
    }
  }
  const candidates = new Set<string>();
  for (let level = context.scopeList.length - 1; level >= 0; level--) {
    candidates.add(wildcardPath([...scopePathAt(context, level), ...keys]));
  }
  return [...candidates];
}

function readKey(path: readonly PathSegment[]): string {
  return JSON.stringify(path);
}

// docxtemplater's own parser reads one property name. This one reads a dotted path; where a
// scope has none, docxtemplater asks again with the next scope outwards, so a row of a list
// can still print the client. Context rows must use `null` rather than omitting an absent field
// so an outer fallback cannot hide a newly added inner key. It evaluates nothing, which is what
// Workers require: no `eval`, no `new Function`. `reads` collects every path that gave a value,
// and `used` its top-level names, which is what a document depends on.
const parserRecording = (
  used: Set<string>,
  reads: Map<string, TemplateRead>,
  missing: Set<string>,
  missingPaths: Set<string>
) => {
  const recordRead = (next: TemplateRead) => {
    if (next.path.length === 0) return;
    if (typeof next.path[0] === 'string') used.add(next.path[0]);
    const key = readKey(next.path);
    const existing = reads.get(key);
    // A value read subsumes a container read at the same path.
    if (!existing || (existing.kind !== 'value' && next.kind === 'value')) {
      reads.set(key, next);
    }
  };
  const record = (path: readonly PathSegment[], value: unknown, section: boolean) => {
    recordRead(
      section
        ? Array.isArray(value)
          ? { path, kind: 'array' }
          : isPlainObject(value)
            ? { path, kind: 'object' }
            : { path, kind: 'value' }
        : { path, kind: 'value' }
    );
  };
  return function parser(tag: string, options?: { tag?: { module?: string } }) {
    const path = tag.trim();
    const section = options?.tag?.module === 'loop';
    return {
      get(scope: unknown, context: ParserContext) {
        if (path === '.') {
          if (scope !== undefined) record(scopePathAt(context, context.num), scope, section);
          return scope;
        }
        if (path === '$index') return (context.scopePathItem.at(-1) ?? 0) + 1;
        if (path === '$last')
          return (context.scopePathItem.at(-1) ?? 0) + 1 === (context.scopePathLength.at(-1) ?? 1);
        const keys = path.split('.');
        const { value, segments, arrayLength, blocked } = lookupWithPath(scope, keys);
        if (value !== undefined) {
          const fullPath = [...scopePathAt(context, context.num), ...segments];
          if (arrayLength) {
            recordRead({ path: fullPath, kind: 'array' });
          } else {
            record(fullPath, value, section);
          }
        } else if (blocked) {
          recordRead({
            path: [...scopePathAt(context, context.num), ...blocked.segments],
            kind: blocked.kind,
          });
        }
        // The nullGetter cannot tell null, an empty value, from a name no scope has.
        if (
          section &&
          context.num === 0 &&
          context.scopeList.every((each) => lookup(each, keys) === undefined)
        ) {
          missing.add(path);
          for (const candidate of missingCandidatePaths(context, keys)) {
            missingPaths.add(candidate);
          }
        }
        return value;
      },
    };
  };
};

interface DocxtemplaterFailure {
  properties?: { errors?: { properties?: { explanation?: string; id?: string } }[] };
}

function explain(cause: unknown) {
  const errors = (cause as DocxtemplaterFailure).properties?.errors ?? [];
  const explanations = errors.map((error) => error.properties?.explanation).filter(Boolean);
  return explanations.length > 0
    ? explanations.join(' ')
    : cause instanceof Error
      ? cause.message
      : 'The template could not be read.';
}

/** Throws a `TemplateError` for a broken template or a missing value. */
export function renderDocument(template: Uint8Array, data: TemplateData): Uint8Array {
  return renderTemplate(template, data).document;
}

/**
 * Merges like `renderTemplate`, keeping the `PizZip` open so callers that post-process XML can
 * avoid an intermediate DEFLATE and re-inflate cycle.
 */
export function renderTemplateZip(
  template: Uint8Array,
  data: TemplateData
): { zip: PizZip; usedNames: string[]; reads: TemplateRead[] } {
  const missing = new Set<string>();
  const missingPaths = new Set<string>();
  const used = new Set<string>();
  const reads = new Map<string, TemplateRead>();
  let document: Docxtemplater;
  try {
    document = new Docxtemplater(new PizZip(template), {
      delimiters: { start: '{{', end: '}}' },
      // Loop tags alone in their paragraphs leave no empty paragraphs behind.
      paragraphLoop: true,
      linebreaks: true,
      // The default logs the data around an error, people's names included.
      errorLogging: false,
      // Otherwise a control character pasted into any value aborts the whole document.
      stripInvalidXMLChars: true,
      parser: parserRecording(used, reads, missing, missingPaths),
      nullGetter: (part: { value?: string; module?: string }, scopeManager?: ScopeContext) => {
        if (part.module === 'loop') return [];
        const tag = part.value ?? '?';
        missing.add(tag);
        for (const candidate of missingCandidatePaths(scopeManager, tag.trim().split('.'))) {
          missingPaths.add(candidate);
        }
        return '';
      },
    });
    document.render(data);
  } catch (cause) {
    throw new TemplateError(explain(cause));
  }
  if (missing.size > 0) {
    const names = [...missing].sort();
    throw new TemplateError(
      `The template has no value for: ${names.join(', ')}.`,
      names,
      [...missingPaths].sort()
    );
  }
  return {
    zip: tidy(document.getZip()),
    usedNames: [...used].sort(),
    reads: [...reads.values()],
  };
}

/**
 * Merges like `renderDocument`, and also says which top-level names and exact paths of the data
 * the template read: what the document depends on, so a caller can project its snapshot and tell
 * later whether it is out of date.
 */
export function renderTemplate(
  template: Uint8Array,
  data: TemplateData
): { document: Uint8Array; usedNames: string[]; reads: TemplateRead[] } {
  const { zip, usedNames, reads } = renderTemplateZip(template, data);
  return {
    document: zip.generate({ type: 'uint8array', compression: 'DEFLATE' }),
    usedNames,
    reads,
  };
}

// What only shows once values are in. A company name that ends in a full stop, closing a
// sentence, gives "S.R.L..": the template cannot know, so the engine drops the second one. An
// ellipsis is left alone.
const doubledFullStop = /(?<!\.)\.\.(?!\.)/;

function tidy(zip: PizZip) {
  for (const name of Object.keys(zip.files).filter(isTextPart)) {
    // The two full stops are often in different runs, so the XML cannot be searched for "..".
    const original = zip.file(name)!.asText();
    const replaced = replaceText(original, doubledFullStop, '.');
    if (replaced !== original) zip.file(name, replaced);
  }
  const body = zip.file('word/document.xml');
  if (body) {
    const original = body.asText();
    const formatted = keepTablesTogether(fitColumnsToContent(hangDashLines(original))).replaceAll(
      flowingRows,
      ''
    );
    const updated = formatted.includes('Table of Contents')
      ? fillTableOfContents(formatted, zip.file('word/styles.xml')?.asText() ?? '')
      : formatted;
    if (updated !== original) zip.file(body.name, updated);
  }
  return zip;
}

/** Names inside a loop are listed as written, relative to the loop's items. */
export function templatePlaceholders(template: Uint8Array): string[] {
  const names = new Set<string>();
  const collector = (tag: string) => {
    names.add(tag.trim());
    return { get: () => '' };
  };
  try {
    const document = new Docxtemplater(new PizZip(template), {
      delimiters: { start: '{{', end: '}}' },
      paragraphLoop: true,
      errorLogging: false,
      parser: collector,
      nullGetter: () => '',
    });
    document.render({});
  } catch (cause) {
    throw new TemplateError(explain(cause));
  }
  return [...names].sort();
}
