import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';

import {
  cleanUp,
  createAccount,
  createClientCompany,
  createOrganization,
  createWorkplace,
  openClientSection,
  signIn,
  updateClient,
} from './support';

test.afterAll(cleanUp);

test('a saved evacuation plan is available from the directory and in the client’s SU PDF archive', async ({
  page,
}) => {
  const owner = await createAccount('evacuation-plans', 'Irina Pavel');
  const organizationId = await createOrganization('Protecție la locul de muncă', owner.id);
  const name = 'PENSIUNEA BRADUL SRL';
  const clientId = await createClientCompany(organizationId, name);
  await updateClient(clientId, { caen_code: '5520' });
  await createWorkplace(organizationId, clientId, {
    name: 'Pensiunea Bradul',
    is_registered_office: true,
    office_has_activity: true,
    kind: 'fixed_space',
    county_code: 'BV',
    locality: 'Brașov',
    address_line: 'Str. Pinului nr. 14',
    assembly_point: 'Parcarea din fața clădirii',
  });
  await signIn(page, owner.email, `/clienti/${clientId}/documente-su`);
  await expect(page.getByText(/fiecare cameră de cazare/)).toBeVisible();
  await openClientSection(page, 'Mijloace de apărare');
  await page.getByTestId('fire-equipment-add').click();
  const equipment = page.getByTestId('fire-equipment-dialog');
  await equipment.getByTestId('fire-equipment-agent').selectOption('powder');
  await equipment.getByTestId('fire-equipment-capacity').fill('6');
  await equipment.getByTestId('fire-equipment-location').fill('Holul de la intrare');
  await equipment.getByTestId('fire-equipment-next-service').fill('01.04.2028');
  await equipment.getByTestId('fire-equipment-save').click();
  await expect(page.getByTestId('fire-equipment-row')).toContainText('Holul de la intrare');
  await page.goto('/planuri-de-evacuare');
  await page.getByRole('button', { name: 'Adaugă plan' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(name, { exact: true }).click();
  await dialog.getByLabel('Nivel sau încăpere').fill('Parter');
  await dialog.getByRole('button', { name: 'Dintr-un model' }).click();
  await dialog.getByRole('button', { name: 'Deschide editorul' }).click();
  await expect(page.getByTestId('evacuation-topbar')).toBeVisible();
  await expect(page.locator('#evp-meta-company')).toHaveValue(name);
  await expect(page.locator('#evp-meta-assembly')).toHaveValue('Parcarea din fața clădirii');
  await expect(page.getByText('Holul de la intrare')).toBeVisible();
  await page.getByRole('button', { name: 'Plasează', exact: true }).click();
  await page.locator('svg.evp-canvas-svg').click();
  await expect(page.getByText('Plasat', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  const level = page.locator('#evp-meta-level');
  await level.fill('Etaj 1');
  await expect(
    page.getByTestId('evacuation-topbar').getByText('Salvat', { exact: true })
  ).toBeVisible();
  await page.reload();
  await expect(level).toHaveValue('Etaj 1');
  await expect(page.locator('#evp-meta-date')).toHaveValue(/^\d{2}\.\d{2}\.\d{4}$/);
  await expect(page.getByText('Plasat', { exact: true })).toBeVisible();
  await page.goto('/planuri-de-evacuare');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descarcă PDF pentru Etaj 1' }).click();
  const pdf = await readFile(await (await download).path());
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await page.goto(`/clienti/${clientId}/documente-su`);
  await expect(page.getByRole('link', { name: 'Vezi planurile' })).toBeVisible();
  await expect(page.getByText(/fiecare cameră de cazare/)).toHaveCount(0);
  const archive = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descarcă arhiva PDF' }).click();
  const files = unzipSync(await readFile(await (await archive).path()));
  expect(Object.keys(files)).toHaveLength(1);
  expect(Buffer.from(Object.values(files)[0]!).equals(pdf)).toBe(true);
});

test('transferring a public drawing uses client data and leaves the public draft intact', async ({
  page,
}) => {
  const owner = await createAccount('evacuation-handoff', 'Petra Marin');
  const organizationId = await createOrganization('Protecție și prevenire', owner.id);
  const name = 'EDITURA STEJAR SRL';
  const clientId = await createClientCompany(organizationId, name);
  await createWorkplace(organizationId, clientId, {
    name: 'Redacția',
    is_registered_office: true,
    office_has_activity: true,
    kind: 'fixed_space',
    county_code: 'BV',
    locality: 'Brașov',
    address_line: 'Str. Florilor nr. 7',
  });
  await signIn(page, owner.email, '/plan-de-evacuare');
  await expect(page.getByTestId('evacuation-start-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#evp-meta-company').fill('Schiță locală');
  await page.locator('#evp-meta-level').fill('Etaj 2');
  await page.getByRole('button', { name: 'Salvează la un client' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(name, { exact: true }).click();
  await expect(dialog.getByLabel('Nivel sau încăpere')).toHaveValue('Etaj 2');
  await dialog.getByRole('button', { name: 'Deschide editorul' }).click();
  await expect(page.locator('#evp-meta-company')).toHaveValue(name);
  await expect(page.locator('#evp-meta-level')).toHaveValue('Etaj 2');
  await page.goto('/plan-de-evacuare');
  await expect(page.locator('#evp-meta-company')).toHaveValue('Schiță locală');
});
