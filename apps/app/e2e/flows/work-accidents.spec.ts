import { expect, test } from '@playwright/test';

import {
  cleanUp,
  createAccount,
  createClientCompany,
  createEmployee,
  createOrganization,
  createWorkplace,
  openClientSection,
  signIn,
  updateClient,
} from './support';

test.afterAll(cleanUp);

const printed = (date: Date) =>
  [date.getDate(), date.getMonth() + 1]
    .map((part) => String(part).padStart(2, '0'))
    .concat(String(date.getFullYear()))
    .join('.');

test('an owner announces an accident, sees it listed and on the client home, and records its communication', async ({
  page,
}) => {
  const owner = await createAccount('work-accidents-owner', 'Olga Accidente');
  const organizationId = await createOrganization('Accidente E2E', owner.id);
  const clientId = await createClientCompany(organizationId, 'RAPID LIVRĂRI E2E S.R.L.');
  await updateClient(clientId, { county_code: 'B', locality: 'București' });
  await createWorkplace(organizationId, clientId, {
    name: 'Depozit Cluj',
    county_code: 'CJ',
    locality: 'Cluj-Napoca',
    address_line: 'Str. Fabricii nr. 12',
  });
  await createEmployee(organizationId, clientId, {
    lastName: 'Mihăilescu',
    firstName: 'Andrei',
    jobTitle: 'Șofer livrator',
  });

  await signIn(page, owner.email, `/clienti/${clientId}`);
  await openClientSection(page, 'Accidente de muncă');
  await expect(page.getByTestId('work-accidents-empty')).toBeVisible();

  await page.getByTestId('work-accidents-announce').click();
  const dialog = page.getByTestId('work-accident-intake');
  const yesterday = new Date(Date.now() - 86_400_000);
  await dialog.getByTestId('intake-date').fill(printed(yesterday));
  await dialog.getByTestId('intake-time').fill('08:40');
  await dialog.getByTestId('intake-kind').selectOption('accident');
  await dialog.getByTestId('intake-place').filter({ hasText: 'Depozit Cluj' }).click();
  await dialog.getByTestId('intake-exact-place').fill('Rampa de încărcare');
  await dialog.getByTestId('intake-employee').click();
  await page.getByTestId('intake-employee-search').fill('mihăilescu');
  await page.getByRole('option', { name: /Mihăilescu/ }).click();
  const victim = dialog.getByTestId('intake-victim');
  await expect(victim).toContainText('Andrei Mihăilescu');
  await victim.getByTestId('intake-victim-consequence').selectOption('temporary_incapacity');
  await dialog
    .getByTestId('intake-description')
    .fill('A alunecat de pe rampa de încărcare în timp ce descărca un palet.');
  await expect(dialog.getByTestId('intake-route')).toContainText('Comisia angajatorului');
  await dialog.getByTestId('intake-save').click();
  await expect(page.getByText('Evenimentul a fost anunțat.')).toBeVisible();

  const casePage = page.getByTestId('work-accident-page');
  await expect(casePage).toBeVisible();
  await expect(page.getByTestId('work-accident-header-route')).toHaveText('Comisia angajatorului');

  await page.getByTestId('page-back').click();
  const row = page.getByTestId('work-accidents-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Mihăilescu');
  await expect(row.getByTestId('work-accident-next-step')).toContainText(
    'Comunicarea evenimentului'
  );

  await page.getByTestId('client-fact').click();
  const homeRow = page
    .getByTestId('client-section')
    .and(page.locator('[data-key="workAccidents"]'));
  await expect(homeRow.getByTestId('client-section-state')).toContainText(
    /^1 în lucru · comunicarea evenimentului/i
  );

  await homeRow.click();
  await row.getByTestId('work-accident-open').click();
  await expect(casePage).toBeVisible();
  const step = (key: string) =>
    page.locator(`[data-testid="work-accident-step"][data-step="${key}"]`);
  const communication = step('communication');
  await expect(communication).toHaveAttribute('data-current', 'true');
  await expect(communication.getByTestId('work-accident-itm')).toContainText('Cluj');
  await expect(communication.getByTestId('work-accident-seat-itm')).toContainText('București');

  await communication.getByTestId('work-accident-step-send').click();
  const sending = page.getByTestId('work-accident-sending');
  await expect(sending.getByTestId('sending-recipient')).toHaveValue(/Cluj/);
  await sending.getByTestId('sending-number').fill('4512');
  await sending.getByTestId('sending-save').click();
  await expect(sending).toBeHidden();

  await expect(communication).toHaveAttribute('data-state', 'done');
  await expect(step('commission_decision')).toHaveAttribute('data-current', 'true');
  await expect(step('investigation').getByTestId('work-accident-step-deadline')).toHaveText(
    /^până pe \d{2}\.\d{2}\.\d{4}$/
  );
  const sendingRow = page.getByTestId('work-accident-sending-row');
  await expect(sendingRow).toContainText('4512');
  await sendingRow.getByTestId('work-accident-sending-answer').click();
  const answer = page.getByTestId('work-accident-answer');
  await answer.getByTestId('answer-note').fill('Confirmare primită pe email.');
  await answer.getByTestId('answer-save').click();
  await expect(answer).toBeHidden();
  await expect(sendingRow).toContainText('Confirmare primită pe email.');
  await expect(page.getByTestId('work-accident-delete')).toHaveCount(0);
});
