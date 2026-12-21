const pathSegments = (path: string) =>
  path.split('.').map((segment) => (segment.endsWith('[]') ? segment.slice(0, -2) : segment));

export function pathCovers(ancestor: string, target: string): boolean {
  const prefix = pathSegments(ancestor);
  const full = pathSegments(target);
  if (prefix.length === 0 || prefix.length > full.length) return false;
  for (let index = 0; index < prefix.length; index++) {
    if (prefix[index] !== full[index]) return false;
  }
  return true;
}

export function pathOverlaps(a: string, b: string): boolean {
  const left = pathSegments(a);
  const right = pathSegments(b);
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index++) {
    if (left[index] !== right[index]) return false;
  }
  return length > 0;
}

export function snapshotPaths(snapshot: Record<string, unknown>): string[] {
  const paths = new Set<string>();
  const walk = (value: unknown, prefix: string) => {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        if (prefix) paths.add(prefix);
        return;
      }
      let hadNested = false;
      for (const item of value) {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const entries = Object.entries(item as Record<string, unknown>);
          if (entries.length > 0) {
            hadNested = true;
            for (const [key, child] of entries) {
              walk(child, `${prefix}[].${key}`);
            }
          }
        } else if (Array.isArray(item)) {
          hadNested = true;
          walk(item, `${prefix}[]`);
        } else {
          hadNested = true;
          paths.add(`${prefix}[]`);
        }
      }
      if (!hadNested && prefix) paths.add(prefix);
      return;
    }
    if (value !== null && typeof value === 'object') {
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length === 0) {
        if (prefix) paths.add(prefix);
        return;
      }
      for (const [key, child] of entries) {
        walk(child, prefix ? `${prefix}.${key}` : key);
      }
      return;
    }
    if (prefix) paths.add(prefix);
  };
  walk(snapshot, '');
  return [...paths];
}

export type ContextScope = {
  omitted: (path: string) => boolean;
  wanted: (path: string) => boolean;
  include: (path: string) => boolean;
};

// A part that gives undefined is left out, as a gap leaves it out.
export type ContextParts<Context> = {
  [Name in keyof Context]-?: () => Context[Name] | undefined;
};

export function gapRules<Facts, Code extends string, Context extends object>({
  missing,
  printedAs,
  missingPaths,
  parts,
}: {
  missing: (facts: Facts, typeKey?: string) => Code[];
  printedAs: Record<Code, readonly string[]>;
  /** Per-fact narrowing for composite gap codes (e.g. which field of `fire.workplaces` is missing). */
  missingPaths?: (facts: Facts, code: Code) => readonly string[];
  parts: (facts: Facts, scope: ContextScope) => ContextParts<Context>;
}) {
  const printedPathsOf: Partial<Record<string, readonly string[]>> = printedAs;
  const pathsFor = (facts: Facts | undefined, code: string): readonly string[] | undefined => {
    if (facts !== undefined && missingPaths && code in printedAs) {
      return missingPaths(facts, code as Code);
    }
    return printedPathsOf[code];
  };
  const scopeFor = (leftOut: readonly string[], only?: readonly string[]): ContextScope => {
    const omitted = (path: string) => leftOut.some((pattern) => pathCovers(pattern, path));
    const wanted = (path: string) =>
      only === undefined || only.some((wantedPath) => pathOverlaps(wantedPath, path));
    return { omitted, wanted, include: (path: string) => !omitted(path) && wanted(path) };
  };
  const contextWithout = (
    facts: Facts,
    gaps: readonly Code[],
    only?: readonly string[]
  ): Partial<Context> => {
    const leftOut = [...new Set(gaps.flatMap((code) => pathsFor(facts, code) ?? []))];
    const scope = scopeFor(leftOut, only);
    return Object.fromEntries(
      Object.entries<() => unknown>(parts(facts, scope)).flatMap(([name, part]) => {
        if (!scope.include(name)) return [];
        const value = part();
        return value === undefined ? [] : [[name, value]];
      })
    ) as Partial<Context>;
  };
  const concerns = (code: string, printedPaths: readonly string[], facts?: Facts): boolean => {
    const paths = pathsFor(facts, code);
    // A code the set does not know is taken to concern every document.
    if (!paths) return true;
    return paths.some((pattern) => printedPaths.some((printed) => pathOverlaps(pattern, printed)));
  };
  const refuses = (code: string, absentPaths: readonly string[], facts?: Facts): boolean => {
    const paths = pathsFor(facts, code);
    if (!paths) return true;
    return paths.some((pattern) => absentPaths.some((absent) => pathCovers(pattern, absent)));
  };
  return {
    missing,
    concerns,
    refuses,
    build: (facts: Facts): Context => {
      const gaps = missing(facts);
      if (gaps.length > 0) throw new Error(`Missing document data: ${gaps.join(', ')}`);
      return contextWithout(facts, []) as Context;
    },
    buildPartial: (facts: Facts, typeKey?: string, only?: readonly string[]) =>
      contextWithout(facts, missing(facts, typeKey), only),
  };
}
