import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import interLatin500 from '@fontsource/inter/files/inter-latin-500-normal.woff?inline';
import interLatin600 from '@fontsource/inter/files/inter-latin-600-normal.woff?inline';
import interExt500 from '@fontsource/inter/files/inter-latin-ext-500-normal.woff?inline';
import interExt600 from '@fontsource/inter/files/inter-latin-ext-600-normal.woff?inline';
import tightLatin600 from '@fontsource/inter-tight/files/inter-tight-latin-600-normal.woff?inline';
import tightExt600 from '@fontsource/inter-tight/files/inter-tight-latin-ext-600-normal.woff?inline';
import satori from 'satori';
import sharp from 'sharp';

import { cardLayout } from './cardLayout';
import type { Topic } from './topics';

const cardSize = { width: 1200, height: 630 } as const;

const bytes = (dataUri: string) => Buffer.from(dataUri.slice(dataUri.indexOf(',') + 1), 'base64');

// Satori reads neither WOFF2 nor a glyph from a second file under the same family name, so each
// subset is its own family and the layout lists both.
const fonts = [
  { name: 'Inter Tight', data: tightLatin600, weight: 600 },
  { name: 'Inter Tight Ext', data: tightExt600, weight: 600 },
  { name: 'Inter', data: interLatin500, weight: 500 },
  { name: 'Inter', data: interLatin600, weight: 600 },
  { name: 'Inter Ext', data: interExt500, weight: 500 },
  { name: 'Inter Ext', data: interExt600, weight: 600 },
] as const;

let logoUri: Promise<string> | undefined;
function smallLogo(): Promise<string> {
  // Importing the PNG would also copy the full-size original into the deployed files; the build
  // runs from the site's own directory.
  logoUri ??= sharp(readFileSync(resolve('public/brand/logo.png')))
    .resize({ height: 164 })
    .png()
    .toBuffer()
    .then((png) => `data:image/png;base64,${png.toString('base64')}`);
  return logoUri;
}

const svgs = new Map<string, Promise<string>>();

export function cardSvg(card: { title: string; topics: Topic[] }): Promise<string> {
  const key = `${card.topics.join()}\n${card.title}`;
  let svg = svgs.get(key);
  if (!svg) {
    svg = smallLogo().then((logoSrc) =>
      satori(cardLayout({ ...card, logoSrc }) as Parameters<typeof satori>[0], {
        ...cardSize,
        fonts: fonts.map((font) => ({ ...font, data: bytes(font.data), style: 'normal' as const })),
      })
    );
    svgs.set(key, svg);
  }
  return svg;
}

export async function cardPng(card: { title: string; topics: Topic[] }): Promise<Buffer> {
  return sharp(Buffer.from(await cardSvg(card)))
    .png({ compressionLevel: 9, palette: true, quality: 90 })
    .toBuffer();
}
