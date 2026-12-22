import { instructionsRequest } from '@ssm-usor/import';
import { describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

import { keptAnswer, loadEvidence } from './evidence';
import { isTransient, type PipelineDeps } from './pipeline';
import type { ImportRow } from './store';

const row = { id: 'import-1', organization_id: 'organization-1' } as ImportRow;
const folder = 'organization-1/import-1';
const path = ' Dosar/IPSSM.docx';
const { answer: format } = instructionsRequest({
  domain: 'ssm',
  instructions: [{ path, text: 'Art. 7. Casa de marcat se predă la sfârșitul turei.' }],
  themes: [],
  posts: [],
  client: 'Atelier S.R.L.',
});
const answer = {
  instructions: [
    {
      file: path,
      number: '',
      title: 'Lucrul la casa de marcat',
      category: 'work_equipment' as const,
      startWords: 'Art. 7. Casa de marcat',
      endWords: 'se predă la sfârșitul turei',
    },
  ],
  positions: [],
};

function storage(stored: Record<string, unknown> = {}) {
  const objects = new Map(
    Object.entries(stored).map(([name, value]) => [
      `${folder}/${name}`,
      new TextEncoder().encode(JSON.stringify(value)),
    ])
  );
  return {
    read: async (path: string) => {
      const bytes = objects.get(path);
      if (!bytes) throw new Error('missing');
      return bytes;
    },
    write: async (path: string, bytes: Uint8Array<ArrayBuffer>) => void objects.set(path, bytes),
    list: async () => [...objects.keys()].map((path) => path.slice(folder.length + 1)),
  };
}

const depsWith = (objects: ReturnType<typeof storage>) => ({ objects }) as unknown as PipelineDeps;

describe('a kept answer', () => {
  it('is asked for once and read back as it was', async () => {
    const deps = depsWith(storage());
    const ask = vi.fn(async () => answer);

    expect(await keptAnswer(deps, row, 'part.1.answer', format, ask)).toEqual(answer);
    expect(await keptAnswer(deps, row, 'part.1.answer', format, ask)).toEqual(answer);
    expect(ask).toHaveBeenCalledOnce();
  });

  it('stops the reading for good, without paying again, when it is outside the schema', async () => {
    const deps = depsWith(storage({ 'part.1.answer.json': { instructions: 'none' } }));
    const ask = vi.fn(async () => answer);

    const failure = await keptAnswer(deps, row, 'part.1.answer', format, ask).catch(
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(ZodError);
    expect(isTransient(failure)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('the evidence', () => {
  it('is refused when what is stored is not an inventory', async () => {
    const objects = storage({ 'evidence.json': { 'file-1': { purposes: ['risks'] } } });

    await expect(loadEvidence(objects, row)).rejects.toThrow(ZodError);
  });
});
