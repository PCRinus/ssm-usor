import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DocumentFieldsNote, Field, FieldMark } from './form-field';

describe('field requirements', () => {
  it('names the document even with a validation error, without requiring the value to save', () => {
    render(
      <Field
        id="route"
        label="Traseul"
        mark={{ for: 'ssmSheet' }}
        error={{ type: 'maxLength', message: 'Prea lung.' }}
      >
        <input id="route" aria-describedby="route-error" />
      </Field>
    );
    const input = screen.getByRole('textbox', {
      name: /Traseul.*pentru fișa de instruire individuală SSM/,
    });
    expect(input.hasAttribute('required')).toBe(false);
    expect(input.hasAttribute('aria-required')).toBe(false);
    expect(screen.getByRole('alert').textContent).toBe('Prea lung.');
  });

  it('names an obligation once on a group and explains stars only when used', () => {
    const { rerender } = render(<DocumentFieldsNote />);
    expect(screen.queryByText(/steluță/)).toBeNull();
    rerender(
      <>
        <DocumentFieldsNote required />
        <fieldset>
          <legend>
            Contact
            <FieldMark mark={{ for: 'agreement' }} />
          </legend>
        </fieldset>
      </>
    );
    expect(screen.getByText(/steluță/)).toBeTruthy();
    expect(screen.getByRole('group', { name: /Contact.*actul adițional/ })).toBeTruthy();
  });
});
