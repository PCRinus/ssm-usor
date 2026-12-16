import { EventType, IncrementalSource, record } from 'posthog-js/rrweb';
import { afterEach, describe, expect, it } from 'vitest';

import { replayPrivacy } from './replay';

afterEach(() => {
  document.body.replaceChildren();
});

describe('replay privacy', () => {
  const { maskAttributeFn } = replayPrivacy();

  it.each([
    ['title', 'Ion Pop'],
    ['alt', 'Fotografia fisa-ion-pop.jpg'],
    ['aria-label', 'Semnează fișa lui Ion Pop'],
    ['aria-valuetext', 'Ion Pop'],
    ['placeholder', 'Ion Pop'],
    ['value', '0722 123 456'],
    ['data-value', 'Ion Pop'],
    ['download', 'Fișa Ion Pop.pdf'],
    ['href', '/angajati/employee-id?q=ion#pop'],
    ['href', 'https://api.ssmusor.ro/files/download?token=abc'],
    ['src', 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
    ['src', '/assets/file.pdf?secret=abc'],
    ['rr_src', 'https://other.example/embed?token=abc'],
    ['data', '/files/private.pdf'],
    ['srcset', '/files/private.jpg 1x'],
  ])('masks %s carrying private data (%s)', (name, value) => {
    expect(maskAttributeFn(name, value)).toBe('*'.repeat(value.length));
  });

  it.each([
    ['class', 'flex items-center'],
    ['style', '--header-height: 4rem;'],
    ['role', 'dialog'],
    ['data-state', 'open'],
    ['href', '/assets/index-DMOD9hrb.css'],
    ['src', '/brand/logo.svg'],
  ])('keeps %s for replay layout', (name, value) => {
    expect(maskAttributeFn(name, value)).toBe(value);
  });

  it('uses the field policy for form values and their options only', () => {
    document.body.innerHTML = '<input><select><option></option></select><div></div>';
    const { maskAttributeFn } = replayPrivacy((value, field) =>
      field.matches('input, select') ? value : 'unexpected'
    );
    for (const tag of ['input', 'select', 'option']) {
      const field = document.querySelector(tag)!;
      expect(maskAttributeFn('value', 'Sudor', field)).toBe('Sudor');
      expect(maskAttributeFn('data-value', 'Sudor', field)).toBe('*****');
    }
    expect(maskAttributeFn('value', 'Sudor', document.querySelector('div')!)).toBe('*****');
  });

  it.each([
    'type="file"',
    'type="hidden"',
    'type="password"',
    'data-rr-is-password',
    'autocomplete="current-password"',
  ])('cannot opt %s fields into clear text', (attribute) => {
    document.body.innerHTML = `<input ${attribute}>`;
    const field = document.querySelector('input')!;
    const policy = replayPrivacy((value) => value);

    expect(policy.maskInputFn('Secret', field)).toBe('******');
    expect(policy.maskAttributeFn('value', 'Secret', field)).toBe('******');
  });

  it('redacts selected filenames in the recorder event stream', () => {
    document.body.innerHTML = '<input type="file"><input type="hidden" value="HiddenValue">';
    const file = document.querySelector('input')!;
    const events: unknown[] = [];
    const edits: string[] = [];
    const stop = record({
      ...replayPrivacy(),
      emit(event) {
        events.push(event);
        if (
          event.type === EventType.IncrementalSnapshot &&
          event.data.source === IncrementalSource.Input
        ) {
          edits.push(event.data.text);
        }
      },
    });

    try {
      const path = 'C:\\fakepath\\Ion-Pop.pdf';
      Object.defineProperty(file, 'value', { value: path });
      file.dispatchEvent(new Event('input', { bubbles: true }));
      expect(edits).toContain('*'.repeat(path.length));
      expect(JSON.stringify(events)).not.toMatch(/Ion-Pop|HiddenValue/);
    } finally {
      stop?.();
    }
  });

  it('excludes the state of checkboxes inside a blocked question', async () => {
    document.body.innerHTML = '<div data-no-replay><input type="checkbox" value="Answer"></div>';
    const events: unknown[] = [];
    const stop = record({
      ...replayPrivacy(),
      emit(event) {
        events.push(event);
      },
    });
    try {
      const field = document.querySelector('input')!;
      field.click();
      field.setAttribute('data-checked', 'ChosenAnswer');
      await Promise.resolve();
      expect(field.checked).toBe(true);
      expect(events).toContainEqual(expect.objectContaining({ type: EventType.FullSnapshot }));
      expect(JSON.stringify(events)).not.toMatch(/Answer|isChecked|checkbox/);
    } finally {
      stop?.();
    }
  });
});
