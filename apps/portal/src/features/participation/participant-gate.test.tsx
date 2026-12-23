import '@/test/api-mock';

import { currentPrivacyNoticeVersion } from '@ssm-usor/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getGetPortalMeQueryKey,
  type PortalMeResponse,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTests,
  useListPortalClientSignatureRequests,
  useListPortalSignatureRequests,
  useListPortalSigningAgreements,
  useListPortalStatements,
  useRecordPortalNotice,
} from '@/api/generated/api';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockFailure,
  mockQuery,
  mountPortal,
  participation,
  portalMe,
  portalTests,
  testStatus,
} from '@/test/portal';

const recordNotice = vi.fn();

beforeEach(() => {
  mockQuery(useListPortalSignatureRequests, { items: [] });
  mockQuery(useListPortalClientSignatureRequests, { items: [] });
  mockQuery(useListPortalSigningAgreements, { items: [] });
  mockQuery(useGetPortalSigningAgreementState, { agreement: null, unavailable: null });
  mockQuery(useGetPortalMe, portalMe(participation()));
  vi.mocked(useRecordPortalNotice).mockReturnValue({
    mutate: recordNotice,
    isPending: false,
    isError: false,
  } as never);
});

afterEach(() => {
  disposeRuntimes();
  recordNotice.mockReset();
});

const signedIn = () => fakeAuthClient(fakeSession());

const placeNames = async () =>
  within(await screen.findByTestId('places'))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('the participant shell', () => {
  it('sends a signed-out visitor from the home page to the sign-in page', async () => {
    mountPortal(fakeAuthClient(), '/');
    expect(await screen.findByTestId('sign-in-page')).toBeTruthy();
  });

  it('sends a signed-out deep link to the sign-in page', async () => {
    const runtime = mountPortal(fakeAuthClient(), '/instruiri');
    expect(await screen.findByTestId('sign-in-page')).toBeTruthy();
    expect(runtime.router.state.location.pathname).toBe('/sign-in');
  });

  it('sends a signed-in participant away from the sign-in page', async () => {
    mountPortal(signedIn(), '/sign-in');
    expect(await screen.findByTestId('portal-home')).toBeTruthy();
  });

  it('tells an account that is a participant nowhere that it has no access, and signs it out', async () => {
    mockFailure(useGetPortalMe, 403);
    const client = signedIn();
    mountPortal(client, '/');

    expect(await screen.findByTestId('portal-no-access')).toBeTruthy();
    expect(screen.queryByTestId('places')).toBeNull();
    await userEvent.click(screen.getByTestId('sign-out'));
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await screen.findByTestId('sign-in-page')).toBeTruthy();
  });

  it('offers a retry when the participations could not be loaded', async () => {
    mockFailure(useGetPortalMe, 500);
    mountPortal(signedIn(), '/');
    expect(await screen.findByTestId('portal-load-error')).toBeTruthy();
  });

  it('shows the privacy notice first, naming the employer and the provider', async () => {
    mockQuery(useGetPortalMe, portalMe(participation({ noticeVersion: null })));
    mountPortal(signedIn(), '/instruiri');

    const notice = await screen.findByTestId('privacy-notice');
    expect(notice.textContent).toContain('Mobilă Bună S.A. este angajatorul tău');
    expect(notice.textContent).toContain('Prevenție Vest S.R.L.');
    expect(notice.textContent).toContain('Legea nr. 319/2006');
    expect(
      within(notice).getByRole('link', { name: 'politica de confidențialitate' })
    ).toHaveProperty('href', 'https://ssmusor.ro/confidentialitate');
    expect(within(notice).queryByRole('checkbox')).toBeNull();
    expect(screen.queryByTestId('places')).toBeNull();

    await userEvent.click(screen.getByTestId('privacy-notice-accept'));
    expect(recordNotice).toHaveBeenCalledWith(
      {
        participantId: participation().participantId,
        data: { version: currentPrivacyNoticeVersion },
      },
      expect.anything()
    );
  });

  it("tells a client administrator they see the employees on the employer's behalf", async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(
        participation({ kind: 'client_administrator', employeeId: null, noticeVersion: null })
      )
    );
    mountPortal(signedIn(), '/');

    const notice = await screen.findByTestId('privacy-notice');
    expect(notice.textContent).toContain('Ai acces la portal pentru Mobilă Bună S.A.');
    expect(notice.textContent).not.toContain('angajatorul tău');
    expect(screen.getByTestId('privacy-notice-administrator').textContent).toContain(
      'în numele angajatorului'
    );
    expect(notice.textContent).toContain('Legea nr. 319/2006');
    expect(within(notice).queryByRole('checkbox')).toBeNull();
    expect(screen.getByTestId('privacy-notice-accept').textContent).toBe('Am înțeles');
  });

  it('keeps the analytics choices when the notice is recorded', async () => {
    const me = portalMe(participation({ noticeVersion: null }));
    mockQuery(useGetPortalMe, me);
    const { queryClient } = mountPortal(signedIn(), '/');
    const accept = await screen.findByTestId('privacy-notice-accept');
    queryClient.setQueryData<PortalMeResponse>(getGetPortalMeQueryKey(), me);

    await userEvent.click(accept);
    recordNotice.mock.calls.at(-1)![1].onSuccess();

    expect(queryClient.getQueryData(getGetPortalMeQueryKey())).toEqual(portalMe(participation()));
  });

  it('shows the notice again when it was accepted in an older version', async () => {
    mockQuery(useGetPortalMe, portalMe(participation({ noticeVersion: '2020-01-01' })));
    mountPortal(signedIn(), '/');
    expect(await screen.findByTestId('privacy-notice')).toBeTruthy();
  });

  it('gives an employee their places and marks the current one', async () => {
    mountPortal(signedIn(), '/instruiri');
    expect(await placeNames()).toEqual(['Acasă', 'Instruiri', 'Datele mele']);
    expect(screen.getByTestId('place-instruiri').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('place-home').getAttribute('aria-current')).toBeNull();
  });

  it('opens the places and the account from the menu, and closes it on the way', async () => {
    const other = participation({ participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002' });
    localStorage.setItem('ssm-usor.portal.participant.user-1', participation().participantId);
    mockQuery(useGetPortalMe, portalMe(participation(), other));
    mountPortal(signedIn(), '/');

    await userEvent.click(await screen.findByRole('button', { name: 'Meniu' }));
    const panel = await screen.findByRole('dialog', { name: 'Meniu' });
    expect(
      within(panel)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Acasă', 'Instruiri', 'Datele mele', 'Contul meu', 'Schimbă firma']);
    expect(panel.textContent).toContain('Pop Ana');
    expect(panel.textContent).toContain('Mobilă Bună S.A.');

    await userEvent.click(within(panel).getByTestId('menu-instruiri'));
    expect(await screen.findByTestId('training-page')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves the menu closed when Back and Forward return to the page it was open on', async () => {
    const runtime = mountPortal(signedIn(), '/');
    await screen.findByTestId('portal-home');
    await act(() => runtime.router.navigate({ to: '/instruiri' }));
    await userEvent.click(await screen.findByTestId('menu'));
    expect(await screen.findByRole('dialog')).toBeTruthy();

    act(() => runtime.router.history.back());
    await screen.findByTestId('portal-home');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    act(() => runtime.router.history.forward());
    await screen.findByTestId('training-page');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows no number when one of the lists cannot be read', async () => {
    mockFailure(useGetPortalTests, 500);
    mockQuery(useListPortalStatements, { items: [] });
    mountPortal(signedIn(), '/instruiri');

    expect(await screen.findByRole('button', { name: 'Meniu' })).toBeTruthy();
    expect(screen.queryByTestId('todo-count')).toBeNull();
  });

  it('counts what waits beside the menu, and on Acasă leaves the count to the list', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({ ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) } })
    );
    mockQuery(useListPortalStatements, { items: [] });
    const runtime = mountPortal(signedIn(), '/instruiri');

    expect(
      await screen.findByRole('button', { name: 'Meniu, ai 2 lucruri de făcut' })
    ).toBeTruthy();
    expect(within(screen.getByTestId('places')).getByTestId('todo-count').textContent).toContain(
      '2'
    );

    await act(() => runtime.router.navigate({ to: '/' }));
    expect(await screen.findByRole('button', { name: 'Meniu' })).toBeTruthy();
    expect(within(screen.getByTestId('places')).getByTestId('todo-count').textContent).toContain(
      '2'
    );
  });

  it('opens the account menu with the name, Contul meu and signing out', async () => {
    const client = signedIn();
    mountPortal(client, '/');

    const trigger = await screen.findByTestId('account-menu');
    expect(trigger.textContent).toContain('PA');
    expect(trigger.textContent).toContain('Pop Ana');
    expect(trigger.getAttribute('aria-label')).toContain('Mobilă Bună S.A.');
    await userEvent.click(trigger);
    expect((await screen.findByTestId('account-menu-account')).getAttribute('href')).toBe(
      '/contul-meu'
    );
    expect(screen.queryByTestId('account-menu-switch')).toBeNull();

    await userEvent.click(screen.getByTestId('account-menu-sign-out'));
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await screen.findByTestId('sign-in-page')).toBeTruthy();
  });

  it('offers to switch the firm from the account menu when there are several', async () => {
    const other = participation({ participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002' });
    localStorage.setItem('ssm-usor.portal.participant.user-1', participation().participantId);
    mockQuery(useGetPortalMe, portalMe(participation(), other));
    mountPortal(signedIn(), '/');

    await userEvent.click(await screen.findByTestId('account-menu'));
    expect((await screen.findByTestId('account-menu-switch')).getAttribute('href')).toBe('/alege');
  });

  it('names the provider in the footer and links the notice and the privacy policy', async () => {
    mountPortal(signedIn(), '/');
    const footer = await screen.findByTestId('portal-footer');
    expect(footer.textContent).toContain('Prestator SSM: Prevenție Vest S.R.L.');
    expect(within(footer).getByTestId('footer-privacy-notice').getAttribute('href')).toBe(
      '/informare'
    );
    expect(
      within(footer).getByRole('link', { name: 'Politica de confidențialitate' })
    ).toHaveProperty('href', 'https://ssmusor.ro/confidentialitate');
    expect(within(footer).getByTestId('commit-version').textContent).toMatch(/^Versiune \S+$/);
  });

  it('gives a client administrator without an employee row two places', async () => {
    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    mountPortal(signedIn(), '/');
    expect(await placeNames()).toEqual(['Acasă', 'Lucrători']);
  });

  it('gives a client administrator who is an employee their own places too', async () => {
    mockQuery(useGetPortalMe, portalMe(participation({ kind: 'client_administrator' })));
    mountPortal(signedIn(), '/');
    expect(await placeNames()).toEqual(['Acasă', 'Lucrători', 'Instruiri', 'Datele mele']);
  });

  it('asks an account with several participations which client to open and remembers it', async () => {
    const other = participation({
      participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002',
      clientName: 'Brutăria Veche S.R.L.',
      kind: 'client_administrator',
      employeeId: null,
    });
    mockQuery(useGetPortalMe, portalMe(participation(), other));
    const runtime = mountPortal(signedIn(), '/instruiri');

    const options = await screen.findAllByTestId('participation-option');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Mobilă Bună S.A.'),
      expect.stringContaining('Brutăria Veche S.R.L.'),
    ]);
    await userEvent.click(options[1]!);

    expect(await screen.findByTestId('portal-home')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Brutăria Veche S.R.L.');
    expect(localStorage.getItem('ssm-usor.portal.participant.user-1')).toBe(other.participantId);
    await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/'));
  });

  it('tells two firms of the same name apart by their provider', async () => {
    const other = participation({
      participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002',
      organizationName: 'Siguranță Est S.R.L.',
    });
    mockQuery(useGetPortalMe, portalMe(participation(), other));
    mountPortal(signedIn(), '/');

    const options = await screen.findAllByTestId('participation-option');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Prevenție Vest S.R.L.'),
      expect.stringContaining('Siguranță Est S.R.L.'),
    ]);
  });

  it('opens the remembered client straight away', async () => {
    const other = participation({
      participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002',
      clientName: 'Brutăria Veche S.R.L.',
    });
    localStorage.setItem('ssm-usor.portal.participant.user-1', other.participantId);
    mockQuery(useGetPortalMe, portalMe(participation(), other));
    mountPortal(signedIn(), '/');

    const home = await screen.findByTestId('portal-home');
    expect(within(home).getByText('Brutăria Veche S.R.L.')).toBeTruthy();
  });
});
