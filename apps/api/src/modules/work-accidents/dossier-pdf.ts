import { strToU8, zipSync } from 'fflate';
import {
  degrees,
  PDFContentStream,
  PDFDocument,
  type PDFEmbeddedPage,
  type PDFPage,
  type PDFRef,
  rgb,
  StandardFonts,
} from 'pdf-lib';

import { ApiError } from '../../lib/errors';
import { isPdf } from '../../lib/pdf';

export const maxDossierBytes = 8 * 1024 * 1024;
export const maxDossierPages = 180;
export const maxDossierEntries = 100;
export const dossierTooLarge = () =>
  ApiError.conflict(
    'dossier_too_large',
    'The dossier is limited to 100 entries, 180 pages and 8 MiB.'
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
  options: { image?: NoteImage; footerHeight?: number; signatures?: string[][] } = {}
) {
  const { image, footerHeight, signatures } = options;
  const body = [
    title ? paragraph(title, footerHeight ? 18 : 28, true) : '',
    ...(signatures
      ? [
          `<w:tbl><w:tblPr><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="5000"/><w:gridCol w:w="5000"/></w:tblGrid>${signatures
            .map(
              (row) =>
                `<w:tr>${[0, 1]
                  .map(
                    (column) =>
                      `<w:tc><w:tcPr><w:tcW w:w="5000" w:type="dxa"/></w:tcPr>${paragraph(row[column] ?? '', 16, false, 40)}</w:tc>`
                  )
                  .join('')}</w:tr>`
            )
            .join('')}</w:tbl>`,
        ]
      : []),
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
    const dimensions =
      extension === 'png'
        ? (() => {
            if (bytes.length < 24 || bytes[0] !== 0x89) throw new Error('Invalid PNG header');
            const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            if (header.getUint32(12) !== 0x49484452) throw new Error('Missing PNG image header');
            return { width: header.getUint32(16), height: header.getUint32(20) };
          })()
        : (await (await PDFDocument.create()).embedJpg(bytes)).size();
    if (!dimensions.width || !dimensions.height) throw new Error('Image size is missing');
    if (dimensions.width * dimensions.height > 8_000_000) throw dossierTooLarge();
    return dossierNote(title, [explanation], { image: { bytes, extension, ...dimensions } });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw ApiError.conflict('dossier_invalid_image', 'A dossier image is unreadable.');
  }
}

const topBand = 30;
const cropBounds = ({ x, y, width, height }: ReturnType<PDFPage['getCropBox']>) => ({
  left: x,
  bottom: y,
  right: x + width,
  top: y + height,
});

function placePage(
  page: PDFPage,
  source: PDFPage,
  embedded: PDFEmbeddedPage | undefined,
  footerHeight: number
) {
  const crop = source.getCropBox();
  if (!(crop.width > 0 && crop.height > 0)) {
    throw ApiError.conflict('dossier_invalid_pdf', 'A dossier page has no printable area.');
  }
  const rotation = ((source.getRotation().angle % 360) + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const [width, height] = sideways ? [crop.height, crop.width] : [crop.width, crop.height];
  const [pageWidth, pageHeight] = width > height ? [a4[1], a4[0]] : a4;
  page.setSize(pageWidth, pageHeight);
  const contentBottom = footerHeight + 24;
  const contentHeight = pageHeight - contentBottom - topBand;
  const scale = Math.min((pageWidth - 28) / width, contentHeight / height);
  const left = (pageWidth - width * scale) / 2;
  const bottom = contentBottom + (contentHeight - height * scale) / 2;
  if (!embedded) {
    page.drawLine({
      start: { x: left, y: bottom },
      end: { x: left + width * scale, y: bottom + height * scale },
      thickness: 0.6,
    });
    return;
  }
  page.drawPage(embedded, {
    x: left + (rotation === 180 || rotation === 270 ? width * scale : 0),
    y: bottom + (rotation === 90 || rotation === 180 ? height * scale : 0),
    xScale: scale,
    yScale: scale,
    rotate: degrees(-rotation),
  });
}

export class DossierPdfWriter {
  private readonly annexes = new Map<PDFPage, string>();
  private readonly counted = new Set<PDFRef>();
  private estimatedBytes = 0;

  private constructor(
    private readonly output: PDFDocument,
    private readonly footer: PDFEmbeddedPage | null
  ) {}

  static async create(signatureFooter: PDFDocument | null) {
    const output = await PDFDocument.create();
    let footer: PDFEmbeddedPage | null = null;
    if (signatureFooter) {
      footer = await output.embedPage(signatureFooter.getPage(0));
      await footer.embed();
    }
    return new DossierPdfWriter(output, footer);
  }

  private checkSize() {
    // Embedded streams have their final lengths. Count ordinary objects before object-stream compression.
    for (const [ref, object] of this.output.context.enumerateIndirectObjects()) {
      if (this.counted.has(ref)) continue;
      const bytes = object instanceof PDFContentStream ? 1024 : object.sizeInBytes();
      this.estimatedBytes += bytes + ref.sizeInBytes() + 16;
      this.counted.add(ref);
    }
    if (this.estimatedBytes > maxDossierBytes) throw dossierTooLarge();
  }

  async append(pdf: PDFDocument, annex: string | null, atStart = false) {
    const pages = pdf.getPages();
    if (this.output.getPageCount() + pages.length > maxDossierPages) throw dossierTooLarge();
    const printable = pages.filter((page) => page.node.Contents());
    const embeddedPages = await this.output.embedPages(
      printable,
      printable.map((page) => cropBounds(page.getCropBox()))
    );
    let nextEmbedded = 0;
    for (const [index, source] of pages.entries()) {
      const embedded = source.node.Contents() ? embeddedPages[nextEmbedded++] : undefined;
      await embedded?.embed();
      const page = atStart ? this.output.insertPage(index) : this.output.addPage();
      placePage(page, source, embedded, this.footer?.height ?? 0);
      if (annex) this.annexes.set(page, annex);
    }
    this.checkSize();
  }

  async save() {
    const font = await this.output.embedFont(StandardFonts.Helvetica);
    for (const [index, page] of this.output.getPages().entries()) {
      if (this.footer) {
        page.drawLine({
          start: { x: 34, y: this.footer.height + 16 },
          end: { x: page.getWidth() - 34, y: this.footer.height + 16 },
          color: rgb(0.55, 0.55, 0.55),
          thickness: 0.5,
        });
        page.drawPage(this.footer, { x: 0, y: 12 });
      }
      const label = String(index + 1);
      page.drawText(label, {
        x: page.getWidth() - 35 - font.widthOfTextAtSize(label, 10),
        y: 13,
        font,
        size: 10,
      });
      const annex = this.annexes.get(page);
      if (annex) {
        const heading = `Anexa ${annex}`;
        page.drawText(heading, {
          x: page.getWidth() - 35 - font.widthOfTextAtSize(heading, 9),
          y: page.getHeight() - 21,
          font,
          size: 9,
        });
      }
    }
    const bytes = await this.output.save();
    if (bytes.length > maxDossierBytes) throw dossierTooLarge();
    return bytes;
  }
}
