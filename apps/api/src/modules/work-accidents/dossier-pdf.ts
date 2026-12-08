import { strToU8, zipSync } from 'fflate';
import { degrees, PDFDocument, type PDFPage, rgb, StandardFonts } from 'pdf-lib';

import { ApiError } from '../../lib/errors';
import { isPdf } from '../../lib/pdf';

export const maxDossierBytes = 16 * 1024 * 1024;
export const maxDossierPages = 180;
export const maxDossierEntries = 100;
export const dossierTooLarge = () =>
  ApiError.conflict(
    'dossier_too_large',
    'The dossier is limited to 100 entries, 180 pages and 16 MiB.'
  );

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
const a4 = [595.28, 841.89] as const;

function xml(text: string) {
  const printable = Array.from(text)
    .filter((character) => character === '\t' || character.codePointAt(0)! >= 32)
    .join('');
  return printable.replace(/[<>&]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[char]!);
}

const paragraph = (text: string, fontSize: number, bold = false, after = 80) =>
  `<w:p><w:pPr><w:spacing w:after="${after}" w:line="220" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Liberation Sans" w:hAnsi="Liberation Sans"/><w:sz w:val="${fontSize}"/>${bold ? '<w:b/>' : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;

type NoteImage = { bytes: Uint8Array; width: number; height: number; extension: 'png' | 'jpg' };

function imageDrawing(image: NoteImage) {
  const scale = Math.min(480 / image.width, 500 / image.height);
  const cx = Math.round(image.width * scale * 12700);
  const cy = Math.round(image.height * scale * 12700);
  return `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Imagine"/>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>
    <pic:nvPicPr><pic:cNvPr id="1" name="Imagine"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="image"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>
    </wp:inline></w:drawing></w:r></w:p>`;
}

export function dossierNote(
  title: string,
  lines: string[],
  options: { image?: NoteImage; footerHeight?: number } = {}
) {
  const { image, footerHeight } = options;
  const body = [
    title ? paragraph(title, 28, true) : '',
    ...(image ? [imageDrawing(image)] : []),
    ...lines.flatMap((line) =>
      line
        .split(/\r?\n/)
        .map((text) => paragraph(text, footerHeight ? 18 : 22, false, footerHeight ? 142 : 80))
    ),
  ];
  const parts: Record<string, Uint8Array> = {
    '[Content_Types].xml':
      strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>
      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    </Types>`),
    '_rels/.rels': strToU8(
      `<Relationships xmlns="${rels}"><Relationship Id="main" Type="${relationship}/officeDocument" Target="word/document.xml"/></Relationships>`
    ),
    'word/document.xml': strToU8(`<w:document xmlns:w="${word}" xmlns:r="${relationship}"
      xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
      xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body.join('')}
      <w:sectPr><w:pgSz w:w="11906" w:h="${footerHeight ? Math.round(footerHeight * 20) : 16838}"/>
      <w:pgMar w:top="${footerHeight ? 80 : 880}" w:bottom="${footerHeight ? 80 : 880}" w:left="900" w:right="900"/>
      </w:sectPr></w:body></w:document>`),
  };
  if (image) {
    parts[`word/media/photo.${image.extension}`] = image.bytes;
    parts['word/_rels/document.xml.rels'] = strToU8(`<Relationships xmlns="${rels}">
      <Relationship Id="image" Type="${relationship}/image" Target="media/photo.${image.extension}"/></Relationships>`);
  }
  return zipSync(parts, { level: 0 });
}

export async function readDossierPdf(bytes: Uint8Array) {
  if (bytes.length > maxDossierBytes) throw dossierTooLarge();
  try {
    if (!isPdf(bytes)) throw new Error('Missing PDF header');
    const pdf = await PDFDocument.load(bytes, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    if (pdf.getPageCount() === 0) throw new Error('Empty PDF');
    if (pdf.getPageCount() > maxDossierPages) throw dossierTooLarge();
    return pdf;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw ApiError.conflict(
      'dossier_invalid_pdf',
      'A dossier PDF is empty, protected or unreadable.'
    );
  }
}

export async function imageNote(
  bytes: Uint8Array,
  extension: NoteImage['extension'],
  title: string,
  explanation: string
) {
  try {
    if (extension === 'png') {
      if (bytes.length < 24) throw new Error('Incomplete PNG');
      const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (header.getUint32(16) * header.getUint32(20) > 8_000_000) throw dossierTooLarge();
    }
    const imagePdf = await PDFDocument.create();
    const image =
      extension === 'png' ? await imagePdf.embedPng(bytes) : await imagePdf.embedJpg(bytes);
    if (!image.width || !image.height) throw new Error('Image size is missing');
    if (image.width * image.height > 8_000_000) throw dossierTooLarge();
    return dossierNote(title, [explanation], { image: { bytes, extension, ...image.size() } });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw ApiError.conflict('dossier_invalid_image', 'A dossier image is unreadable.');
  }
}

export type DossierPageGroup = { pdf: PDFDocument; annex: string | null };

async function placePage(output: PDFDocument, source: PDFPage, footerHeight: number) {
  const crop = source.getCropBox();
  if (!(crop.width > 0 && crop.height > 0)) {
    throw ApiError.conflict('dossier_invalid_pdf', 'A dossier page has no printable area.');
  }
  const rotation = ((source.getRotation().angle % 360) + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const [width, height] = sideways ? [crop.height, crop.width] : [crop.width, crop.height];
  const pageSize = width > height ? ([a4[1], a4[0]] as const) : a4;
  const [pageWidth, pageHeight] = pageSize;
  const page = output.addPage([pageWidth, pageHeight]);
  const scale = Math.min((pageWidth - 28) / width, (pageHeight - footerHeight - 40) / height);
  const left = (pageWidth - width * scale) / 2;
  const bottom = footerHeight + 24 + (pageHeight - footerHeight - 40 - height * scale) / 2;
  if (!source.node.Contents()) {
    page.drawLine({
      start: { x: left, y: bottom },
      end: { x: left + width * scale, y: bottom + height * scale },
      thickness: 0.6,
    });
    return page;
  }
  const embedded = await output.embedPage(source, {
    left: crop.x,
    bottom: crop.y,
    right: crop.x + crop.width,
    top: crop.y + crop.height,
  });
  page.drawPage(embedded, {
    x: left + (rotation === 180 || rotation === 270 ? width * scale : 0),
    y: bottom + (rotation === 90 || rotation === 180 ? height * scale : 0),
    xScale: scale,
    yScale: scale,
    rotate: degrees(-rotation),
  });
  return page;
}

export async function stampDossier(groups: DossierPageGroup[], signatureFooter: PDFDocument) {
  const output = await PDFDocument.create();
  const font = await output.embedFont(StandardFonts.Helvetica);
  const footer = await output.embedPage(signatureFooter.getPage(0));
  let number = 0;
  for (const { pdf, annex } of groups) {
    for (const source of pdf.getPages()) {
      const page = await placePage(output, source, footer.height);
      page.drawLine({
        start: { x: 34, y: footer.height + 16 },
        end: { x: page.getWidth() - 34, y: footer.height + 16 },
        color: rgb(0.55, 0.55, 0.55),
        thickness: 0.5,
      });
      page.drawPage(footer, { x: 0, y: 12 });
      const label = String(++number);
      page.drawText(label, {
        x: page.getWidth() - 35 - font.widthOfTextAtSize(label, 10),
        y: 13,
        font,
        size: 10,
      });
      if (annex)
        page.drawText(`Anexa ${annex}`, {
          x: page.getWidth() - 84,
          y: page.getHeight() - 13,
          font,
          size: 9,
        });
    }
  }
  const bytes = await output.save();
  if (bytes.length > maxDossierBytes) throw dossierTooLarge();
  return bytes;
}
