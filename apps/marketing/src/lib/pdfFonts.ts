import { FONT_ASSET_ROOT, loadDefaultFonts } from '@docx-editor.dev/fonts';

export interface PdfFontBytes {
  readonly regular: Uint8Array;
  readonly bold: Uint8Array;
}

let cachedFontsPromise: Promise<PdfFontBytes> | null = null;

interface NodeFsPromisesLike {
  readFile(path: string): Promise<ArrayBufferView | ArrayBuffer>;
}

interface NodeUrlLike {
  fileURLToPath(url: string): string;
}

async function createNodeFileFetcher(): Promise<typeof fetch> {
  const fsModuleName = 'node:' + 'fs/promises';
  const urlModuleName = 'node:' + 'url';
  const fs = (await import(/* @vite-ignore */ fsModuleName)) as unknown as NodeFsPromisesLike;
  const url = (await import(/* @vite-ignore */ urlModuleName)) as unknown as NodeUrlLike;

  const nodeFetch = async (input: string | URL | Request): Promise<Response> => {
    const target =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const data = await fs.readFile(url.fileURLToPath(target));
    const view =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const bytes = new Uint8Array(view.byteLength);
    bytes.set(view);
    return new Response(bytes, { status: 200 });
  };
  return nodeFetch as typeof fetch;
}

export async function loadLiberationSansFonts(): Promise<PdfFontBytes> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      const fetcher =
        FONT_ASSET_ROOT.protocol === 'file:' ? await createNodeFileFetcher() : undefined;
      const fragment = await loadDefaultFonts({
        families: ['Arial'],
        faces: [
          { weight: 400, style: 'normal' },
          { weight: 700, style: 'normal' },
        ],
        fetcher,
      });

      const regular = fragment.sources.find((s) => s.request.weight === 400)?.bytes;
      const bold = fragment.sources.find((s) => s.request.weight === 700)?.bytes;
      if (!regular || !bold) {
        const reason = fragment.failures.map((f) => `${f.file}: ${f.diagnostic}`).join('; ');
        throw new Error(
          `Nu s-au putut încărca fonturile PDF Liberation Sans (${reason || 'lipsă'}).`
        );
      }
      return { regular, bold };
    })().catch((err) => {
      cachedFontsPromise = null;
      throw err;
    });
  }
  return cachedFontsPromise;
}
