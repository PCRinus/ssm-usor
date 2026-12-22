import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

import type { Locale } from '@/app/i18n';

export async function chooseLanguage(
  person: UserEvent,
  locale: Locale,
  container: HTMLElement = document.body
) {
  await person.click(within(container).getByTestId('language'));
  await person.click(await screen.findByTestId(`language-${locale}`));
}
