import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { expect, it } from 'vitest';

it('stores a checksum and refuses mismatched, duplicate or interrupted R2 writes', async () => {
  const digest = (text) => createHash('sha256').update(text).digest('hex');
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
          const write=(key,text,sha256)=>store.createIfAbsent(key,new Blob([text]).stream(),text.length,sha256);
          const original='${digest('original')}';
          await write('file','original',original);
          await write('file','replacement','${digest('replacement')}');
          const refused=await write('corrupt','modified',original).then(()=>false,()=>true);
          if (!refused) return new Response('digest not enforced');
          const failure = new Error('interrupted');
          const partial=new ReadableStream({
            start(controller) {controller.enqueue(new Uint8Array(1))},
            pull(controller) {controller.error(failure)},
          });
          try {await store.createIfAbsent('broken',partial,2,original)}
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
    const bucket = await mf.getR2Bucket('FILES');
    expect(await bucket.head('corrupt')).toBeNull();
    const file = await bucket.head('file');
    expect(Buffer.from(file.checksums.sha256).toString('hex')).toBe(digest('original'));
  } finally {
    await mf.dispose();
  }
});
