import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { expect, it } from 'vitest';

import { r2Inventory } from '../src/r2.ts';

it('streams a create-only R2 write and never publishes an interrupted body', async () => {
  const adapter = stripTypeScriptTypes(readFileSync('src/r2.ts', 'utf8'));
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      compatibilityDate: '2026-12-08',
      r2Buckets: ['FILES'],
      script:
        adapter +
        `
      export default {
        async fetch(_,env) {
          const store=r2(env.FILES);
          const write=(key,text)=>store.createIfAbsent(key,new Blob([text]).stream(),text.length);
          await write('file','original');
          await write('file','replacement');
          const failure = new Error('interrupted');
          const partial=new ReadableStream({
            start(controller) {controller.enqueue(new Uint8Array(1))},
            pull(controller) {controller.error(failure)},
          });
          try {await store.createIfAbsent('broken',partial,2)}
          catch (error) {
            if (error !== failure) throw error;
            if (!(await store.get('broken'))) return new Response(await store.get('file'));
          }
          return new Response('partial write');
        }
      }`,
    })
  );
  try {
    expect(await (await mf.dispatchFetch('http://localhost/')).text()).toBe('original');
  } finally {
    await mf.dispose();
  }
});

it('reads every inventory page and refuses partial R2 listings', async () => {
  const pages = [
    { objects: [{ key: 'files/a' }], delimitedPrefixes: [], truncated: true, cursor: 'opaque' },
    { objects: [{ key: 'files/b' }], delimitedPrefixes: [], truncated: false },
    { objects: [], delimitedPrefixes: [], truncated: true },
    { objects: [], delimitedPrefixes: ['files/org/'], truncated: false },
    { objects: [], delimitedPrefixes: [] },
  ];
  const requests = [];
  const reader = r2Inventory({
    async list(options) {
      requests.push(options);
      return pages.shift();
    },
  });
  const first = await reader.listPage('files/', null);
  expect(first).toEqual({ keys: ['files/a'], next: 'opaque' });
  expect(await reader.listPage('files/', first.next)).toEqual({ keys: ['files/b'], next: null });
  expect(requests).toEqual([{ prefix: 'files/' }, { prefix: 'files/', cursor: 'opaque' }]);
  for (let i = 0; i < 3; i++)
    await expect(reader.listPage('files/', null)).rejects.toThrow('Incomplete R2 listing');
  expect(Object.keys(reader).sort()).toEqual(['get', 'listPage']);
});
