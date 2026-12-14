import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validCommitMessage } from './conventional-commit.mjs';

test('accepts repository scopes, optional scope, breaking changes and message bodies', () => {
  for (const message of [
    'fix(import): keep internal chapters when splitting instructions',
    'docs: ADR 052 accepted',
    'feat(evacuation-plan)!: change the saved drawing format',
    'refactor(app, portal): share the sign-in form',
    'copy(marketing): clarify the import disclaimer',
    'test(e2e): verify the saved plan\r\n\r\nDetails can end in a period.',
  ]) {
    assert.ok(validCommitMessage(message), message);
  }
});

test('rejects unprefixed subjects, malformed prefixes and missing descriptions', () => {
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
    assert.equal(validCommitMessage(message), false, message);
  }
});
