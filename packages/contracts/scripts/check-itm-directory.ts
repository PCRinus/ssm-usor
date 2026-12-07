import { writeFile } from 'node:fs/promises';

import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { portalUserAgent } from '../../legislation/src/portal.ts';
import { itmDirectory, type ItmDirectoryEntry } from '../src/itm-directory.ts';
import {
  hasAddress,
  hasEmail,
  hasName,
  hasPhone,
  hasUrl,
  normalizePage,
  normalizeText,
} from './itm-directory-matchers.ts';

const concurrency = 4;
const attempts = 3;
const timeoutMs = 10_000;

const [jsonPath, markdownPath] = process.argv.slice(2);
if (!jsonPath || !markdownPath) {
  throw new Error('Usage: pnpm itm:check <result.json> <summary.md>');
}

type Field = keyof ItmDirectoryEntry;
type FindingKind = 'changed' | 'unreachable';
type Finding = {
  kind: FindingKind;
  county: string;
  field: Field;
  value: string;
  url: string;
};

const fieldLabels: Record<Field, string> = {
  name: 'Denumire',
  website: 'Site',
  eventFormUrl: 'Formular de comunicare a evenimentului',
  registryAddress: 'Adresă registratură',
  registryEmail: 'E-mail registratură',
  eventEmail: 'E-mail pentru comunicarea evenimentelor',
  registryPhone: 'Telefon registratură',
};

const fields = Object.keys(fieldLabels) as Field[];
const checks = Object.entries(itmDirectory).flatMap(([county, entry]) =>
  fields.flatMap((field) => {
    const contact = entry[field];
    if (!contact) return [];
    return [{ county, field, ...contact, isLink: field === 'website' || field === 'eventFormUrl' }];
  })
);

type Page = { url: string; content: ReturnType<typeof normalizePage> | null };

async function pdfText(data: Uint8Array) {
  const loading = getDocument({ data, useSystemFonts: false, useWasm: false });
  try {
    const pdf = await loading.promise;
    const pages: string[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent();
      pages.push(
        items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('')
      );
    }
    return pages.join('\n');
  } finally {
    await loading.destroy();
  }
}

async function fetchPage(url: string, readBody: boolean): Promise<Page | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    let pdf: string | null = null;
    let html: string | null = null;
    let pageUrl: string;
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': portalUserAgent },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok || !readBody) await response.body?.cancel().catch(() => {});
      if (!response.ok) continue;
      pageUrl = response.url;
      if (readBody) {
        const bytes = await response.arrayBuffer();
        const contentType = response.headers.get('content-type') ?? '';
        if (
          contentType.startsWith('application/pdf') ||
          new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
        ) {
          pdf = await pdfText(new Uint8Array(bytes));
        } else {
          const utf8 = new TextDecoder().decode(bytes);
          const charset = (contentType.match(/charset=["']?([\w-]+)/i) ??
            utf8.slice(0, 2048).match(/charset\s*=\s*["']?([\w-]+)/i))?.[1];
          html = charset ? new TextDecoder(charset).decode(bytes) : utf8;
        }
      }
    } catch {
      continue;
    }
    const content =
      pdf !== null
        ? normalizeText(pdf, pageUrl)
        : html === null
          ? null
          : normalizePage(html, pageUrl);
    return { url: pageUrl, content };
  }
  return null;
}

function present(check: (typeof checks)[number], page: Page) {
  if (check.isLink && check.sourceUrl === check.value) return true;
  const { content, url } = page;
  if (!content) throw new Error(`Missing response body for ${check.sourceUrl}`);
  const { value } = check;
  switch (check.field) {
    case 'name':
      return hasName(content, value);
    case 'registryAddress':
      return hasAddress(content, value);
    case 'registryPhone':
      return hasPhone(content, value);
    case 'eventEmail':
    case 'registryEmail':
      return hasEmail(content, value);
    case 'website':
    case 'eventFormUrl':
      return hasUrl(content, value, url);
  }
}

function markdown(findings: Finding[]) {
  if (findings.length === 0)
    return 'Toate datele publicate în directorul ITM au trecut verificarea.\n';

  const headings: Record<FindingKind, string> = {
    changed: 'Date care nu mai apar în sursă',
    unreachable: 'Pagini inaccesibile',
  };
  const sections = Object.entries(headings).flatMap(([kind, heading]) => {
    const rows = findings
      .filter((finding) => finding.kind === kind)
      .map(
        ({ county, field, value, url }) =>
          `- **${county}** · ${fieldLabels[field]} · ${value} · <${url}>`
      );
    return rows.length === 0 ? [] : [`## ${heading}\n\n${rows.join('\n')}`];
  });
  return `Verificarea directorului ITM a găsit ${findings.length} semnalări.\n\n${sections.join('\n\n')}\n`;
}

const targets = new Map<string, boolean>();
for (const { sourceUrl, value, isLink } of checks) {
  targets.set(sourceUrl, Boolean(targets.get(sourceUrl)) || !isLink || sourceUrl !== value);
  if (isLink && !targets.has(value)) targets.set(value, false);
}

const queue = targets.entries();
const pages = new Map<string, Page | null>();
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    for (const [url, readBody] of queue) pages.set(url, await fetchPage(url, readBody));
  })
);

const findings: Finding[] = [];
for (const check of checks) {
  const { county, field, sourceUrl, value, isLink } = check;
  const source = pages.get(sourceUrl);
  if (!source) {
    findings.push({ kind: 'unreachable', county, field, value, url: sourceUrl });
  } else if (!present(check, source)) {
    findings.push({ kind: 'changed', county, field, value, url: sourceUrl });
  }
  if (isLink && value !== sourceUrl && !pages.get(value)) {
    findings.push({ kind: 'unreachable', county, field, value, url: value });
  }
}

const result = {
  countiesChecked: Object.keys(itmDirectory).length,
  fieldsChecked: checks.length,
  urlsChecked: targets.size,
  findings,
};
const summary = markdown(findings);
await Promise.all([
  writeFile(jsonPath, `${JSON.stringify(result, null, 2)}\n`),
  writeFile(markdownPath, summary),
]);
process.stdout.write(summary);
