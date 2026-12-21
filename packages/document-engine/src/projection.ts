import type { PathSegment, TemplateData, TemplateRead } from './render';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, cloneValue(item)])
    );
  }
  return value;
}

// An untouched array slot still needs a shape containment accepts: `{}` for an object item so
// only fields read later are checked, the element itself for primitives, and recursive slots for
// nested arrays.
function initArraySlot(source: unknown): unknown {
  if (isPlainObject(source)) return {};
  if (Array.isArray(source)) return source.map(initArraySlot);
  return source;
}

function readAt(data: unknown, path: readonly PathSegment[]): unknown {
  let current = data;
  for (const segment of path) {
    if (typeof segment === 'number') {
      if (!Array.isArray(current) || segment < 0 || segment >= current.length) return undefined;
      current = current[segment];
    } else {
      if (!isPlainObject(current) || !(segment in current)) return undefined;
      current = current[segment];
    }
  }
  return current;
}

function ensureContainer(
  target: Record<string, unknown>,
  source: TemplateData,
  path: readonly PathSegment[]
): Record<string, unknown> | unknown[] | null {
  let currentTarget: unknown = target;
  let currentSource: unknown = source;
  for (let index = 0; index < path.length - 1; index++) {
    const segment = path[index]!;
    const nextSegment = path[index + 1]!;
    if (typeof segment === 'number') {
      if (!Array.isArray(currentTarget) || !Array.isArray(currentSource)) return null;
      const nextSource = currentSource[segment];
      if (nextSource === undefined) return null;
      if (typeof nextSegment === 'number') {
        if (!Array.isArray(currentTarget[segment])) {
          if (!Array.isArray(nextSource)) return null;
          currentTarget[segment] = nextSource.map(initArraySlot);
        }
      } else if (!isPlainObject(currentTarget[segment])) {
        if (!isPlainObject(nextSource)) return null;
        currentTarget[segment] = {};
      }
      currentTarget = currentTarget[segment];
      currentSource = nextSource;
    } else {
      if (!isPlainObject(currentTarget) || !isPlainObject(currentSource)) return null;
      const nextSource = currentSource[segment];
      if (nextSource === undefined) return null;
      if (typeof nextSegment === 'number') {
        if (!Array.isArray(currentTarget[segment])) {
          if (!Array.isArray(nextSource)) return null;
          currentTarget[segment] = nextSource.map(initArraySlot);
        }
      } else if (!isPlainObject(currentTarget[segment])) {
        if (!isPlainObject(nextSource)) return null;
        currentTarget[segment] = {};
      }
      currentTarget = currentTarget[segment];
      currentSource = nextSource;
    }
  }
  return Array.isArray(currentTarget) || isPlainObject(currentTarget) ? currentTarget : null;
}

function applyRead(
  target: Record<string, unknown>,
  source: TemplateData,
  read: TemplateRead
): void {
  if (read.path.length === 0) return;
  const sourceValue = readAt(source, read.path);
  if (sourceValue === undefined) {
    throw new Error(`Cannot project read path ${JSON.stringify(read.path)}: absent from data.`);
  }
  const container = ensureContainer(target, source, read.path);
  if (!container) {
    throw new Error(
      `Cannot project read path ${JSON.stringify(read.path)}: container shape mismatch.`
    );
  }
  if (read.kind === 'object' && !isPlainObject(sourceValue)) {
    throw new Error(
      `Cannot project object read at ${JSON.stringify(read.path)}: value is not a plain object.`
    );
  }
  if (read.kind === 'array' && !Array.isArray(sourceValue)) {
    throw new Error(
      `Cannot project array read at ${JSON.stringify(read.path)}: value is not an array.`
    );
  }
  const leaf = read.path[read.path.length - 1]!;
  if (typeof leaf === 'number') {
    if (!Array.isArray(container)) {
      throw new Error(
        `Cannot project numeric read segment on non-array at ${JSON.stringify(read.path)}.`
      );
    }
    if (read.kind === 'value') {
      container[leaf] = cloneValue(sourceValue);
    } else if (read.kind === 'object') {
      if (!isPlainObject(container[leaf])) container[leaf] = {};
    } else if (!Array.isArray(container[leaf])) {
      container[leaf] = (sourceValue as unknown[]).map(initArraySlot);
    }
    return;
  }
  if (Array.isArray(container)) {
    throw new Error(`Cannot project string read segment on array at ${JSON.stringify(read.path)}.`);
  }
  if (read.kind === 'value') {
    container[leaf] = cloneValue(sourceValue);
  } else if (read.kind === 'object') {
    if (!isPlainObject(container[leaf])) container[leaf] = {};
  } else if (!Array.isArray(container[leaf])) {
    container[leaf] = (sourceValue as unknown[]).map(initArraySlot);
  }
}

function applyRetain(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  segments: readonly string[],
  index: number
): void {
  const raw = segments[index]!;
  const isArray = raw.endsWith('[]');
  const key = isArray ? raw.slice(0, -2) : raw;
  if (!(key in source) || source[key] === undefined) return;
  const sourceValue = source[key];
  const atLeaf = index === segments.length - 1;
  if (isArray) {
    if (!Array.isArray(sourceValue)) return;
    if (!Array.isArray(target[key])) {
      target[key] = sourceValue.map(initArraySlot);
    }
    const targetArray = target[key] as unknown[];
    for (let item = 0; item < sourceValue.length; item++) {
      const sourceItem = sourceValue[item];
      if (atLeaf) {
        targetArray[item] = cloneValue(sourceItem);
      } else if (isPlainObject(sourceItem)) {
        if (!isPlainObject(targetArray[item])) targetArray[item] = {};
        applyRetain(targetArray[item] as Record<string, unknown>, sourceItem, segments, index + 1);
      }
    }
    return;
  }
  if (atLeaf) {
    target[key] = cloneValue(sourceValue);
    return;
  }
  if (sourceValue === null) {
    if (target[key] === undefined) target[key] = null;
    return;
  }
  if (!isPlainObject(sourceValue)) return;
  if (!isPlainObject(target[key])) target[key] = {};
  applyRetain(target[key] as Record<string, unknown>, sourceValue, segments, index + 1);
}

/**
 * Projects `data` onto the paths a render actually read, plus any dotted `retain` paths
 * (supporting `[]` for every element of an array) that downstream consumers read from the saved
 * snapshot. Always reads values from `data`, never mutating it.
 */
export function projectReadData(
  data: TemplateData,
  reads: readonly TemplateRead[],
  retain: readonly string[] = []
): Record<string, unknown> {
  const projected: Record<string, unknown> = {};
  for (const read of reads) applyRead(projected, data, read);
  for (const pattern of retain) {
    const segments = pattern.split('.');
    if (segments.length > 0) applyRetain(projected, data, segments, 0);
  }
  return projected;
}
