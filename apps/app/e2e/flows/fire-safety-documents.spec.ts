import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  periodHalf,
  periodLabel,
  periodOfDay,
  periodYear,
  previousPeriod,
} from '@ssm-usor/contracts';

import {
  cleanUp,
  completeDocumentData,
  completeFireSafetyData,
  createAccount,
  createClientCompany,
  createEmployee,
  createOrganization,
  nameFireSafetyTechnician,
  openDocumentSection,
  openedPdf,
  rowTitled,
  showDocumentFolders,
  signIn,
} from './support';

test.afterAll(cleanUp);

async function act(page: Page, row: Locator, action: string) {
  await expect(page.getByRole('menu')).toHaveCount(0);
  await row.getByTestId('document-actions').click();
  await page.getByTestId(action).click();
}

async function choosePeriod(page: Page, period: number) {
  await page.getByTestId('generate-period-half').selectOption(String(periodHalf(period)));
  await page.getByTestId('generate-period').fill(String(periodYear(period)));
}

const reportOf = (period: number) =>
  new RegExp(`^7\\.2\\s*Raport de evaluare, ${periodLabel(period)}`);

// A report older than the previous half-year counts as missing, so the half-years follow today.
const now = new Date();
const currentHalf = periodOfDay(
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
);
const previousHalf = previousPeriod(currentHalf);
const earlierHalf = previousPeriod(previousHalf);

// The fire-safety set (ADR 016), against the real templates registered in the local stack.

test('the fire-safety set asks for its own data and the first decision number, is generated apart from the other set, and adds what it requires from ten employees', async ({
  page,
}) => {
  const owner = await createAccount('fire-documents', 'Dana Documente');
  const organizationId = await createOrganization('Documente SU E2E', owner.id);
  const clientId = await createClientCompany(organizationId, 'S.C. CLIENT SU E2E S.R.L.');
  // Without a training schedule the other set cannot be generated; this one does not ask.
  await completeDocumentData(organizationId, owner.id, clientId, {
    periodic_training_minutes: null,
  });
  await completeFireSafetyData(organizationId, clientId);
  await signIn(page, owner.email, `/clienti/${clientId}`);
  await page.getByRole('link', { name: 'Documentație SU' }).click();
  await expect(page).toHaveURL(new RegExp(`/clienti/${clientId}/documente-su$`));

  await expect(page.getByTestId('documents-hint')).toBeVisible();
  await expect(page.getByTestId('documents-empty')).toBeVisible();
  await expect(page.getByTestId('pack-folder')).toHaveCount(7);
  await page.getByTestId('documents-generate').click();
  await expect(page.getByTestId('generate-missing-count')).toHaveText('2 date de completat');
  await expect(page.getByTestId('generate-missing-row')).toHaveText([
    /^Cadrul tehnic PSI/,
    /^Certificatul cadrului tehnic PSI/,
  ]);
  await expect(page.getByTestId('generate-submit')).toHaveCount(0);

  await nameFireSafetyTechnician(organizationId);
  await page.reload();
  await page.getByTestId('documents-generate').click();
  await expect(page.getByTestId('generate-headcount')).toContainText('Niciun lucrător');
  await page.getByTestId('generate-issue-date').fill('19.01.2026');
  await page.getByTestId('generate-first-number').fill('4');
  await choosePeriod(page, previousHalf);
  await page.getByTestId('generate-submit').click();
  await expect(page.getByText('Au fost generate 28 de documente.')).toBeVisible({
    timeout: 30_000,
  });

  await expect(page.getByTestId('pack-folder')).toHaveCount(7);
  await openDocumentSection(page, '1');
  const decisions = page.getByTestId('document-row');
  await expect(decisions).toHaveCount(8);
  await expect(decisions.nth(1)).toContainText('Decizia nr. 4 SU');
  await expect(decisions.nth(4)).toContainText('Decizia nr. 7 SU');
  await expect(decisions.nth(7)).toContainText('Decizia nr. 10 SU');
  await openDocumentSection(page, '2');
  await expect(page.getByTestId('document-row')).toHaveCount(2);
  await openDocumentSection(page, '3');
  await expect(page.getByTestId('document-row')).toHaveCount(3);
  await openDocumentSection(page, '4');
  await expect(page.getByTestId('document-row')).toHaveCount(3);
  await openDocumentSection(page, '5');
  await expect(page.getByTestId('document-row')).toHaveCount(4);
  await expect(page.getByTestId('document-row').nth(2)).toContainText(
    'Lista substanțelor periculoase'
  );
  await expect(page.getByTestId('document-row').nth(3)).toContainText(
    'Graficele de întreținere și verificare'
  );
  await openDocumentSection(page, '6');
  const rows = page.getByTestId('document-row');
  await expect(rows).toHaveCount(7);
  await expect(page.getByTestId('document-missing')).toHaveCount(0);
  await expect(rows.nth(0)).toContainText('Copertă – Registrele de evidență');
  await expect(rows.nth(2)).toContainText('Permis de lucru cu foc');
  await expect(rows.nth(3)).toContainText('controlului stingătoarelor de incendiu');

  const permit = rowTitled(rows, /^Permis de lucru cu foc/);
  const download = page.waitForEvent('download');
  await act(page, permit, 'document-download-draft');
  expect((await download).suggestedFilename()).toBe('6.2 Permis de lucru cu foc - rev. 1.docx');

  await showDocumentFolders(page);
  await expect(page.getByTestId('documents-archive')).toBeVisible();
  await expect(page.getByTestId('documents-hint')).toHaveCount(0);
  await expect(page.getByTestId('documents-generate')).toHaveText('Generează pentru alt semestru');
  await openDocumentSection(page, '6');

  const cover = rows.nth(0);
  await act(page, cover, 'document-issue');
  await page.getByTestId('document-confirm').click();
  await expect(cover.getByTestId('document-issued')).toHaveText('Emis · rev. 1', {
    timeout: 60_000,
  });
  if (process.env.GOTENBERG_URL) {
    const pdf = await openedPdf(page, cover);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  }

  for (let index = 1; index <= 10; index++) {
    await createEmployee(organizationId, clientId, {
      firstName: `Angajat${index}`,
      lastName: 'SU',
      jobTitle: 'Lucrător comercial',
    });
  }
  await page.reload();
  await showDocumentFolders(page);
  await page.getByTestId('documents-generate').click();
  await expect(page.getByTestId('generate-headcount')).toContainText('10 lucrători');
  await choosePeriod(page, currentHalf);
  await page.getByTestId('generate-submit').click();
  await expect(page.getByText('Au fost generate 5 documente.')).toBeVisible({ timeout: 30_000 });
  await openDocumentSection(page, '1');
  await expect(decisions).toHaveCount(10);
  await expect(decisions.nth(8)).toContainText('Decizia nr. 11 SU');
  await expect(decisions.nth(9)).toContainText('Decizia nr. 12 SU');
  await openDocumentSection(page, '5');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toContainText('Graficele de întreținere și verificare');
  await openDocumentSection(page, '6');
  await expect(rows).toHaveCount(8);
  await openDocumentSection(page, '7');
  await expect(rows).toHaveText([/^7\.1\s*Fișa obiectivului/, reportOf(currentHalf)]);
  const earlier = page.getByTestId('document-earlier-toggle');
  await expect(earlier).toHaveText('Semestrele anterioare (1)');

  await showDocumentFolders(page);
  await expect(page.getByTestId('documents-generate')).toHaveText('Generează pentru alt semestru');
  await page.getByTestId('documents-generate').click();
  await choosePeriod(page, earlierHalf);
  await page.getByTestId('generate-submit').click();
  await expect(page.getByText('A fost generat un document.')).toBeVisible();
  await openDocumentSection(page, '7');
  await expect(rows).toHaveText([/^7\.1\s*Fișa obiectivului/, reportOf(currentHalf)]);
  await expect(earlier).toHaveText('Semestrele anterioare (2)');
  await earlier.click();
  await expect(rows).toHaveText([
    /^7\.1\s*Fișa obiectivului/,
    reportOf(currentHalf),
    reportOf(previousHalf),
    reportOf(earlierHalf),
  ]);
  const reportDownload = page.waitForEvent('download');
  await act(page, rows.nth(3), 'document-download-draft');
  expect((await reportDownload).suggestedFilename()).toBe(
    `7.2 Raportul de evaluare a capacității de apărare împotriva incendiilor - ${periodLabel(earlierHalf)} - rev. 1.docx`
  );

  await page
    .getByRole('navigation', { name: 'Secțiunile vecine' })
    .getByRole('link', { name: 'Documentație SSM' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/clienti/${clientId}/documente-ssm$`));
  await expect(page.getByTestId('documents-empty')).toBeVisible();
});
