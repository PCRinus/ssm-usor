import { I18nProvider } from '@lingui/react';
import type { PortalStatementIdRead } from '@ssm-usor/contracts';
import { act, render, screen, waitFor } from '@testing-library/react';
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
  expiresOn: null,
  remainingReads: 4,
};
const photo = new File(['mock'], 'invented.jpg', { type: 'image/jpeg' });
const read = vi.mocked(readPortalStatementId);

function holdRead(result: PortalStatementIdRead = reading) {
  let resolve!: (value: PortalStatementIdRead) => void;
  const promise = new Promise<PortalStatementIdRead>((done) => {
    resolve = done;
  });
  read.mockReturnValueOnce(promise);
  return () =>
    act(async () => {
      resolve(result);
      await promise;
    });
}

function mountReader(remainingReads = 5, onLimitReached = vi.fn()) {
  const onRead = vi.fn();
  const view = render(
    <I18nProvider i18n={i18n}>
      <form
        onSubmit={() => {
          throw new Error('The photo action submitted the statement');
        }}
      >
        <StatementIdPhoto
          participantId="participant"
          statementId="statement"
          remainingReads={remainingReads}
          onRead={onRead}
          onLimitReached={onLimitReached}
        />
        <input aria-label="Serie" defaultValue="AA" />
      </form>
    </I18nProvider>
  );
  const picker = screen.getByLabelText<HTMLInputElement>('Fotografia buletinului');
  return { onRead, onLimitReached, picker, unmount: view.unmount };
}

describe(StatementIdPhoto, () => {
  beforeEach(async () => {
    await activateLocale('ro');
    read.mockReset();
  });

  it('opens the camera or picker, shows progress, and updates remaining reads', async () => {
    const complete = holdRead();
    const user = userEvent.setup();
    const { onRead, picker } = mountReader(5);
    const open = vi.spyOn(picker, 'click');

    expect(screen.getByTestId('statement-id-reads-remaining').textContent).toBe(
      'Mai ai 5 încercări.'
    );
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
    expect(onRead).toHaveBeenCalledExactlyOnceWith(reading, photo);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografiază buletinul' }).disabled
    ).toBe(false);
    expect(screen.getByTestId('statement-id-reads-remaining').textContent).toBe(
      'Mai ai 4 încercări.'
    );
  });

  it('warns about a card that has expired and drops the warning for a valid one', async () => {
    const { picker } = mountReader();
    read.mockResolvedValueOnce({ ...reading, expiresOn: '2020-03-12' });
    await userEvent.upload(picker, photo);
    await waitFor(() =>
      expect(screen.getByTestId('statement-id-expired').textContent).toBe(
        'Buletinul citit a expirat pe 12 martie 2020. Dacă ai deja unul nou, citește-l pe acela.'
      )
    );
    expect(screen.getByRole('status').textContent).toBe('');

    read.mockResolvedValueOnce({ ...reading, format: 'electronic', expiresOn: '2099-10-05' });
    await userEvent.upload(picker, photo);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('statement-id-expired')).toBeNull());
  });

  it('keeps the expiry warning when the back of the same card is read next', async () => {
    const { picker } = mountReader();
    read.mockResolvedValueOnce({ ...reading, format: 'electronic', expiresOn: '2020-03-12' });
    await userEvent.upload(picker, photo);
    await screen.findByTestId('statement-id-expired');

    read.mockResolvedValueOnce({ ...reading, format: 'electronic', expiresOn: null });
    await userEvent.upload(picker, photo);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografiază buletinul' }).disabled
      ).toBe(false)
    );
    expect(screen.getByTestId('statement-id-expired')).toBeTruthy();

    read.mockResolvedValueOnce({ ...reading, format: 'old', expiresOn: null });
    await userEvent.upload(picker, photo);
    await waitFor(() => expect(screen.queryByTestId('statement-id-expired')).toBeNull());
  });

  it('reads a scanned card picked as a PDF, without opening the camera', async () => {
    const complete = holdRead();
    const user = userEvent.setup();
    const { onRead } = mountReader(5);
    const scanPicker = screen.getByLabelText<HTMLInputElement>('Buletinul scanat, ca PDF');
    const open = vi.spyOn(scanPicker, 'click');
    expect(scanPicker.getAttribute('capture')).toBeNull();
    expect(scanPicker.accept).toBe('application/pdf,.pdf');

    await user.click(screen.getByRole('button', { name: 'Încarcă un PDF în schimb' }));
    expect(open).toHaveBeenCalledOnce();
    const scan = new File(['%PDF-1.7'], 'buletin.pdf', { type: 'application/pdf' });
    await user.upload(scanPicker, scan);
    expect(read).toHaveBeenCalledWith('participant', 'statement', scan, expect.anything());
    expect(screen.queryByRole('button', { name: 'Încarcă un PDF în schimb' })).toBeNull();
    await complete();
    expect(onRead).toHaveBeenCalledExactlyOnceWith(reading, scan);
    expect(screen.getByRole('button', { name: 'Încarcă un PDF în schimb' })).toBeTruthy();
  });

  it('disables the button when the last read brings remainingReads to zero', async () => {
    const complete = holdRead({ ...reading, remainingReads: 0 });
    const { picker } = mountReader(1);
    expect(screen.getByTestId('statement-id-reads-remaining').textContent).toBe(
      'Mai ai o încercare.'
    );
    await userEvent.upload(picker, photo);
    await complete();
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografiază buletinul' }).disabled
      ).toBe(true)
    );
    expect(screen.getByRole('status').textContent).toBe(
      'Ai folosit toate încercările. Completează datele de mână.'
    );
    expect(screen.queryByTestId('statement-id-reads-remaining')).toBeNull();
  });

  it('loads disabled with the limit message when no reads are left', () => {
    mountReader(0);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografiază buletinul' }).disabled
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Încarcă un PDF în schimb' }).disabled
    ).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(
      'Ai folosit toate încercările. Completează datele de mână.'
    );
    expect(screen.queryByTestId('statement-id-reads-remaining')).toBeNull();
  });

  it.each([
    [new ApiHttpError(409, { reason: 'credits_insufficient' }), 'Citirea nu este disponibilă.'],
    [new ApiHttpError(422, { reason: 'statement_id_unreadable' }), 'Nu am putut citi buletinul.'],
    [new Error('Network failed'), 'Nu am putut citi buletinul.'],
  ])(
    'keeps entered fields and remaining count when reading fails with %s',
    async (failure, message) => {
      read.mockRejectedValueOnce(failure);
      const { onRead, picker } = mountReader(3);
      await userEvent.upload(picker, photo);
      await waitFor(() =>
        expect(screen.getByRole('status').textContent).toBe(
          `${message} Completează datele de mână.`
        )
      );
      expect(screen.getByTestId('statement-id-reads-remaining').textContent).toBe(
        'Mai ai 3 încercări.'
      );
      expect(onRead).not.toHaveBeenCalled();
      expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Serie' }).value).toBe('AA');
    }
  );

  it('disables the button and asks the worker to type after a limit-reached response', async () => {
    read.mockRejectedValueOnce(
      new ApiHttpError(409, { reason: 'statement_id_read_limit_reached' })
    );
    const { onRead, onLimitReached, picker } = mountReader(1);
    await userEvent.upload(picker, photo);
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Ai folosit toate încercările. Completează datele de mână.'
      )
    );
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Fotografiază buletinul' }).disabled
    ).toBe(true);
    expect(onLimitReached).toHaveBeenCalledOnce();
    expect(onRead).not.toHaveBeenCalled();
  });

  it('uses the English labels and remaining-attempt copy in the English portal', async () => {
    await activateLocale('en');
    render(
      <I18nProvider i18n={i18n}>
        <StatementIdPhoto
          participantId="participant"
          statementId="statement"
          remainingReads={3}
          onRead={vi.fn()}
        />
      </I18nProvider>
    );
    expect(screen.getByRole('button', { name: 'Photograph your ID card' })).toBeTruthy();
    expect(screen.getByTestId('statement-id-reads-remaining').textContent).toBe('3 attempts left.');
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
