import { expect, test } from '@playwright/test';
import {
  workAccidentCaseResponseSchema,
  workAccidentSendingResponseSchema,
} from '@ssm-usor/contracts';
import { stackClient } from '@ssm-usor/spa-runtime/testing/e2e-stack';

import {
  accessTokenOf,
  cleanUp,
  createAccount,
  createClientCompany,
  createEmployee,
  createOrganization,
  createWorkplace,
  emailsTo,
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

  await communication.getByTestId('work-accident-step-toggle').click();
  await communication.getByTestId('worker-facts-edit').click();
  const facts = page.getByTestId('worker-facts-dialog');
  await expect(facts.getByTestId('facts-target-worker')).toBeChecked();
  await facts.getByTestId('facts-corCode').fill('832201');
  await facts.getByTestId('worker-facts-save').click();
  await expect(facts).toBeHidden();
  await expect(communication.getByTestId('worker-fact-corCode')).toContainText('832201');

  const people = page.getByTestId('work-accident-victims-section');
  await people.getByTestId('work-accident-victim-edit').click();
  const victimDialog = page.getByTestId('work-accident-victim-dialog');
  await victimDialog.getByTestId('victim-consequence').selectOption('obvious_invalidity');
  await victimDialog.getByTestId('victim-save').click();
  await expect(victimDialog).toBeHidden();
  await expect(people.getByTestId('work-accident-victim')).toContainText('Invaliditate');

  await people.getByTestId('work-accident-victim-add').click();
  const addVictim = page.getByTestId('work-accident-add-victim');
  await addVictim.getByTestId('intake-add-outside').click();
  await addVictim.getByTestId('intake-victim-name').fill('Ion Vasilescu');
  await addVictim.getByTestId('intake-victim-employer').fill('Imobiliara Nord S.R.L.');
  await addVictim.getByTestId('add-victim-save').click();
  await expect(addVictim).toBeHidden();
  await expect(people.getByTestId('work-accident-victim')).toHaveCount(2);

  await page.getByTestId('work-accident-facts-edit').click();
  const factsDialog = page.getByTestId('work-accident-facts-dialog');
  await factsDialog.getByTestId('facts-place').selectOption('other');
  await factsDialog.getByTestId('facts-other-address').fill('Bd. Unirii nr. 10, București');
  await factsDialog.getByTestId('facts-other-company').fill('Imobiliara Nord S.R.L.');
  await factsDialog.getByTestId('facts-other-county').click();
  await page.getByRole('option', { name: /București/ }).click();
  await factsDialog.getByTestId('work-accident-facts-save').click();
  await expect(factsDialog).toBeHidden();
  await expect(page.getByTestId('work-accident-place')).toContainText('județul București');
  await expect(communication.getByTestId('work-accident-itm')).toContainText('București');
  await expect(communication.getByTestId('work-accident-seat-itm')).toHaveCount(0);
});

test('an owner issues the communication, names the commission, sends with the documents and builds the dossier', async ({
  page,
  request,
}) => {
  test.skip(!process.env.GOTENBERG_URL, 'Issuing and the numbered dossier need the PDF converter.');
  const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const templates = await admin
    .from('document_templates')
    .select('id')
    .in('type_key', [
      'accident_communication',
      'accident_commission_appointment',
      'accident_cover_letter',
      'accident_dossier_index',
    ])
    .is('organization_id', null);
  if (templates.error) throw templates.error;
  test.skip(templates.data.length !== 4, 'Register the built-in accident templates locally.');

  const owner = await createAccount('work-accident-documents', 'Cristina Dobre');
  const organizationId = await createOrganization('Prevenire Plus E2E', owner.id);
  const clientId = await createClientCompany(organizationId, 'RAPID LIVRĂRI E2E S.R.L.');
  await updateClient(clientId, { county_code: 'CJ', locality: 'Cluj-Napoca' });
  for (const [firstName, lastName, jobTitle] of [
    ['Florin', 'Stan', 'Șef de tură'],
    ['Gabriel', 'Toma', 'Stivuitorist'],
    ['Mihai', 'Rusu', 'Manipulant marfă'],
  ] as const) {
    await createEmployee(organizationId, clientId, { firstName, lastName, jobTitle });
  }
  const created = await request.post(
    new URL(`/clients/${clientId}/work-accidents`, process.env.E2E_API_URL!).href,
    {
      headers: { Authorization: `Bearer ${await accessTokenOf(owner.email)}` },
      data: {
        kind: 'accident',
        start: 'event',
        occurredAt: new Date(Date.now() - 86_400_000).toISOString(),
        place: {
          type: 'other',
          address: 'Str. Fabricii nr. 12, Cluj-Napoca',
          companyName: 'Imobiliara Nord S.R.L.',
          countyCode: 'CJ',
        },
        exactPlace: 'Rampa de încărcare',
        description: 'A alunecat de pe rampa de încărcare în timp ce descărca un palet.',
        victims: [
          {
            person: {
              type: 'outside',
              name: 'Andrei Mihăilescu',
              employerName: 'Imobiliara Nord S.R.L.',
            },
            consequence: 'temporary_incapacity',
          },
        ],
      },
    }
  );
  expect(created.status(), await created.text()).toBe(201);
  const caseId = workAccidentCaseResponseSchema.parse(await created.json()).case.id;

  await signIn(page, owner.email, `/clienti/${clientId}/accidente-de-munca/${caseId}`);
  const step = (key: string) =>
    page.locator(`[data-testid="work-accident-step"][data-step="${key}"]`);
  const line = (type: string) =>
    page.locator(`[data-testid="work-accident-document"][data-type="${type}"]`);

  const communication = line('accident_communication');
  await communication.getByTestId('work-accident-document-generate').click();
  await expect(communication).toHaveAttribute('data-state', 'draft');
  await communication.getByTestId('work-accident-document-issue').click();
  const confirm = page.getByTestId('work-accident-document-dialog');
  await confirm.getByTestId('work-accident-document-confirm').click();
  const unfilled = confirm.getByText('Documentul mai are text de completat');
  await expect(unfilled.or(page.getByText('a fost emis.'))).toBeVisible({ timeout: 30_000 });
  if (await unfilled.isVisible())
    await confirm.getByTestId('work-accident-document-confirm').click();
  await expect(communication).toHaveAttribute('data-state', 'issued', { timeout: 30_000 });
  await expect(communication.getByTestId('work-accident-document-state')).toHaveText(/^Emis pe /);

  await step('communication').getByTestId('work-accident-step-send').click();
  const sending = page.getByTestId('work-accident-sending');
  await expect(sending.getByTestId('sending-document')).toHaveAttribute('data-state', 'checked');
  await sending.getByTestId('sending-cover-letter-generate').click();
  const issueLetter = sending.getByTestId('sending-cover-letter-issue');
  await expect(issueLetter).toBeVisible();
  await sending.getByRole('button', { name: 'Renunță' }).click();
  await step('communication').getByTestId('work-accident-step-send').click();
  await expect(
    sending.getByText('Bifele s-au schimbat; generează scrisoarea din nou.')
  ).toBeVisible();
  await expect(issueLetter).toHaveCount(0);
  await sending.getByTestId('sending-cover-letter-generate').click();
  await issueLetter.click();
  const issueAnyway = sending.getByTestId('sending-cover-letter-issue-anyway');
  const letter = sending.getByRole('checkbox', { name: /Adresa de înaintare/i });
  await expect(issueAnyway.or(letter)).toBeVisible({ timeout: 30_000 });
  if (await issueAnyway.isVisible()) await issueAnyway.click();
  await expect(letter).toBeChecked({ timeout: 30_000 });
  await expect(sending.getByTestId('sending-document')).toHaveCount(2);
  const letterRevisionId = (await letter.getAttribute('id'))?.replace('sending-document-', '');
  await sending.getByTestId('sending-number').fill('4512');
  const sentResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/clients/${clientId}/work-accidents/${caseId}/sendings`
  );
  await sending.getByTestId('sending-save').click();
  const { sending: saved } = workAccidentSendingResponseSchema.parse(
    await (await sentResponse).json()
  );
  expect(saved.documentRevisionIds).toHaveLength(2);
  expect(saved.documentRevisionIds).toContain(letterRevisionId);
  await expect(sending).toBeHidden();
  await expect(step('communication')).toHaveAttribute('data-state', 'done');

  const decision = step('commission_decision');
  await expect(decision).toHaveAttribute('data-current', 'true');
  await decision.getByTestId('work-accident-commission-edit').click();
  const commission = page.getByTestId('work-accident-commission-dialog');
  const rows = commission.getByTestId('commission-row');
  await rows.nth(0).getByTestId('commission-user').selectOption(owner.id);
  await rows.nth(0).getByTestId('commission-chair').check();
  for (const [index, name, title] of [
    [1, 'Ioana Petrescu', 'Șef depozit'],
    [2, 'Radu Tănase', 'Coordonator transport'],
  ] as const) {
    await rows.nth(index).getByTestId('commission-kind').selectOption('named');
    await rows.nth(index).getByTestId('commission-name').fill(name);
    await rows.nth(index).getByTestId('commission-title').fill(title);
  }
  await commission.getByTestId('commission-save').click();
  await expect(commission).toBeHidden();
  await expect(decision.getByTestId('work-accident-commission-member')).toHaveCount(3);
  await expect(decision.getByTestId('work-accident-commission-too-small')).toHaveCount(0);
  const appointment = line('accident_commission_appointment');
  await appointment.getByTestId('work-accident-document-generate').click();
  await expect(appointment).toHaveAttribute('data-state', 'draft');

  const signing = Boolean(process.env.SIGNER_URL && process.env.SIGNING_CA_KEY);
  if (signing) {
    const statements = step('statements');
    const people = await admin
      .from('employees')
      .select('id, first_name')
      .eq('client_id', clientId)
      .in('first_name', ['Florin', 'Gabriel']);
    if (people.error) throw people.error;
    const idOf = (name: string) => people.data.find((person) => person.first_name === name)!.id;
    const agreements = await admin.from('employee_signing_agreements').insert([
      {
        employee_id: idOf('Florin'),
        organization_id: organizationId,
        client_id: clientId,
        state: 'withdrawn',
        text_version: 1,
      },
      {
        employee_id: idOf('Gabriel'),
        organization_id: organizationId,
        client_id: clientId,
        state: 'in_contract',
        text_version: 1,
      },
    ]);
    if (agreements.error) throw agreements.error;
    for (const [firstName, email] of [
      ['Gabriel', 'gabriel.toma@example.test'],
      ['Mihai', 'mihai.rusu@example.test'],
    ]) {
      const reachable = await admin
        .from('employees')
        .update({ email })
        .eq('client_id', clientId)
        .eq('first_name', firstName);
      if (reachable.error) throw reachable.error;
    }
    await page.reload();
    await statements.getByTestId('work-accident-step-toggle').click();
    await statements.getByTestId('statements-request').click();
    const dialog = page.getByTestId('request-statements-dialog');
    const withdrawn = dialog
      .getByTestId('request-statements-candidate')
      .filter({ hasText: 'Florin Stan' });
    await expect(withdrawn).toContainText('A retras acordul. Declarația se ia pe hârtie.');
    const candidate = (name: string) =>
      dialog.getByTestId('request-statements-candidate').filter({ hasText: name });
    await expect(candidate('Gabriel Toma')).toContainText(
      'Act adițional vechi: semnează în portal versiunea nouă'
    );
    await expect(candidate('Mihai Rusu')).toContainText('Fără act adițional');
    await withdrawn.getByRole('button', { name: 'Declarație pe hârtie' }).click();
    const paper = page.getByTestId('paper-statement-dialog');
    await expect(paper.getByTestId('paper-statement-who')).toContainText('Florin Stan');
    await paper.getByTestId('paper-statement-text').fill('Am văzut cum a alunecat pe rampă.');
    await paper.getByTestId('paper-statement-file').setInputFiles({
      name: 'declaratie Florin Stan.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
      ),
    });
    await paper.getByTestId('paper-statement-save').click();
    await expect(paper).toBeHidden();
    const row = statements.getByTestId('statement-row').filter({ hasText: 'Florin Stan' });
    await expect(row).toHaveAttribute('data-state', 'on_paper');
    await row.getByTestId('statement-file').click();
    const filing = page.getByTestId('file-statement-dialog');
    await expect(filing.getByRole('button', { name: 'Vezi originalul' })).toBeVisible();
    await filing.getByTestId('file-statement-send').click();
    await expect(filing).toHaveAttribute('data-step', 'code');
    const [message] = (await emailsTo(owner.email, 'signing-code')).slice(-1);
    const code = message?.url.match(/code=(\d{6})/)?.[1];
    expect(code).toBeDefined();
    await filing.getByTestId('signing-code').fill(code!);
    await filing.getByTestId('signing-submit').click();
    await expect(filing).toBeHidden({ timeout: 60_000 });
    await expect(row).toHaveAttribute('data-state', 'in_dossier');
  }

  const dossierStep = step('dossier_to_itm');
  await dossierStep.getByTestId('work-accident-step-toggle').click();
  const dossier = dossierStep.getByTestId('work-accident-dossier');
  await expect(dossier.getByTestId('work-accident-dossier-missing-item').first()).toBeVisible();
  await dossier.getByTestId('work-accident-dossier-generate').click();
  await expect(dossier).toHaveAttribute('data-state', 'draft', { timeout: 60_000 });
  const download = page.waitForEvent('download');
  await dossier.getByTestId('work-accident-dossier-download').click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  const opis = page.getByTestId('work-accident-opis');
  await expect(opis.getByTestId('work-accident-opis-pages').first()).toHaveText(/^\d/);
  if (signing) {
    const statementRow = opis
      .getByTestId('work-accident-opis-row')
      .filter({ hasText: 'Declarație – Florin Stan' });
    // The scan, the certified typed copy and the page with the member's signature.
    await expect(statementRow.getByTestId('work-accident-opis-pages')).toHaveText(/^\d+–\d+$/);
  }
});

test('an owner shares FIAM case facts while editing and generating each victim’s form', async ({
  page,
  request,
}) => {
  const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const templates = await admin
    .from('document_templates')
    .select('id')
    .in('type_key', ['work_accident_fiam', 'work_accident_fiam_annex'])
    .is('organization_id', null);
  if (templates.error) throw templates.error;
  test.skip(templates.data.length !== 2, 'Register the built-in FIAM template locally.');

  const owner = await createAccount('work-accident-fiam', 'Cristina Dobre');
  const organizationId = await createOrganization('Prevenire Plus E2E', owner.id);
  const clientId = await createClientCompany(organizationId, 'RAPID LIVRĂRI E2E S.R.L.');
  await updateClient(clientId, { county_code: 'B', locality: 'București' });
  await createEmployee(organizationId, clientId, {
    lastName: 'Mihăilescu',
    firstName: 'Andrei',
    jobTitle: 'Șofer livrator',
  });
  const employee = await admin
    .from('employees')
    .update({ citizenship: 'română' })
    .eq('client_id', clientId)
    .select('id')
    .single();
  if (employee.error) throw employee.error;
  const authorization = `Bearer ${await accessTokenOf(owner.email)}`;
  const api = (path: string) => new URL(path, process.env.E2E_API_URL!).href;
  const occurredAt = new Date(Date.now() - 86_400_000).toISOString();
  const day = occurredAt.slice(0, 10);
  const incapacityPeriods = [{ startedOn: day, endedOn: day, outcome: 'return_to_work' }];
  const created = await request.post(api(`/clients/${clientId}/work-accidents`), {
    headers: { Authorization: authorization },
    data: {
      kind: 'accident',
      start: 'event',
      occurredAt,
      shiftsWorked: 1,
      hoursWorked: 8,
      ownershipForm: 'privat_integral',
      unitCaen: '4941',
      place: {
        type: 'other',
        address: 'Str. Fabricii nr. 12, Cluj-Napoca',
        companyName: 'Imobiliara Nord S.R.L.',
        countyCode: 'CJ',
      },
      exactPlace: 'Rampa de încărcare',
      description: 'A alunecat de pe rampa de încărcare în timp ce descărca un palet.',
      victims: [
        {
          person: { type: 'employee', employeeId: employee.data.id },
          consequence: 'temporary_incapacity',
          incapacityPeriods,
        },
        {
          person: {
            type: 'outside',
            name: 'Ioana Pătrașcu',
            employerName: 'Imobiliara Nord S.R.L.',
          },
          consequence: 'temporary_incapacity',
          registration: { type: 'client' },
          incapacityPeriods,
        },
      ],
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const accident = workAccidentCaseResponseSchema.parse(await created.json()).case;
  const worker = accident.victims.find(({ person }) => person.type === 'employee')!;
  const outside = accident.victims.find(({ person }) => person.type === 'outside')!;
  const casePath = `/clients/${clientId}/work-accidents/${accident.id}`;
  const fiamPath = (victimId: string) => api(`${casePath}/victims/${victimId}/fiam`);
  const headers = { Authorization: authorization };

  await signIn(page, owner.email, `/clienti/${clientId}/accidente-de-munca/${accident.id}`);
  const forms = page.locator('[data-testid="work-accident-step"][data-step="fiam"]');
  const fiam = forms.filter({ hasText: worker.displayName });
  const outsideFiam = forms.filter({ hasText: outside.displayName });
  await fiam.getByTestId('work-accident-step-toggle').click();
  await outsideFiam.getByTestId('work-accident-step-toggle').click();
  await expect(page.getByTestId('fiam-case-fill')).toHaveCount(1);
  const gaps = fiam.getByTestId('fiam-form-gaps');
  await expect(gaps).toContainText('tipul angajatorului');
  await expect(gaps).toContainText('tipul leziunii');

  await page.getByTestId('fiam-case-fill').click();
  const shared = page.getByTestId('fiam-case-dialog');
  await shared.getByTestId('fiam-employerType').selectOption('unitate_principala');
  await shared.getByTestId('fiam-registerSequence').fill('14');
  await expect(shared.getByTestId('fiam-legalForm-derived')).not.toBeEditable();
  await expect(shared.getByTestId('fiam-ownership-derived')).not.toBeEditable();
  await shared.getByTestId('fiam-save').click();
  await expect(shared).toBeHidden();

  await fiam.getByTestId('fiam-form-fill').click();
  const dialog = page.getByTestId('fiam-dialog');
  await expect(dialog.getByTestId('fiam-citizenship-derived')).not.toBeEditable();
  await expect(dialog.getByTestId('fiam-shifts-derived')).toHaveValue('1');
  await expect(dialog.getByTestId('fiam-workplaceStartedOn-derived')).toHaveValue('15.02.2024');
  await dialog.getByTestId('fiam-injuryType').click();
  await page.getByTestId('fiam-injuryType-search').fill('fracturi inchise');
  await page.getByRole('option', { name: /021/ }).click();
  await dialog.getByTestId('fiam-contactAgent').click();
  await page.getByTestId('fiam-contactAgent-search').fill('masini racire');
  await page.getByRole('option', { name: /10\.05\.01\.03/ }).click();
  await dialog.getByTestId('fiam-save').click();
  await expect(dialog).toBeHidden();
  await expect(gaps).not.toContainText('tipul angajatorului');
  await expect(gaps).not.toContainText('tipul leziunii');

  await outsideFiam.getByTestId('fiam-form-fill').click();
  await dialog.getByTestId('fiam-outsideSurname').fill('Pătrașcu');
  await dialog.getByTestId('fiam-outsideGivenName').fill('Ioana');
  await dialog.getByTestId('fiam-outsideDomicile').fill('Str. Fabricii 14, Cluj-Napoca');
  await dialog.getByTestId('fiam-outsideOccupation').fill('Gestionar');
  await dialog.getByTestId('fiam-shifts').fill('2');
  await dialog.getByTestId('fiam-shiftLength').selectOption('12_ore');
  await dialog.getByTestId('fiam-save').click();
  await expect(dialog).toBeHidden();

  const saved = await request.get(fiamPath(worker.id), { headers });
  const savedWorker = await saved.json();
  expect(savedWorker).toMatchObject({
    caseAnswers: {
      employerType: 'unitate_principala',
      registerSequence: 14,
      safetyOrganization: ['servicii_externe'],
    },
    answers: { injuryType: '021', contactAgent: '10.05.01.03' },
  });
  const savedOutside = await request.get(fiamPath(outside.id), { headers });
  expect(await savedOutside.json()).toMatchObject({
    caseAnswers: savedWorker.caseAnswers,
    answers: {
      outsideSurname: 'Pătrașcu',
      outsideGivenName: 'Ioana',
      shifts: 2,
      shiftLength: '12_ore',
    },
  });

  const annex = await request.put(fiamPath(worker.id), {
    headers,
    data: {
      expectedUpdatedAt: savedWorker.updatedAt,
      answers: { ...savedWorker.answers, fiamNumber: '247' },
    },
  });
  expect(annex.status(), await annex.text()).toBe(200);
  const stale = await request.put(fiamPath(worker.id), {
    headers,
    data: { expectedUpdatedAt: savedWorker.updatedAt, answers: savedWorker.answers },
  });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toMatchObject({ reason: 'work_accident_changed' });
  const current = await request.get(fiamPath(worker.id), { headers });
  expect(await current.json()).toMatchObject({ answers: { fiamNumber: '247' } });

  for (const step of [fiam, outsideFiam]) {
    const line = step.getByTestId('work-accident-document');
    await line.getByTestId('work-accident-document-generate').click();
    await expect(line).toHaveAttribute('data-state', 'draft');
  }
});
