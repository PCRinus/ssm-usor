import { describe, expect, it } from 'vitest';

import { maskPortalText, portalReplay } from './posthog';

describe('session replay', () => {
  it('only shows reviewed text on the marked element, with personal identifiers removed', () => {
    const label = document.createElement('p');
    label.setAttribute('data-replay-copy', '');
    const name = document.createElement('span');
    label.append(name);

    expect(maskPortalText('Contul meu', label)).toBe('Contul meu');
    expect(maskPortalText('Ana Pop', name)).toBe('*** ***');
    expect(maskPortalText('Cod 123456')).toBe('*** ******');
    expect(maskPortalText('Sună la 0721 234 567 sau scrie la ana@example.org', label)).toBe(
      'Sună la **** *** *** sau scrie la ***************'
    );
  });

  it('records with the shared file and attribute protections', () => {
    expect(portalReplay).toMatchObject({
      maskTextSelector: '*',
      maskTextFn: maskPortalText,
      sampling: { mousemove: false },
      maskAllInputs: false,
      maskInputOptions: { file: true, hidden: true, text: true },
    });
    const field = document.createElement('input');
    field.type = 'file';
    expect(portalReplay.maskInputFn('Ion.pdf', field)).toBe('*******');
    expect(portalReplay.maskAttributeFn('value', 'Ion.pdf', field)).toBe('*******');
  });
});
