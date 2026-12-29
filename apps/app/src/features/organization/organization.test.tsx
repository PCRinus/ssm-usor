import type { OrganizationSeats } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  getGetBillingQueryKey,
  type OrganizationAuthorizationsResponse,
  type OrganizationCompanyDetailsResponse,
} from '@/api/generated/api';
import { impersonationRefusedMessage } from '@/features/impersonation/refusal';
import { installFetchMock, mockApi as mockRoutes, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';
import { replayedInput, replayedText } from '@/test/replay';
import { fullText } from '@/test/text';

const organization = { id: '4d1c2a9e-7b3f-4e8a-9c5d-2f6b8a0e1c3d', name: 'Protect SSM' };

const meAs = (role: 'owner' | 'specialist' | null) =>
  meRecord({
    profile: { ...meResponse.profile, fullName: 'Ana Popescu' },
    membership: role ? { organization, role } : null,
  });

const members = [
  {
    userId: 'user-one',
    email: 'review@example.test',
    fullName: 'Ana Popescu',
    role: 'owner',
    joinedAt: '2026-09-01T10:00:00.000Z',
    lastActiveAt: '2026-11-16T08:00:00.000Z',
  },
  {
    userId: 'user-two',
    email: 'ion@example.test',
    fullName: null,
    role: 'specialist',
    joinedAt: '2026-09-10T10:00:00.000Z',
    lastActiveAt: '2026-10-02T08:00:00.000Z',
  },
  {
    userId: 'user-three',
    email: 'bogdan@example.test',
    fullName: 'Bogdan Ionescu',
    role: 'specialist',
    joinedAt: '2026-09-12T10:00:00.000Z',
    lastActiveAt: null,
  },
];

const withoutActivity = members.map((member) => ({ ...member, lastActiveAt: undefined }));

const invitation = {
  id: '7a0e4c7e-4a59-4f8e-8d1e-3f1f6f0b9a11',
  email: 'maria@example.test',
  role: 'specialist',
  status: 'open',
  sentAt: '2026-09-18T10:00:00.000Z',
  expiresAt: '2026-09-25T10:00:00.000Z',
  createdAt: '2026-09-18T10:00:00.000Z',
};

const expiredInvitation = {
  ...invitation,
  id: '9c2f6e9a-6b7a-4a0f-9f2e-5a3b8b2c1d22',
  email: 'sorina@example.test',
  status: 'expired',
  expiresAt: '2026-09-08T10:00:00.000Z',
  createdAt: '2026-09-01T10:00:00.000Z',
};

const trialSeats: OrganizationSeats = {
  members: 3,
  invitations: 1,
  limit: 10,
  canUpgrade: false,
};

const startFull: OrganizationSeats = { members: 2, invitations: 1, limit: 3, canUpgrade: true };

const companyDetails: OrganizationCompanyDetailsResponse['companyDetails'] = {
  legalName: 'S.C. PROTECT SSM S.R.L.',
  cui: '1590082',
  vatPayer: false,
  tradeRegisterNumber: 'J35/1234/2015',
  tradeRegisterDate: null,
  countyCode: 'TM',
  locality: 'Timișoara',
  addressLine: 'Str. Lungă 5',
  postalCode: null,
  phone: null,
  email: null,
  legalRepresentativeName: 'Ana Popescu',
  legalRepresentativeRole: null,
  iban: 'RO49AAAA1B31007593840000',
  bankName: null,
};

const authorizations: OrganizationAuthorizationsResponse['authorizations'] = {
  authorizationCertificateNumber: null,
  authorizationCertificateDate: null,
  authorizationCertificateIssuer: null,
  fireSafetyTechnicianName: null,
  fireSafetyTechnicianCertificate: null,
  fireSafetyAuthorization: null,
  riskEvaluatorName: null,
  riskEvaluatorTitle: null,
  riskEvaluatorCertificate: null,
  headOfServiceName: null,
  headOfServiceUserId: null,
};

const anafCompany = {
  cui: '1590082',
  legalName: 'PROTECT SSM SRL',
  tradeRegisterNumber: 'J35/1234/2015',
  vatPayer: true,
  caenCode: '7490',
  countyCode: 'TM',
  locality: 'Timișoara',
  addressLine: 'Str. Lungă 5',
};

const conflict = (reason: string) =>
  Response.json({ error: 'conflict', message: 'Conflict', reason }, { status: 409 });

type Route = (init: RequestInit | undefined) => Response;

function mockApi({
  role = 'owner' as 'owner' | 'specialist' | null,
  invitations = [invitation] as unknown[],
  seats = trialSeats,
  create = (() => Response.json(invitation, { status: 201 })) as Route,
  resend = (() => Response.json(invitation)) as Route,
  revoke = (() => new Response(null, { status: 204 })) as Route,
  changeRole = (() => new Response(null, { status: 204 })) as Route,
  removeMember = (() => new Response(null, { status: 204 })) as Route,
  savedCompanyDetails = companyDetails,
  saveCompanyDetails = (() => Response.json({ companyDetails })) as Route,
  savedAuthorizations = authorizations,
  saveAuthorizations = (() => Response.json({ authorizations })) as Route,
  lookup = (() => Response.json({ company: anafCompany })) as Route,
} = {}) {
  mockRoutes(
    (init, { pathname }) => {
      const method = init?.method ?? 'GET';
      if (pathname === '/me/invitations') return Response.json({ items: [] });
      if (pathname === '/organization/members') {
        return Response.json({ items: role === 'owner' ? members : withoutActivity });
      }
      if (pathname === '/organization/seats') return Response.json(seats);
      if (pathname === '/billing') {
        return Response.json({ error: 'service_unavailable', message: 'Stripe' }, { status: 503 });
      }
      if (pathname === '/organization/company-details') {
        return method === 'PUT'
          ? saveCompanyDetails(init)
          : Response.json({ companyDetails: savedCompanyDetails });
      }
      if (pathname === '/organization/authorizations') {
        return method === 'PUT'
          ? saveAuthorizations(init)
          : Response.json({ authorizations: savedAuthorizations });
      }
      if (pathname === '/companies/lookup') return lookup(init);
      if (pathname === '/organization/members/user-two') {
        return method === 'DELETE' ? removeMember(init) : changeRole(init);
      }
      if (pathname === '/organization/invitations') {
        return method === 'POST' ? create(init) : Response.json({ items: invitations });
      }
      if (pathname.endsWith('/resend')) return resend(init);
      if (pathname.endsWith('/revoke')) return revoke(init);
    },
    { me: meAs(role) }
  );
}

const mount = (path = '/organizatie') => mountApp(authFixture(makeSession()).client, path);

async function openInviteDialog() {
  const user = userEvent.setup();
  await user.click(await screen.findByTestId('invite-open'));
  return { user, dialog: await screen.findByTestId('invite-dialog') };
}

installFetchMock();

const headers = () =>
  within(screen.getByTestId('team-table'))
    .getAllByRole('columnheader')
    .map((header) => header.textContent?.replace('\u2060', ''));

const rowNames = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

describe('team table', () => {
  it('shows an owner the members and then the invitations in one table', async () => {
    mockApi({ invitations: [expiredInvitation, invitation] });
    mount();

    const page = await screen.findByTestId('organization-page');
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toBe('Protect SSM');
    await screen.findAllByTestId('invitation-row');
    expect(screen.getAllByTestId('team-table')).toHaveLength(1);
    expect(headers()).toEqual(['Nume', 'Rol', 'Stare', 'Ultima activitate', 'Acțiuni']);
    expect(rowNames()).toEqual([
      'Ana Popescu (tu)review@example.test',
      'Bogdan Ionescubogdan@example.test',
      'ion@example.test',
      'maria@example.test',
      'sorina@example.test',
    ]);

    const [own, bogdan, nameless] = screen.getAllByTestId('member-row');
    expect(within(own!).getByText('Admin')).toBeTruthy();
    expect(own!.textContent).toContain('Membrudin 01.09.2026');
    expect(own!.textContent).toContain('16.11.2026');
    expect(within(bogdan!).getByText('—')).toBeTruthy();
    expect(within(nameless!).getByText('Specialist')).toBeTruthy();

    const [open, expired] = screen.getAllByTestId('invitation-row');
    expect(open!.textContent).toContain('Invitatexpiră pe 25.09.2026');
    expect(within(expired!).getByText('Invitație expirată').className).toContain(
      'text-warning-foreground'
    );
    expect(expired!.textContent).toContain('pe 08.09.2026');
  });

  it('shows a specialist the members alone, without activity, invitations or menus', async () => {
    mockApi({ role: 'specialist' });
    mount();

    await screen.findAllByTestId('member-row');
    expect(headers()).toEqual(['Nume', 'Rol', 'Stare']);
    expect(screen.queryByTestId('invitation-row')).toBeNull();
    expect(screen.queryByTestId('invite-open')).toBeNull();
    expect(screen.queryByTestId('member-actions')).toBeNull();
    expect(requestsTo('/organization/invitations')).toHaveLength(0);
    expect((await screen.findByTestId('team-seats')).textContent).toBe(
      '3 membri · 1 invitație în așteptare'
    );
  });

  it('counts a specialist’s colleagues alone while no invitation waits', async () => {
    mockApi({ role: 'specialist', seats: { ...trialSeats, invitations: 0 } });
    mount();

    expect((await screen.findByTestId('team-seats')).textContent).toBe('3 membri');
  });

  it('sorts by the last activity, the least recent first, and keeps the invitations last', async () => {
    mockApi();
    const runtime = mount();
    const user = userEvent.setup();

    await screen.findByTestId('invitation-row');
    await user.click(screen.getByTestId('sort-lastActive'));

    await waitFor(() =>
      expect(rowNames()).toEqual([
        'Bogdan Ionescubogdan@example.test',
        'ion@example.test',
        'Ana Popescu (tu)review@example.test',
        'maria@example.test',
      ])
    );
    expect(runtime.router.state.location.search).toEqual({ sort: 'lastActive' });

    await user.click(screen.getByTestId('sort-name'));
    await waitFor(() => expect(rowNames()[0]).toBe('Ana Popescu (tu)review@example.test'));
    expect(runtime.router.state.location.search).toEqual({});
  });

  it('sorts a specialist by name even when the address asks for the activity', async () => {
    mockApi({ role: 'specialist' });
    mount('/organizatie/echipa?sort=lastActive');

    await screen.findAllByTestId('member-row');
    expect(rowNames()).toEqual([
      'Ana Popescu (tu)review@example.test',
      'Bogdan Ionescubogdan@example.test',
      'ion@example.test',
    ]);
  });

  it('counts the members and the open invitations against the plan', async () => {
    mockApi({ invitations: [invitation, expiredInvitation] });
    mount();

    const seats = await screen.findByTestId('team-seats');
    expect(seats.textContent).toBe('4 din 10 utilizatori');
    expect(seats.dataset.full).toBeUndefined();
    expect(screen.getByTestId('invite-open').dataset.variant).toBe('default');
    expect(screen.queryByTestId('team-upgrade')).toBeNull();
  });

  it('counts without the billing overview, so a Stripe failure leaves the count in place', async () => {
    mockApi();
    mount();

    expect((await screen.findByTestId('team-seats')).textContent).toBe('4 din 10 utilizatori');
    expect(requestsTo('/organization/seats')).toHaveLength(1);
    expect(requestsTo('/billing')).toHaveLength(0);
  });

  it('turns the count amber on a full Start and makes the upgrade the one primary action', async () => {
    mockApi({ seats: startFull });
    mount();

    const seats = await screen.findByTestId('team-seats');
    expect(seats.textContent).toBe('3 din 3 utilizatori');
    expect(seats.className).toContain('text-warning-foreground');
    const upgrade = screen.getByTestId('team-upgrade');
    expect(upgrade.textContent).toBe('Treci pe Profesional');
    expect(upgrade.dataset.variant).toBe('default');
    expect(upgrade.getAttribute('href')).toBe('/organizatie/abonament/alege?plan=profesional');
    expect(screen.getByTestId('invite-open').dataset.variant).toBe('outline');
  });

  it('shows a specialist on a full Start the colleagues, without the upgrade', async () => {
    mockApi({ role: 'specialist', seats: startFull });
    mount();

    const seats = await screen.findByTestId('team-seats');
    expect(seats.textContent).toBe('2 membri · 1 invitație în așteptare');
    expect(seats.className).not.toContain('text-warning-foreground');
    expect(screen.queryByTestId('team-upgrade')).toBeNull();
  });

  it.each([
    ['a trial at ten users with Start chosen, where Profesional adds none', true],
    ['a full Profesional, where no larger plan can be chosen', false],
  ])('offers no upgrade from %s', async (_, canUpgrade) => {
    mockApi({ seats: { members: 9, invitations: 1, limit: 10, canUpgrade } });
    mount();

    expect((await screen.findByTestId('team-seats')).dataset.full).toBe('true');
    expect(screen.queryByTestId('team-upgrade')).toBeNull();
    expect(screen.getByTestId('invite-open').dataset.variant).toBe('default');
  });

  it('counts the users without a limit on Enterprise', async () => {
    mockApi({ seats: { members: 3, invitations: 1, limit: null, canUpgrade: false } });
    mount();

    expect((await screen.findByTestId('team-seats')).textContent).toBe('4 utilizatori');
  });

  it('sends an account without an organization to onboarding', async () => {
    mockApi({ role: null });
    const runtime = mount();

    await screen.findByTestId('onboarding-page');
    expect(runtime.router.state.location.pathname).toBe('/configurare');
    expect(requestsTo('/organization/members')).toHaveLength(0);
  });
});

describe('inviting a member', () => {
  it('sends the address and the chosen role, confirms with a toast, and refreshes the rows and the count', async () => {
    mockApi();
    mount();
    const { user, dialog } = await openInviteDialog();
    await waitFor(() => expect(requestsTo('/organization/seats')).toHaveLength(1));

    await user.type(within(dialog).getByTestId('invite-email'), 'Maria@Example.test');
    await user.selectOptions(within(dialog).getByTestId('invite-role'), 'owner');
    await user.click(within(dialog).getByTestId('invite-submit'));

    expect(await screen.findByText('Invitația a fost trimisă la maria@example.test.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('invite-dialog')).toBeNull());
    const [, init] = requestsTo('/organization/invitations', 'POST')[0]!;
    expect(JSON.parse(init?.body as string)).toEqual({
      email: 'Maria@Example.test',
      role: 'owner',
    });
    await waitFor(() => expect(requestsTo('/organization/invitations')).toHaveLength(2));
    await waitFor(() => expect(requestsTo('/organization/seats')).toHaveLength(2));
    expect(requestsTo('/billing')).toHaveLength(0);
  });

  it('explains the roles in the help article, not under the field', async () => {
    mockApi();
    mount();
    const { dialog } = await openInviteDialog();

    expect(dialog.querySelector('[data-help-topic="organizatie.roluri"]')).toBeTruthy();
    expect(dialog.textContent).not.toContain('Specialiștii lucrează');
  });

  it('says the plan is full before an address is typed, and offers Profesional on Start', async () => {
    mockApi({ seats: startFull });
    mount();
    await screen.findByTestId('team-upgrade');
    const { dialog } = await openInviteDialog();

    expect(within(dialog).getByTestId('invite-plan-full').textContent).toBe(
      'Planul are 3 utilizatori și toți sunt ocupați de membri sau de invitații în așteptare. Pentru un coleg nou, treci pe Profesional, care are 10, sau revocă o invitație în așteptare.'
    );
    expect(within(dialog).queryByTestId('invite-email')).toBeNull();
    expect(within(dialog).getByTestId('invite-upgrade').getAttribute('href')).toBe(
      '/organizatie/abonament/alege?plan=profesional'
    );
  });

  it('points a full Profesional to an offer instead', async () => {
    mockApi({ seats: { members: 10, invitations: 0, limit: 10, canUpgrade: false } });
    mount();
    await waitFor(() => expect(screen.getByTestId('team-seats').dataset.full).toBe('true'));
    const { dialog } = await openInviteDialog();

    expect(within(dialog).getByTestId('invite-plan-full').textContent).toContain(
      'scrie-ne la contact@ssmusor.ro'
    );
    expect(within(dialog).queryByTestId('invite-upgrade')).toBeNull();
  });

  it('validates the address before calling the API', async () => {
    mockApi();
    mount();
    const { user, dialog } = await openInviteDialog();

    await user.type(within(dialog).getByTestId('invite-email'), 'nu-este-email');
    await user.click(within(dialog).getByTestId('invite-submit'));

    expect((await screen.findByTestId('invite-email-error')).textContent).toBe(
      'Adresa de email nu este validă.'
    );
    expect(requestsTo('/organization/invitations', 'POST')).toHaveLength(0);
  });

  it.each([
    ['already_member', 'invite-email-error', /aparține deja unui membru/],
    ['sent_recently', 'invite-email-error', /în ultimele 10 minute/],
    ['too_many_open_invitations', 'invite-error', /20 de invitații în așteptare/],
    ['member_limit_reached', 'invite-error', /Toți utilizatorii planului sunt ocupați/],
  ])(
    'words the %s conflict next to its cause and keeps the dialog open',
    async (reason, testId, text) => {
      mockApi({ create: () => conflict(reason) });
      mount();
      const { user, dialog } = await openInviteDialog();

      await user.type(within(dialog).getByTestId('invite-email'), 'ion@example.test');
      await user.click(within(dialog).getByTestId('invite-submit'));

      expect((await screen.findByTestId(testId)).textContent).toMatch(text);
      expect(screen.getByTestId('invite-dialog')).toBeTruthy();
    }
  );

  it('says so when the email could not be sent', async () => {
    mockApi({
      create: () =>
        Response.json({ error: 'service_unavailable', message: 'Mail down' }, { status: 503 }),
    });
    mount();
    const { user, dialog } = await openInviteDialog();

    await user.type(within(dialog).getByTestId('invite-email'), 'ion@example.test');
    await user.click(within(dialog).getByTestId('invite-submit'));

    expect((await screen.findByTestId('invite-error')).textContent).toMatch(
      /nu a putut fi trimisă pe email/
    );
  });

  it('gives an impersonation refusal its one reason, in the dialog alone', async () => {
    mockApi({
      create: () =>
        Response.json(
          { error: 'forbidden', message: 'Forbidden.', reason: 'impersonation_refused' },
          { status: 403 }
        ),
    });
    mount();
    const { user, dialog } = await openInviteDialog();

    await user.type(within(dialog).getByTestId('invite-email'), 'ion@example.test');
    await user.click(within(dialog).getByTestId('invite-submit'));

    expect((await screen.findByTestId('invite-error')).textContent).toBe(
      impersonationRefusedMessage
    );
    expect(screen.getAllByText(impersonationRefusedMessage)).toHaveLength(1);
  });
});

describe('pending invitation actions', () => {
  async function invitationRow(email = 'maria@example.test') {
    return (await screen.findAllByTestId('invitation-row')).find((each) =>
      each.textContent?.includes(email)
    )!;
  }

  async function openInvitationMenu(email = 'maria@example.test') {
    const user = userEvent.setup();
    await user.click(within(await invitationRow(email)).getByTestId('invitation-actions'));
    return user;
  }

  async function resend(email = 'maria@example.test') {
    const user = userEvent.setup();
    const button = within(await invitationRow(email)).getByTestId('invitation-resend');
    expect(button.dataset.variant).toBe('secondary');
    expect(button.getAttribute('aria-label')).toBe(`Retrimite invitația la ${email}`);
    await user.click(button);
  }

  it('resends from the button on the row and confirms with a toast', async () => {
    mockApi();
    mount();

    await resend();

    expect(await screen.findByText('Am retrimis invitația la maria@example.test.')).toBeTruthy();
    expect(requestsTo(`/organization/invitations/${invitation.id}/resend`, 'POST')).toHaveLength(1);
  });

  it('reports a resend made too soon inline', async () => {
    mockApi({ resend: () => conflict('sent_recently') });
    mount();

    await resend();

    expect((await screen.findByTestId('team-error')).textContent).toMatch(
      /maria@example\.test în ultimele 10 minute/
    );
  });

  it('says why an expired invitation cannot be renewed on a full plan', async () => {
    mockApi({
      invitations: [invitation, expiredInvitation],
      resend: () => conflict('member_limit_reached'),
    });
    mount();

    await resend('sorina@example.test');

    expect((await screen.findByTestId('team-error')).textContent).toMatch(
      /sorina@example\.test a expirat și nu mai ține un loc/
    );
  });

  it('revokes, confirms with a toast, and refreshes the rows and the count', async () => {
    mockApi();
    mount();
    await waitFor(() => expect(requestsTo('/organization/seats')).toHaveLength(1));
    const user = await openInvitationMenu();

    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
      'Revocă invitația',
    ]);
    await user.click(screen.getByTestId('invitation-revoke'));

    expect(
      await screen.findByText('Invitația pentru maria@example.test a fost revocată.')
    ).toBeTruthy();
    expect(requestsTo(`/organization/invitations/${invitation.id}/revoke`, 'POST')).toHaveLength(1);
    await waitFor(() => expect(requestsTo('/organization/invitations')).toHaveLength(2));
    await waitFor(() => expect(requestsTo('/organization/seats')).toHaveLength(2));
    expect(requestsTo('/billing')).toHaveLength(0);
  });
});

describe('managing members', () => {
  async function openMenu() {
    const user = userEvent.setup();
    const row = (await screen.findAllByTestId('member-row')).find((each) =>
      each.textContent?.includes('ion@example.test')
    )!;
    await user.click(within(row).getByTestId('member-actions'));
    return user;
  }

  it('offers the menu to an owner for everyone but themselves', async () => {
    mockApi();
    mount();

    const rows = await screen.findAllByTestId('member-row');
    expect(within(rows[0]!).queryByTestId('member-actions')).toBeNull();
    expect(within(rows[1]!).getByTestId('member-actions')).toBeTruthy();
    expect(within(rows[2]!).getByTestId('member-actions')).toBeTruthy();
  });

  it('switches a specialist to admin and refreshes the list', async () => {
    mockApi();
    mount();
    const user = await openMenu();

    await user.click(await screen.findByTestId('member-switch-role'));

    expect(await screen.findByText(fullText('ion@example.test este acum admin.'))).toBeTruthy();
    const [, init] = requestsTo('/organization/members/user-two', 'PATCH')[0]!;
    expect(JSON.parse(init?.body as string)).toEqual({ role: 'owner' });
    await waitFor(() => expect(requestsTo('/organization/members')).toHaveLength(2));
  });

  it('removes a member only after confirmation', async () => {
    mockApi();
    mount();
    const user = await openMenu();

    await user.click(await screen.findByTestId('member-remove'));
    const dialog = await screen.findByTestId('member-remove-dialog');
    expect(dialog.textContent).toContain('ion@example.test');
    expect(requestsTo('/organization/members/user-two', 'DELETE')).toHaveLength(0);

    await user.click(within(dialog).getByTestId('member-remove-confirm'));

    expect(
      await screen.findByText(fullText('ion@example.test nu mai face parte din organizație.'))
    ).toBeTruthy();
    expect(requestsTo('/organization/members/user-two', 'DELETE')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('member-remove-dialog')).toBeNull());
  });

  it('leaves the member alone when the confirmation is declined', async () => {
    mockApi();
    mount();
    const user = await openMenu();

    await user.click(await screen.findByTestId('member-remove'));
    const dialog = await screen.findByTestId('member-remove-dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));

    await waitFor(() => expect(screen.queryByTestId('member-remove-dialog')).toBeNull());
    expect(requestsTo('/organization/members/user-two', 'DELETE')).toHaveLength(0);
  });

  it('reports a member who is already gone inline and refreshes the list', async () => {
    mockApi({
      changeRole: () => Response.json({ error: 'not_found', message: 'No' }, { status: 404 }),
    });
    mount();
    const user = await openMenu();

    await user.click(await screen.findByTestId('member-switch-role'));

    expect((await screen.findByTestId('team-error')).textContent).toBe(
      'ion@example.test nu mai face parte din organizație.'
    );
    await waitFor(() => expect(requestsTo('/organization/members')).toHaveLength(2));
  });
});

describe('organization sections', () => {
  it('lands on the team and asks for nothing of the other sections', async () => {
    mockApi();
    const runtime = mount();

    await screen.findAllByTestId('member-row');
    expect(runtime.router.state.location.pathname).toBe('/organizatie/echipa');
    expect(screen.getAllByTestId('organization-section').map((link) => link.textContent)).toEqual([
      'Echipă',
      'Date firmă',
      'Abilitări',
      'Abonament',
      'Raport ITM',
      'Export date',
    ]);
    expect(requestsTo('/organization/company-details')).toHaveLength(0);
    expect(requestsTo('/organization/authorizations')).toHaveLength(0);
    expect(requestsTo('/organization/itm-reports')).toHaveLength(0);
  });

  it('moves between sections', async () => {
    mockApi();
    const runtime = mount();
    const user = userEvent.setup();

    await screen.findAllByTestId('member-row');
    await user.click(screen.getByRole('link', { name: 'Abilitări' }));
    await screen.findByTestId('authorizations-form');
    expect(runtime.router.state.location.pathname).toBe('/organizatie/abilitari');
    expect(screen.queryByTestId('member-row')).toBeNull();
  });
});

describe('organization page', () => {
  it('names the organization and the caller’s role, with the help on the roles beside it', async () => {
    mockApi();
    mount();

    const page = await screen.findByTestId('organization-page');
    const title = within(page).getByRole('heading', { level: 1 });
    expect(title.textContent).toBe('Protect SSM');
    expect(title.className).toContain('text-3xl');
    const role = within(page).getByTestId('organization-role');
    expect(role.textContent).toBe('Rolul tău: Admin');
    expect(role.dataset.variant).toBe('secondary');
    const help = within(page).getByRole('link', { name: 'Ajutor: Rolurile' });
    expect(help.dataset.helpTopic).toBe('organizatie.roluri');
  });

  it('reads Specialist for a specialist', async () => {
    mockApi({ role: 'specialist' });
    mount();

    expect((await screen.findByTestId('organization-role')).textContent).toBe(
      'Rolul tău: Specialist'
    );
  });

  it('holds the team in one white block and sets each form section on the page', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await screen.findAllByTestId('member-row');
    const nav = screen.getByRole('navigation', { name: 'Secțiunile organizației' });
    const open = within(nav).getByRole('link', { name: 'Echipă' });
    expect(open.getAttribute('aria-current')).toBe('page');
    const block = () =>
      screen.getByTestId('organization-page').querySelector('[data-slot="tab-block"]');
    expect(block()?.contains(screen.getByTestId('team-card'))).toBe(true);
    expect(
      within(screen.getByTestId('team-card')).getByRole('heading', { level: 2 }).className
    ).toContain('sr-only');

    await user.click(within(nav).getByRole('link', { name: 'Date firmă' }));
    const company = await screen.findByTestId('company-details-form');
    expect(block()).toBeNull();
    expect(
      within(company)
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent)
    ).toEqual(['Identificare', 'Sediu și contact', 'Reprezentant legal', 'Cont bancar']);

    await user.click(within(nav).getByRole('link', { name: 'Abilitări' }));
    await screen.findByTestId('authorizations-form');
    expect(block()).toBeNull();

    await user.click(within(nav).getByRole('link', { name: 'Abonament' }));
    await waitFor(() =>
      expect(
        within(nav).getByRole('link', { name: 'Abonament' }).getAttribute('aria-current')
      ).toBe('page')
    );
    expect(block()).toBeNull();
  });
});

describe('company details', () => {
  const mountCompany = () => mount('/organizatie/date-firma');

  it('shows an owner the saved details and replaces them on save, clearing emptied fields', async () => {
    mockApi();
    mountCompany();
    const user = userEvent.setup();

    const name = await screen.findByTestId<HTMLInputElement>('company-legalName');
    expect(name.value).toBe('S.C. PROTECT SSM S.R.L.');
    expect(screen.getByTestId<HTMLInputElement>('company-iban').value).toBe(
      'RO49 AAAA 1B31 0075 9384 0000'
    );
    expect(screen.getByTestId<HTMLButtonElement>('company-details-save').disabled).toBe(true);

    await user.type(screen.getByTestId('company-legalRepresentativeRole'), 'Administrator');
    await user.clear(screen.getByTestId('company-addressLine'));
    await user.type(screen.getByTestId('company-bankName'), 'Banca Transilvania');
    await user.click(screen.getByTestId('company-details-save'));

    await waitFor(() => expect(requestsTo('/organization/company-details', 'PUT')).toHaveLength(1));
    const [, init] = requestsTo('/organization/company-details', 'PUT')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      ...companyDetails,
      addressLine: null,
      legalRepresentativeRole: 'Administrator',
      iban: 'RO49 AAAA 1B31 0075 9384 0000',
      bankName: 'Banca Transilvania',
    });
    expect(await screen.findByText('Datele firmei au fost salvate.')).toBeTruthy();
  });

  it('saves the postal code, the e-mail and the trade-register date', async () => {
    mockApi();
    mountCompany();
    const user = userEvent.setup();

    await user.type(await screen.findByTestId('company-postalCode'), '300011');
    await user.type(screen.getByTestId('company-email'), 'office@protect.ro');
    await user.type(screen.getByTestId('company-tradeRegisterDate'), '02.03.2015');
    await user.click(screen.getByTestId('company-details-save'));

    expect(await screen.findByText('Datele firmei au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/company-details', 'PUT')[0]![1]?.body))
    ).toEqual({
      ...companyDetails,
      iban: 'RO49 AAAA 1B31 0075 9384 0000',
      postalCode: '300011',
      email: 'office@protect.ro',
      tradeRegisterDate: '2015-03-02',
    });
  });

  it('refuses a postal code that is not six digits and an e-mail that is not an address', async () => {
    mockApi();
    mountCompany();
    const user = userEvent.setup();

    await user.type(await screen.findByTestId('company-postalCode'), '30001');
    await user.type(screen.getByTestId('company-email'), 'office');
    await user.click(screen.getByTestId('company-details-save'));

    expect((await screen.findByTestId('company-postalCode-error')).textContent).toBe(
      'Codul poștal are 6 cifre.'
    );
    expect(screen.getByTestId('company-email-error').textContent).toBe(
      'Introdu o adresă de email validă.'
    );
    expect(requestsTo('/organization/company-details', 'PUT')).toHaveLength(0);
  });

  it('forgets the billing overview on save, so Abonament reads the VAT status afresh, without asking for it now', async () => {
    mockApi();
    const runtime = mountCompany();
    const user = userEvent.setup();
    const vat = await screen.findByTestId('company-vatPayer');
    const billingKey = [...getGetBillingQueryKey(), 'user-one'];
    runtime.queryClient.setQueryData(billingKey, { owner: { vatPayer: false } });

    await user.click(vat);
    await user.click(screen.getByTestId('company-details-save'));

    expect(await screen.findByText('Datele firmei au fost salvate.')).toBeTruthy();
    expect(runtime.queryClient.getQueryData(billingKey)).toBeUndefined();
    expect(requestsTo('/billing')).toHaveLength(0);
  });

  it('takes the VAT status from ANAF with the rest, and leaves it editable', async () => {
    mockApi();
    mountCompany();
    const user = userEvent.setup();

    const vat = await screen.findByTestId('company-vatPayer');
    expect(vat.getAttribute('aria-checked')).toBe('false');

    await user.click(screen.getByTestId('company-lookup'));
    await screen.findByTestId('company-lookup-status');
    expect(vat.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId<HTMLInputElement>('company-legalName').value).toBe('PROTECT SSM SRL');

    await user.click(vat);
    expect(vat.getAttribute('aria-checked')).toBe('false');
    await user.click(vat);
    await user.click(screen.getByTestId('company-details-save'));

    await waitFor(() => expect(requestsTo('/organization/company-details', 'PUT')).toHaveLength(1));
    const [, init] = requestsTo('/organization/company-details', 'PUT')[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      vatPayer: true,
      legalName: 'PROTECT SSM SRL',
    });
  });

  it('fills the phone and the IBAN from ANAF', async () => {
    mockApi({
      savedCompanyDetails: { ...companyDetails, iban: null },
      lookup: () =>
        Response.json({
          company: { ...anafCompany, phone: '0256 000 111', iban: 'RO49AAAA1B31007593840000' },
        }),
    });
    mountCompany();
    const user = userEvent.setup();

    await screen.findByTestId('company-cui');
    await user.click(screen.getByTestId('company-lookup'));
    await screen.findByTestId('company-lookup-status');
    expect(screen.getByTestId<HTMLInputElement>('company-phone').value).toBe('0256 000 111');
    expect(screen.getByTestId<HTMLInputElement>('company-iban').value).toBe(
      'RO49 AAAA 1B31 0075 9384 0000'
    );

    await user.click(screen.getByTestId('company-details-save'));
    await waitFor(() => expect(requestsTo('/organization/company-details', 'PUT')).toHaveLength(1));
    const [, init] = requestsTo('/organization/company-details', 'PUT')[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      phone: '0256 000 111',
      iban: 'RO49 AAAA 1B31 0075 9384 0000',
    });
  });

  it('names the bank from the IBAN as it is typed, and follows a new IBAN', async () => {
    mockApi({ savedCompanyDetails: { ...companyDetails, iban: null, bankName: null } });
    mountCompany();
    const user = userEvent.setup();

    const iban = await screen.findByTestId<HTMLInputElement>('company-iban');
    const bank = screen.getByTestId<HTMLInputElement>('company-bankName');
    await user.type(iban, 'RO49 BTRL 0301 2050 9384 0001');
    expect(bank.value).toBe('Banca Transilvania');

    await user.clear(iban);
    await user.type(iban, 'RO49 AAAA 1B31 0075 9384 0000');
    expect(bank.value).toBe('');
  });

  it('keeps a bank the owner wrote when the IBAN changes', async () => {
    mockApi({ savedCompanyDetails: { ...companyDetails, iban: null, bankName: 'BT Timișoara' } });
    mountCompany();
    const user = userEvent.setup();

    await user.type(await screen.findByTestId('company-iban'), 'RO49RZBR0000000000000001');
    expect(screen.getByTestId<HTMLInputElement>('company-bankName').value).toBe('BT Timișoara');
  });

  it('names the bank of an IBAN taken from ANAF', async () => {
    mockApi({
      savedCompanyDetails: { ...companyDetails, iban: null, bankName: null },
      lookup: () =>
        Response.json({ company: { ...anafCompany, iban: 'RO49BTRL0301205093840001' } }),
    });
    mountCompany();
    const user = userEvent.setup();

    await screen.findByTestId('company-cui');
    await user.click(screen.getByTestId('company-lookup'));
    await screen.findByTestId('company-lookup-status');
    expect(screen.getByTestId<HTMLInputElement>('company-bankName').value).toBe(
      'Banca Transilvania'
    );
  });

  it('keeps the phone and the IBAN already written when ANAF has none', async () => {
    mockApi({
      savedCompanyDetails: { ...companyDetails, phone: '0256 999 888' },
      lookup: () => Response.json({ company: { ...anafCompany, phone: null, iban: null } }),
    });
    mountCompany();
    const user = userEvent.setup();

    await screen.findByTestId('company-cui');
    await user.click(screen.getByTestId('company-lookup'));
    await screen.findByTestId('company-lookup-status');
    expect(screen.getByTestId<HTMLInputElement>('company-phone').value).toBe('0256 999 888');
    expect(screen.getByTestId<HTMLInputElement>('company-iban').value).toBe(
      'RO49 AAAA 1B31 0075 9384 0000'
    );
  });

  it('warns when ANAF reports an inactive company', async () => {
    mockApi({ lookup: () => Response.json({ company: { ...anafCompany, inactive: true } }) });
    mountCompany();
    const user = userEvent.setup();

    await screen.findByTestId('company-cui');
    await user.click(screen.getByTestId('company-lookup'));
    const status = await screen.findByTestId('company-lookup-status');
    expect(status.textContent).toContain('compania figurează ca inactivă');
    // The help article is about a client found inactive, not the organization's own firm.
    expect(status.querySelector('[data-help-topic]')).toBeNull();
  });

  it.each([
    ['company-cui', '1590083', 'CUI invalid'],
    ['company-iban', 'RO48 AAAA 1B31 0075 9384 0000', 'IBAN invalid'],
  ])('refuses a wrong %s without calling the API', async (testId, value, message) => {
    mockApi();
    mountCompany();
    const user = userEvent.setup();

    const input = await screen.findByTestId(testId);
    await user.clear(input);
    await user.type(input, value);
    await user.click(screen.getByTestId('company-details-save'));

    expect((await screen.findByTestId(`${testId}-error`)).textContent).toContain(message);
    expect(requestsTo('/organization/company-details', 'PUT')).toHaveLength(0);
  });

  it('shows a specialist the details read-only, without save or lookup', async () => {
    mockApi({ role: 'specialist' });
    mountCompany();

    const name = await screen.findByTestId<HTMLInputElement>('company-legalName');
    expect(name.disabled).toBe(true);
    expect(screen.getByTestId<HTMLInputElement>('company-iban').disabled).toBe(true);
    expect(screen.queryByTestId('company-details-save')).toBeNull();
    expect(screen.queryByTestId('company-lookup')).toBeNull();
  });

  it('reports a failed save inline and keeps what was typed', async () => {
    mockApi({ saveCompanyDetails: () => new Response(null, { status: 500 }) });
    mountCompany();
    const user = userEvent.setup();

    const locality = await screen.findByTestId<HTMLInputElement>('company-locality');
    await user.clear(locality);
    await user.type(locality, 'Lugoj');
    await user.click(screen.getByTestId('company-details-save'));

    expect((await screen.findByTestId('company-details-error')).textContent).toContain(
      'Nu am putut salva'
    );
    expect(locality.value).toBe('Lugoj');
  });

  it.each([
    ['representative-role', 'company-legalRepresentativeRole'],
    ['bank-account', 'company-bankName'],
  ])('puts the cursor in the field a row asks for with %s', async (focus, field) => {
    mockApi();
    const runtime = mount(`/organizatie/date-firma?focus=${focus}`);
    const input = await screen.findByTestId(field);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });
});

describe('authorizations', () => {
  const mountAuthorizations = () => mount('/organizatie/abilitari');

  it('explains the fire-safety technician beside the section title', async () => {
    mockApi();
    mountAuthorizations();

    const form = await screen.findByTestId('authorizations-form');
    const help = within(form).getByRole('link', { name: 'Ajutor: Cadru tehnic PSI' });
    expect(help.dataset.helpTopic).toBe('organizatie.cadru-tehnic-psi');
  });

  it('saves the certificate and the technician for an owner', async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    expect(within(form).getByTestId('authorizations-save')).toHaveProperty('disabled', true);

    await user.type(
      within(form).getByTestId('authorizations-authorizationCertificateNumber'),
      '17664'
    );
    await user.type(
      within(form).getByTestId('authorizations-authorizationCertificateDate'),
      '30.09.2022'
    );
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toEqual({
      ...authorizations,
      authorizationCertificateNumber: '17664',
      authorizationCertificateDate: '2022-09-30',
    });
  });

  it('flags an unfinished certificate date instead of saving it as no date, and clears an emptied one', async () => {
    mockApi({
      savedAuthorizations: {
        ...authorizations,
        authorizationCertificateNumber: '17664',
        authorizationCertificateDate: '2022-09-30',
      },
    });
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    const date = within(form).getByTestId('authorizations-authorizationCertificateDate');
    await user.clear(date);
    await user.type(date, '30.09.20');
    await user.click(within(form).getByTestId('authorizations-save'));

    const error = await within(form).findByText('Alege o dată validă.');
    expect(error.id).toBe('authorizations-authorizationCertificateDate-error');
    expect(date.getAttribute('aria-invalid')).toBe('true');
    expect(requestsTo('/organization/authorizations', 'PUT')).toHaveLength(0);

    await user.clear(date);
    await user.click(within(form).getByTestId('authorizations-save'));
    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toMatchObject({
      authorizationCertificateNumber: '17664',
      authorizationCertificateDate: null,
    });
  });

  it('saves the fire-safety technician with the authorization beside them, trimmed', async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    await user.type(
      within(form).getByTestId('authorizations-fireSafetyTechnicianName'),
      'Radu Stan'
    );
    await user.type(
      within(form).getByTestId('authorizations-fireSafetyAuthorization'),
      ' nr. 12 din 15.09.2026, ISU Cluj '
    );
    expect(within(form).getByText(/Legea 307\/2006 art\. 12²/)).toBeTruthy();
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toEqual({
      ...authorizations,
      fireSafetyTechnicianName: 'Radu Stan',
      fireSafetyAuthorization: 'nr. 12 din 15.09.2026, ISU Cluj',
    });
  });

  it('saves the risk evaluator with its title and certificate', async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    expect(within(form).getByTestId('authorizations-risk-evaluator-hint').textContent).toContain(
      'îl numesc coordonator pe cel care le generează'
    );
    await user.type(
      within(form).getByTestId('authorizations-riskEvaluatorName'),
      ' Ing. Maria IONESCU '
    );
    await user.type(
      within(form).getByTestId('authorizations-riskEvaluatorTitle'),
      'evaluator de riscuri atestat'
    );
    await user.type(
      within(form).getByTestId('authorizations-riskEvaluatorCertificate'),
      'seria A nr. 1842/2024'
    );
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toEqual({
      ...authorizations,
      riskEvaluatorName: 'Ing. Maria IONESCU',
      riskEvaluatorTitle: 'evaluator de riscuri atestat',
      riskEvaluatorCertificate: 'seria A nr. 1842/2024',
    });
  });

  it('stops hinting at the fallback once an evaluator is named', async () => {
    mockApi({
      savedAuthorizations: {
        ...authorizations,
        riskEvaluatorName: 'Ing. Maria IONESCU',
        riskEvaluatorTitle: 'evaluator de riscuri atestat',
      },
    });
    mountAuthorizations();

    const form = await screen.findByTestId('authorizations-form');
    expect(within(form).getByTestId('authorizations-riskEvaluatorName')).toHaveProperty(
      'value',
      'Ing. Maria IONESCU'
    );
    expect(within(form).queryByTestId('authorizations-risk-evaluator-hint')).toBeNull();
  });

  it('marks a started evaluator pair and a linked service head only while active', async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();
    const form = within(await screen.findByTestId('authorizations-form'));
    const name = form.getByTestId('authorizations-riskEvaluatorName');
    const title = form.getByTestId('authorizations-riskEvaluatorTitle');
    const head = form.getByTestId('authorizations-headOfServiceName');
    const member = form.getByTestId('authorizations-headOfServiceUserId');
    expect(form.getByText(/toate cele trei câmpuri.*contractul de prestări servicii/)).toBeTruthy();
    expect(form.getByLabelText(/Calitate.*opțional/)).toBe(title);
    await user.type(title, '  ');
    expect(name).toHaveProperty('required', false);
    await user.type(title, 'Evaluator');
    expect(name).toHaveProperty('required', true);
    expect(form.getByLabelText(/Calitate.*obligatoriu/)).toBe(title);
    await user.type(name, 'Ana');
    await user.clear(title);
    expect(title).toHaveProperty('required', true);
    await user.clear(name);
    expect(title).toHaveProperty('required', false);
    expect(head).toHaveProperty('required', false);
    await user.selectOptions(member, 'user-three');
    expect(head).toHaveProperty('required', true);
    await user.selectOptions(member, '');
    expect(head).toHaveProperty('required', false);
  });

  it("asks for the evaluator's title beside the name", async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    await user.type(within(form).getByTestId('authorizations-riskEvaluatorName'), 'Maria IONESCU');
    await user.click(within(form).getByTestId('authorizations-save'));

    expect((await screen.findByTestId('authorizations-riskEvaluatorTitle-error')).textContent).toBe(
      'Completează și calitatea evaluatorului.'
    );
    expect(requestsTo('/organization/authorizations', 'PUT')).toHaveLength(0);
  });

  it('refuses an authorization of one character', async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    await user.type(within(form).getByTestId('authorizations-fireSafetyAuthorization'), 'x');
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(
      (await screen.findByTestId('authorizations-fireSafetyAuthorization-error')).textContent
    ).toBe('Autorizația are cel puțin 2 caractere.');
    expect(requestsTo('/organization/authorizations', 'PUT')).toHaveLength(0);
  });

  it('saves the head of the service linked to a member, taking the name from the team', async () => {
    mockApi();
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    const picker = within(form).getByTestId('authorizations-headOfServiceUserId');
    expect(
      within(picker)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['Nu folosește aplicația', 'Ana Popescu', 'Bogdan Ionescu', 'ion@example.test']);
    await user.selectOptions(picker, 'user-three');
    expect(within(form).getByTestId('authorizations-headOfServiceName')).toHaveProperty(
      'value',
      'Bogdan Ionescu'
    );
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toEqual({
      ...authorizations,
      headOfServiceName: 'Bogdan Ionescu',
      headOfServiceUserId: 'user-three',
    });
  });

  it("replaces the previous member's name when another member is picked", async () => {
    mockApi({
      savedAuthorizations: {
        ...authorizations,
        headOfServiceName: 'Bogdan Ionescu',
        headOfServiceUserId: 'user-three',
      },
    });
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    await user.selectOptions(
      within(form).getByTestId('authorizations-headOfServiceUserId'),
      'user-one'
    );
    expect(within(form).getByTestId('authorizations-headOfServiceName')).toHaveProperty(
      'value',
      'Ana Popescu'
    );
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toMatchObject({ headOfServiceName: 'Ana Popescu', headOfServiceUserId: 'user-one' });
  });

  it('keeps a name typed over the member when another member is picked', async () => {
    mockApi({
      savedAuthorizations: {
        ...authorizations,
        headOfServiceName: 'Ing. Bogdan IONESCU',
        headOfServiceUserId: 'user-three',
      },
    });
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    await user.selectOptions(
      within(form).getByTestId('authorizations-headOfServiceUserId'),
      'user-one'
    );
    expect(within(form).getByTestId('authorizations-headOfServiceName')).toHaveProperty(
      'value',
      'Ing. Bogdan IONESCU'
    );
  });

  it('keeps a typed name for a head of the service who does not use the app', async () => {
    mockApi({
      savedAuthorizations: {
        ...authorizations,
        headOfServiceName: 'Ing. Mihai POPA',
        headOfServiceUserId: 'user-three',
      },
    });
    mountAuthorizations();
    const user = userEvent.setup();

    const form = await screen.findByTestId('authorizations-form');
    const picker = within(form).getByTestId('authorizations-headOfServiceUserId');
    expect(picker).toHaveProperty('value', 'user-three');
    await user.selectOptions(picker, '');
    await user.click(within(form).getByTestId('authorizations-save'));

    expect(await screen.findByText('Abilitările au fost salvate.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo('/organization/authorizations', 'PUT')[0]![1]?.body))
    ).toMatchObject({ headOfServiceName: 'Ing. Mihai POPA', headOfServiceUserId: null });
  });

  it('shows a specialist the authorizations read-only', async () => {
    mockApi({ role: 'specialist' });
    mountAuthorizations();

    const number = await screen.findByTestId<HTMLInputElement>(
      'authorizations-authorizationCertificateNumber'
    );
    expect(number.disabled).toBe(true);
    expect(screen.queryByTestId('authorizations-save')).toBeNull();
  });

  it('puts the cursor in the certificate number when a row asks for the certificate', async () => {
    mockApi();
    const runtime = mount('/organizatie/abilitari?focus=certificate');
    const input = await screen.findByTestId('authorizations-authorizationCertificateNumber');
    await waitFor(() => expect(document.activeElement).toBe(input));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it("puts the cursor in the technician's certificate once the technician is named", async () => {
    mockApi({ savedAuthorizations: { ...authorizations, fireSafetyTechnicianName: 'Radu Stan' } });
    mount('/organizatie/abilitari?focus=fire-safety-technician');
    const input = await screen.findByTestId('authorizations-fireSafetyTechnicianCertificate');
    await waitFor(() => expect(document.activeElement).toBe(input));
  });
});

describe('what a session replay of the organization shows', () => {
  it('masks the team’s names, emails and the signed-in account, and shows the roles', async () => {
    mockApi();
    mount();
    const rows = await screen.findAllByTestId('member-row');

    expect(replayedText(within(rows[0]!).getByText('Ana Popescu'))).toBe('*** *******');
    expect(replayedText(within(rows[0]!).getByText('Admin'))).toBe('Admin');
    expect(replayedText(within(rows[2]!).getByText('ion@example.test'))).toBe('****************');
    const pending = await screen.findByTestId('invitation-row');
    expect(replayedText(within(pending).getByText('maria@example.test'))).not.toContain('maria');
    expect(replayedText(screen.getByTestId('account-name'))).toBe('*** *******');
    expect(replayedText(screen.getByTestId('account-organization'))).toBe('Protect SSM');
  });

  it('shows what is typed in the company’s own fields, and masks the people in them', async () => {
    mockApi();
    mount('/organizatie/date-firma');
    const name = await screen.findByTestId<HTMLInputElement>('company-legalName');

    expect(replayedInput(name)).toBe('S.C. PROTECT SSM S.R.L.');
    expect(replayedInput(screen.getByTestId<HTMLInputElement>('company-iban'))).toBe(
      'RO49 AAAA 1B31 0075 9384 0000'
    );
    const representative = screen.getByTestId<HTMLInputElement>('company-legalRepresentativeName');
    expect(replayedInput(representative)).toBe('*'.repeat(representative.value.length));
  });
});
