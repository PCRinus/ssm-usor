function unquote(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitKeyValue(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === ':' && !inSingle && !inDouble) {
      const next = line[i + 1];
      if (next === undefined || next === ' ') {
        return [unquote(line.slice(0, i)), unquote(line.slice(i + 1))];
      }
    }
  }
  return null;
}

export function parsePnpmLockfile(text) {
  if (typeof text !== 'string' || !text.trim()) return null;

  const lines = text.split(/\r?\n/);
  let lockfileVersion = '';
  const globalLines = [];
  const importers = new Map();
  const packages = new Map();
  const snapshots = new Map();

  let section = '';
  let currentImporter = null;
  let currentDepGroup = '';
  let currentDepName = '';
  let currentPackageKey = '';
  let currentPackageLines = [];
  let currentSnapshotKey = '';
  let currentSnapshotGroup = '';

  const flushPackage = () => {
    if (currentPackageKey) {
      packages.set(currentPackageKey, currentPackageLines.join('\n'));
      currentPackageKey = '';
      currentPackageLines = [];
    }
  };

  for (const rawLine of lines) {
    if (!rawLine || /^\s*#/.test(rawLine)) continue;

    const indent = rawLine.length - rawLine.trimStart().length;
    const content = rawLine.trimStart();

    if (indent === 0) {
      flushPackage();
      currentImporter = null;
      currentDepGroup = '';
      currentDepName = '';
      currentSnapshotKey = '';
      currentSnapshotGroup = '';

      const pair = splitKeyValue(content);
      if (!pair) continue;
      const [key, value] = pair;
      if (key === 'lockfileVersion') {
        lockfileVersion = value;
        section = '';
      } else if (key === 'importers' || key === 'packages' || key === 'snapshots') {
        section = key;
      } else if (key === 'settings' || key === 'patchedDependencies') {
        section = 'global';
        globalLines.push(rawLine);
      } else {
        section = key;
      }
      continue;
    }

    if (section === 'global') {
      globalLines.push(rawLine);
      continue;
    }

    if (section === 'importers') {
      if (indent === 2) {
        const pair = splitKeyValue(content);
        if (!pair) continue;
        const importerKey = pair[0];
        currentImporter = new Map();
        importers.set(importerKey, currentImporter);
        currentDepGroup = '';
        currentDepName = '';
      } else if (indent === 4 && currentImporter) {
        const pair = splitKeyValue(content);
        if (!pair) continue;
        currentDepGroup = pair[0];
        currentDepName = '';
      } else if (indent === 6 && currentImporter && currentDepGroup) {
        const pair = splitKeyValue(content);
        if (!pair) continue;
        currentDepName = pair[0];
      } else if (indent === 8 && currentImporter && currentDepGroup && currentDepName) {
        const pair = splitKeyValue(content);
        if (pair && pair[0] === 'version') {
          currentImporter.set(`${currentDepGroup}\0${currentDepName}`, pair[1]);
        }
      }
      continue;
    }

    if (section === 'packages') {
      if (indent === 2) {
        flushPackage();
        const pair = splitKeyValue(content);
        if (!pair) continue;
        currentPackageKey = pair[0];
        currentPackageLines = [];
      } else if (currentPackageKey) {
        currentPackageLines.push(rawLine);
      }
      continue;
    }

    if (section === 'snapshots') {
      if (indent === 2) {
        const pair = splitKeyValue(content);
        if (!pair) continue;
        currentSnapshotKey = pair[0];
        snapshots.set(currentSnapshotKey, new Map());
        currentSnapshotGroup = '';
      } else if (indent === 4 && currentSnapshotKey) {
        const pair = splitKeyValue(content);
        if (!pair) continue;
        currentSnapshotGroup =
          pair[0] === 'dependencies' || pair[0] === 'optionalDependencies' ? pair[0] : '';
      } else if (indent === 6 && currentSnapshotKey && currentSnapshotGroup) {
        const pair = splitKeyValue(content);
        if (!pair) continue;
        snapshots.get(currentSnapshotKey).set(pair[0], pair[1]);
      }
    }
  }

  flushPackage();

  if (!lockfileVersion.startsWith('9.') || importers.size === 0) return null;

  return {
    lockfileVersion,
    globalSignature: globalLines.join('\n'),
    importers,
    packages,
    snapshots,
  };
}

function toSnapshotKey(name, version) {
  if (version.startsWith('link:') || version.startsWith('workspace:')) return null;
  if (version.includes('@') && (version.startsWith('@') || /^[^(/]+@/.test(version))) {
    return version;
  }
  return `${name}@${version}`;
}

function toPackageKey(snapshotKey) {
  const parenIndex = snapshotKey.indexOf('(');
  return parenIndex === -1 ? snapshotKey : snapshotKey.slice(0, parenIndex);
}

function importerSignature(lockfile, importerKey) {
  const direct = lockfile.importers.get(importerKey);
  if (!direct) return '';

  const directEntries = [...direct.entries()].sort(([a], [b]) => a.localeCompare(b));
  const visitedSnapshots = new Map();
  const queue = [];

  for (const [key, version] of directEntries) {
    const [, name] = key.split('\0');
    const snapKey = toSnapshotKey(name, version);
    if (snapKey && !visitedSnapshots.has(snapKey)) {
      queue.push(snapKey);
    }
  }

  while (queue.length > 0) {
    const snapKey = queue.pop();
    if (visitedSnapshots.has(snapKey)) continue;
    const pkgKey = toPackageKey(snapKey);
    const deps = lockfile.snapshots.get(snapKey);
    const depLines = deps
      ? [...deps.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([depName, depVersion]) => `${depName}=${depVersion}`)
      : [];
    visitedSnapshots.set(snapKey, {
      pkg: lockfile.packages.get(pkgKey) ?? '',
      deps: depLines.join(','),
    });

    if (deps) {
      for (const [depName, depVersion] of deps) {
        const childKey = toSnapshotKey(depName, depVersion);
        if (childKey && !visitedSnapshots.has(childKey)) {
          queue.push(childKey);
        }
      }
    }
  }

  const lines = directEntries.map(([k, v]) => `D:${k}=${v}`);
  for (const [snapKey, info] of [...visitedSnapshots.entries()].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    lines.push(`S:${snapKey}|${info.deps}|${info.pkg}`);
  }
  return lines.join('\n');
}

export function diffLockfileImporters(beforeText, afterText) {
  const before = parsePnpmLockfile(beforeText);
  const after = parsePnpmLockfile(afterText);
  if (!before || !after) {
    return { global: true, importers: [] };
  }
  if (
    before.lockfileVersion !== after.lockfileVersion ||
    before.globalSignature !== after.globalSignature
  ) {
    return { global: true, importers: [] };
  }
  if (importerSignature(before, '.') !== importerSignature(after, '.')) {
    return { global: true, importers: [] };
  }

  const allImporters = new Set([...before.importers.keys(), ...after.importers.keys()]);
  allImporters.delete('.');

  const changed = [];
  for (const importerKey of [...allImporters].sort()) {
    if (importerSignature(before, importerKey) !== importerSignature(after, importerKey)) {
      changed.push(importerKey);
    }
  }
  return { global: false, importers: changed };
}
