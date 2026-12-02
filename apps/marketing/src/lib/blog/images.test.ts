import { describe, expect, it } from 'vitest';

import { fitWidths, photoCredit, photoProvider } from './images';

describe('photoProvider', () => {
  it('names the photo library from the address of the photo page', () => {
    expect(photoProvider('https://pixabay.com/photos/fire-extinguisher-123/')).toBe('Pixabay');
    expect(photoProvider('https://www.pexels.com/photo/files-123/')).toBe('Pexels');
    expect(photoProvider('https://unsplash.com/photos/abc')).toBe('Unsplash');
    expect(photoProvider('https://example.ro/poza')).toBe('example.ro');
  });
});

describe('photoCredit', () => {
  it('names the author and the site the photo comes from', () => {
    expect(
      photoCredit({ credit: 'Firmbee', sourceUrl: 'https://pixabay.com/photos/clipboard-4083472/' })
    ).toEqual({ author: 'Firmbee', source: 'Pixabay' });
    expect(
      photoCredit({ credit: ' Ana Pop ', sourceUrl: 'https://unsplash.com/photos/abc' })
    ).toEqual({ author: 'Ana Pop', source: 'Unsplash' });
  });

  it('drops an author named after a photo site, so the credit names only the real source', () => {
    for (const credit of ['Pexels', 'pixabay', ' UNSPLASH ']) {
      expect(
        photoCredit({ credit, sourceUrl: 'https://pixabay.com/photos/archive-1850170/' })
      ).toEqual({ author: null, source: 'Pixabay' });
    }
    expect(
      photoCredit({ credit: 'Pixabay', sourceUrl: 'https://unsplash.com/photos/abc' })
    ).toEqual({ author: null, source: 'Unsplash' });
  });

  it('keeps an author whose name only contains a photo site', () => {
    expect(
      photoCredit({ credit: 'Pexels Fan', sourceUrl: 'https://pixabay.com/photos/x-1/' })
    ).toEqual({ author: 'Pexels Fan', source: 'Pixabay' });
  });

  it('falls back to the host for a site it does not know', () => {
    expect(photoCredit({ credit: 'Ion', sourceUrl: 'https://www.example.ro/poza' })).toEqual({
      author: 'Ion',
      source: 'example.ro',
    });
  });
});

describe('fitWidths', () => {
  it('never asks for a rendition wider than the source', () => {
    expect(fitWidths([640, 960, 1280, 1920], 1280)).toEqual([640, 960, 1280]);
    expect(fitWidths([640, 960, 1280, 1920], 1100)).toEqual([640, 960, 1100]);
    expect(fitWidths([640, 960], 4000)).toEqual([640, 960]);
  });
});
