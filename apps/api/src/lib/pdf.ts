import { pdfConversionFailed } from '@ssm-usor/contracts';
import { printableDocx } from '@ssm-usor/document-engine';
import type { Context } from 'hono';

import type { ApiEnv } from './env';
import { ApiError } from './errors';

export const isPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';

// Word to PDF happens outside this Worker (docs/pdf.md). Deployed, that is apps/pdf behind a
// service binding, switched on by `PDF_CONVERSION=service`, which only the deployment sets:
// under `wrangler dev` the binding exists too, but nothing answers it, because apps/pdf is
// not part of `pnpm dev` (it needs Docker). `GOTENBERG_URL` points at a Gotenberg started by
// hand instead, for local development and the flow tests. With neither, there is no
// converter, and documents are issued without a PDF rather than not at all.
//
// Either way a file goes out as `printableDocx` writes it: a contents with a label column is
// printed with its page numbers as references, which LibreOffice's rebuild of the contents
// would otherwise reduce to plain text (docs/document-engine.md, Contents).

export type PdfConverter = {
  convertDocx: (docx: Uint8Array) => Promise<Uint8Array>;
  /** One PDF of a document and the files it annexes, in the order given (ADR 012). */
  convertDocuments: (files: Uint8Array[]) => Promise<Uint8Array>;
  /** The signed sheet's form, without PDF/A (PdfService.convertForm says why). */
  convertForm: (docx: Uint8Array) => Promise<Uint8Array>;
  /** One PDF of several, their fields flattened: a view, whose signatures no longer verify. */
  mergePdfs: (files: Uint8Array[]) => Promise<Uint8Array>;
  /** An Excel workbook as PDF/A, laid out by its own page setup (ADR 051). */
  convertXlsx: (xlsx: Uint8Array) => Promise<Uint8Array>;
};

export const pdfUnavailable = () =>
  new ApiError(
    'service_unavailable',
    'The PDF could not be made. Nothing was issued; try again in a moment.',
    undefined,
    'pdf_unavailable'
  );

const fileTypes = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

type Conversion = 'archival' | 'form' | 'merge' | 'workbook';

const extensionOf = (conversion: Conversion) =>
  conversion === 'merge' ? 'pdf' : conversion === 'workbook' ? 'xlsx' : 'docx';

/** The same requests apps/pdf sends, for a Gotenberg reached by URL. */
async function convertAt(url: string, files: Uint8Array[], conversion: Conversion) {
  const merging = conversion === 'merge';
  const extension = extensionOf(conversion);
  const form = new FormData();
  files.forEach((file, index) => {
    // Gotenberg picks the converter by the extension and merges in the alphanumeric order of
    // the names.
    const name = `${String(index + 1).padStart(4, '0')}.${extension}`;
    form.append('files', new Blob([new Uint8Array(file)], { type: fileTypes[extension] }), name);
  });
  if (merging) form.append('flatten', 'true');
  else if (files.length > 1) form.append('merge', 'true');
  if (extension === 'docx') {
    form.append('updateIndexes', 'true');
    form.append('skipEmptyPages', 'true');
  }
  if (conversion === 'archival' || conversion === 'workbook') form.append('pdfa', 'PDF/A-2b');
  const route = merging ? '/forms/pdfengines/merge' : '/forms/libreoffice/convert';
  const response = await fetch(new URL(route, url), {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Gotenberg answered ${response.status}.`);
  return response.arrayBuffer();
}

function toArrayBuffer(file: Uint8Array): ArrayBuffer {
  if (
    file.byteOffset === 0 &&
    file.byteLength === file.buffer.byteLength &&
    file.buffer instanceof ArrayBuffer
  ) {
    return file.buffer;
  }
  return new Uint8Array(file).buffer;
}

export function pdfConverterFor(env: ApiEnv['Bindings']): PdfConverter | null {
  const { GOTENBERG_URL } = env;
  const PDF = env.PDF_CONVERSION === 'service' ? env.PDF : undefined;
  if (!PDF && !GOTENBERG_URL) return null;
  async function convert(given: Uint8Array[], conversion: Conversion = 'archival') {
    try {
      const files = extensionOf(conversion) === 'docx' ? given.map(printableDocx) : given;
      if (GOTENBERG_URL) {
        return new Uint8Array(await convertAt(GOTENBERG_URL, files, conversion));
      }
      const buffers = files.map(toArrayBuffer);
      const pdf =
        conversion === 'form'
          ? await PDF!.convertForm(buffers[0]!)
          : conversion === 'merge'
            ? await PDF!.mergePdfs(buffers)
            : conversion === 'workbook'
              ? await PDF!.convertXlsx(buffers[0]!)
              : files.length === 1
                ? await PDF!.convertDocx(buffers[0]!)
                : await PDF!.convertDocuments(buffers);
      return new Uint8Array(pdf);
    } catch (error) {
      // apps/pdf has logged why; here it is enough to know that it was the conversion.
      const known = error instanceof Error && error.message.includes(pdfConversionFailed);
      console.error(`PDF conversion failed${known ? '' : `: ${String(error)}`}`);
      throw pdfUnavailable();
    }
  }
  return {
    convertDocx: (docx) => convert([docx]),
    convertDocuments: (files) => convert(files),
    convertForm: (docx) => convert([docx], 'form'),
    mergePdfs: (files) => convert(files, 'merge'),
    convertXlsx: (xlsx) => convert([xlsx], 'workbook'),
  };
}

export function createPdfConverter(c: Context<ApiEnv>): PdfConverter | null {
  return pdfConverterFor(c.env);
}

export function requirePdfConverter(c: Context<ApiEnv>): PdfConverter {
  const converter = createPdfConverter(c);
  if (!converter) throw pdfUnavailable();
  return converter;
}
