import { createReadStream } from 'node:fs';

// node:readline also ends a line at U+2028 and U+2029, which turn up inside the sources' text.
export async function* textLines(
  path: string,
  encoding: BufferEncoding = 'utf8'
): AsyncGenerator<string> {
  let rest = '';
  for await (const chunk of createReadStream(path, { encoding, highWaterMark: 1 << 20 })) {
    const parts = (rest + (chunk as string)).split('\n');
    rest = parts.pop() ?? '';
    for (const part of parts) yield part.endsWith('\r') ? part.slice(0, -1) : part;
  }
  if (rest) yield rest.endsWith('\r') ? rest.slice(0, -1) : rest;
}
