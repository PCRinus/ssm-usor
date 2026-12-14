import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function hook(t) {
  const dir = mkdtempSync(join(tmpdir(), 'commit hook '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'COMMIT_EDITMSG');
  return (message) => {
    writeFileSync(file, message);
    return spawnSync('bash', [join(import.meta.dirname, 'conventional-commit.sh'), file], {
      encoding: 'utf8',
    });
  };
}

test('accepts repository scopes, optional scope, breaking changes and message bodies', (t) => {
  const check = hook(t);
  for (const message of [
    'fix(import): keep internal chapters when splitting instructions',
    'docs: ADR 052 accepted',
    'feat(evacuation-plan)!: change the saved drawing format',
    'refactor(app, portal): share the sign-in form',
    'copy(marketing): clarify the import disclaimer',
    'test(e2e): verify the saved plan\r\n\r\nDetails can end in a period.',
  ]) {
    const result = check(message);
    assert.equal(result.status, 0, message + result.stderr);
  }
});

test('rejects unprefixed subjects, malformed prefixes and missing descriptions', (t) => {
  const check = hook(t);
  for (const message of [
    'Keep internal chapters and stop instruction extensions at a new document',
    'Polish popover breakpoint and test title\n\nfix: only in the body',
    'Merge some changes',
    'Fix(app): update labels',
    'oops: update labels',
    'fix(): update labels',
    'fix(Client Import): update labels',
    'fix(app):update labels',
    'fix:  update labels',
    'fix:   \n\nBody',
    'fix: update labels.',
    '',
  ]) {
    const result = check(message);
    assert.equal(result.status, 1, message);
    assert.match(result.stderr, /fix\(import\):/);
  }
});
