import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { expect, it } from 'vitest';

it('streams a create-only R2 write with its digest and never publishes an interrupted or altered body', async () => {
  const digests = Object.fromEntries(
    ['original', 'replacement'].map((text) => [
      text,
      createHash('sha256').update(text).digest('hex'),
    ])
  );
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
          const digests=${JSON.stringify(digests)};
          const write=(key,text,sha256=digests[text])=>
            store.createIfAbsent(key,new Blob([text]).stream(),text.length,sha256);
          await write('file','original');
          await write('file','replacement');
          const refused=await write('corrupt','replacement',digests.original).then(()=>false,()=>true);
          if (!refused || await store.head('corrupt')) return new Response('digest not enforced');
          const {size,checksums}=await store.head('file');
          const hex=Array.from(new Uint8Array(checksums.sha256),(b)=>b.toString(16).padStart(2,'0')).join('');
          if (size!==8 || hex!==digests.original) return new Response('digest not recorded');
          if (await store.head('absent')!==null) return new Response('absent object found');
          const failure = new Error('interrupted');
          const partial=new ReadableStream({
            start(controller) {controller.enqueue(new Uint8Array(1))},
            pull(controller) {controller.error(failure)},
          });
          try {await store.createIfAbsent('broken',partial,2,digests.original)}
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
