import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { expect, it } from 'vitest';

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
