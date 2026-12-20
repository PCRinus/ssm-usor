import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildClientDetail,
  buildClientDocuments,
  buildClientOverview,
  buildConfirmedEmployeeImport,
  buildDashboardSummary,
  buildEmployeesList,
  buildImportReviewDetail,
  buildItmReport,
  buildItmReportList,
  buildLegislationActs,
  buildLegislationChangeDetail,
  buildMeResponse,
  buildPortalFixtures,
  buildRadar,
  buildRiskLibrary,
  buildSignaturesList,
  buildWorkAccidentCase,
  FIXED_NOW_ISO,
  IDS,
} from './lib/screen-fixtures.ts';

const here = dirname(fileURLToPath(import.meta.url));
const marketingRoot = resolve(here, '..');
const repoRoot = resolve(marketingRoot, '../..');
const screensDir = join(marketingRoot, 'src/assets/screens');
const ogPath = join(marketingRoot, 'public/brand/og.png');
const logoPath = join(marketingRoot, 'src/assets/brand/logo.png');

interface PlaywrightLocator {
  first(): PlaywrightLocator;
  waitFor(opts: { state: string; timeout?: number }): Promise<void>;
  click(): Promise<void>;
  isVisible(opts?: { timeout?: number }): Promise<boolean>;
  innerText(): Promise<string>;
}

interface PlaywrightPage {
  url(): string;
  clock: { setFixedTime(date: Date): Promise<void> };
  setContent(html: string): Promise<void>;
  evaluate<T>(fn: () => T): Promise<T>;
  screenshot(opts: { path: string; type: 'png' }): Promise<Buffer>;
  goto(url: string, opts: { waitUntil: string }): Promise<unknown>;
  getByTestId(id: string): PlaywrightLocator;
  getByText(text: string): PlaywrightLocator;
  getByRole(role: string, opts?: { name?: string | RegExp }): PlaywrightLocator;
  locator(selector: string): PlaywrightLocator;
  waitForTimeout(ms: number): Promise<void>;
  on(event: 'pageerror', cb: (err: Error) => void): void;
  on(event: 'console', cb: (msg: { type(): string; text(): string }) => void): void;
}

interface PlaywrightRoute {
  request(): { url(): string };
  fulfill(opts: { json: unknown }): Promise<void>;
}

interface PlaywrightContext {
  newPage(): Promise<PlaywrightPage>;
  addInitScript<Arg>(fn: (arg: Arg) => void, arg: Arg): Promise<void>;
  route(pattern: string, handler: (route: PlaywrightRoute) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}

interface PlaywrightBrowser {
  newContext(opts: {
    viewport: { width: number; height: number };
    deviceScaleFactor?: number;
    locale?: string;
    timezoneId?: string;
  }): Promise<PlaywrightContext>;
  close(): Promise<void>;
}

const appRequire = createRequire(join(repoRoot, 'apps/app/package.json'));
const { chromium } = appRequire('@playwright/test') as {
  chromium: { launch: () => Promise<PlaywrightBrowser> };
};

const APP_PORT = 4181;
const PORTAL_PORT = 4182;
const APP_URL = `http://127.0.0.1:${APP_PORT}`;
const PORTAL_URL = `http://127.0.0.1:${PORTAL_PORT}`;
const MOCK_API_URL = 'http://127.0.0.1:4189';
const MOCK_SUPABASE_URL = 'https://mock.supabase.co';

const MOCK_ENV = {
  ...process.env,
  VITE_SUPABASE_URL: MOCK_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_mock_marketing_screens',
  VITE_API_URL: MOCK_API_URL,
  VITE_HELP_URL: 'https://help.ssmusor.ro',
  VITE_ADMIN_URL: 'https://admin.ssmusor.ro',
  VITE_POSTHOG_PROJECT_TOKEN: '',
  RELEASE_TAG: '2026.12.09',
  VITE_COMMIT_SHA: '2026.12.09',
};

function startVite(workspaceDir: string, port: number): ChildProcess {
  const viteBin = join(workspaceDir, 'node_modules/.bin/vite');
  const child = spawn(
    viteBin,
    ['--mode', 'test', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: workspaceDir,
      env: MOCK_ENV,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  child.stderr?.on('data', (chunk) => {
    const line = String(chunk).trim();
    if (line && !line.includes('DEPRECATION')) process.stderr.write(`[vite:${port}] ${line}\n`);
  });
  return child;
}

async function waitForHttp(url: string, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function base64Url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function makeSessionPayload(email: string) {
  const nowSec = Math.floor(Date.now() / 1000);
  const accessToken = [
    base64Url({ alg: 'HS256', typ: 'JWT' }),
    base64Url({
      aud: 'authenticated',
      exp: nowSec + 86400,
      iat: nowSec,
      sub: IDS.userId,
      email,
      role: 'authenticated',
      aal: 'aal1',
      amr: [{ method: 'password', timestamp: nowSec }],
    }),
    'mock-signature',
  ].join('.');
  return {
    access_token: accessToken,
    refresh_token: 'mock-refresh-token',
    expires_in: 86400,
    expires_at: nowSec + 86400,
    token_type: 'bearer',
    user: {
      id: IDS.userId,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: '2026-09-01T08:00:00.000Z',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      factors: [],
      created_at: '2026-09-01T08:00:00.000Z',
      updated_at: '2026-12-01T08:00:00.000Z',
    },
  };
}

function appApiHandler(
  pathname: string,
  searchParams: URLSearchParams,
  itmReport: 'draft' | 'signing' = 'draft'
): unknown {
  const docs = buildClientDocuments();
  const leg = buildLegislationActs();
  const accident = buildWorkAccidentCase();

  if (pathname === '/organization/itm-reports') return buildItmReportList();
  if (pathname === '/organization/itm-reports/2026/2') return buildItmReport(itmReport);
  if (pathname === '/radar') return buildRadar();
  if (pathname === '/radar/settings') return buildRadar().settings;
  if (pathname === '/radar/visit') return {};
  if (pathname === '/me') return buildMeResponse();
  if (pathname === '/me/setup') {
    return {
      dismissed: true,
      steps: [],
      skips: [],
    };
  }
  if (pathname === '/releases') return { items: [] };
  if (pathname === '/dashboard/summary') return buildDashboardSummary();
  if (pathname === '/documents/behind/summary') return leg.behindSummary;
  if (pathname === '/documents/behind') return docs.behind;
  if (pathname === '/me/signatures' || pathname === '/signatures') return buildSignaturesList();
  if (pathname === '/evaluation-profiles') return buildRiskLibrary();
  if (pathname === '/legislation/acts') return leg.acts;
  if (pathname === '/legislation/runs/latest') return leg.latestRun;
  if (pathname === '/legislation/changes/open') return { items: [] };
  if (pathname === `/legislation/changes/${IDS.changeId}`) return buildLegislationChangeDetail();

  if (pathname === '/imports') {
    if (
      searchParams.get('kind') === 'employees' &&
      searchParams.get('status') === 'confirmed' &&
      searchParams.get('clientId') === IDS.clientId
    ) {
      return buildConfirmedEmployeeImport();
    }
    return { items: [] };
  }
  if (pathname === `/imports/${IDS.importId}`) return buildImportReviewDetail();

  if (pathname === '/clients') {
    return {
      items: [
        { id: IDS.clientId, legalName: 'Brutăria Spicul Auriu SRL' },
        { id: IDS.otherClientId, legalName: 'Atelier Nord SRL' },
        { id: IDS.thirdClientId, legalName: 'Veloce Cafe SRL' },
      ],
      page: 1,
      pageSize: 25,
      total: 3,
      unfilteredTotal: 3,
    };
  }
  if (pathname === `/clients/${IDS.clientId}`) return buildClientDetail();
  if (pathname === `/clients/${IDS.clientId}/overview`) return buildClientOverview();
  if (pathname === `/clients/${IDS.clientId}/employees`) return buildEmployeesList();
  if (pathname === `/clients/${IDS.clientId}/job-positions`) {
    return {
      items: [
        { id: 'jp-1', name: 'Brutar', archivedAt: null },
        { id: 'jp-2', name: 'Patiser', archivedAt: null },
        { id: 'jp-3', name: 'Ajutor brutar', archivedAt: null },
      ],
    };
  }
  if (pathname === `/clients/${IDS.clientId}/workplaces`) {
    return {
      items: [
        {
          id: IDS.workplaceId,
          name: 'Sediu și laborator panificație',
          isRegisteredOffice: true,
          countyCode: 'SB',
          locality: 'Sibiu',
          addressLine: 'Str. Morilor nr. 14',
          archivedAt: null,
        },
      ],
    };
  }
  if (pathname === `/clients/${IDS.clientId}/documents`) return docs.documents;
  if (pathname === `/clients/${IDS.clientId}/documents/readiness`) {
    return { ready: true, missing: [], hints: [], currentEmployeeCount: 39 };
  }
  if (pathname === `/clients/${IDS.clientId}/document-details`) {
    return {
      documentDetails: {
        legalRepresentativeName: 'Ioana Mureșan',
        legalRepresentativeRole: 'Administrator',
        periodicTrainingMinutes: 120,
        administrativeTrainingIntervalMonths: 12,
        administrativeTrainingNotApplicable: false,
        workerTrainingIntervalMonths: 6,
        workerTrainingNotApplicable: false,
        trainingFirstMonth: 2,
        trainingDayFrom: 1,
        trainingDayTo: 10,
      },
    };
  }
  if (pathname === `/clients/${IDS.clientId}/work-accidents/${IDS.caseId}`) {
    return accident.caseResponse;
  }
  if (pathname === `/clients/${IDS.clientId}/work-accidents/${IDS.caseId}/documents`) {
    return accident.documentsResponse;
  }
  if (pathname === `/clients/${IDS.clientId}/work-accidents/${IDS.caseId}/statements`) {
    return accident.statementsResponse;
  }
  if (
    pathname ===
    `/clients/${IDS.clientId}/work-accidents/${IDS.caseId}/victims/${IDS.victimId}/fiam`
  ) {
    return accident.fiamResponse;
  }
  if (pathname === `/clients/${IDS.clientId}/responsible-persons`) return { items: [] };
  if (pathname === `/clients/${IDS.clientId}/fire-equipment`) return { items: [] };
  if (pathname === `/clients/${IDS.clientId}/fire-installations`) return { items: [] };

  console.warn(
    `[app mock] Unhandled GET ${pathname}${searchParams.toString() ? `?${searchParams}` : ''}`
  );
  return { items: [] };
}

function portalApiHandler(
  pathname: string,
  options: { emptySignatures?: boolean; withAccidentDocs?: boolean }
): unknown {
  const fx = buildPortalFixtures();
  const base = `/portal/participants/${IDS.participantId}`;

  if (pathname === '/portal/me') return fx.me;
  if (pathname === `${base}/data`) return fx.employeeData;
  if (pathname === `${base}/training-records`) return fx.trainingRecords;
  if (pathname === `${base}/sheets`) return fx.sheets;
  if (pathname === `${base}/signature-requests`) {
    return options.emptySignatures ? { items: [] } : fx.signatureRequests;
  }
  if (pathname === `${base}/signing-agreement` || pathname === `${base}/signing-agreement/state`) {
    return options.emptySignatures ? { agreement: null, unavailable: null } : fx.agreementState;
  }
  if (pathname === `${base}/signing-agreements`) return { items: [] };
  if (pathname === `${base}/employees/signature-requests`) return { items: [] };
  if (pathname === `${base}/sheets/ssm/link` || pathname === `${base}/sheets/su/link`) {
    return { url: 'https://files.example.test/fisa.pdf', fileName: 'fisa.pdf' };
  }
  if (pathname === `${base}/tests`) return fx.tests;
  if (pathname === `${base}/tests/ssm/hiring/study-card`) return fx.studyCard;
  if (pathname === `${base}/tests/ssm/hiring/attempts`) {
    return { attempt: fx.tests.ssm.inProgress };
  }
  if (pathname === `${base}/work-accident-statements`) return { items: [] };
  if (pathname === `${base}/work-accident-statements/${IDS.statementId}`) {
    return fx.statementDetail;
  }
  if (pathname === `${base}/accident-documents`) {
    return options.withAccidentDocs ? fx.accidentDocuments : { items: [] };
  }

  console.warn(`[portal mock] Unhandled GET ${pathname}`);
  return { items: [] };
}

interface ShotSpec {
  name: string;
  target: 'app' | 'portal';
  path: string;
  viewport: { width: number; height: number };
  deviceScaleFactor?: number;
  waitForTestId: string;
  portalOptions?: { emptySignatures?: boolean; withAccidentDocs?: boolean };
  itmReport?: 'draft' | 'signing';
  fixedNow?: string;
  afterLoad?: (page: PlaywrightPage) => Promise<void>;
}

const SHOTS: ShotSpec[] = [
  {
    name: 'dashboard',
    target: 'app',
    path: '/dashboard',
    viewport: { width: 1440, height: 900 },
    waitForTestId: 'dashboard-todo',
  },
  {
    name: 'phone-dashboard',
    target: 'app',
    path: '/dashboard',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    waitForTestId: 'dashboard-todo',
  },
  {
    name: 'import-review',
    target: 'app',
    path: `/clienti/import/${IDS.importId}`,
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'import-review-hub',
  },
  {
    name: 'import-employees',
    target: 'app',
    path: `/clienti/${IDS.clientId}/angajati`,
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'client-page',
    afterLoad: async (page) => {
      await page.getByText('Badea Ion').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'documents',
    target: 'app',
    path: `/clienti/${IDS.clientId}/documente-ssm`,
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'pack-folders',
  },
  {
    name: 'signatures',
    target: 'app',
    path: '/semnaturi',
    viewport: { width: 1440, height: 900 },
    waitForTestId: 'signatures-page',
    afterLoad: async (page) => {
      await page.getByText('Brutăria Spicul Auriu SRL').waitFor({ state: 'visible' });
      const firstRowCheckbox = page
        .locator('tbody input[type="checkbox"], tbody [role="checkbox"]')
        .first();
      if (await firstRowCheckbox.isVisible()) await firstRowCheckbox.click();
    },
  },
  {
    name: 'risk-library',
    target: 'app',
    path: '/evaluari-de-risc',
    viewport: { width: 1440, height: 900 },
    waitForTestId: 'risk-library',
    afterLoad: async (page) => {
      await page.getByText('Sudor electric și oxiacetilenic').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'radar',
    target: 'app',
    path: '/radar',
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 2,
    waitForTestId: 'radar-page',
    afterLoad: async (page) => {
      await page.getByTestId('radar-row').first().waitFor({ state: 'visible' });
      await page
        .locator('[data-testid="radar-map-zone"]:enabled')
        .waitFor({ state: 'visible', timeout: 15000 });
      // MapLibre still loads tiles for the fitted bounds after enabling the controls.
      await page.waitForTimeout(3000);
    },
  },
  {
    name: 'radar-zone',
    target: 'app',
    path: '/radar',
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'radar-page',
    afterLoad: async (page) => {
      await page.getByTestId('radar-zone').click();
      await page.getByTestId('radar-zone-dialog').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'legislation',
    target: 'app',
    path: '/legislatie/acte',
    viewport: { width: 1440, height: 900 },
    waitForTestId: 'legislation-page',
    afterLoad: async (page) => {
      await page.getByText('Legea nr. 319/2006').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'legislation-diff',
    target: 'app',
    path: `/legislatie/modificari/${IDS.changeId}`,
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'legal-change-page',
    afterLoad: async (page) => {
      await page.getByText('O.U.G. nr. 195/2002').first().waitFor({ state: 'visible' });
    },
  },
  {
    name: 'client-overview',
    target: 'app',
    path: `/clienti/${IDS.clientId}`,
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'client-page',
    afterLoad: async (page) => {
      await page.getByTestId('client-section').first().waitFor({ state: 'visible' });
    },
  },
  {
    name: 'work-accidents',
    target: 'app',
    path: `/clienti/${IDS.clientId}/accidente-de-munca/${IDS.caseId}`,
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'work-accident-page',
    afterLoad: async (page) => {
      await page.getByText('Badea Ion').first().waitFor({ state: 'visible' });
    },
  },
  {
    name: 'itm-report',
    target: 'app',
    path: '/organizatie/raport-itm',
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'itm-report-page',
    itmReport: 'draft',
    // The report of a semester exists only once the semester has ended.
    fixedNow: '2027-01-08T08:30:00.000Z',
    afterLoad: async (page) => {
      await page.getByTestId('itm-report-clients').waitFor({ state: 'visible' });
      await page.evaluate(() =>
        document.querySelector('[data-testid="itm-report-clients"]')?.scrollIntoView()
      );
    },
  },
  {
    name: 'itm-report-signing',
    target: 'app',
    path: '/organizatie/raport-itm',
    viewport: { width: 1280, height: 900 },
    waitForTestId: 'itm-report-page',
    itmReport: 'signing',
    fixedNow: '2027-01-08T10:30:00.000Z',
    afterLoad: async (page) => {
      await page.getByTestId('itm-report-signers').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'phone-portal-home',
    target: 'portal',
    path: '/',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    waitForTestId: 'portal-home',
    portalOptions: { emptySignatures: true, withAccidentDocs: true },
    afterLoad: async (page) => {
      await page.getByText('Instruire SU').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'phone-portal-test',
    target: 'portal',
    path: '/instruiri/test/ssm/hiring',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    waitForTestId: 'test-page',
    portalOptions: { emptySignatures: true },
    afterLoad: async (page) => {
      const startBtn = page.getByRole('button', { name: /Continuă testul|Începe testul/i });
      if (await startBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await startBtn.click();
      }
      await page.getByText('Ce înseamnă un indicator').waitFor({ state: 'visible' });
      await page.getByText('O interdicție: ceea ce arată pictograma nu este permis').click();
    },
  },
  {
    name: 'phone-portal-sign',
    target: 'portal',
    path: '/semneaza',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    waitForTestId: 'signing-page',
    portalOptions: { emptySignatures: false },
    afterLoad: async (page) => {
      await page.getByText('Instruire periodică SU').waitFor({ state: 'visible' });
    },
  },
  {
    name: 'phone-portal-statement',
    target: 'portal',
    path: `/declaratii/${IDS.statementId}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    waitForTestId: '',
    portalOptions: { emptySignatures: true },
    afterLoad: async (page) => {
      await page
        .getByText('Declarația despre evenimentul din')
        .first()
        .waitFor({ state: 'visible' });
    },
  },
];

async function captureOgImage(browser: PlaywrightBrowser) {
  const logoB64 = readFileSync(logoPath).toString('base64');
  const dashB64 = readFileSync(join(screensDir, 'dashboard.png')).toString('base64');
  const context = await browser.newContext({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.setContent(`<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    background: #ffffff;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #18342e;
    display: grid;
    grid-template-columns: 520px 1fr;
    gap: 44px;
    align-items: center;
    padding: 48px 0 48px 64px;
    overflow: hidden;
  }
  .copy { display: grid; gap: 26px; align-content: center; }
  .logo { height: 52px; width: auto; display: block; }
  h1 {
    font-size: 46px;
    line-height: 1.06;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #18342e;
  }
  p {
    font-size: 22px;
    line-height: 1.42;
    color: #56645e;
  }
  .stage {
    position: relative;
    height: 534px;
    border-radius: 26px 0 0 26px;
    background: #eaf2d6;
    overflow: hidden;
  }
  .browser {
    position: absolute;
    top: 34px;
    left: 34px;
    width: 780px;
    background: #fff;
    border: 1px solid #dfe5df;
    border-radius: 14px;
    box-shadow: 0 24px 48px -20px rgba(24, 52, 46, 0.32);
    overflow: hidden;
  }
  .chrome {
    height: 30px;
    padding: 0 12px;
    border-bottom: 1px solid #dfe5df;
    display: flex;
    align-items: center;
  }
  .addr {
    font-size: 11px;
    color: #56645e;
    background: #f7f6f1;
    padding: 3px 10px;
    border-radius: 6px;
  }
  .browser img { display: block; width: 100%; height: auto; }
</style>
</head>
<body>
  <div class="copy">
    <img class="logo" src="data:image/png;base64,${logoB64}" alt="SSM Ușor">
    <h1>Documentele SSM și SU, completate. Fișele, semnate pe telefon.</h1>
    <p>Dosare SSM și SU, instruiri, accidente de muncă și legislație, pentru servicii externe.</p>
  </div>
  <div class="stage">
    <div class="browser">
      <div class="chrome"><span class="addr">app.ssmusor.ro</span></div>
      <img src="data:image/png;base64,${dashB64}" alt="">
    </div>
  </div>
</body>
</html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: ogPath, type: 'png' });
  await context.close();
  console.log(`Captured ${ogPath}`);
}

async function main() {
  const filter = new Set(process.argv.slice(2));
  const selected = filter.size > 0 ? SHOTS.filter((s) => filter.has(s.name)) : SHOTS;
  const needApp = selected.some((s) => s.target === 'app');
  const needPortal = selected.some((s) => s.target === 'portal');
  const needOg = filter.size === 0 || filter.has('og');

  const procs: ChildProcess[] = [];
  let browser: PlaywrightBrowser | undefined;

  try {
    if (needApp) procs.push(startVite(join(repoRoot, 'apps/app'), APP_PORT));
    if (needPortal) procs.push(startVite(join(repoRoot, 'apps/portal'), PORTAL_PORT));

    await Promise.all([
      ...(needApp ? [waitForHttp(APP_URL)] : []),
      ...(needPortal ? [waitForHttp(PORTAL_URL)] : []),
    ]);

    browser = await chromium.launch();

    const failures: string[] = [];

    for (const shot of selected) {
      const context = await browser.newContext({
        viewport: shot.viewport,
        deviceScaleFactor: shot.deviceScaleFactor ?? 1,
        locale: 'ro-RO',
        timezoneId: 'Europe/Bucharest',
      });

      const session = makeSessionPayload(
        shot.target === 'app' ? 'andreea@popescu-preventie.ro' : 'ion.badea@spiculauriu.ro'
      );
      await context.addInitScript(
        ({ key, value }) => {
          localStorage.setItem(key, value);
          localStorage.setItem('ssm-usor:sidebar-open', 'true');
        },
        { key: 'sb-mock-auth-token', value: JSON.stringify(session) }
      );

      await context.route(`${MOCK_SUPABASE_URL}/**`, async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.includes('/auth/v1/user')) {
          await route.fulfill({ json: session.user });
          return;
        }
        if (url.pathname.includes('/auth/v1/token')) {
          await route.fulfill({ json: session });
          return;
        }
        await route.fulfill({ json: {} });
      });

      await context.route(`${MOCK_API_URL}/**`, async (route) => {
        const url = new URL(route.request().url());
        const body =
          shot.target === 'app'
            ? appApiHandler(url.pathname, url.searchParams, shot.itmReport)
            : portalApiHandler(url.pathname, shot.portalOptions ?? {});
        await route.fulfill({ json: body });
      });

      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(shot.fixedNow ?? FIXED_NOW_ISO));

      const baseUrl = shot.target === 'app' ? APP_URL : PORTAL_URL;
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });

      try {
        await page.goto(`${baseUrl}${shot.path}`, {
          waitUntil: shot.name === 'radar' ? 'domcontentloaded' : 'networkidle',
        });
        if (shot.waitForTestId) {
          await page.getByTestId(shot.waitForTestId).waitFor({ state: 'visible', timeout: 12_000 });
        }
        if (shot.afterLoad) await shot.afterLoad(page);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(250);

        if (errors.length > 0) {
          console.warn(`[${shot.name}] Page errors:`, errors);
        }

        const outFile = join(screensDir, `${shot.name}.png`);
        await page.screenshot({ path: outFile, type: 'png' });
        console.log(`Captured ${shot.name}.png`);
      } catch (err) {
        const text = await page
          .locator('body')
          .innerText()
          .catch(() => '');
        console.error(
          `[${shot.name}] FAILED at ${page.url()}:`,
          err instanceof Error ? err.message : err
        );
        if (errors.length > 0) console.error(`[${shot.name}] Console/page errors:`, errors);
        console.error(`[${shot.name}] Body preview:`, text.slice(0, 300).replace(/\n+/g, ' | '));
        failures.push(shot.name);
      } finally {
        await context.close();
      }
    }

    if (needOg && !failures.includes('dashboard')) {
      await captureOgImage(browser);
    }

    if (failures.length > 0) {
      throw new Error(`Failed screenshots: ${failures.join(', ')}`);
    }
  } finally {
    await browser?.close();
    for (const proc of procs) proc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
