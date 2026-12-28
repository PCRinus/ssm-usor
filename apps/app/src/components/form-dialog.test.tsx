import { Button } from '@ssm-usor/ui/components/button';
import { DialogContent, DialogTitle } from '@ssm-usor/ui/components/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@ssm-usor/ui/components/popover';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useCloseGuard, useHoldOpen } from './close-guard';
import {
  FormDialog,
  FormDialogCancel,
  FormDialogContent,
  ResponsiveFormDialog,
} from './form-dialog';

function SaveForm({ save }: { save: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useHoldOpen(busy);

  async function submit() {
    setBusy(true);
    try {
      await save();
    } catch {
      setError('Nu am putut salva.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent data-testid="thing-dialog">
      <DialogTitle>Lucru</DialogTitle>
      <Button onClick={() => void submit()}>{busy ? 'Se salvează…' : 'Salvează'}</Button>
      {error && <p data-testid="thing-error">{error}</p>}
    </DialogContent>
  );
}

function deferred() {
  let reject: (cause: Error) => void = () => undefined;
  const promise = new Promise<void>((_, fail) => {
    reject = fail;
  });
  return { promise, reject };
}

describe('FormDialog', () => {
  it('stays open on Escape, an outside click and the close button while its form saves', async () => {
    const pending = deferred();
    const onClose = vi.fn();
    render(
      <FormDialog open onClose={onClose}>
        <SaveForm save={() => pending.promise} />
      </FormDialog>
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    expect(screen.getByRole('button', { name: 'Se salvează…' })).toBeTruthy();

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Închide' }));
    const overlay = document.querySelector('[data-slot=dialog-overlay]');
    expect(overlay).not.toBeNull();
    await user.click(overlay as Element);
    expect(onClose).not.toHaveBeenCalled();

    pending.reject(new Error('offline'));
    expect((await screen.findByTestId('thing-error')).textContent).toBe('Nu am putut salva.');
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes when nothing saves', async () => {
    const onClose = vi.fn();
    render(
      <FormDialog open onClose={onClose}>
        <SaveForm save={vi.fn()} />
      </FormDialog>
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Închide' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('lets go when a form swapped out mid-save leaves', async () => {
    const onClose = vi.fn();
    function Swapping() {
      const [shown, setShown] = useState(true);
      return (
        <FormDialog open onClose={onClose}>
          {shown ? (
            <SaveForm save={() => new Promise(() => undefined)} />
          ) : (
            <DialogContent data-testid="other-dialog">
              <DialogTitle>Altul</DialogTitle>
            </DialogContent>
          )}
          <button type="button" onClick={() => setShown(false)}>
            Schimbă
          </button>
        </FormDialog>
      );
    }
    render(<Swapping />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    // Outside the content, the modal dialog keeps pointer events off it.
    fireEvent.click(screen.getByRole('button', { name: 'Schimbă', hidden: true }));
    await waitFor(() => expect(screen.getByTestId('other-dialog')).toBeTruthy());
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

function setPhoneScreen(phone: boolean) {
  const media = window.matchMedia;
  vi.stubGlobal('matchMedia', (query: string) => ({
    ...media(query),
    matches: phone && query === '(width < 40rem)',
  }));
}

function Draft({ onUnmount }: { onUnmount?: () => void }) {
  useEffect(() => onUnmount, [onUnmount]);
  const [name, setName] = useState('');
  return (
    <FormDialogContent title="Zonă nouă">
      <input aria-label="Denumire" value={name} onChange={(event) => setName(event.target.value)} />
    </FormDialogContent>
  );
}

async function closeDuringTransition() {
  setPhoneScreen(true);
  const onUnmount = vi.fn();
  const onClose = vi.fn();
  const view = (open: boolean) => (
    <ResponsiveFormDialog open={open} onClose={onClose}>
      {open && <Draft key="new" onUnmount={onUnmount} />}
    </ResponsiveFormDialog>
  );
  const { rerender } = render(view(true));
  const user = userEvent.setup();
  await user.type(await screen.findByRole('textbox'), 'Atelier');
  const drawer = screen.getByRole('dialog');
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  // jsdom has no CSS transitions. Base UI waits for the popup's finite animations.
  const getAnimations = vi.fn(() => [{ finished }]);
  Object.defineProperty(drawer, 'getAnimations', { value: getAnimations });
  rerender(view(false));
  await waitFor(() => expect(getAnimations).toHaveBeenCalled());
  expect(drawer.hasAttribute('data-ending-style')).toBe(true);
  expect(screen.getByDisplayValue('Atelier')).toBeTruthy();
  expect(onUnmount).not.toHaveBeenCalled();
  return { finish, onUnmount, reopen: () => rerender(view(true)) };
}

it('keeps the form mounted until the drawer finishes sliding out', async () => {
  const { finish, onUnmount } = await closeDuringTransition();
  finish();
  await waitFor(() => expect(onUnmount).toHaveBeenCalledOnce());
  expect(screen.queryByDisplayValue('Atelier')).toBeNull();
});

it('starts a new draft when the same editor reopens during its exit transition', async () => {
  const { finish, reopen } = await closeDuringTransition();
  reopen();
  finish();
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('');
});

it('preserves the form draft when crossing the phone breakpoint in either direction', async () => {
  const media = window.matchMedia;
  const changes = new EventTarget();
  let phone = false;
  vi.stubGlobal('matchMedia', (query: string) =>
    query === '(width < 40rem)'
      ? {
          get matches() {
            return phone;
          },
          addEventListener: changes.addEventListener.bind(changes),
          removeEventListener: changes.removeEventListener.bind(changes),
        }
      : media(query)
  );
  const onClose = vi.fn();
  render(
    <ResponsiveFormDialog open onClose={onClose}>
      <Draft />
    </ResponsiveFormDialog>
  );
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox'), 'Atelier');
  for (const kind of ['drawer', 'dialog']) {
    act(() => {
      phone = kind === 'drawer';
      changes.dispatchEvent(new Event('change'));
    });
    expect((await screen.findByRole('dialog')).dataset.slot).toBe(`${kind}-content`);
    expect(screen.getByDisplayValue('Atelier')).toBeTruthy();
  }
  expect(onClose).not.toHaveBeenCalled();
});

it('lets Escape close a Radix popover without dismissing the drawer underneath', async () => {
  setPhoneScreen(true);
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(
    <ResponsiveFormDialog open onClose={onClose}>
      <FormDialogContent title="Zonă nouă">
        <Popover modal>
          <PopoverTrigger>Alege denumirea</PopoverTrigger>
          <PopoverContent>
            <input aria-label="Caută" />
          </PopoverContent>
        </Popover>
      </FormDialogContent>
    </ResponsiveFormDialog>
  );

  await user.click(await screen.findByRole('button', { name: 'Alege denumirea' }));
  await screen.findByRole('textbox');
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  expect(onClose).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
});

describe.each([
  { phone: false, kind: 'dialog' },
  { phone: true, kind: 'drawer' },
])('ResponsiveFormDialog as a $kind', ({ phone, kind }) => {
  it.each(['Escape', 'Închide', 'Renunță', 'backdrop'])(
    'confirms a dirty dismissal via %s and keeps the draft on cancel',
    async (action) => {
      setPhoneScreen(phone);
      const user = userEvent.setup();
      const onClose = vi.fn();
      function Editor() {
        const [name, setName] = useState('');
        return (
          <ResponsiveFormDialog open onClose={onClose}>
            <FormDialogContent title="Zonă nouă" dirty={name !== ''} footer={<FormDialogCancel />}>
              <input
                aria-label="Denumire"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </FormDialogContent>
          </ResponsiveFormDialog>
        );
      }
      render(<Editor />);
      await user.type(await screen.findByRole('textbox'), 'Atelier');
      const dialog = screen.getByRole('dialog');
      if (action === 'Escape') await user.keyboard('{Escape}');
      else if (action === 'backdrop')
        await user.click(document.querySelector(`[data-slot="${kind}-overlay"]`)!);
      else await user.click(screen.getByRole('button', { name: action }));
      await user.click(await screen.findByRole('button', { name: 'Rămâi' }));
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      expect(screen.getByDisplayValue('Atelier')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Renunță' }));
      await user.click(await screen.findByRole('button', { name: 'Închide fără salvare' }));
      expect(onClose).toHaveBeenCalledOnce();
    }
  );

  it('lets a successful submit close a dirty form directly', async () => {
    setPhoneScreen(phone);
    const user = userEvent.setup();
    function Editor() {
      const [open, setOpen] = useState(true);
      const close = () => setOpen(false);
      return (
        <ResponsiveFormDialog open={open} onClose={close}>
          {open && (
            <FormDialogContent
              title="Zonă nouă"
              dirty
              form={{
                onSubmit: (event) => {
                  event.preventDefault();
                  close();
                },
              }}
              footer={<Button type="submit">Salvează</Button>}
            >
              <input defaultValue="Atelier" />
            </FormDialogContent>
          )}
        </ResponsiveFormDialog>
      );
    }
    render(<Editor />);
    await user.click(await screen.findByRole('button', { name: 'Salvează' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByTestId('discard-changes-dialog')).toBeNull();
  });

  it('keeps the title and actions outside the scrolling body and guards dismissal during a save', async () => {
    setPhoneScreen(phone);
    const onClose = vi.fn();
    const view = (saving: boolean) => (
      <ResponsiveFormDialog open onClose={onClose}>
        <FormDialogContent
          title="Zonă nouă"
          description="Atelier"
          dirty={saving}
          saving={saving}
          className="sm:max-w-3xl"
          footer={<Button>Adaugă zona</Button>}
        >
          <input aria-label="Denumire" />
        </FormDialogContent>
      </ResponsiveFormDialog>
    );
    const { rerender } = render(view(true));
    const dialog = await screen.findByRole('dialog', { name: 'Zonă nouă', description: 'Atelier' });
    expect(dialog.dataset.slot).toBe(`${kind}-content`);
    expect(dialog.querySelector(`[data-slot="${kind}-header"]`)?.textContent).toContain(
      'Zonă nouă'
    );
    expect(dialog.querySelector(`[data-slot="${kind}-body"] input`)).toBeTruthy();
    expect(dialog.querySelector(`[data-slot="${kind}-footer"]`)?.textContent).toContain(
      'Adaugă zona'
    );
    if (phone) expect(dialog.querySelector('[data-slot=drawer-handle]')).toBeTruthy();
    else expect(dialog.classList.contains('sm:max-w-3xl')).toBe(true);

    const user = userEvent.setup();
    const overlay = document.querySelector(`[data-slot="${kind}-overlay"]`)!;
    await user.keyboard('{Escape}');
    await user.click(overlay);
    const close = screen.queryByRole('button', { name: 'Închide' });
    if (phone) expect(close?.hasAttribute('disabled')).toBe(true);
    else expect(close).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    expect(screen.queryByTestId('discard-changes-dialog')).toBeNull();
    rerender(view(false));
    await user.click(screen.getByRole('button', { name: 'Închide' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('useCloseGuard', () => {
  it('cancels a close it refuses, so a swiped drawer settles back open', async () => {
    const onClose = vi.fn();
    const cancel = vi.fn();
    function Probe() {
      const { savingRef, onOpenChange } = useCloseGuard(onClose);
      function close(saving: boolean) {
        savingRef.current = saving;
        onOpenChange(false, { cancel });
      }
      return (
        <>
          <button type="button" onClick={() => close(true)}>
            În lucru
          </button>
          <button type="button" onClick={() => close(false)}>
            Liber
          </button>
        </>
      );
    }
    render(<Probe />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'În lucru' }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Liber' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

it('refuses to run outside a guard', () => {
  function Loose() {
    useHoldOpen(false);
    return null;
  }
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(() => render(<Loose />)).toThrow(/FormDialog/);
  vi.mocked(console.error).mockRestore();
});
