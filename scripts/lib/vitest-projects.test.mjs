import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { needsIsolation, splitIsolatedProjects } from './vitest-projects.mjs';

describe('needsIsolation', () => {
  it('flags module mocks, generic vi.mock, timers, system time, env/global mutations, and api-mock', () => {
    for (const sample of [
      "vi.mock('./dep', () => ({}))",
      "vi.mock<typeof import('./dep')>('./dep', () => ({}))",
      "vi.doMock('./dep', () => ({}))",
      'vi.stubEnv("FOO", "bar")',
      'vi.stubGlobal("fetch", fn)',
      'vi.useFakeTimers()',
      'vi.setSystemTime(new Date("2026-11-05T00:00:00Z"))',
      'vi.resetModules()',
      "import '@/test/api-mock';",
      "import './api-mock';",
      "import '../../test/api-mock';",
      'process.env.FOO = "1";',
      'delete process.env.FOO;',
      'globalThis.foo = 1;',
    ]) {
      assert.equal(needsIsolation(sample), true, `expected isolation for: ${sample}`);
    }
  });

  it('leaves pure tests and equality checks non-isolated', () => {
    for (const sample of [
      'expect(process.env.FOO === "1").toBe(true);',
      'const fn = vi.fn(); expect(fn).toHaveBeenCalled();',
      'vi.spyOn(console, "error").mockImplementation(() => {});',
    ]) {
      assert.equal(needsIsolation(sample), false, `unexpected isolation for: ${sample}`);
    }
  });
});

describe('splitIsolatedProjects', () => {
  it('discovers .test/.spec files, skips e2e, and splits isolated files cleanly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vitest-projects-'));
    try {
      mkdirSync(join(dir, 'src'), { recursive: true });
      mkdirSync(join(dir, 'scripts'), { recursive: true });
      mkdirSync(join(dir, 'e2e'), { recursive: true });
      writeFileSync(join(dir, 'src/pure.test.ts'), 'export const ok = true;\n');
      writeFileSync(join(dir, 'src/widget.spec.tsx'), 'vi.setSystemTime(0);\n');
      writeFileSync(join(dir, 'scripts/tool.test.ts'), 'export const tool = 1;\n');
      writeFileSync(join(dir, 'e2e/flow.spec.ts'), 'vi.mock("x");\n');

      const projects = splitIsolatedProjects({ name: '@ssm-usor/sample', cwd: dir });
      assert.equal(projects.length, 2);
      assert.equal(projects[0].test.name, '@ssm-usor/sample');
      assert.equal(projects[0].test.isolate, false);
      assert.ok(projects[0].test.exclude.includes('**/node_modules/**'));
      assert.ok(projects[0].test.exclude.includes('e2e/**'));
      assert.ok(projects[0].test.exclude.includes('src/widget.spec.tsx'));
      assert.equal(projects[1].test.name, '@ssm-usor/sample (isolated)');
      assert.deepEqual(projects[1].test.include, ['src/widget.spec.tsx']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
