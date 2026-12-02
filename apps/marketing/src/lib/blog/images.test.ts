import { describe, expect, it } from 'vitest';

import { fitWidths, photoProvider } from './images';

describe('photoProvider', () => {
  it('names the photo library from the address of the photo page', () => {
    expect(photoProvider('https://pixabay.com/photos/fire-extinguisher-123/')).toBe('Pixabay');
    expect(photoProvider('https://www.pexels.com/photo/files-123/')).toBe('Pexels');
    expect(photoProvider('https://unsplash.com/photos/abc')).toBe('Unsplash');
    expect(photoProvider('https://example.ro/poza')).toBe('example.ro');
  });
});

describe('fitWidths', () => {
  it('never asks for a rendition wider than the source', () => {
    expect(fitWidths([640, 960, 1280, 1920], 1280)).toEqual([640, 960, 1280]);
    expect(fitWidths([640, 960, 1280, 1920], 1100)).toEqual([640, 960, 1100]);
    expect(fitWidths([640, 960], 4000)).toEqual([640, 960]);
  });
});
