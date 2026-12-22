import type { AdminNumbers } from '@ssm-usor/contracts';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { adminRequests, installAdminFetch, mockAdminApi, mountAdmin } from '@/test/admin-app';
import { noNumbers } from '@/test/numbers';

const some: AdminNumbers = {
  tests: 3,
  organizations: { ...noNumbers.organizations, trial: 4, paying: 2, pastDue: 1 },
  payingByPlan: { start: 2, profesional: 1, enterprise: 0 },
  newByWeek: [
    { week: '2026-12-07', created: 4, observed: 4, started: 3 },
    { week: '2026-12-14', created: 3, observed: 2, started: 0 },
    { week: '2026-12-21', created: 1, observed: 0, started: 0 },
  ],
  trials: { ended: 5, converted: 2, paidLater: 1 },
  repeatUse: [
    { feature: 'any', usedBefore: 4, usedAgain: 3, usedRecently: 6 },
    { feature: 'imports', usedBefore: 0, usedAgain: 0, usedRecently: 2 },
  ],
  signing: { signed: 17, partlySigned: 1, nothingSigned: 0, wrongCode: 0, notEntered: 2 },
};

installAdminFetch();

const mount = (numbers: AdminNumbers, path = '/numbers') => {
  mockAdminApi((url) => (url.pathname === '/api/numbers' ? Response.json(numbers) : undefined));
  return mountAdmin(path);
};
const textOf = async (testId: string) => (await screen.findByTestId(testId)).textContent;

describe('the Numbers page', () => {
  it('says each share with its two counts', async () => {
    mount(some);

    expect(await textOf('numbers-new')).toContain('50%3 of 6 organizations made a document');
    expect(await textOf('numbers-trials')).toContain('40%2 of 5 trials led to a payment');
    expect(await textOf('numbers-trials')).toContain('1 more paid later than that.');
    expect(await textOf('numbers-signing')).toContain('85%17 of 20 codes ended');
    expect(await textOf('numbers-repeat-any')).toContain('3 of 4 · 75%');
    expect(await textOf('numbers-repeat-imports')).toContain('—');
  });

  it('lists the newest week first and does not judge one that is too young', async () => {
    mount(some);

    const weeks = await screen.findAllByTestId('numbers-week');
    expect(weeks.map((week) => within(week).getAllByRole('cell')[0]!.textContent)).toEqual([
      '21 Dec 2026',
      '14 Dec 2026',
      '7 Dec 2026',
    ]);
    expect(weeks[0]!.textContent).toContain('Too early to say');
    expect(weeks[1]!.textContent).toContain('0 of 2 · 0%');
  });

  it('shows no share where there is nothing to judge', async () => {
    mount(noNumbers);

    expect(await textOf('numbers-new')).toContain('No organization signed up more than 7 days ago');
    expect(await textOf('numbers-trials')).toContain('No trial ended in this period.');
    expect(await textOf('numbers-signing')).toContain('No code was sent in this period.');
    expect((await screen.findByTestId('numbers-page')).textContent).not.toMatch(/NaN|%/);
    expect(screen.queryByTestId('numbers-week')).toBeNull();
  });

  it('leaves test organizations out until asked, and keeps the choice in the address', async () => {
    const runtime = mount(some);

    expect(await textOf('numbers-tests')).toContain('3 test organizations are left out');
    await userEvent.setup().click(screen.getByTestId('numbers-include-tests'));

    expect(await screen.findByText(/3 test organizations are counted in/)).toBeTruthy();
    expect(runtime.router.state.location.search).toEqual({ includeTests: true });
    expect(adminRequests({ pathname: '/api/numbers' }).map(({ url }) => url.search)).toEqual([
      '',
      '?includeTests=true',
    ]);
  });
});
