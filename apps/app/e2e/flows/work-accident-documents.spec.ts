import { createHash, randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';
import {
  workAccidentCaseDocumentResponseSchema,
  workAccidentCaseDocumentsResponseSchema,
  workAccidentCaseResponseSchema,
  workAccidentEvidenceResponseSchema,
  workAccidentSendingResponseSchema,
} from '@ssm-usor/contracts';
import { stackClient } from '@ssm-usor/spa-runtime/testing/e2e-stack';

import { dossierNote, readDossierPdf } from '../../../api/src/modules/work-accidents/dossier-pdf';
import {
  accessTokenOf,
  cleanUp,
  createAccount,
  createClientCompany,
  createEmployee,
  createOrganization,
  signIn,
} from './support';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAUCAIAAAAY12rUAAADd0lEQVR4nA3M0catQACA0fOW/0VMFEVR1KcoiqIoimJiopgo6qKLXvDs9QDr35/AEJgCW+AKfEEoiAWpIBeUglrQCnrBKJgFi2AV7IJDcAkewSv4BP/+LAwL08K2cC18i9AitkgtcovSorZoLXqL0WK2WCxWi93isLgsHovX4rN+kYPhYDrYDq6D7xA6xA6pQ+5QOtQOrUPvMDrMDovD6rA7HA6Xw+PwOnzOL/IwPEwP28P18D1Cj9gj9cg9So/ao/XoPUaP2WPxWD12j8Pj8ng8Xo/P+0UBRoAZYAe4AX5AGBAHpAF5QBlQB7QBfcAYMAcsAWvAHnAEXAFPwBvwBb8owogwI+wIN8KPCCPiiDQijygj6og2oo8YI+aIJWKN2COOiCviiXgjvugXJRgJZoKd4Cb4CWFCnJAm5AllQp3QJvQJY8KcsCSsCXvCkXAlPAlvwpf8ogwjw8ywM9wMPyPMiDPSjDyjzKgz2ow+Y8yYM5aMNWPPODKujCfjzfiyX1RgFJgFdoFb4BeEBXFBWpAXlAV1QVvQF4wFc8FSsBbsBUfBVfAUvAVf8YsqjAqzwq5wK/yKsCKuSCvyirKirmgr+oqxYq5YKtaKveKouCqeirfiq35Rg9FgNtgNboPfEDbEDWlD3lA21A1tQ98wNswNS8PasDccDVfD0/A2fM0v6jA6zA67w+3wO8KOuCPtyDvKjrqj7eg7xo65Y+lYO/aOo+PqeDrejq/7RQPGgDlgD7gD/kA4EA+kA/lAOVAPtAP9wDgwDywD68A+cAxcA8/AO/ANv2jCmDAn7Al3wp8IJ+KJdCKfKCfqiXainxgn5ollYp3YJ46Ja+KZeCe+6RdJDIkpsSWuxJeEkliSSnJJKaklraSXjJJZskhWyS45JJfkkbyST/4ihaEwFbbCVfiKUBErUkWuKBW1olX0ilExKxbFqtgVh+JSPIpX8alftGFsmBv2hrvhb4Qb8Ua6kW+UG/VGu9FvjBvzxrKxbuwbx8a18Wy8G9/2izSGxtTYGlfja0JNrEk1uabU1JpW02tGzaxZNKtm1xyaS/NoXs2nf9GJcWKe2CfuiX8SnsQn6Ul+Up7UJ+1JfzKezCfLyXqynxwn18lz8p585y+6MW7MG/vGvfFvwpv4Jr3Jb8qb+qa96W/Gm/lmuVlv9pvj5rp5bt6b7+Y/W8rKf5QUbgAAAAAASUVORK5CYII=',
  'base64'
);

test.afterAll(cleanUp);

test('issues a numbered dossier, records its sending and preserves the sent PDF after reissue', async ({
  request,
}) => {
  test.skip(!process.env.GOTENBERG_URL, 'The numbered dossier needs the PDF converter.');
  const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const templates = await admin
    .from('document_templates')
    .select('id')
    .in('type_key', ['accident_communication', 'accident_dossier_index', 'accident_cover_letter'])
    .is('organization_id', null);
  if (templates.error) throw templates.error;
  test.skip(
    templates.data.length !== 3,
    'Register the built-in accident templates on the local stack.'
  );

  const member = await createAccount('accident-dossier', 'Cristina Dobre');
  const organizationId = await createOrganization('Prevenire Plus E2E', member.id);
  const clientId = await createClientCompany(organizationId, 'Rapid Livrări S.R.L. E2E');
  const authorization = `Bearer ${await accessTokenOf(member.email)}`;
  const call = (path: string, method: string, data?: unknown, contentType?: string) =>
    request.fetch(new URL(path, process.env.E2E_API_URL!).href, {
      method,
      data,
      headers: {
        Authorization: authorization,
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
    });
  const cases = `/clients/${clientId}/work-accidents`;
  const created = await call(cases, 'POST', {
    kind: 'accident',
    start: 'event',
    occurredAt: '2026-12-03T08:40:00Z',
    place: {
      type: 'other',
      address: 'Bd. Muncii nr. 80, Cluj-Napoca',
      companyName: 'Imobiliara Nord S.R.L.',
    },
    description: 'O cădere la rampa de încărcare.',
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
  });
  expect(created.status(), await created.text()).toBe(201);
  const accident = workAccidentCaseResponseSchema.parse(await created.json()).case;
  const casePath = `${cases}/${accident.id}`;
  const documents = `${casePath}/documents`;

  async function generate(type: string, data: unknown = {}) {
    const response = await call(`${documents}/${type}/generate`, 'POST', data);
    expect(response.status(), await response.text()).toBe(200);
    return workAccidentCaseDocumentResponseSchema.parse(await response.json()).document;
  }
  async function issue(documentId: string, revisionId: string) {
    const response = await call(
      `${documents}/${documentId}/revisions/${revisionId}/issue`,
      'POST',
      { acceptUnfilled: true }
    );
    expect(response.status(), await response.text()).toBe(200);
  }

  try {
    const commission = await call(`${casePath}/commission`, 'PUT', {
      expectedUpdatedAt: accident.updatedAt,
      members: [
        { role: 'chair', person: { type: 'organization_member', userId: member.id } },
        {
          role: 'member',
          person: { type: 'named', name: 'Ioana Petrescu', jobTitle: 'Șef depozit' },
        },
        {
          role: 'member',
          person: { type: 'named', name: 'Radu Tănase', jobTitle: 'Coordonator transport' },
        },
      ],
    });
    expect(commission.status(), await commission.text()).toBe(200);
    const evidence = await call(
      `${casePath}/evidence?fileName=Rampa.png&explanation=Locul%20căderii`,
      'POST',
      png,
      'image/png'
    );
    expect(evidence.status(), await evidence.text()).toBe(201);
    const evidenceId = workAccidentEvidenceResponseSchema.parse(await evidence.json()).file.id;

    const communication = await generate('accident_communication');
    const revision = communication.revisions[0]!;
    await issue(communication.id, revision.id);
    const statementWord = dossierNote('Declarație – Ioana Petrescu', [
      'Am văzut căderea de lângă rampă.',
    ]);
    const print = await call(
      `${documents}/${communication.id}/revisions/${revision.id}/print`,
      'POST',
      Buffer.from(statementWord),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    expect(print.status()).toBe(200);
    const pdf = await print.body();
    const paper = await admin
      .from('work_accident_statements')
      .insert({
        organization_id: organizationId,
        client_id: clientId,
        case_id: accident.id,
        outside_name: 'Ioana Petrescu',
        outside_employer_name: 'Rapid Livrări S.R.L.',
        state: 'on_paper',
        role: 'witness',
        requested_by: member.id,
      })
      .select('id, storage_prefix')
      .single();
    if (paper.error) throw paper.error;
    const statementRoot = paper.data.storage_prefix;
    const paperOriginal = `${statementRoot}/paper-original`;
    const typedCopy = `${statementRoot}/typed-copy-0a1b2c3d.pdf`;
    const bucket = admin.storage.from('work-accident-statements');
    const original = await bucket.upload(paperOriginal, pdf, { contentType: 'application/pdf' });
    if (original.error) throw original.error;
    const copy = await bucket.upload(typedCopy, pdf, { contentType: 'application/pdf' });
    if (copy.error) throw copy.error;
    const signedAt = new Date().toISOString();
    const savedPaper = await admin
      .from('work_accident_statements')
      .update({
        paper_original_path: paperOriginal,
        paper_received_at: signedAt,
      })
      .eq('id', paper.data.id);
    if (savedPaper.error) throw savedPaper.error;
    const sessionId = randomUUID();
    const session = await admin.from('signing_sessions').insert({
      id: sessionId,
      account_id: member.id,
      place: 'app',
      channel: 'email',
      address: member.email,
      code_hash: 'test',
      verified_at: signedAt,
    });
    if (session.error) throw session.error;
    const item = await admin.from('signing_session_items').insert({
      session_id: sessionId,
      position: 0,
      statement_id: paper.data.id,
      statement_party: 'commission_member',
      statement_digest: 'a'.repeat(64),
    });
    if (item.error) throw item.error;
    const filed = await admin
      .rpc('finalize_statement_signature', {
        p_session_digest: 'a'.repeat(64),
        p_route: 'commission',
        p_expected_statement: { state: 'on_paper', paper_original_path: paperOriginal },
        p_evidence: {
          object_id: copy.data.id,
          size_bytes: pdf.byteLength,
          organization_id: organizationId,
          client_id: clientId,
          case_id: accident.id,
          statement_id: paper.data.id,
          party: 'commission_member',
          document: 'typed_copy',
          storage_path: typedCopy,
          printed_data: {},
          signer_account_id: member.id,
          signer_name: 'Cristina Dobre',
          channel: 'email',
          address: member.email,
          signed_at: signedAt,
          digest_before: 'a'.repeat(64),
          digest_after: createHash('sha256').update(pdf).digest('hex'),
          certificate_serial: '01',
          signing_session_id: sessionId,
        },
      })
      .single();
    if (filed.error) throw filed.error;
    expect(filed.data).toMatchObject({
      committed: true,
      backup_version_id: null,
      attested_backup_version_id: null,
    });

    const preview = workAccidentCaseDocumentsResponseSchema.parse(
      await (await call(documents, 'GET')).json()
    );
    expect(preview.missingDossierItems.map(({ section }) => section)).toContain('c');
    expect(preview.missingDossierItems.map(({ section }) => section)).not.toContain('k');

    const dossier = await generate('accident_dossier', {
      dossierEvidence: [{ fileId: evidenceId, section: 'r' }],
    });
    const first = dossier.revisions[0]!;
    expect(first.hasPdf).toBe(true);
    const addEvidence = await call(
      `${casePath}/evidence?fileName=Acces.png&explanation=Accesul%20la%20rampă`,
      'POST',
      png,
      'image/png'
    );
    expect(addEvidence.status(), await addEvidence.text()).toBe(201);
    const outdated = workAccidentCaseDocumentsResponseSchema.parse(
      await (await call(documents, 'GET')).json()
    );
    expect(outdated.dossierIndex?.stale).toBe(true);
    const stale = await call(`${documents}/${dossier.id}/revisions/${first.id}/issue`, 'POST', {});
    expect(stale.status(), await stale.text()).toBe(409);
    expect(await stale.json()).toMatchObject({ reason: 'dossier_stale' });
    const refreshed = await generate('accident_dossier');
    expect(refreshed.revisions[0]?.id).toBe(first.id);
    const stored = workAccidentCaseResponseSchema.parse(await (await call(casePath, 'GET')).json());
    expect(stored.case.files.find(({ id }) => id === evidenceId)?.dossierSection).toBe('r');
    await issue(dossier.id, first.id);
    const sent = await call(`${casePath}/sendings`, 'POST', {
      step: 'dossier_to_itm',
      sentOn: '2026-12-07',
      recipient: 'ITM Cluj',
      channel: 'post',
      documentRevisionIds: [first.id],
    });
    expect(sent.status(), await sent.text()).toBe(201);
    const sending = workAccidentSendingResponseSchema.parse(await sent.json()).sending;
    expect(sending.documentRevisionIds).toEqual([first.id]);
    const letter = await generate('accident_cover_letter', {
      sending: { type: 'recorded', sendingId: sending.id },
    });
    const replaced = await generate('accident_cover_letter', {
      sending: { type: 'recorded', sendingId: sending.id },
    });
    const letterRevisionId = letter.revisions[0]!.id;
    const letterIssuePath = `${documents}/${letter.id}/revisions/${letterRevisionId}/issue`;
    expect(replaced.revisions[0]!.id).toBe(letterRevisionId);
    expect(letter.coverLetterDraftVersion).toBeTruthy();
    expect(replaced.coverLetterDraftVersion).not.toBe(letter.coverLetterDraftVersion);
    const staleLetter = await call(letterIssuePath, 'POST', {
      coverLetterDraftVersion: letter.coverLetterDraftVersion,
    });
    expect(staleLetter.status(), await staleLetter.text()).toBe(409);
    expect(await staleLetter.json()).toMatchObject({ reason: 'work_accident_changed' });
    const issuedLetter = await call(letterIssuePath, 'POST', {
      acceptUnfilled: true,
      coverLetterDraftVersion: replaced.coverLetterDraftVersion,
    });
    expect(issuedLetter.status(), await issuedLetter.text()).toBe(200);

    const draft = await call(`${documents}/${dossier.id}/revisions/${first.id}/draft`, 'POST');
    expect(draft.status(), await draft.text()).toBe(200);
    const draftId = workAccidentCaseDocumentResponseSchema.parse(await draft.json()).document
      .revisions[0]!.id;
    const discard = await call(`${documents}/${dossier.id}/revisions/${draftId}`, 'DELETE');
    expect(discard.status(), await discard.text()).toBe(204);

    const second = (await generate('accident_dossier')).revisions[0]!;
    expect(second.revision).toBe(2);
    await issue(dossier.id, second.id);
    const listed = workAccidentCaseDocumentsResponseSchema.parse(
      await (await call(documents, 'GET')).json()
    );
    expect(
      listed.documents.find(({ id }) => id === dossier.id)?.revisions.map(({ status }) => status)
    ).toEqual(['issued', 'superseded']);
    const download = await call(
      `${documents}/${dossier.id}/revisions/${first.id}/download?format=pdf`,
      'GET'
    );
    expect(download.status(), await download.text()).toBe(200);
    const file = await request.get((await download.json()).url);
    expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');
  } finally {
    await cleanUp();
  }
});

test('generates and issues a numbered dossier on a minor accident requested by ITM', async ({
  page,
  request,
}) => {
  test.skip(!process.env.GOTENBERG_URL, 'The numbered dossier needs the PDF converter.');
  const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);
  const templates = await admin
    .from('document_templates')
    .select('id')
    .in('type_key', ['accident_communication', 'accident_dossier_index'])
    .is('organization_id', null);
  if (templates.error) throw templates.error;
  test.skip(
    templates.data.length !== 2,
    'Register the built-in accident templates on the local stack.'
  );

  const member = await createAccount('minor-accident-dossier', 'Cristina Dobre');
  const organizationId = await createOrganization('Prevenire Plus Minor E2E', member.id);
  const clientId = await createClientCompany(organizationId, 'Rapid Livrări Minor E2E S.R.L.');
  await createEmployee(organizationId, clientId, {
    firstName: 'Andrei',
    lastName: 'Mihăilescu',
    jobTitle: 'Manipulant marfă',
  });
  const employee = await admin.from('employees').select('id').eq('client_id', clientId).single();
  if (employee.error) throw employee.error;
  const authorization = `Bearer ${await accessTokenOf(member.email)}`;
  const call = (path: string, method: string, data?: unknown, contentType?: string) =>
    request.fetch(new URL(path, process.env.E2E_API_URL!).href, {
      method,
      data,
      headers: {
        Authorization: authorization,
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
    });

  const cases = `/clients/${clientId}/work-accidents`;
  const created = await call(cases, 'POST', {
    kind: 'accident',
    start: 'event',
    occurredAt: '2026-12-03T08:40:00Z',
    place: {
      type: 'other',
      address: 'Bd. Muncii nr. 80, Cluj-Napoca',
      companyName: 'Imobiliara Nord S.R.L.',
    },
    description: 'S-a lovit ușor la antebraț în timpul manipulării unui colet.',
    minorDossierRequested: true,
    victims: [{ person: { type: 'employee', employeeId: employee.data.id }, consequence: 'minor' }],
  });
  expect(created.status(), await created.text()).toBe(201);
  const accident = workAccidentCaseResponseSchema.parse(await created.json()).case;
  const casePath = `${cases}/${accident.id}`;
  const documents = `${casePath}/documents`;

  const communicationResponse = await call(
    `${documents}/accident_communication/generate`,
    'POST',
    {}
  );
  expect(communicationResponse.status(), await communicationResponse.text()).toBe(200);
  const communication = workAccidentCaseDocumentResponseSchema.parse(
    await communicationResponse.json()
  ).document;
  const revision = communication.revisions[0]!;
  const issuedCommunication = await call(
    `${documents}/${communication.id}/revisions/${revision.id}/issue`,
    'POST',
    { acceptUnfilled: true }
  );
  expect(issuedCommunication.status(), await issuedCommunication.text()).toBe(200);

  const reportWord = dossierNote('Proces-verbal accident ușor', [
    'Accident ușor consemnat fără comisie de cercetare.',
  ]);
  const print = await call(
    `${documents}/${communication.id}/revisions/${revision.id}/print`,
    'POST',
    Buffer.from(reportWord),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  expect(print.status(), await print.text()).toBe(200);
  const reportPdf = await print.body();
  const uploadedReport = await call(
    `${casePath}/evidence?fileName=${encodeURIComponent('Proces-verbal accident ușor.pdf')}&explanation=${encodeURIComponent('Procesul-verbal al accidentului ușor')}&purpose=minor_report`,
    'POST',
    reportPdf,
    'application/pdf'
  );
  expect(uploadedReport.status(), await uploadedReport.text()).toBe(201);

  await signIn(page, member.email, `/clienti/${clientId}/accidente-de-munca/${accident.id}`);
  const opis = page.getByTestId('work-accident-opis');
  await expect(opis).toBeVisible();
  await expect(opis).toContainText('Proces-verbal accident ușor.pdf');
  await expect(opis).toContainText('Comunicarea evenimentului (anexa 13)');
  await expect(opis).not.toContainText('Procesul-verbal de cercetare');
  await expect(opis).not.toContainText('Nota de constatare');
  await expect(opis).not.toContainText('Decizia de numire a comisiei');

  const dossierStep = page.locator(
    '[data-testid="work-accident-step"][data-step="dossier_to_itm"]'
  );
  await dossierStep.getByTestId('work-accident-step-toggle').click();
  const panel = dossierStep.getByTestId('work-accident-dossier');
  await expect(panel).toBeVisible();
  await panel.getByTestId('work-accident-dossier-generate').click();
  await expect(panel).toHaveAttribute('data-state', 'draft', { timeout: 60_000 });
  await panel.getByTestId('work-accident-dossier-issue').click();
  const confirm = page.getByTestId('work-accident-dossier-issue-dialog');
  await confirm.getByTestId('work-accident-dossier-issue-confirm').click();
  await expect(panel).toHaveAttribute('data-state', 'issued', { timeout: 30_000 });

  const listed = workAccidentCaseDocumentsResponseSchema.parse(
    await (await call(documents, 'GET')).json()
  );
  expect(listed.missingDossierItems.map(({ section }) => section)).not.toContain('b');
  expect(listed.dossierIndex?.entries[0]).toMatchObject({
    section: 'b',
    annex: null,
    title: 'Proces-verbal accident ușor.pdf',
  });
  const dossierDocument = listed.documents.find(({ typeKey }) => typeKey === 'accident_dossier')!;
  const dossierRevision = dossierDocument.revisions[0]!;
  const download = await call(
    `${documents}/${dossierDocument.id}/revisions/${dossierRevision.id}/download?format=pdf`,
    'GET'
  );
  expect(download.status(), await download.text()).toBe(200);
  const file = await request.get((await download.json()).url);
  const pdf = await readDossierPdf(new Uint8Array(await file.body()));
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(4);
});
