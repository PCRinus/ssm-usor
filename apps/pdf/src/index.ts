import { Container, getContainer, getRandom } from '@cloudflare/containers';
import {
  type BeginSignatureOptions,
  type BeginSignatureResult,
  extractorOverHttp,
  type ExtractorService,
  type LabelledSignatureField,
  type PdfService,
  type PdfText,
  type SignatureValidation,
  signerOverHttp,
  type SignerService,
} from '@ssm-usor/contracts';
import { WorkerEntrypoint } from 'cloudflare:workers';

import { convertDocuments, convertDocx, convertForm, convertXlsx, mergePdfs } from './convert';
import { postToExtractor } from './extract';
import { postToSigner } from './sign';

type PdfEnv = {
  GOTENBERG: DurableObjectNamespace<Gotenberg>;
  SIGNER: DurableObjectNamespace<Signer>;
  EXTRACTOR: DurableObjectNamespace<Extractor>;
};

// Word to PDF needs a layout engine, in practice LibreOffice, which cannot run in a Worker
// (ADR 005), a PAdES signature needs pyHanko (ADR 023), and reading an import's files needs
// LibreOffice, poppler and ImageMagick (ADR 030). This Worker owns the containers that run them
// and offers their methods over a service binding, as apps/mail does for email. It has no routes.

export class Gotenberg extends Container {
  defaultPort = 3000;
  // Readiness is a request that gets an answer; Gotenberg has a route made for it.
  pingEndpoint = 'gotenberg/health';
  // Paid for while awake. Issuing comes in bursts, a client's set at a time, so it stays up
  // between documents and sleeps soon after.
  sleepAfter = '10m';
  // It converts what it is handed and has no reason to call anyone.
  enableInternet = false;
}

export class Signer extends Container {
  defaultPort = 3301;
  pingEndpoint = 'signer/health';
  // A signature's two phases must reach the instance that holds its session, which it keeps for
  // the same ten minutes.
  sleepAfter = '10m';
  // Nothing is fetched while signing or validating: no revocation lists, no timestamps.
  enableInternet = false;
}

// The Extractor's `max_instances` in wrangler.jsonc: a name past it gets no container.
const extractorInstances = 2;

// Beside Gotenberg rather than inside it: Gotenberg's pinned LibreOffice decides where the app's
// own documents break pages, and its routes only make PDFs.
export class Extractor extends Container {
  defaultPort = 3302;
  pingEndpoint = 'extractor/health';
  // An import sends its files one queue message each, in a burst, then nothing.
  sleepAfter = '5m';
  // It reads what it is handed; an uploaded file must not reach anything.
  enableInternet = false;
}

export class Pdf
  extends WorkerEntrypoint<PdfEnv>
  implements PdfService, SignerService, ExtractorService
{
  async convertDocx(docx: ArrayBuffer): Promise<ArrayBuffer> {
    const container = getContainer(this.env.GOTENBERG);
    // `fetch` starts the container when it sleeps and waits for its port.
    return convertDocx((request) => container.fetch(request), docx);
  }

  async convertDocuments(files: ArrayBuffer[]): Promise<ArrayBuffer> {
    const container = getContainer(this.env.GOTENBERG);
    return convertDocuments((request) => container.fetch(request), files);
  }

  async convertForm(docx: ArrayBuffer): Promise<ArrayBuffer> {
    const container = getContainer(this.env.GOTENBERG);
    return convertForm((request) => container.fetch(request), docx);
  }

  async convertXlsx(xlsx: ArrayBuffer): Promise<ArrayBuffer> {
    const container = getContainer(this.env.GOTENBERG);
    return convertXlsx((request) => container.fetch(request), xlsx);
  }

  async mergePdfs(files: ArrayBuffer[]): Promise<ArrayBuffer> {
    const container = getContainer(this.env.GOTENBERG);
    return mergePdfs((request) => container.fetch(request), files);
  }

  private signer(): SignerService {
    const container = getContainer(this.env.SIGNER);
    return signerOverHttp(postToSigner((request) => container.fetch(request)));
  }

  async prepareSheet(pdf: ArrayBuffer, signatureFields: string[]): Promise<ArrayBuffer> {
    return this.signer().prepareSheet(pdf, signatureFields);
  }

  async addSignatureFields(
    pdf: ArrayBuffer,
    fields: LabelledSignatureField[],
    bottomMargin: number
  ): Promise<ArrayBuffer> {
    return this.signer().addSignatureFields(pdf, fields, bottomMargin);
  }

  async fillFields(pdf: ArrayBuffer, values: Record<string, string>): Promise<ArrayBuffer> {
    return this.signer().fillFields(pdf, values);
  }

  async beginSignature(
    pdf: ArrayBuffer,
    options: BeginSignatureOptions
  ): Promise<BeginSignatureResult> {
    return this.signer().beginSignature(pdf, options);
  }

  async finishSignature(
    prepared: ArrayBuffer,
    sessionToken: string,
    signature: ArrayBuffer
  ): Promise<ArrayBuffer> {
    return this.signer().finishSignature(prepared, sessionToken, signature);
  }

  async validate(pdf: ArrayBuffer, trustRootsPem?: string[]): Promise<SignatureValidation[]> {
    return this.signer().validate(pdf, trustRootsPem);
  }

  async stampPages(pdf: ArrayBuffer, text: string): Promise<ArrayBuffer> {
    return this.signer().stampPages(pdf, text);
  }

  private extractor(): ExtractorService {
    // An instance per request, a retry included, so a retry can reach the one a slow file is not
    // holding.
    return extractorOverHttp(
      postToExtractor(async (request) =>
        (await getRandom(this.env.EXTRACTOR, extractorInstances)).fetch(request)
      )
    );
  }

  async docToDocx(doc: ArrayBuffer): Promise<ArrayBuffer> {
    return this.extractor().docToDocx(doc);
  }

  async pdfText(pdf: ArrayBuffer): Promise<PdfText> {
    return this.extractor().pdfText(pdf);
  }

  async pdfPageImage(pdf: ArrayBuffer, page: number): Promise<ArrayBuffer> {
    return this.extractor().pdfPageImage(pdf, page);
  }

  async imageToJpeg(image: ArrayBuffer): Promise<ArrayBuffer> {
    return this.extractor().imageToJpeg(image);
  }
}

export default {
  fetch: () => new Response(null, { status: 404 }),
} satisfies ExportedHandler<PdfEnv>;
