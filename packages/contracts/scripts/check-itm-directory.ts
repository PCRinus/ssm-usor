import { writeFile } from 'node:fs/promises';

import { portalUserAgent } from '../../legislation/src/portal.ts';
import { countyCodes } from '../src/counties.ts';
import { itmDirectory } from '../src/itm-directory.ts';

const concurrency = 4;
const attempts = 3;
const timeoutMs = 10_000;

const [jsonPath, markdownPath] = process.argv.slice(2);
if (!jsonPath || !markdownPath) {
  throw new Error('Usage: pnpm itm:check <result.json> <summary.md>');
}

type Field = 'website' | 'eventFormUrl' | 'eventFormNeedsEmployerAccount';
type FindingKind = 'changed' | 'unreachable';
type Finding = {
  kind: FindingKind;
  county: string;
  field: Field;
  url: string;
  value?: string;
};

const fieldLabels: Record<Field, string> = {
  website: 'Site',
  eventFormUrl: 'Formular de comunicare a evenimentului',
  eventFormNeedsEmployerAccount: 'Formularul necesită cont de angajator',
};

async function fetchFinalUrl(url: string): Promise<string | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': portalUserAgent },
        signal: AbortSignal.timeout(timeoutMs),
      });
      await response.body?.cancel().catch(() => {});
      if (response.ok) return response.url;
    } catch {
      continue;
    }
  }
  return null;
}

function needsEmployerAccount(finalUrl: string) {
  return new URL(finalUrl).searchParams.get('_58_struts_action') === '/login/login';
}

function markdown(findings: Finding[]) {
  if (findings.length === 0) return 'Toate legăturile din directorul ITM au trecut verificarea.\n';

  const headings: Record<FindingKind, string> = {
    changed: 'Comportament schimbat',
    unreachable: 'Pagini inaccesibile',
  };
  const sections = Object.entries(headings).flatMap(([kind, heading]) => {
    const rows = findings
      .filter((finding) => finding.kind === kind)
      .map(({ county, field, value, url }) =>
        value
          ? `- **${county}** · ${fieldLabels[field]} · ${value} · <${url}>`
          : `- **${county}** · ${fieldLabels[field]} · <${url}>`
      );
    return rows.length === 0 ? [] : [`## ${heading}\n\n${rows.join('\n')}`];
  });
  return `Verificarea directorului ITM a găsit ${findings.length} semnalări.\n\n${sections.join('\n\n')}\n`;
}

const urls = new Set<string>();
for (const county of countyCodes) {
  const { website, eventFormUrl } = itmDirectory[county];
  urls.add(website);
  if (eventFormUrl) urls.add(eventFormUrl);
}

const queue = urls.values();
const finalUrls = new Map<string, string | null>();
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    for (const url of queue) finalUrls.set(url, await fetchFinalUrl(url));
  })
);

const findings: Finding[] = [];
for (const county of countyCodes) {
  const { website, eventFormUrl, eventFormNeedsEmployerAccount } = itmDirectory[county];
  if (!finalUrls.get(website)) {
    findings.push({ kind: 'unreachable', county, field: 'website', url: website });
  }
  if (!eventFormUrl) continue;
  const landed = finalUrls.get(eventFormUrl);
  if (!landed) {
    findings.push({ kind: 'unreachable', county, field: 'eventFormUrl', url: eventFormUrl });
  } else if (needsEmployerAccount(landed) !== eventFormNeedsEmployerAccount) {
    findings.push({
      kind: 'changed',
      county,
      field: 'eventFormNeedsEmployerAccount',
      value: eventFormNeedsEmployerAccount ? 'Da' : 'Nu',
      url: eventFormUrl,
    });
  }
}

const result = {
  countiesChecked: countyCodes.length,
  urlsChecked: urls.size,
  findings,
};
const summary = markdown(findings);
await Promise.all([
  writeFile(jsonPath, `${JSON.stringify(result, null, 2)}\n`),
  writeFile(markdownPath, summary),
]);
process.stdout.write(summary);
