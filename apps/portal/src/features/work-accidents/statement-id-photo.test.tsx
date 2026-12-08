import { I18nProvider } from '@lingui/react';
import type { PortalStatementIdRead } from '@ssm-usor/contracts';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readPortalStatementId } from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { activateLocale, i18n } from '@/app/i18n';

import { StatementIdPhoto } from './statement-id-photo';

vi.mock('@/api/generated/api', () => ({ readPortalStatementId: vi.fn() }));
vi.mock('@/lib/request', () => ({
  useApiRequest: () => ({ baseUrl: 'https://api.example.test' }),
}));

const reading: PortalStatementIdRead = {
  documentType: 'ci',
  format: 'old',
  series: 'ZZ',
  number: '000321',
  issuer: 'SPCLEP Cluj-Napoca',
  issuedOn: null,
};
const photo = new File(['mock'], 'invented.jpg', { type: 'image/jpeg' });
const read = vi.mocked(readPortalStatementId);

function holdRead() {
  let resolve!: (value: PortalStatementIdRead) => void;
  const promise = new Promise<PortalStatementIdRead>((done) => {
    resolve = done;
  });
  read.mockReturnValueOnce(promise);
  return async () => {
    resolve(reading);
    await promise;
  };
}

function mountReader() {
  const onRead = vi.fn();
  const view = render(
    <I18nProvider i18n={i18n}>
      <form
        onSubmit={() => {
          throw new Error('The photo action submitted the statement');
        }}
      >
        <StatementIdPhoto participantId="participant" statementId="statement" onRead={onRead} />
        <input aria-label="Serie" defaultValue="AA" />
      </form>
    </I18nProvider>
  );
  const picker = screen.getByLabelText<HTMLInputElement>('Fotografia buletinului');
  return { onRead, picker, unmount: view.unmount };
}

describe(StatementIdPhoto, () => {
  beforeEach(() => read.mockReset());

  it('opens the camera or picker, shows progress, and returns the fields and photo', async () => {
    const complete = holdRead();
    const user = userEvent.setup();
    const { onRead, picker } = mountReader();
    const open = vi.spyOn(picker, 'click');

    await user.click(screen.getByRole('button', { name: 'Fotografiază buletinul' }));
    expect(open).toHaveBeenCalledOnce();
    expect(picker.getAttribute('capture')).toBe('environment');
    await user.upload(picker, photo);

    expect(read).toHaveBeenCalledWith(
      'participant',
      'statement',
      photo,
      expect.objectContaining({ baseUrl: 'https://api.example.test' })
    );
    const busy = screen.getByRole<HTMLButtonElement>('button', { name: 'Se citește buletinul…' });
    expect(busy.disabled).toBe(true);
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Serie' }).disabled).toBe(false);
    await complete();
    await waitFor(() => expect(onRead).toHaveBeenCalledExactlyOnceWith(reading, photo));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografiază buletinul' }).disabled
    ).toBe(false);
  });

  it.each([
    [new ApiHttpError(409, { reason: 'credits_insufficient' }), 'Citirea nu este disponibilă.'],
    [new ApiHttpError(422, { reason: 'statement_id_unreadable' }), 'Nu am putut citi buletinul.'],
    [new Error('Network failed'), 'Nu am putut citi buletinul.'],
  ])('keeps entered fields when reading fails with %s', async (failure, message) => {
    read.mockRejectedValueOnce(failure);
    const { onRead, picker } = mountReader();
    await userEvent.upload(picker, photo);
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(`${message} Completează datele manual.`)
    );
    expect(onRead).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Serie' }).value).toBe('AA');
  });

  it('asks the worker to type after five successful reads', async () => {
    read.mockRejectedValueOnce(
      new ApiHttpError(409, { reason: 'statement_id_read_limit_reached' })
    );
    const { onRead, picker } = mountReader();
    await userEvent.upload(picker, photo);
    expect(screen.getByRole('status').textContent).toBe(
      'Ai folosit toate încercările. Completează datele de mână.'
    );
    expect(onRead).not.toHaveBeenCalled();
  });

  it('uses the English label in the English portal', () => {
    activateLocale('en');
    render(
      <I18nProvider i18n={i18n}>
        <StatementIdPhoto participantId="participant" statementId="statement" onRead={vi.fn()} />
      </I18nProvider>
    );
    expect(screen.getByRole('button', { name: 'Photograph your ID card' })).toBeTruthy();
  });

  it('aborts a pending read and ignores its result when the photo reader unmounts', async () => {
    const complete = holdRead();
    const { onRead, picker, unmount } = mountReader();
    await userEvent.upload(picker, photo);
    unmount();
    expect(read.mock.calls[0]?.[3]?.signal?.aborted).toBe(true);
    await complete();
    expect(onRead).not.toHaveBeenCalled();
  });
});
