import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { Picker } from './picker';

it('opens as a sheet on a phone and gives the focus back to its button', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(width < 40rem)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const person = userEvent.setup();
  const onChoose = vi.fn();
  render(
    <Picker
      look="pill"
      testId="size"
      label="Size: Small"
      title="Choose the size"
      subtitle="Any of them"
      options={[
        { value: 'small', label: 'Small' },
        { value: 'large', label: 'Large' },
      ]}
      value="small"
      onChoose={onChoose}
    >
      Small
    </Picker>
  );

  await person.click(screen.getByRole('button', { name: 'Size: Small' }));
  expect(await screen.findByRole('dialog', { name: 'Choose the size' })).toBeTruthy();
  await person.click(screen.getByRole('button', { name: 'Large' }));

  expect(onChoose).toHaveBeenCalledWith('large');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Size: Small' }));
});
