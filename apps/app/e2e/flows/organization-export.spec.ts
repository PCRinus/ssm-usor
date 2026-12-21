import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import { stackClient } from '@ssm-usor/spa-runtime/testing/e2e-stack';

import {
  accessTokenOf,
  addSpecialist,
  cleanUp,
  completeDocumentData,
  createAccount,
  createClientCompany,
  createOrganization,
  signIn,
} from './support';

const organizationName = 'Protecția Muncii Ardeal';

let organizationId: string;
let ownerEmail: string;
let specialistEmail: string;

async function removeExportObjects() {
  if (!organizationId) return;
  const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const { data } = await admin
    .from('organization_exports')
    .select('id, storage_path')
    .eq('organization_id', organizationId);
  const paths = (data ?? [])
    .map((row) => row.storage_path)
    .filter((path): path is string => typeof path === 'string' && path.length > 0);
  if (paths.length > 0) {
    await admin.storage.from('organization-exports').remove(paths);
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const owner = await createAccount('org-export-owner', 'Andreea Mureșan');
  const specialist = await createAccount('org-export-specialist', 'Dan Specialist');
  ownerEmail = owner.email;
  specialistEmail = specialist.email;
  organizationId = await createOrganization(organizationName, owner.id);
  await addSpecialist(organizationId, specialist.id);

  const clientId = await createClientCompany(organizationId, 'Brutăria Țărănească S.R.L.');
  await completeDocumentData(organizationId, owner.id, clientId);

  const token = await accessTokenOf(ownerEmail);
  const generated = await fetch(
    new URL(`/clients/${clientId}/documents/generate`, process.env.E2E_API_URL),
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ issueDate: '2026-01-19', firstDecisionNumber: 3 }),
    }
  );
  expect(generated.status).toBe(201);
  const { created } = (await generated.json()) as { created: { id: string }[] };
  expect(created.length).toBeGreaterThan(0);

  const issued = await fetch(
    new URL(`/documents/${created[0]!.id}/issue`, process.env.E2E_API_URL),
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }
  );
  expect(issued.status).toBe(200);
});

test.afterAll(async () => {
  await removeExportObjects();
  await cleanUp();
});

test('an owner requests, waits for and downloads the organization archive', async ({ page }) => {
  await signIn(page, ownerEmail, '/organizatie/echipa');

  const exportTab = page.getByRole('link', { name: 'Export date' });
  await expect(exportTab).toBeVisible();
  await exportTab.click();
  await expect(page).toHaveURL(/\/organizatie\/export-date$/);

  await page.getByTestId('organization-export-submit').click();
  await expect(page.getByTestId('organization-export-ready')).toBeVisible({ timeout: 45_000 });

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('organization-export-download').click();
  const download = await downloadPromise;

  const filePath = await download.path();
  expect(filePath).not.toBeNull();
  const bytes = await readFile(filePath!);
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);

  const suggestedName = download.suggestedFilename();
  expect(suggestedName).toMatch(/^Protecția Muncii Ardeal - arhivă \d{2}\.\d{2}\.\d{4}\.zip$/);
});

test('a non-owner member sees no Export date tab', async ({ page }) => {
  await signIn(page, specialistEmail, '/organizatie/echipa');
  await expect(page.getByRole('link', { name: 'Echipă' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Export date' })).toHaveCount(0);

  await page.goto('/organizatie/export-date');
  await expect(page.getByTestId('organization-export-owners-only')).toBeVisible();
});
