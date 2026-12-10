import { pdfConversionFailed } from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { convertDocuments, convertDocx, convertForm, convertXlsx, mergePdfs } from './convert';

const docx = new TextEncoder().encode('PK word/document.xml').buffer as ArrayBuffer;
const pdf = new TextEncoder().encode('%PDF-1.7 …');

afterEach(() => vi.restoreAllMocks());

describe('convertDocx', () => {
  it('posts the file to the LibreOffice route and asks for PDF/A', async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(pdf));
    const result = await convertDocx(fetcher, docx);
    expect(new Uint8Array(result)).toEqual(pdf);

    const request = fetcher.mock.calls[0]![0];
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/forms/libreoffice/convert');
    const form = await request.formData();
    expect(form.get('pdfa')).toBe('PDF/A-2b');
    expect(form.get('updateIndexes')).toBe('true');
    expect(form.get('skipEmptyPages')).toBe('true');
    const file = form.get('files') as File;
    expect(file.name).toBe('0001.docx');
    expect(file.size).toBe(docx.byteLength);
    expect(form.get('merge')).toBeNull();
  });

  it('merges several files into one PDF, in the order given', async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(pdf));
    const annex = new TextEncoder().encode('PK annex').buffer as ArrayBuffer;
    await convertDocuments(fetcher, [docx, annex, annex]);
    const form = await fetcher.mock.calls[0]![0].formData();
    expect((form.getAll('files') as File[]).map((file) => file.name)).toEqual([
      '0001.docx',
      '0002.docx',
      '0003.docx',
    ]);
    expect(form.get('merge')).toBe('true');
    expect(form.get('pdfa')).toBe('PDF/A-2b');
  });

  it('fails the same way when Gotenberg refuses, is unreachable, or answers something else', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = [
      async () => new Response('LibreOffice failed to convert', { status: 400 }),
      async () => Promise.reject(new Error('container did not start')),
      async () => new Response('<html>not a pdf</html>'),
    ];
    for (const fetcher of failing) {
      await expect(convertDocx(fetcher, docx, 0)).rejects.toThrow(pdfConversionFailed);
    }
    // The unreachable one was tried twice.
    expect(log).toHaveBeenCalledTimes(4);
    expect(String(log.mock.calls[0]![0])).toContain('LibreOffice failed to convert');
  });

  it('tries once more when the container fails to start, not when the file is refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const waking = vi
      .fn<(request: Request) => Promise<Response>>()
      .mockResolvedValueOnce(new Response('Failed to start container', { status: 500 }))
      .mockResolvedValueOnce(new Response(pdf));
    expect(new Uint8Array(await convertDocx(waking, docx, 0))).toEqual(pdf);
    expect(waking).toHaveBeenCalledTimes(2);

    const refusing = vi.fn(async () => new Response('bad file', { status: 400 }));
    await expect(convertDocx(refusing, docx, 0)).rejects.toThrow(pdfConversionFailed);
    expect(refusing).toHaveBeenCalledTimes(1);
  });

  it('fails as a conversion when the second attempt breaks off while answering', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = new ReadableStream({
      start: (controller) => controller.error(new Error('connection reset')),
    });
    const waking = vi
      .fn<(request: Request) => Promise<Response>>()
      .mockResolvedValueOnce(new Response('Failed to start container', { status: 500 }))
      .mockResolvedValueOnce(new Response(broken));
    await expect(convertDocx(waking, docx, 0)).rejects.toThrow(new Error(pdfConversionFailed));
  });
});

describe('convertForm', () => {
  it('converts without PDF/A, which would tag the fields into the structure tree', async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(pdf));
    await convertForm(fetcher, docx);
    const request = fetcher.mock.calls[0]![0];
    expect(new URL(request.url).pathname).toBe('/forms/libreoffice/convert');
    const form = await request.formData();
    expect(form.get('pdfa')).toBeNull();
    expect((form.get('files') as File).name).toBe('0001.docx');
  });
});

describe('convertXlsx', () => {
  it('posts the workbook to the LibreOffice route as an .xlsx and asks for PDF/A', async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(pdf));
    const xlsx = new TextEncoder().encode('PK xl/workbook.xml').buffer as ArrayBuffer;
    expect(new Uint8Array(await convertXlsx(fetcher, xlsx))).toEqual(pdf);
    const request = fetcher.mock.calls[0]![0];
    expect(new URL(request.url).pathname).toBe('/forms/libreoffice/convert');
    const form = await request.formData();
    const file = form.get('files') as File;
    expect(file.name).toBe('0001.xlsx');
    expect(file.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(file.size).toBe(xlsx.byteLength);
    expect(form.get('pdfa')).toBe('PDF/A-2b');
    expect(form.get('merge')).toBeNull();
  });

  it('fails as a conversion when Gotenberg refuses the workbook', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refusing = async () => new Response('LibreOffice failed to convert', { status: 400 });
    await expect(convertXlsx(refusing, new ArrayBuffer(4), 0)).rejects.toThrow(pdfConversionFailed);
  });
});

describe('mergePdfs', () => {
  it('merges PDFs in the order given and flattens their fields', async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(pdf));
    const second = new TextEncoder().encode('%PDF-1.7 second').buffer as ArrayBuffer;
    expect(new Uint8Array(await mergePdfs(fetcher, [pdf.buffer as ArrayBuffer, second]))).toEqual(
      pdf
    );
    const request = fetcher.mock.calls[0]![0];
    expect(new URL(request.url).pathname).toBe('/forms/pdfengines/merge');
    const form = await request.formData();
    expect((form.getAll('files') as File[]).map((file) => file.name)).toEqual([
      '0001.pdf',
      '0002.pdf',
    ]);
    expect(form.get('flatten')).toBe('true');
  });

  it('tries once more when the container fails to start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const waking = vi
      .fn<(request: Request) => Promise<Response>>()
      .mockResolvedValueOnce(new Response('Failed to start container', { status: 503 }))
      .mockResolvedValueOnce(new Response(pdf));
    await mergePdfs(waking, [pdf.buffer as ArrayBuffer], 0);
    expect(waking).toHaveBeenCalledTimes(2);
  });
});
