import { readCookieAnswer, saveCookieAnswer } from './cookieAnswer';

const phone = '(max-width: 760px)';

/**
 * Asks when `ask` is set and there is no answer yet. The footer's button opens the card either
 * way, with the present answer marked.
 */
export function startCookieCard(options: { ask: boolean; onAnswer: (accepted: boolean) => void }) {
  const card = document.querySelector<HTMLElement>('[data-cookie-card]');
  if (!card) return;
  const answers = [...card.querySelectorAll<HTMLButtonElement>('[data-cookie-answer]')];
  const close = card.querySelector<HTMLButtonElement>('[data-cookie-close]')!;
  const reopen = document.querySelector<HTMLButtonElement>('[data-cookie-open]');

  const show = (reopened: boolean, answer?: boolean) => {
    for (const button of answers) {
      if (answer === undefined) button.removeAttribute('aria-pressed');
      else button.setAttribute('aria-pressed', String((button.value === 'yes') === answer));
    }
    // The first time there is nothing to close: it would be neither yes nor no.
    close.hidden = !reopened;
    card.hidden = false;
  };
  const hide = () => {
    card.hidden = true;
    if (!close.hidden) reopen?.focus({ preventScroll: true });
  };

  for (const button of answers) {
    button.addEventListener('click', async () => {
      const accepted = button.value === 'yes';
      hide();
      // Saved first: the analytics may be starting at this very moment and reads the saved answer.
      await saveCookieAnswer(accepted).catch(() => undefined);
      options.onAnswer(accepted);
    });
  }
  close.addEventListener('click', hide);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !close.hidden) hide();
  });
  reopen?.addEventListener('click', async () => {
    show(true, await readCookieAnswer().catch(() => undefined));
    card.focus();
  });

  if (!options.ask) return;
  const ask = async () => {
    const answered = await readCookieAnswer().then(
      (answer) => answer !== undefined,
      () => true
    );
    if (!answered && card.hidden) show(false);
  };
  // On a phone the card covers the page's main buttons, so it waits until the visitor moves on.
  const waits =
    matchMedia(phone).matches &&
    window.scrollY === 0 &&
    document.documentElement.scrollHeight > window.innerHeight;
  if (waits) window.addEventListener('scroll', () => void ask(), { once: true, passive: true });
  else void ask();
}
