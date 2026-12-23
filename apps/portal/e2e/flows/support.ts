import { expect, type Page } from '@playwright/test';
import {
  captchaToken,
  e2ePassword as password,
  mailbox,
  refuseLeftovers,
  removeTestRun,
  runAddresses,
  stackClient,
} from '@ssm-usor/spa-runtime/testing/e2e-stack';

const admin = stackClient(process.env.E2E_SUPABASE_URL!, process.env.E2E_SUPABASE_SECRET_KEY!);

const { addressOf: addressOfRun, isOfRun } = runAddresses('p', process.env.TEST_WORKER_INDEX);
export const addressOf = addressOfRun;

// Spec files share this module in a worker, so one run makes several providers.
const created = { providers: 0, users: [] as string[], organizations: [] as string[] };

export async function api<T>(
  path: string,
  token: string,
  init: { method: string; body?: unknown }
) {
  const response = await fetch(new URL(path, process.env.E2E_API_URL), {
    method: init.method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) {
    throw new Error(`${init.method} ${path}: ${response.status} ${await response.text()}`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function createProvider(
  organizationName: string,
  clientName: string,
  contact: { name: string; email: string } | null = null
) {
  created.providers += 1;
  const email = addressOf(`owner${created.providers}`);
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (user.error) throw user.error;
  created.users.push(user.data.user.id);
  const profile = await admin
    .from('profiles')
    .insert({ user_id: user.data.user.id, full_name: 'Ana Ionescu' });
  if (profile.error) throw profile.error;
  const organization = await admin
    .from('organizations')
    .insert({ name: organizationName })
    .select('id')
    .single();
  if (organization.error) throw organization.error;
  created.organizations.push(organization.data.id);
  const membership = await admin
    .from('organization_members')
    .insert({ user_id: user.data.user.id, organization_id: organization.data.id, role: 'owner' });
  if (membership.error) throw membership.error;
  const client = await admin
    .from('clients')
    .insert({
      organization_id: organization.data.id,
      legal_name: clientName,
      cui: '1590082',
      legal_representative_name: 'Maria Popescu',
      legal_representative_role: 'Administrator',
      contact_name: contact?.name ?? null,
      contact_email: contact?.email ?? null,
    })
    .select('id')
    .single();
  if (client.error) throw client.error;

  const session = stackClient(
    process.env.E2E_SUPABASE_URL!,
    process.env.E2E_SUPABASE_PUBLISHABLE_KEY!
  );
  const signedIn = await session.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken },
  });
  if (signedIn.error) throw signedIn.error;
  return {
    token: signedIn.data.session.access_token,
    clientId: client.data.id as string,
    organizationId: organization.data.id as string,
    userId: user.data.user.id,
    email,
  };
}

export async function addEmployee(
  provider: { token: string; clientId: string },
  employee: {
    lastName: string;
    firstName: string;
    email: string;
    jobTitle: string;
    workplaceId?: string;
    commuteRoute?: string;
  }
) {
  const created = await api<{ employee: { id: string } }>(
    `/clients/${provider.clientId}/employees`,
    provider.token,
    { method: 'POST', body: { ...employee, hiredAt: '2024-02-15' } }
  );
  return created.employee.id;
}

export async function inviteByEmail(
  provider: { token: string; clientId: string },
  employeeId: string,
  email: string
) {
  await api(
    `/clients/${provider.clientId}/employees/${employeeId}/participant-invitations`,
    provider.token,
    { method: 'POST', body: { channel: 'email', address: email } }
  );
}

export async function addResponsiblePerson(
  provider: { token: string; clientId: string },
  person: { employeeId: string; fullName: string; jobTitle: string; roles: string[] }
) {
  await api(`/clients/${provider.clientId}/responsible-persons`, provider.token, {
    method: 'POST',
    body: person,
  });
}

export async function inviteAdministratorByEmail(
  provider: { token: string; clientId: string },
  fullName: string,
  email: string
) {
  await api(`/clients/${provider.clientId}/participant-invitations`, provider.token, {
    method: 'POST',
    body: { fullName, channel: 'email', address: email },
  });
}

export async function addWorkplace(
  provider: { clientId: string; organizationId: string },
  name: string
) {
  const workplace = await admin
    .from('client_workplaces')
    .insert({ organization_id: provider.organizationId, client_id: provider.clientId, name })
    .select('id')
    .single();
  if (workplace.error) throw workplace.error;
  return workplace.data.id as string;
}

async function lastCode(to: string, kind: string) {
  const messages = await mailbox(process.env.E2E_API_URL!, to, kind);
  return messages.at(-1)?.url.match(/code=(\d+)/)?.[1];
}

export async function lastSigningCode(to: string) {
  const code = await lastCode(to, 'signing-code');
  if (!code) throw new Error(`No signing code was sent to ${to}.`);
  return code;
}

export async function lastSignInCode(to: string) {
  const code = await lastCode(to, 'sign-in-code');
  if (!code) throw new Error(`No sign-in code was sent to ${to}.`);
  return code;
}

export async function answerKey(organizationId: string, domain: 'ssm' | 'su', test: string) {
  const questions = await admin
    .from('test_questions')
    .select('text, options')
    .or(`organization_id.is.null,organization_id.eq.${organizationId}`)
    .eq('domain', domain)
    .eq('test', test);
  if (questions.error) throw questions.error;
  return new Map(
    questions.data.map((question) => [
      question.text as string,
      (question.options as { text: string; correct: boolean }[])
        .filter((option) => option.correct)
        .map((option) => option.text),
    ])
  );
}

type Provider = Awaited<ReturnType<typeof createProvider>>;

export async function createAccidentCase(
  provider: Provider,
  {
    workplaceId,
    employeeId,
    consequence,
    start = 'event',
  }: {
    workplaceId: string;
    employeeId: string;
    consequence: 'minor' | 'temporary_incapacity';
    start?: 'event' | 'medical_certificate';
  }
) {
  const created = await api<{
    case: { id: string; updatedAt: string; victims: { id: string }[] };
  }>(`/clients/${provider.clientId}/work-accidents`, provider.token, {
    method: 'POST',
    body: {
      start,
      kind: 'accident',
      occurredAt: '2026-11-14T08:40:00Z',
      place: { type: 'client_workplace', workplaceId },
      description: 'A alunecat pe rampa de descărcare.',
      minorDossierRequested: consequence === 'minor',
      victims: [{ person: { type: 'employee', employeeId }, consequence, incapacityPeriods: [] }],
    },
  });
  return {
    ...created.case,
    base: `/clients/${provider.clientId}/work-accidents/${created.case.id}`,
  };
}

export async function appointCommission(
  provider: Provider,
  accident: { base: string; updatedAt: string }
) {
  await api(`${accident.base}/commission`, provider.token, {
    method: 'PUT',
    body: {
      expectedUpdatedAt: accident.updatedAt,
      members: [
        { role: 'chair', person: { type: 'organization_member', userId: provider.userId } },
        { role: 'member', person: { type: 'named', name: 'Florin Stan', jobTitle: 'Șef de tură' } },
        { role: 'member', person: { type: 'named', name: 'Elena Dobre', jobTitle: 'Gestionar' } },
      ],
    },
  });
}

export async function refuseAnalytics(page: Page) {
  const enter = page.getByTestId('analytics-consent-enter');
  await expect(enter).toBeDisabled();
  await page.getByTestId('analytics-consent-analytics-no').check({ force: true });
  await page.getByTestId('analytics-consent-replay-no').check({ force: true });
  await enter.click();
}

export async function signIn(page: Page, email: string) {
  await page.goto('/sign-in');
  await page.getByTestId('sign-in-address').fill(email);
  // Another flow of the same run may have signed in with this address.
  const before = await lastSignInCode(email).catch(() => null);
  await page.getByTestId('sign-in-request').click();
  await expect.poll(() => lastSignInCode(email).catch(() => null)).not.toBe(before);
  await page.getByTestId('sign-in-code').fill(await lastSignInCode(email));
  await page.getByTestId('sign-in-code').press('Enter');
  await page.getByTestId('privacy-notice-accept').click();
  await refuseAnalytics(page);
  await expect(page.getByTestId('portal-home')).toBeVisible();
}

type Place = 'home' | 'instruiri' | 'documente' | 'angajati' | 'account';

export const isDesktop = (page: Page) => page.viewportSize()!.width >= 1024;

export async function openPlace(page: Page, place: Place) {
  if (!isDesktop(page)) {
    await page.getByTestId('menu').click();
    await page.getByTestId(`menu-${place}`).click();
    // A tap while the panel still slides out counts as one outside it, and closes it again.
    await expect(page.getByTestId('menu-panel')).toHaveCount(0);
  } else if (place === 'account') {
    await chooseInAccountMenu(page, 'account');
  } else {
    await page.getByTestId(`place-${place}`).click();
  }
}

export async function chooseInAccountMenu(page: Page, item: 'account' | 'switch' | 'sign-out') {
  await page.getByTestId('account-menu').click();
  await page.getByTestId(`account-menu-${item}`).click();
  // A click while the menu still closes only closes it.
  await expect(page.getByTestId(`account-menu-${item}`)).toHaveCount(0);
}

export async function expectOpenPlace(page: Page, place: Exclude<Place, 'account'>) {
  if (isDesktop(page)) {
    await expect(page.getByTestId(`place-${place}`)).toHaveAttribute('aria-current', 'page');
    return;
  }
  await page.getByTestId('menu').click();
  await expect(page.getByTestId(`menu-${place}`)).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('menu-panel')).toHaveCount(0);
}

export async function cleanUp() {
  const failures = await removeTestRun(admin, {
    organizations: created.organizations,
    users: created.users,
    isOfRun,
  });
  created.users = [];
  created.organizations = [];
  refuseLeftovers(failures);
}
