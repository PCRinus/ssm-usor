import { readFileSync } from 'node:fs';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { renderSvg } from './render';
import { sanitizeSvg } from './svg';

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/drawings/${name}`, import.meta.url), 'utf8');

describe('renderSvg', () => {
  it('draws each drawing at twice its viewBox, on the page background', async () => {
    const wide = sanitizeSvg(fixture('timeline-wide.svg'), { variant: 'wide', idPrefix: 'w' });
    const narrow = sanitizeSvg(fixture('timeline-narrow.svg'), {
      variant: 'narrow',
      idPrefix: 'n',
    });
    const wideMeta = await sharp(await renderSvg(wide.svg)).metadata();
    const narrowMeta = await sharp(await renderSvg(narrow.svg)).metadata();
    expect([wideMeta.format, wideMeta.width, wideMeta.height]).toEqual(['png', 1360, 500]);
    expect([narrowMeta.width, narrowMeta.height]).toEqual([720, 840]);
    const corner = await sharp(await renderSvg(wide.svg))
      .extract({ left: 0, top: 0, width: 1, height: 1 })
      .raw()
      .toBuffer();
    expect([...corner]).toEqual([0xf8, 0xf7, 0xf1]);
  });
});
