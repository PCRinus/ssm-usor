import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import {
  type ItmReportDocument,
  type ItmReportFormat,
  itmReportFormats,
} from '@ssm-usor/contracts';
import { itmReportSignatureFields } from '@ssm-usor/document-engine';
import type { Context } from 'hono';
import { PDFDocument } from 'pdf-lib';

import type { ApiEnv } from '../src/lib/env';
import { createPdfConverter } from '../src/lib/pdf';
import { signField } from '../src/lib/pdf-signing';
import { createSigner } from '../src/lib/signer';
import { sampleReport } from '../src/modules/itm-reports/document.fixture';
import { renderItmReportForSigning } from '../src/modules/itm-reports/render';

// The ITM report's signing PDF in every format, on LibreOffice through Gotenberg and the signer
// container, which CI does not have: for each format and number of clients it draws the PDF the
// report is signed on, signs the certificate holder's field (certifying) and the head of the
// service's, and validates both against a throwaway certificate authority. No database: the Word
// templates are read from the document engine.
//
//   GOTENBERG_URL=http://localhost:3300 SIGNER_URL=http://localhost:3301 \
//     pnpm --filter @ssm-usor/api itm-report-signing:check:local \
//       [-- --out /tmp/itm --clients 1,7 --formats bihor,brasov]
//
// The signer must be this branch's: one built before `/add-signature-fields` answers 404.

const { GOTENBERG_URL, SIGNER_URL } = process.env;
if (!GOTENBERG_URL || !SIGNER_URL) {
  console.error('Set GOTENBERG_URL and SIGNER_URL.');
  process.exit(1);
}
const option = (name: string) =>
  process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const out = option('--out');
const counts = (option('--clients') ?? '1,4,6,7,9,14').split(',').map(Number);
const formats = (option('--formats')?.split(',') ?? itmReportFormats) as ItmReportFormat[];
if (out) mkdirSync(out, { recursive: true });

const env = { GOTENBERG_URL, SIGNER_URL } as ApiEnv['Bindings'];
const c = { env, req: { raw: new Request('http://localhost/') } } as unknown as Context<ApiEnv>;
const pdf = createPdfConverter(c)!;
const signer = createSigner(c)!;
let tries = 0;
const counted = {
  ...signer,
  addSignatureFields: (...args: Parameters<typeof signer.addSignatureFields>) => {
    tries += 1;
    return signer.addSignatureFields(...args);
  },
};

const templates = new URL('../../../packages/document-engine/templates/other/', import.meta.url);
const services = {
  readWordTemplate: async (typeKey: string) =>
    new Uint8Array(readFileSync(new URL(`${typeKey}.docx`, templates))),
  pdf,
};

function authority() {
  const folder = mkdtempSync(join(tmpdir(), 'itm-report-signing-'));
  const openssl = (...args: string[]) =>
    execFileSync('openssl', args, { cwd: folder, stdio: ['ignore', 'ignore', 'pipe'] });
  const ec = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes'];
  openssl(
    'req',
    '-x509',
    ...ec,
    '-keyout',
    'ca.key',
    '-out',
    'ca.pem',
    '-days',
    '30',
    '-subj',
    '/CN=SSM Usor test CA',
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-addext',
    'keyUsage=critical,keyCertSign,cRLSign'
  );
  writeFileSync(
    join(folder, 'leaf.ext'),
    'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,nonRepudiation\n'
  );
  const people = ['Ioana Exemplescu', 'Radu Probescu'].map((name, index) => {
    openssl(
      'req',
      ...ec,
      '-keyout',
      `${index}.key`,
      '-out',
      `${index}.csr`,
      '-subj',
      `/CN=${name}`
    );
    openssl(
      'x509',
      '-req',
      '-in',
      `${index}.csr`,
      '-CA',
      'ca.pem',
      '-CAkey',
      'ca.key',
      '-out',
      `${index}.pem`,
      '-days',
      '30',
      '-extfile',
      'leaf.ext'
    );
    return {
      name,
      key: readFileSync(join(folder, `${index}.key`), 'utf8'),
      certificatePem: readFileSync(join(folder, `${index}.pem`), 'utf8'),
    };
  });
  const chain = readFileSync(join(folder, 'ca.pem'), 'utf8');
  rmSync(folder, { recursive: true });
  return { people, chain };
}

async function signingKey(pem: string) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  return (toSign: ArrayBuffer) =>
    crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, toSign);
}

function reportOf(format: ItmReportFormat, count: number): ItmReportDocument {
  const rows = Array.from({ length: count }, (_, index) => {
    const { values } = sampleReport.rows[index % sampleReport.rows.length]!;
    return {
      clientId: `0b6f4c1e-1d2a-4c3b-8e4f-${String(index).padStart(12, '0')}`,
      values: { ...values, beneficiary: `${values.beneficiary} ${index + 1}` },
    };
  });
  return { ...sampleReport, format, rows };
}

async function placedFields(bytes: Uint8Array) {
  const document = await PDFDocument.load(bytes);
  const pages = document.getPages().map((page) => page.ref);
  const placed: Record<string, { page: number; rect: number[] }> = {};
  for (const field of document.getForm().getFields()) {
    const [widget] = field.acroField.getWidgets();
    const page = widget?.P();
    if (!widget || !page) continue;
    const { x, y, width, height } = widget.getRectangle();
    placed[field.getName()] = {
      page: pages.findIndex((each) => each === page) + 1,
      rect: [x, y, x + width, y + height].map(Math.round),
    };
  }
  return { pages: pages.length, placed };
}

const { people, chain } = authority();
const [holder, head] = await Promise.all(
  people.map(async (person) => ({ ...person, sign: await signingKey(person.key) }))
);
const slots = [
  { field: itmReportSignatureFields.legal_representative, person: holder! },
  { field: itmReportSignatureFields.head_of_service, person: head! },
];

let failed = false;
for (const format of formats) {
  for (const count of counts) {
    const name = `${format}-${count}`;
    try {
      const report = reportOf(format, count);
      tries = 0;
      let bytes = new Uint8Array(await renderItmReportForSigning(report, services, counted));
      const { pages, placed } = await placedFields(bytes);
      for (const [index, { field, person }] of slots.entries()) {
        bytes = await signField(
          signer,
          bytes,
          {
            field,
            certificatePem: person.certificatePem,
            chainPem: [chain],
            reason: 'Verificare',
            signedAt: new Date(),
            certify: index === 0,
            lockFields: [],
            name: person.name,
          },
          async (toSign) => person.sign(toSign)
        );
      }
      if (out) writeFileSync(join(out, `${name}.pdf`), bytes);
      const validations = await signer.validate(new Uint8Array(bytes).buffer, [chain]);
      const valid =
        validations.length === 2 &&
        validations.every((each) => each.intact && each.modificationsPermitted && each.trusted) &&
        validations.find((each) => each.field === slots[0]!.field)?.certified === true;
      failed ||= !valid;
      const where = slots
        .map(({ field }) => `${field} on p. ${placed[field]?.page} at ${placed[field]?.rect}`)
        .join(', ');
      const retried = tries > 1 ? '; first try refused, labels moved to a new page' : '';
      console.log(
        `${name}: ${pages} pages; ${where}${retried}; ${valid ? 'signed and valid' : 'NOT VALID'}`
      );
    } catch (error) {
      failed = true;
      console.log(`${name}: FAILED ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

if (failed) {
  process.exitCode = 1;
  console.error('Some formats did not sign.');
} else {
  console.log('Every format signs, and both signatures validate and chain to the authority.');
}
