import { expect, test } from '@playwright/test';

import {
  accessTokenOf,
  addBankAccount,
  addressOf,
  addSpecialist,
  cleanUp,
  completeProviderDetails,
  createAccount,
  createClientCompany,
  createLead,
  createOrganization,
  emailsTo,
  nameFireSafetyTechnician,
  openClientSection,
  signIn,
  signOut,
  subscribeToStart,
  updateClient,
} from './support';

test.afterAll(cleanUp);

test('a lead stays out of the clients, and does not exist for a specialist', async ({ page }) => {
  const owner = await createAccount('leads-owner', 'Olga Owner');
  const specialist = await createAccount('leads-specialist', 'Sorin Specialist');
  const organizationId = await createOrganization('Oferte E2E', owner.id);
  await addSpecialist(organizationId, specialist.id);
  await createClientCompany(organizationId, 'S.C. CLIENT SERVIT E2E S.R.L.');
  const leadId = await createLead(organizationId, 'S.C. CLIENT POTENTIAL E2E S.R.L.', '14399840');

  await signIn(page, specialist.email, '/clienti');
  await expect(page.getByTestId('clients-row')).toHaveCount(1);
  await expect(page.getByTestId('clients-row')).toContainText('CLIENT SERVIT');

  await page.goto(`/clienti/${leadId}/angajati`);
  await expect(page.getByTestId('client-not-found')).toBeVisible();

  await page.goto('/clienti/nou');
  await page.getByTestId('client-cui').fill('14399840');
  await page.getByTestId('client-legal-name').fill('Același CUI SRL');
  await page.getByTestId('client-submit').click();
  await expect(page.getByTestId('cui-error')).toContainText('printre ofertele');

  await signOut(page);
  await signIn(page, owner.email, '/clienti');
  await expect(page.getByTestId('clients-row')).toHaveCount(1);
  await expect(page.getByTestId('clients-row')).toContainText('CLIENT SERVIT');
});

test('an owner adds a lead, keeps notes, and turns it into a client the team then sees', async ({
  page,
}) => {
  const owner = await createAccount('leads-promote-owner', 'Olga Owner');
  const specialist = await createAccount('leads-promote-specialist', 'Sorin Specialist');
  const organizationId = await createOrganization('Promovare E2E', owner.id);
  await addSpecialist(organizationId, specialist.id);

  await signIn(page, owner.email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByTestId('nav-leads').click();
  await expect(page.getByTestId('leads-empty')).toBeVisible();

  await page.getByTestId('leads-add').click();
  await page.getByTestId('client-cui').fill('14399840');
  await page.getByTestId('client-legal-name').fill('S.C. VIITOR CLIENT E2E S.R.L.');
  await page.getByTestId('client-contact-name').fill('Andrei Pop');
  await page.getByTestId('client-contact-email').fill('andrei@viitor.example');
  await page.getByTestId('client-submit').click();

  await expect(page.getByTestId('lead-page')).toBeVisible();
  await expect(page.getByTestId('contact-email')).toHaveText('andrei@viitor.example');
  await page.getByTestId('contact-edit').click();
  await page.getByTestId('client-contact-phone').fill('0722 000 111');
  await page.getByTestId('contact-save').click();
  await expect(page.getByTestId('contact-phone')).toHaveText('0722 000 111');
  await expect(page).toHaveURL(/\/oferte\/[0-9a-f-]+$/);
  await page.getByTestId('owner-notes-body').fill('A cerut ofertă pentru 12 lucrători.');
  await page.getByTestId('owner-notes-save').click();
  await expect(page.getByText('Notițele au fost salvate.')).toBeVisible();

  // From the database again, not from the cache.
  await page.reload();
  await expect(page.getByTestId('owner-notes-body')).toHaveValue(
    'A cerut ofertă pentru 12 lucrători.'
  );

  await page.goto('/oferte');
  await expect(page.getByTestId('leads-row')).toContainText('Andrei Pop');
  await page.goto('/clienti');
  await expect(page.getByTestId('clients-empty')).toBeVisible();

  await page.goto('/oferte');
  await page.getByTestId('leads-open').click();
  await page.getByTestId('lead-promote').click();
  await expect(page.getByTestId('promote-lead-dialog')).toContainText('nu poate fi anulată');
  await page.getByTestId('promote-lead-confirm').click();
  await expect(page.getByTestId('client-page')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('client-first-steps')).toBeVisible();
  await expect(page).toHaveURL(/\/clienti\/[0-9a-f-]+$/);
  await openClientSection(page, 'Firmă, reprezentant și contacte');
  await expect(page.getByTestId('owner-notes-text')).toHaveText(
    'A cerut ofertă pentru 12 lucrători.'
  );
  await page.goto('/oferte');
  await expect(page.getByTestId('leads-empty')).toBeVisible();

  await signOut(page);
  await signIn(page, specialist.email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId('nav-leads')).toHaveCount(0);
  await page.goto('/clienti');
  await page.getByTestId('clients-open').click();
  await openClientSection(page, 'Firmă, reprezentant și contacte');
  await expect(page.getByTestId('contact-name')).toHaveText('Andrei Pop');
  await expect(page.getByTestId('owner-notes-card')).toHaveCount(0);
});

// Against the real starter template registered in the local stack
// (`pnpm templates:register:local`), merged by the API and stored in Storage.
test('an owner generates the contract of a lead, writes the price, and issues it', async ({
  page,
}) => {
  const owner = await createAccount('contract-owner', 'Olga Owner');
  const organizationId = await createOrganization('Contract E2E', owner.id);
  await completeProviderDetails(organizationId);
  await nameFireSafetyTechnician(organizationId);
  const leadId = await createLead(organizationId, 'S.C. VIITOR CONTRACT E2E S.R.L.', '14399840');

  await signIn(page, owner.email, `/oferte/${leadId}`);

  // The first contract of the organization: no number to continue from.
  await expect(page.getByTestId('contract-contractNumber')).toHaveValue('');
  await page.getByTestId('contract-contractNumber').fill('51');
  await page.getByTestId('contract-clientRepresentativeName').fill('Andrei POP');
  await page.getByTestId('contract-clientRepresentativeRole').fill('Administrator');
  await page.getByTestId('contract-save').click();
  await expect(page.getByText('Detaliile contractului au fost salvate.')).toBeVisible();

  const missing = page.getByTestId('contract-missing');
  const rows = missing.getByTestId('contract-missing-row');
  await expect(rows.filter({ hasText: 'Contul bancar și banca' })).toBeVisible();
  await expect(rows.filter({ hasText: 'Adresa sediului' })).toBeVisible();
  await expect(page.getByTestId('contract-generate')).toBeDisabled();

  await rows.filter({ hasText: 'Contul bancar și banca' }).click();
  await expect(page).toHaveURL(/\/organizatie\/date-firma$/);
  await expect(page.getByTestId('company-iban')).toBeFocused();
  await page.getByTestId('company-iban').fill('RO49 AAAA 1B31 0075 9384 0000');
  await page.getByTestId('company-bankName').fill('Banca Transilvania');
  await page.getByTestId('company-details-save').click();
  await expect(page.getByText('Datele firmei au fost salvate.')).toBeVisible();
  await page.getByRole('button', { name: 'Înapoi la contract' }).click();
  await expect(page).toHaveURL(new RegExp(`/oferte/${leadId}$`));

  // The lead's own card opens on the same page, at the field.
  await rows.filter({ hasText: 'Numărul din Registrul Comerțului' }).click();
  await expect(page.getByTestId('client-trade-register')).toBeFocused();
  await page.getByTestId('client-trade-register').fill('J12/1234/2021');
  await page.getByRole('combobox', { name: 'Județ' }).click();
  await page.getByRole('option', { name: 'Cluj' }).click();
  await page.getByTestId('client-locality').fill('Florești');
  await page.getByTestId('client-address').fill('Str. Eroilor 12');
  await page.getByTestId('company-save').click();
  await expect(page.getByText('Datele firmei au fost salvate.')).toBeVisible();

  await expect(page.getByTestId('lead-page')).toBeVisible();
  await expect(page.getByTestId('contract-missing')).toHaveCount(0);
  await page.getByTestId('contract-generate').click();
  await expect(page.getByTestId('contract-draft')).toHaveText('Ciornă · rev. 1');

  await page.getByTestId('contract-open').click();
  const frame = page.getByTestId('editor-frame');
  await expect(frame).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
  await expect(frame.getByText('Nr. 51 din')).toBeVisible();
  await expect(
    frame.getByText('S.C. VIITOR CONTRACT E2E S.R.L.').filter({ visible: true }).last()
  ).toBeVisible();
  // The editor paints a list label from this attribute, with no text a locator can read.
  await expect(frame.locator('[data-docx-marker-text="Art. 1."]').first()).toBeVisible();
  await expect(frame.getByText('Legii 307/2006').filter({ visible: true }).first()).toBeVisible();

  // The button selects the next mark, so what is typed takes its place.
  const unfilled = page.getByTestId('editor-unfilled');
  await expect(unfilled).toContainText('3 locuri de completat');
  await unfilled.click();
  await expect(unfilled).toContainText('1 din 3');
  await page.keyboard.type('1.500');
  await expect(unfilled).toContainText('2 locuri de completat');
  await expect(frame.getByText('1.500 lei, la semnarea contractului')).toBeVisible();
  await page.getByTestId('editor-save').click();
  await expect(page.getByText('Documentul a fost salvat.')).toBeVisible();
  await page.getByTestId('editor-back').click();

  await expect(page.getByTestId('contract-edited')).toBeVisible();
  await page.getByTestId('contract-issue').click();
  await page.getByTestId('contract-action-confirm').click();
  // The other two prices still read "DE COMPLETAT".
  await expect(page.getByTestId('contract-action-dialog')).toContainText('prețurile');
  await page.getByTestId('contract-action-confirm').click();
  await expect(page.getByTestId('contract-issued')).toHaveText('Emis · rev. 1');

  await page.goto('/oferte');
  await expect(page.getByTestId('leads-contract')).toHaveText('Emis');
});

test('an owner sends the issued contract of a lead, takes the signed copy back, and keeps it after promotion', async ({
  page,
  browser,
}) => {
  const owner = await createAccount('contract-send-owner', 'Olga Owner');
  const specialist = await createAccount('contract-send-specialist', 'Sorin Specialist');
  const organizationId = await createOrganization('Contract trimis E2E', owner.id);
  await addSpecialist(organizationId, specialist.id);
  await completeProviderDetails(organizationId);
  await addBankAccount(organizationId);
  await nameFireSafetyTechnician(organizationId);
  const leadId = await createLead(organizationId, 'S.C. VIITOR CONTRACT E2E S.R.L.', '14399840');
  await updateClient(leadId, {
    trade_register_number: 'J12/1234/2021',
    county_code: 'CJ',
    locality: 'Florești',
    address_line: 'Str. Eroilor 12',
  });
  const contact = addressOf('contract-send-contact');

  const headers = {
    Authorization: `Bearer ${await accessTokenOf(owner.email)}`,
    'Content-Type': 'application/json',
  };
  const api = (path: string, method: string, body?: unknown) =>
    fetch(`${process.env.E2E_API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const today = new Date().toISOString().slice(0, 10);
  const saved = await api(`/clients/${leadId}/service-contract`, 'PUT', {
    contractNumber: 51,
    contractDate: today,
    startDate: today,
    durationMonths: 12,
    clientRepresentativeName: 'Andrei POP',
    clientRepresentativeRole: 'Administrator',
  });
  expect(saved.status).toBe(200);
  const generated = await api(`/clients/${leadId}/service-contract/generate`, 'POST');
  expect(generated.status).toBe(200);
  const { document } = (await generated.json()) as { document: { id: string } };
  // Nobody writes the prices in here; the test above does, in the editor.
  const issued = await api(`/documents/${document.id}/issue`, 'POST', { acceptUnfilled: true });
  expect(issued.status).toBe(200);

  await signIn(page, owner.email, '/oferte');
  await expect(page.getByTestId('leads-contract')).toHaveText('Emis');

  // Sending needs the PDF, which is made where a converter is configured (CI, or a local
  // Gotenberg with GOTENBERG_URL set).
  if (process.env.GOTENBERG_URL) {
    await page.getByTestId('leads-open').click();
    await page.getByTestId('contract-send').click();
    await expect(page.getByTestId('send-contract-to')).toHaveValue('');
    await page.getByTestId('send-contract-to').fill(contact);
    await page.getByTestId('send-contract-note').fill('Așa cum am discutat.');
    await page.getByTestId('send-contract-confirm').click();
    await expect(page.getByTestId('contract-last-send')).toContainText(
      `Revizia 1 a fost trimisă la ${contact}`
    );
    const [email] = await emailsTo(contact, 'service-contract');
    // The owner is copied, and what is attached is a PDF: "%PDF" in Base64.
    expect(email!.url).toContain(`cc=${owner.email}`);
    expect(email!.url).toContain('Contract nr. 51 din');
    expect(email!.url).toContain('JVBERi0');
    await page.goto('/oferte');
    await expect(page.getByTestId('leads-contract')).toHaveText('Trimis');

    // The return link, opened by the recipient, who has no account.
    const returnUrl = new URL(email!.url.split(' ')[0]!);
    const recipient = await browser.newContext();
    const returnPage = await recipient.newPage();
    await returnPage.goto(returnUrl.pathname + returnUrl.search);
    await expect(returnPage.getByTestId('contract-return-page')).toContainText(
      'S.C. VIITOR CONTRACT E2E S.R.L.'
    );
    // A real link that shows the PDF in the browser's viewer: the in-app browser of Gmail on
    // Android cannot download, only show. The token stays out of the address.
    const open = returnPage.getByTestId('return-download');
    const href = await open.getAttribute('href');
    expect(href).toContain('/files/download?');
    expect(href).not.toContain(returnUrl.searchParams.get('token')!);
    const sentPdf = await recipient.request.get(href!);
    expect(sentPdf.status()).toBe(200);
    expect(sentPdf.headers()['content-type']).toBe('application/pdf');
    expect(sentPdf.headers()['content-disposition']).toMatch(
      /^inline; filename="Contract nr\. 51 din \d{2}\.\d{2}\.\d{4}\.pdf"; filename\*=UTF-8''/
    );
    expect((await sentPdf.body()).subarray(0, 4).toString()).toBe('%PDF');
    await returnPage.getByTestId('return-file').setInputFiles({
      name: 'contract semnat.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% exemplar semnat prin link\n'),
    });
    await returnPage.getByTestId('return-upload').click();
    await expect(returnPage.getByTestId('return-done')).toBeVisible();
    // Opened again, it offers to replace what arrived.
    await returnPage.reload();
    await expect(returnPage.getByTestId('return-received')).toBeVisible();
    await recipient.close();
    const [notice] = await emailsTo(owner.email, 'signed-copy-received');
    expect(notice!.url).toContain('/oferte/');

    // Received is not signed: the owner confirms it.
    await page.goto('/oferte');
    await expect(page.getByTestId('leads-contract')).toHaveText('Primit');
    await page.getByTestId('leads-open').click();
    await page.getByTestId('lead-promote').click();
    await expect(page.getByTestId('promote-lead-unsigned')).toContainText('nu este confirmat');
    await page.keyboard.press('Escape');
    await page.getByTestId('contract-signed-confirm').click();
    await expect(page.getByTestId('contract-signed')).toHaveText('Semnat');
    await expect(page.getByTestId('contract-received')).toHaveCount(0);
    await page.goto('/oferte');
    await expect(page.getByTestId('leads-contract')).toHaveText('Semnat');
  }

  await page.getByTestId('leads-open').click();
  if (!process.env.GOTENBERG_URL) {
    // Promoting without the signed copy is allowed, and says so.
    await page.getByTestId('lead-promote').click();
    await expect(page.getByTestId('promote-lead-unsigned')).toBeVisible();
    await page.keyboard.press('Escape');
  }

  // Any PDF will do for what comes back signed: the app cannot tell a signature.
  const replacement = Buffer.from('%PDF-1.4\n% exemplar semnat, scanat\n');
  await page.getByTestId('contract-signed-input').setInputFiles({
    name: 'contract semnat.pdf',
    mimeType: 'application/pdf',
    buffer: replacement,
  });
  await expect(page.getByTestId('contract-signed')).toHaveText('Semnat');
  await expect(page.getByText('Exemplarul semnat a fost atașat.')).toBeVisible();
  const signedOpen = page.getByTestId('contract-signed-open');
  await expect(signedOpen).toHaveAttribute('href', /\/files\/download\?/);
  const signedCopy = await page.request.get((await signedOpen.getAttribute('href'))!);
  expect(signedCopy.status()).toBe(200);
  expect(await signedCopy.body()).toEqual(replacement);
  expect(signedCopy.headers()['content-type']).toBe('application/pdf');
  expect(signedCopy.headers()['content-disposition']).toMatch(
    /^inline; filename="Contract de prestari servicii - rev\. 1 - semnat\.pdf"; filename\*=UTF-8''/
  );
  await page.goto('/oferte');
  await expect(page.getByTestId('leads-contract')).toHaveText('Semnat');

  await page.getByTestId('leads-open').click();
  await page.getByTestId('lead-promote').click();
  await expect(page.getByTestId('promote-lead-dialog')).toBeVisible();
  await expect(page.getByTestId('promote-lead-unsigned')).toHaveCount(0);
  await page.getByTestId('promote-lead-confirm').click();
  await expect(page.getByTestId('client-page')).toBeVisible();
  await page.getByRole('link', { name: 'Contract', exact: true }).click();
  await expect(page.getByTestId('contract-issued')).toHaveText('Emis · rev. 1');
  await expect(page.getByTestId('contract-signed')).toBeVisible();
  // The documentation set does not list it.
  await openClientSection(page, 'Documentație SSM');
  await expect(page.getByTestId('documents-empty')).toBeVisible();

  await signOut(page);
  await signIn(page, specialist.email, `/clienti/${leadId}/contract`);
  await expect(page).toHaveURL(new RegExp(`/clienti/${leadId}/contract$`));
  await expect(page.getByTestId('contract-owners-only')).toBeVisible();
  await expect(page.getByTestId('client-section-previous').first()).toHaveText('Documentație SU');
  await page.getByTestId('client-fact').click();
  await expect(page.getByTestId('client-section')).toHaveCount(12);
  await expect(page.getByTestId('client-section').filter({ hasText: 'Contract' })).toHaveCount(0);
});

test('on Start an owner reads a lead and turns it into a client, and changes nothing else', async ({
  page,
}) => {
  const owner = await createAccount('leads-start-owner', 'Olga Owner');
  const organizationId = await createOrganization('Start E2E', owner.id);
  const leadId = await createLead(organizationId, 'S.C. OFERTA VECHE E2E S.R.L.', '14399840');
  await subscribeToStart(organizationId);

  const headers = {
    Authorization: `Bearer ${await accessTokenOf(owner.email)}`,
    'Content-Type': 'application/json',
  };
  const api = (path: string, method: string, body?: unknown) =>
    fetch(`${process.env.E2E_API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const created = await api('/clients', 'POST', {
    legalName: 'S.C. OFERTA NOUA E2E S.R.L.',
    cui: '18547290',
    stage: 'lead',
  });
  expect(created.status).toBe(403);
  expect((await created.json()).reason).toBe('offers_not_in_plan');
  const notes = await api(`/clients/${leadId}/owner-notes`, 'PUT', { body: 'Încă discutăm.' });
  expect(notes.status).toBe(403);

  await signIn(page, owner.email, '/oferte');
  await expect(page.getByTestId('offers-plan-notice')).toContainText('planul Profesional');
  await expect(page.getByTestId('leads-row')).toHaveCount(1);
  await expect(page.getByTestId('leads-add')).toHaveCount(0);

  await page.getByTestId('leads-row').click();
  await expect(page.getByTestId('lead-page')).toBeVisible();
  await expect(page.getByTestId('offers-plan-notice')).toBeVisible();
  await expect(page.getByTestId('lead-edit')).toHaveCount(0);
  await expect(page.getByTestId('contact-edit')).toHaveCount(0);

  await page.getByTestId('lead-promote').click();
  await page.getByTestId('promote-lead-confirm').click();
  await expect(page.getByTestId('client-page')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('client-first-steps')).toBeVisible();
  await openClientSection(page, 'Firmă, reprezentant și contacte');
  await expect(page.getByTestId('contact-edit')).toBeVisible();
});
