import sharp from 'sharp';

// librsvg has no page to inherit a font from, and Inter is rarely installed, so the look round
// sees a close sans-serif; the illustrator is told to leave slack for the difference.
const renderFonts = 'Inter, Helvetica, Arial, Liberation Sans, DejaVu Sans, sans-serif';
const siteBackground = '#f8f7f1';

export type RenderSvg = (svg: string) => Promise<Uint8Array>;

// The SVG has no width or height, so librsvg sizes it by its viewBox at 72 dpi; 144 doubles it.
export const renderSvg: RenderSvg = async (svg) => {
  const forRender = svg.replace(/font-family="inherit"/g, `font-family="${renderFonts}"`);
  const png = await sharp(Buffer.from(forRender), { density: 144 })
    .flatten({ background: siteBackground })
    .png()
    .toBuffer();
  return new Uint8Array(png);
};
