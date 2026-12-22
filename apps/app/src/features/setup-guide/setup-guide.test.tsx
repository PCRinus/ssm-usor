import {
  type SetupLock,
  type SetupStepId,
  setupStepIds,
  type SubscriptionSummary,
} from '@ssm-usor/contracts';
import { toast } from '@ssm-usor/ui/lib/toast';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Release, SetupGuide, SetupStep } from '@/api/generated/api';
import type { AppRuntime } from '@/app/app-runtime';
import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { quietSummary } from '@/test/dashboard-fixture';
import { disposeRuntimes, mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

import { lockReason } from './steps';

const { captureEvent } = vi.hoisted(() => ({ captureEvent: vi.fn() }));
vi.mock('@/app/observability/posthog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/observability/posthog')>()),
  captureEvent,
}));

const clientId = '6f0b7e52-3c1d-4a8e-9b2f-1d4c5e6a7b80';
const documentId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const organization = { id: '3b1d6d2a-1d4e-4d7b-9a40-8e3a7c1b2f10', name: 'Expert SSM Banat SRL' };

const locks: Partial<Record<SetupStepId, SetupLock>> = {
  'workplaces-positions': 'needs-client',
  employees: 'needs-workplace-and-position',
  'responsible-persons': 'needs-client',
  'risk-evaluation': 'needs-position',
  'fire-safety-data': 'needs-client',
  'generate-sets': 'needs-basic-data',
  'issue-document': 'needs-draft',
  'portal-invitation': 'needs-employee',
  training: 'needs-employee',
  signature: 'needs-training-record',
};

function guideWith(
  changes: Partial<Record<SetupStepId, Partial<SetupStep>>> = {},
  rest: Partial<SetupGuide> = {}
): SetupGuide {
  const steps = setupStepIds.map((id): SetupStep => {
    const base: SetupStep =
      id === 'account' || id === 'company' || id === 'authorizations' || id === 'professional-title'
        ? { id, state: 'done', canDo: true }
        : locks[id]
          ? { id, state: 'locked', canDo: true, lock: locks[id] }
          : { id, state: 'open', canDo: true };
    return { ...base, ...changes[id] };
  });
  const next = steps.find((step) => step.state === 'open' && step.canDo)?.id ?? null;
  return {
    steps,
    next,
    clientId: null,
    ownerName: 'Ioana Popescu',
    organizationHasClients: false,
    closed: false,
    finished: false,
    ...rest,
  };
}

const founder = guideWith();

const doneUpTo = (last: SetupStepId) =>
  Object.fromEntries(
    setupStepIds
      .slice(0, setupStepIds.indexOf(last) + 1)
      .map((id) => [id, { state: 'done' as const, lock: undefined }])
  ) as Partial<Record<SetupStepId, Partial<SetupStep>>>;

const everythingDone = guideWith(
  Object.fromEntries(
    setupStepIds.map((id) => [id, { state: 'done' as const, lock: undefined }])
  ) as Partial<Record<SetupStepId, Partial<SetupStep>>>,
  { clientId }
);

const unreadRelease: Release = {
  tag: '2026.10.28',
  publishedAt: '2026-10-28T08:00:00.000Z',
  headline: 'Ghidul de configurare',
  lead: null,
  features: [],
  improvements: ['Lista de clienți se încarcă mai repede.'],
  fixes: [],
  unread: true,
};

interface ApiState {
  guide: SetupGuide;
  role?: 'owner' | 'specialist';
  membership?: boolean;
  impersonating?: boolean;
  subscription?: SubscriptionSummary | null;
  releases?: Release[];
}

function mockGuideApi(state: ApiState) {
  let guide = state.guide;
  let releases = state.releases ?? [];
  let held: ((answer: SetupGuide) => void) | null = null;
  let holding = false;
  const api = {
    get guide() {
      return guide;
    },
    set guide(next: SetupGuide) {
      guide = next;
    },
    holdNextGet() {
      holding = true;
    },
    release(answer: SetupGuide) {
      held?.(answer);
    },
  };
  const withStep = (id: string, change: Partial<SetupStep>) => {
    const steps = guide.steps.map((step) => (step.id === id ? { ...step, ...change } : step));
    guide = {
      ...guide,
      steps,
      next: steps.find((step) => step.state === 'open' && step.canDo)?.id ?? null,
    };
  };
  const me = meRecord({
    user: { id: 'user-one', email: 'ioana@expertssm.test' },
    profile: {
      ...meResponse.profile,
      fullName: 'Ioana Popescu',
      professionalTitle: 'Inspector SSM',
    },
    membership: state.membership === false ? null : { organization, role: state.role ?? 'owner' },
    impersonation: state.impersonating
      ? {
          targetMemberId: '0e0c1d36-5a4e-4b19-9d4b-8a1f1b6f9f10',
          targetOrganizationId: organization.id,
          expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
          targetName: 'Ana Popescu',
        }
      : null,
    subscription: state.subscription ?? null,
  });
  mockApi((init, { pathname }) => {
    const method = init?.method ?? 'GET';
    if (pathname === '/me') return Response.json(me);
    if (pathname === '/dashboard/summary') return Response.json(quietSummary);
    if (pathname === '/releases') return Response.json({ items: releases });
    if (pathname === '/releases/acknowledge' && method === 'POST') {
      releases = releases.map((release) => ({ ...release, unread: false }));
      return Response.json({ acknowledgedThrough: unreadRelease.tag });
    }
    if (pathname === '/me/setup' && method === 'GET') {
      if (!holding) return Response.json(guide);
      holding = false;
      return new Promise<Response>((resolve) => {
        held = (answer) => resolve(Response.json(answer));
        init?.signal?.addEventListener('abort', () => resolve(Response.error()));
      });
    }
    if (pathname === '/me/setup' && method === 'PUT') {
      guide = { ...guide, ...(JSON.parse(String(init?.body)) as Partial<SetupGuide>) };
      return Response.json(guide);
    }
    const skip = /^\/me\/setup\/skips\/(.+)$/.exec(pathname);
    if (skip) {
      withStep(skip[1]!, { state: method === 'PUT' ? 'skipped' : 'open' });
      return Response.json(guide);
    }
    return Response.json({ error: 'not_found', message: 'Not here.' }, { status: 404 });
  });
  return api;
}

const mount = (path = '/dashboard') => mountApp(authFixture(makeSession()).client, path);

const anotherChange = (runtime: AppRuntime) =>
  runtime.queryClient
    .getMutationCache()
    .build(runtime.queryClient, { mutationFn: () => Promise.resolve('client') })
    .execute(undefined);

const readOnly: SubscriptionSummary = {
  plan: 'profesional',
  planChosen: false,
  step: null,
  status: 'canceled',
  trialEndsAt: null,
  accessUntil: null,
  access: 'read_only',
  deletesAt: '2026-11-28T12:00:00.000Z',
};

const openedKey = 'ssm-usor:setup-guide-opened:user-one';

function onPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
}

const panel = () => screen.findByTestId('setup-guide');

const step = (id: SetupStepId) => screen.getByTestId(`setup-step-${id}`);

async function expectNoGuide() {
  await waitFor(() => expect(requestsTo('/me').length).toBeGreaterThan(0));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.queryByTestId('setup-guide')).toBeNull();
  expect(screen.queryByTestId('setup-guide-pill')).toBeNull();
}

beforeEach(() => {
  captureEvent.mockReset();
});

installFetchMock();

describe('the setup guide on a first load', () => {
  it('opens expanded, with the group of the next step open and the step as a card', async () => {
    mockGuideApi({ guide: founder });
    mount();

    const guide = await panel();
    expect(guide.dataset.view).toBe('expanded');
    expect(within(guide).getByRole('heading', { name: 'Ghid de configurare' })).toBeTruthy();
    expect(screen.getByLabelText('Ghid de configurare').tagName).toBe('SECTION');
    expect(screen.getByTestId('setup-guide-count').textContent).toBe('4 din 15');
    expect(screen.getByTestId('setup-guide-group-client').dataset.open).toBe('true');
    expect(screen.getByTestId('setup-guide-group-firma').dataset.open).toBe('false');

    const card = step('client');
    expect(card.dataset.state).toBe('next');
    expect(card.textContent).toContain('Adaugă primul client');
    const withAi = within(card).getByTestId('setup-step-action-0');
    expect(withAi.textContent).toBe('Adaugă cu AI');
    expect(withAi.getAttribute('href')).toBe('/clienti/import/nou');
    const manual = within(card).getByTestId('setup-step-action-1');
    expect(manual.textContent).toBe('Adaugă manual');
    expect(manual.getAttribute('href')).toBe('/clienti/nou');
    expect(within(card).getByTestId('setup-step-skip').textContent).toBe('Știu deja');
    expect(step('workplaces-positions').dataset.state).toBe('locked');
  });

  it('opens collapsed on a later load, with the next step as a link', async () => {
    localStorage.setItem(openedKey, '2026-10-27T10:00:00.000Z');
    mockGuideApi({ guide: founder });
    mount();

    const guide = await panel();
    expect(guide.dataset.view).toBe('collapsed');
    const next = screen.getByTestId('setup-guide-next');
    expect(next.textContent).toBe('Adaugă primul client');
    expect(next.getAttribute('href')).toBe('/clienti/import/nou');
  });

  it('remembers that it opened, so the next load is collapsed', async () => {
    mockGuideApi({ guide: founder });
    mount();

    expect((await panel()).dataset.view).toBe('expanded');
    await waitFor(() => expect(localStorage.getItem(openedKey)).not.toBeNull());
  });

  it('keeps the size chosen in this session', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await userEvent.setup().click(await screen.findByTestId('setup-guide-collapse'));
    await waitFor(() => expect(screen.getByTestId('setup-guide').dataset.view).toBe('collapsed'));
    cleanup();
    disposeRuntimes();

    mount();
    expect((await panel()).dataset.view).toBe('collapsed');
    await userEvent.setup().click(screen.getByTestId('setup-guide-expand'));
    await waitFor(() => expect(screen.getByTestId('setup-guide').dataset.view).toBe('expanded'));
    expect(captureEvent).toHaveBeenCalledWith('setup_guide_collapsed', {});
    expect(captureEvent).toHaveBeenCalledWith('setup_guide_expanded', {});
  });

  it('opens collapsed on a phone, as a docked bar', async () => {
    onPhone();
    mockGuideApi({ guide: founder });
    mount();

    const guide = await panel();
    expect(guide.dataset.view).toBe('collapsed');
    expect(screen.getByTestId('setup-guide-close').className).toContain('size-11');
  });

  it('collapses on Escape', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    fireEvent.keyDown(screen.getByTestId('setup-guide-collapse'), { key: 'Escape' });
    await waitFor(() => expect(screen.getByTestId('setup-guide').dataset.view).toBe('collapsed'));
  });
});

describe('the steps', () => {
  it('words the member steps without «primul» once the organization has a client', async () => {
    mockGuideApi({
      guide: guideWith(
        Object.fromEntries(
          Object.keys(locks).map((id) => [id, { state: 'open' as const, lock: undefined }])
        ),
        { organizationHasClients: true, clientId }
      ),
    });
    mount();

    await panel();
    expect(screen.getByTestId('setup-guide-group-client').textContent).toContain(
      'Primul tău client'
    );
    expect(screen.getByTestId('setup-guide-group-documentatie').textContent).toContain(
      'Prima ta documentație'
    );
    expect(step('client').textContent).toContain('Adaugă un client');
    expect(step('workplaces-positions').textContent).toBe('Adaugă puncte de lucru și posturi');
  });

  it('uses «primul» while the organization has no client', async () => {
    mockGuideApi({ guide: founder });
    mount();

    await panel();
    expect(screen.getByTestId('setup-guide-group-client').textContent).toContain('Primul client');
    expect(screen.getByTestId('setup-guide-group-client').textContent).not.toContain('tău');
  });

  it('shows a lock reason on focus', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    fireEvent.focus(step('workplaces-positions'));
    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Adaugă întâi primul client ca să deblochezi pasul.'
    );
  });

  it('closes a lock reason on Escape and stays expanded', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    const locked = step('workplaces-positions');
    locked.focus();
    fireEvent.focus(locked);
    await screen.findByRole('tooltip');
    fireEvent.keyDown(locked, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    expect(screen.getByTestId('setup-guide').dataset.view).toBe('expanded');
  });

  it('names the owner a specialist waits for', () => {
    const { container } = render(
      lockReason('needs-organization-data', { ownerName: 'Ioana Popescu', isOwner: false })
    );
    expect(container.textContent).toBe('Așteaptă datele firmei de la admin, Ioana Popescu.');
    expect(container.querySelector('[data-replay-mask]')?.textContent).toBe('Ioana Popescu');
    expect(lockReason('needs-organization-data', { ownerName: null, isOwner: false })).toBe(
      'Așteaptă datele firmei de la un admin.'
    );
    expect(
      lockReason('needs-organization-data', { ownerName: 'Ioana Popescu', isOwner: true })
    ).toBe('Completează întâi datele firmei și cadrul tehnic PSI.');
    expect(lockReason('needs-professional-title', { ownerName: null, isOwner: false })).toBe(
      'Completează-ți întâi titlul profesional.'
    );
    expect(lockReason('needs-employee', { ownerName: null, isOwner: false })).toBe(
      'Adaugă întâi lucrătorii clientului.'
    );
  });

  it('shows the lock reasons in the sheet on a phone', async () => {
    onPhone();
    sessionStorage.setItem('ssm-usor:setup-guide-view:user-one', 'collapsed');
    mockGuideApi({
      guide: guideWith(
        { 'generate-sets': { lock: 'needs-organization-data' } },
        { ownerName: 'Ioana Popescu' }
      ),
      role: 'specialist',
    });
    mount();

    await userEvent.setup().click(await screen.findByTestId('setup-guide-expand'));
    await waitFor(() => expect(screen.getByTestId('setup-guide').dataset.view).toBe('expanded'));
    await userEvent
      .setup()
      .click(
        within(screen.getByTestId('setup-guide-group-documentatie')).getByTestId(
          'setup-guide-group-toggle'
        )
      );
    expect(step('generate-sets').textContent).toContain(
      'Așteaptă datele firmei de la admin, Ioana Popescu.'
    );
  });

  it('shows a specialist the organization steps they cannot do, with no links', async () => {
    mockGuideApi({
      guide: guideWith({
        company: { state: 'open', canDo: false, missing: ['cui'] },
        authorizations: { state: 'done', canDo: false },
      }),
      role: 'specialist',
    });
    mount();
    await panel();
    await userEvent
      .setup()
      .click(
        within(screen.getByTestId('setup-guide-group-firma')).getByTestId(
          'setup-guide-group-toggle'
        )
      );

    expect(step('company').dataset.state).toBe('owner-only');
    expect(step('company').textContent).toContain('Doar adminul poate completa · Ioana Popescu');
    expect(within(step('company')).queryByRole('link')).toBeNull();
    expect(step('company').tagName).toBe('DIV');
    expect(step('authorizations').textContent).toContain('Făcut de Ioana Popescu');
    expect(step('authorizations').tagName).toBe('DIV');
  });

  it('names no one among several owners', async () => {
    mockGuideApi({
      guide: guideWith(
        {
          company: { state: 'open', canDo: false },
          authorizations: { state: 'done', canDo: false },
        },
        { ownerName: null }
      ),
      role: 'specialist',
    });
    mount();
    await panel();
    await userEvent
      .setup()
      .click(
        within(screen.getByTestId('setup-guide-group-firma')).getByTestId(
          'setup-guide-group-toggle'
        )
      );

    expect(step('company').textContent).toContain('Doar un admin poate completa');
    expect(step('authorizations').textContent).toContain('Gata');
  });

  it('lists the missing company fields CUI first and opens the CUI', async () => {
    mockGuideApi({
      guide: guideWith({
        company: {
          state: 'open',
          missing: ['cui', 'legal-name', 'address', 'representative-name', 'representative-role'],
        },
      }),
    });
    mount();
    await panel();

    const card = step('company');
    expect(within(card).getByTestId('setup-step-missing').textContent).toBe(
      'Lipsesc: CUI, denumirea juridică, adresa sediului, reprezentantul legal, funcția reprezentantului legal'
    );
    expect(within(card).getByTestId('setup-step-action-0').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=cui'
    );
  });

  it('links each missing company field with its focus, and opens the first', async () => {
    mockGuideApi({
      guide: guideWith({ company: { state: 'open', missing: ['cui', 'address'] } }),
    });
    mount();
    await panel();

    const card = step('company');
    expect(card.dataset.state).toBe('next');
    expect(within(card).getByTestId('setup-step-missing').textContent).toBe(
      'Lipsesc: CUI, adresa sediului'
    );
    expect(within(card).getByTestId('setup-step-field-cui').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=cui'
    );
    expect(within(card).getByTestId('setup-step-field-address').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=address'
    );
    expect(within(card).getByTestId('setup-step-action-0').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=cui'
    );
    expect(within(card).queryByTestId('setup-step-skip')).toBeNull();
  });

  it('points the authorizations and the professional title at their fields', async () => {
    mockGuideApi({
      guide: guideWith({
        authorizations: { state: 'open', missing: ['fire-safety-technician'] },
        'professional-title': { state: 'open' },
      }),
    });
    mount();
    await panel();

    const card = step('authorizations');
    expect(within(card).getByTestId('setup-step-missing').textContent).toBe(
      'Lipsește: cadrul tehnic PSI'
    );
    expect(within(card).getByTestId('setup-step-action-0').getAttribute('href')).toBe(
      '/organizatie/abilitari?focus=fire-safety-technician'
    );
    expect(step('professional-title').getAttribute('href')).toBe(
      '/dashboard?setari=profil&camp=professional-title'
    );
  });

  it('opens a workflow step on the furthest client with no highlight', async () => {
    mockGuideApi({
      guide: guideWith(
        {
          client: { state: 'done' },
          'workplaces-positions': { state: 'done', lock: undefined },
          employees: { state: 'open', lock: undefined },
          'responsible-persons': { state: 'open', lock: undefined },
        },
        { clientId, organizationHasClients: true }
      ),
    });
    mount();
    await panel();
    const user = userEvent.setup();

    const card = step('employees');
    const withAi = within(card).getByTestId('setup-step-action-0');
    expect(withAi.textContent).toBe('Adaugă cu AI');
    expect(withAi.getAttribute('href')).toBe(`/clienti/${clientId}/angajati/import/nou`);
    const action = within(card).getByTestId('setup-step-action-1');
    expect(action.textContent).toBe('Adaugă manual');
    expect(action.getAttribute('href')).toBe(`/clienti/${clientId}/angajati/nou`);
    expect(step('responsible-persons').getAttribute('href')).toBe(`/clienti/${clientId}/instruire`);
    expect(step('client').getAttribute('href')).toBe('/clienti/import/nou');

    await user.click(action);
    expect(captureEvent).toHaveBeenCalledWith('setup_step_clicked', {
      step: 'employees',
      action: 'form',
    });
  });

  it('opens both documents tabs to generate the sets and to issue a document', async () => {
    mockGuideApi({
      guide: guideWith(
        {
          ...doneUpTo('fire-safety-data'),
          'generate-sets': { state: 'open', lock: undefined },
        },
        { clientId, organizationHasClients: true }
      ),
    });
    mount();
    await panel();

    const card = step('generate-sets');
    expect(card.dataset.state).toBe('next');
    const actions = within(card).getAllByRole('link');
    expect(actions.map((action) => [action.textContent, action.getAttribute('href')])).toEqual([
      ['Documentație SSM', `/clienti/${clientId}/documente-ssm`],
      ['Documentație SU', `/clienti/${clientId}/documente-su`],
    ]);
  });

  it('skips a member step with Știu deja and undoes it', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();
    const user = userEvent.setup();

    await user.click(within(step('client')).getByTestId('setup-step-skip'));
    await waitFor(() => expect(step('client').dataset.state).toBe('skipped'));
    expect(step('client').textContent).toContain('Știi deja');
    expect(requestsTo('/me/setup/skips/client', 'PUT')).toHaveLength(1);
    expect(captureEvent).toHaveBeenCalledWith('setup_step_skipped', { step: 'client' });

    await user.click(within(step('client')).getByTestId('setup-step-unskip'));
    await waitFor(() => expect(step('client').dataset.state).toBe('next'));
    expect(requestsTo('/me/setup/skips/client', 'DELETE')).toHaveLength(1);
    expect(captureEvent).toHaveBeenCalledWith('setup_step_unskipped', { step: 'client' });
  });
});

describe('when the guide shows', () => {
  it('hides on the document editor pages', async () => {
    mockGuideApi({ guide: founder });
    mount(`/clienti/${clientId}/documente-ssm/${documentId}`);
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(1));
    expect(await screen.findByTestId('app-logo')).toBeTruthy();
    await expectNoGuide();
  });

  it('hides while the organization is read-only, and does not ask for it', async () => {
    mockGuideApi({ guide: founder, subscription: readOnly });
    mount();
    await screen.findByTestId('subscription-badge');
    await expectNoGuide();
    expect(requestsTo('/me/setup')).toHaveLength(0);
  });

  it('hides while the platform admin acts as an owner, and does not ask for it', async () => {
    mockGuideApi({ guide: founder, impersonating: true });
    mount();
    await expectNoGuide();
    expect(requestsTo('/me/setup')).toHaveLength(0);
  });

  it('hides an answer that lacks a step, and keeps the shell', async () => {
    mockGuideApi({
      guide: { ...founder, steps: founder.steps.filter((one) => one.id !== 'training') },
    });
    mount();
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(1));
    await expectNoGuide();
    expect(screen.getByTestId('app-logo')).toBeTruthy();
  });

  it('hides an answer with a step twice', async () => {
    mockGuideApi({
      guide: {
        ...founder,
        steps: founder.steps.map((one) => (one.id === 'training' ? founder.steps[4]! : one)),
      },
    });
    mount();
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(1));
    await expectNoGuide();
  });

  it('hides for an account without a membership', async () => {
    mockGuideApi({ guide: founder, membership: false });
    mount();
    await expectNoGuide();
    expect(requestsTo('/me/setup')).toHaveLength(0);
  });

  it('hides once finished', async () => {
    mockGuideApi({ guide: { ...everythingDone, finished: true } });
    mount();
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(1));
    await expectNoGuide();
  });

  it('waits for the update dialog to close', async () => {
    mockGuideApi({ guide: founder, releases: [unreadRelease] });
    mount();

    const dialog = await screen.findByTestId('update-dialog');
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByTestId('setup-guide')).toBeNull();
    await userEvent.setup().click(within(dialog).getByTestId('update-dialog-acknowledge'));

    expect((await panel()).dataset.view).toBe('expanded');
  });
});

describe('closing and reopening', () => {
  it('leaves a pill in the header that brings the guide back collapsed', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('setup-guide-close'));
    const pill = await screen.findByRole('button', {
      name: 'Ghid de configurare, 4 din 15 pași făcuți',
    });
    expect(pill.dataset.testid).toBe('setup-guide-pill');
    expect(pill.textContent).toBe('Ghid de configurare4/15');
    expect(screen.queryByTestId('setup-guide')).toBeNull();
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ closed: true }]);

    await user.click(pill);
    expect((await panel()).dataset.view).toBe('collapsed');
    expect(screen.queryByTestId('setup-guide-pill')).toBeNull();
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ closed: true }, { closed: false }]);
    expect(captureEvent).toHaveBeenCalledWith('setup_guide_closed', {});
    expect(captureEvent).toHaveBeenCalledWith('setup_guide_reopened', { from: 'pill' });
  });

  it('stays closed across loads, as the account says', async () => {
    mockGuideApi({ guide: { ...founder, closed: true } });
    mount();

    expect(await screen.findByTestId('setup-guide-pill')).toBeTruthy();
    expect(screen.queryByTestId('setup-guide')).toBeNull();
  });

  it('shows a ring after the subscription badge on a phone, which brings it back collapsed', async () => {
    onPhone();
    mockGuideApi({ guide: { ...founder, closed: true } });
    mount();

    const ring = await screen.findByRole('button', {
      name: 'Ghid de configurare, 4 din 15 pași făcuți',
    });
    expect(ring.dataset.testid).toBe('setup-guide-ring');
    expect(ring.textContent).toBe('');
    expect(screen.queryByTestId('setup-guide-pill')).toBeNull();

    await userEvent.setup().click(ring);
    expect((await panel()).dataset.view).toBe('collapsed');
  });

  it('shows Gata once everything is done, and leaves when collapsed', async () => {
    mockGuideApi({ guide: everythingDone });
    localStorage.setItem(openedKey, '2026-10-27T10:00:00.000Z');
    mount();

    const guide = await panel();
    expect(guide.dataset.view).toBe('expanded');
    expect(screen.getByTestId('setup-guide-finished').textContent).toContain('Gata');
    expect(screen.getByTestId('setup-guide-count').textContent).toBe('15 din 15');
    for (const group of ['firma', 'client', 'documentatie', 'instruire']) {
      expect(screen.getByTestId(`setup-guide-group-${group}`).textContent).toContain('Gata');
    }

    await userEvent.setup().click(screen.getByTestId('setup-guide-collapse'));
    await waitFor(() => expect(screen.queryByTestId('setup-guide')).toBeNull());
    expect(screen.queryByTestId('setup-guide-pill')).toBeNull();
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ finished: true }]);
    expect(captureEvent).toHaveBeenCalledWith('setup_guide_finished', {});
  });

  it('finishes when closed on Gata', async () => {
    mockGuideApi({ guide: everythingDone });
    mount();
    await panel();

    await userEvent.setup().click(screen.getByTestId('setup-guide-close'));
    await waitFor(() => expect(screen.queryByTestId('setup-guide')).toBeNull());
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ finished: true }]);
  });

  it('opens once to say Gata when the member finishes while it is closed', async () => {
    const api = mockGuideApi({ guide: { ...founder, closed: true } });
    const runtime = mount();
    await screen.findByTestId('setup-guide-pill');

    api.guide = { ...everythingDone, closed: true };
    await anotherChange(runtime);

    const guide = await panel();
    expect(guide.dataset.view).toBe('expanded');
    expect(screen.getByTestId('setup-guide-finished').textContent).toContain('Gata');
    for (const group of ['firma', 'client', 'documentatie', 'instruire']) {
      expect(screen.getByTestId(`setup-guide-group-${group}`).textContent).toContain('Gata');
    }
    expect(screen.queryByTestId('setup-guide-pill')).toBeNull();

    await userEvent.setup().click(screen.getByTestId('setup-guide-close'));
    await waitFor(() => expect(screen.queryByTestId('setup-guide')).toBeNull());
    expect(screen.queryByTestId('setup-guide-pill')).toBeNull();
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ closed: false, finished: true }]);
  });

  it('says Gata on a load after finishing while it was closed', async () => {
    sessionStorage.setItem('ssm-usor:setup-guide-view:user-one', 'collapsed');
    mockGuideApi({ guide: { ...everythingDone, closed: true } });
    mount();

    expect((await panel()).dataset.view).toBe('expanded');
    expect(screen.queryByTestId('setup-guide-pill')).toBeNull();
    await userEvent.setup().click(screen.getByTestId('setup-guide-collapse'));
    await waitFor(() => expect(screen.queryByTestId('setup-guide')).toBeNull());
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ closed: false, finished: true }]);
  });
});

describe('Setări', () => {
  it('lists the guide with its progress and shows it again collapsed', async () => {
    mockGuideApi({ guide: { ...everythingDone, finished: true } });
    mount('/dashboard?setari=ghiduri');
    const user = userEvent.setup();

    const entry = await screen.findByTestId('settings-setup-guide');
    expect(entry.textContent).toContain('Pașii prin care pornești');
    expect(screen.getByTestId('settings-setup-guide-progress').textContent).toBe(
      '15 din 15 pași făcuți'
    );
    expect(screen.queryByTestId('setup-guide')).toBeNull();

    await user.click(screen.getByTestId('settings-setup-guide-show'));
    expect((await panel()).dataset.view).toBe('collapsed');
    expect(screen.getByTestId('setup-guide-finished')).toBeTruthy();
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ closed: false, finished: false }]);
    expect(captureEvent).toHaveBeenCalledWith('setup_guide_reopened', { from: 'settings' });
  });

  it('cannot show it while the organization is read-only, and says why', async () => {
    mockGuideApi({ guide: founder, subscription: readOnly });
    mount('/dashboard?setari=ghiduri');

    const show = await screen.findByTestId('settings-setup-guide-show');
    expect((show as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('settings-setup-guide-progress').textContent).toBe(
      '4 din 15 pași făcuți'
    );
    expect(screen.getByTestId('settings-setup-guide-hidden').textContent).toBe(
      'Ghidul nu se arată cât contul e doar pentru citire.'
    );
    expect(show.getAttribute('aria-describedby')).toBe(
      screen.getByTestId('settings-setup-guide-hidden').id
    );
  });

  it('cannot show it while the platform admin acts as an owner', async () => {
    mockGuideApi({ guide: founder, impersonating: true });
    mount('/dashboard?setari=ghiduri');

    const show = await screen.findByTestId('settings-setup-guide-show');
    expect((show as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('settings-setup-guide-hidden').textContent).toBe(
      'Ghidul nu se arată cât acționezi în locul unui admin.'
    );
  });

  it('cannot show it over an editor, where the guide never shows', async () => {
    mockGuideApi({ guide: founder });
    mount('/clienti/client-one/documente-ssm/document-one?setari=ghiduri');

    const show = await screen.findByTestId('settings-setup-guide-show');
    expect((show as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('settings-setup-guide-hidden').textContent).toBe(
      'Ghidul nu se arată pe pagina unui document sau a unui plan de evacuare.'
    );
  });

  it('shows a closed guide collapsed', async () => {
    mockGuideApi({ guide: { ...founder, closed: true } });
    mount('/dashboard?setari=ghiduri');

    await userEvent.setup().click(await screen.findByTestId('settings-setup-guide-show'));
    expect((await panel()).dataset.view).toBe('collapsed');
    expect(screen.getByTestId('setup-guide-next').textContent).toBe('Adaugă primul client');
  });
});

describe('refetching', () => {
  it('ticks a step after another change, and tells PostHog', async () => {
    const api = mockGuideApi({ guide: founder });
    const runtime = mount();
    await panel();
    expect(requestsTo('/me/setup')).toHaveLength(1);

    api.guide = guideWith(
      { client: { state: 'done' }, 'workplaces-positions': { state: 'open', lock: undefined } },
      { clientId, organizationHasClients: true }
    );
    await anotherChange(runtime);

    await waitFor(() => expect(step('client').dataset.state).toBe('done'));
    expect(step('workplaces-positions').dataset.state).toBe('next');
    expect(captureEvent).toHaveBeenCalledWith('setup_step_done', { step: 'client' });
    expect(captureEvent).toHaveBeenCalledTimes(1);
  });

  it('asks once for a burst of changes', async () => {
    const api = mockGuideApi({ guide: founder });
    const runtime = mount();
    await panel();

    api.guide = guideWith({ client: { state: 'done' } }, { organizationHasClients: true });
    for (let change = 0; change < 3; change++) {
      await anotherChange(runtime);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }

    await waitFor(() => expect(step('client').dataset.state).toBe('done'));
    expect(requestsTo('/me/setup')).toHaveLength(2);
  });

  it('stops asking once the guide is finished', async () => {
    mockGuideApi({ guide: { ...everythingDone, finished: true } });
    const runtime = mount('/dashboard?setari=ghiduri');
    await screen.findByTestId('settings-setup-guide');

    await anotherChange(runtime);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(requestsTo('/me/setup')).toHaveLength(1);
  });

  it('keeps a close that a refetch in flight would undo', async () => {
    const api = mockGuideApi({ guide: founder });
    const runtime = mount();
    await panel();

    api.holdNextGet();
    await anotherChange(runtime);
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(2));
    await userEvent.setup().click(screen.getByTestId('setup-guide-close'));
    await screen.findByTestId('setup-guide-pill');

    api.release(founder);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId('setup-guide-pill')).toBeTruthy();
    expect(screen.queryByTestId('setup-guide')).toBeNull();
  });

  it('keeps a skip that a refetch in flight would undo', async () => {
    const api = mockGuideApi({ guide: founder });
    const runtime = mount();
    await panel();

    api.holdNextGet();
    await anotherChange(runtime);
    await waitFor(() => expect(requestsTo('/me/setup')).toHaveLength(2));
    await userEvent.setup().click(within(step('client')).getByTestId('setup-step-skip'));
    await waitFor(() => expect(step('client').dataset.state).toBe('skipped'));

    api.release(founder);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(step('client').dataset.state).toBe('skipped');
  });

  it('does not refetch after its own changes', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    await userEvent.setup().click(within(step('client')).getByTestId('setup-step-skip'));
    await waitFor(() => expect(step('client').dataset.state).toBe('skipped'));
    expect(requestsTo('/me/setup')).toHaveLength(1);
  });
});

describe('a specialist’s end', () => {
  const waitingForTheOwner = guideWith(
    {
      ...doneUpTo('fire-safety-data'),
      company: { state: 'open', canDo: false, missing: ['legal-name'] },
      'generate-sets': { state: 'locked', lock: 'needs-organization-data' },
      'issue-document': { state: 'locked', lock: 'needs-draft' },
      'portal-invitation': { state: 'done', lock: undefined },
      training: { state: 'done', lock: undefined },
      signature: { state: 'done', lock: undefined },
    },
    { clientId, organizationHasClients: true, next: null }
  );

  it('reads Așteaptă adminul while only an owner can unlock the rest', async () => {
    localStorage.setItem(openedKey, '2026-10-27T10:00:00.000Z');
    mockGuideApi({ guide: waitingForTheOwner, role: 'specialist' });
    mount();

    const guide = await panel();
    expect(guide.dataset.view).toBe('collapsed');
    expect(screen.getByTestId('setup-guide-waiting').textContent).toBe('Așteaptă adminul');
    expect(screen.queryByTestId('setup-guide-next')).toBeNull();
    expect(screen.queryByTestId('setup-guide-finished')).toBeNull();
  });

  it('finishes once every step they can do is done, though an owner’s step waits', async () => {
    localStorage.setItem(openedKey, '2026-10-27T10:00:00.000Z');
    mockGuideApi({
      guide: guideWith(
        {
          ...doneUpTo('signature'),
          company: { state: 'open', canDo: false, missing: ['legal-name'] },
        },
        { clientId, organizationHasClients: true }
      ),
      role: 'specialist',
    });
    mount();

    const guide = await panel();
    expect(guide.dataset.view).toBe('expanded');
    expect(screen.getByTestId('setup-guide-count').textContent).toBe('14 din 15');
    expect(screen.getByTestId('setup-guide-finished').textContent).toContain('Gata');

    await userEvent.setup().click(screen.getByTestId('setup-guide-collapse'));
    await waitFor(() => expect(screen.queryByTestId('setup-guide')).toBeNull());
    expect(bodiesOf('/me/setup', 'PUT')).toEqual([{ finished: true }]);
  });
});

describe('focus', () => {
  it('moves to the header pill after closing, and back to the guide after reopening', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('setup-guide-close'));
    const pill = await screen.findByTestId('setup-guide-pill');
    await waitFor(() => expect(document.activeElement).toBe(pill));

    await user.keyboard('{Enter}');
    await panel();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('setup-guide-expand'))
    );
  });

  it('moves to the ring after closing on a phone', async () => {
    onPhone();
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    await userEvent.setup().click(screen.getByTestId('setup-guide-close'));
    const ring = await screen.findByTestId('setup-guide-ring');
    await waitFor(() => expect(document.activeElement).toBe(ring));
  });

  it('moves to the other chevron on expanding and collapsing', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('setup-guide-collapse'));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('setup-guide-expand'))
    );
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('setup-guide-collapse'))
    );
  });

  it('moves between the sheet and the docked bar on a phone', async () => {
    onPhone();
    mockGuideApi({ guide: founder });
    mount();
    await panel();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('setup-guide-expand'));
    await waitFor(() => expect(screen.getByTestId('setup-guide').dataset.view).toBe('expanded'));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('setup-guide-collapse'))
    );

    await user.click(screen.getByTestId('setup-guide-collapse'));
    await waitFor(() => expect(screen.getByTestId('setup-guide').dataset.view).toBe('collapsed'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(screen.getByTestId('setup-guide-expand'));
  });

  it('moves to the new next step after Știu deja', async () => {
    mockGuideApi({
      guide: guideWith({
        'workplaces-positions': { state: 'open', lock: undefined },
      }),
    });
    mount();
    await panel();

    await userEvent.setup().click(within(step('client')).getByTestId('setup-step-skip'));
    await waitFor(() => expect(step('workplaces-positions').dataset.state).toBe('next'));
    await waitFor(() => expect(document.activeElement).toBe(step('workplaces-positions')));
    expect(step('workplaces-positions').getAttribute('role')).toBe('group');
  });

  it('moves to the heading when Știu deja leaves no next step', async () => {
    mockGuideApi({
      guide: guideWith(
        { ...doneUpTo('training'), signature: { state: 'open', lock: undefined } },
        { clientId }
      ),
    });
    mount();
    await panel();

    await userEvent.setup().click(within(step('signature')).getByTestId('setup-step-skip'));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Ghid de configurare' })
      )
    );
  });
});

describe('the toasts', () => {
  const toaster = () => document.querySelector<HTMLElement>('[data-sonner-toaster]');

  it('stand to the left of the guide on a desktop, and in the corner once it is closed', async () => {
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    act(() => void toast.success('Clientul a fost adăugat.'));
    await waitFor(() => expect(toaster()).not.toBeNull());
    expect(toaster()!.style.getPropertyValue('--offset-right')).toBe('412px');

    await userEvent.setup().click(screen.getByTestId('setup-guide-collapse'));
    await waitFor(() => expect(toaster()!.style.getPropertyValue('--offset-right')).toBe('380px'));

    await userEvent.setup().click(screen.getByTestId('setup-guide-close'));
    await screen.findByTestId('setup-guide-pill');
    await waitFor(() => expect(toaster()!.style.getPropertyValue('--offset-right')).toBe('24px'));
    act(() => void toast.dismiss());
  });

  it('stand above the docked bar on a phone', async () => {
    onPhone();
    mockGuideApi({ guide: founder });
    mount();
    await panel();

    act(() => void toast.success('Clientul a fost adăugat.'));
    await waitFor(() => expect(toaster()).not.toBeNull());
    expect(toaster()!.style.getPropertyValue('--mobile-offset-bottom')).toBe(
      'calc(9.5rem + env(safe-area-inset-bottom, 0px))'
    );
    act(() => void toast.dismiss());
  });
});
