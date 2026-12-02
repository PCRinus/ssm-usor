const providers: Record<string, string> = {
  'pixabay.com': 'Pixabay',
  'pexels.com': 'Pexels',
  'unsplash.com': 'Unsplash',
};

export function photoProvider(sourceUrl: string): string {
  const host = new URL(sourceUrl).hostname.replace(/^www\./, '');
  return providers[host] ?? host;
}

const providerNames = new Set(Object.values(providers).map((name) => name.toLowerCase()));

// A Pixabay account may be named after a photo site (one is called „Pexels”), and naming it as the
// author would read as if the photo came from that site.
export function photoCredit(image: { credit: string; sourceUrl: string }): {
  author: string | null;
  source: string;
} {
  const author = image.credit.trim();
  return {
    author: providerNames.has(author.toLowerCase()) ? null : author,
    source: photoProvider(image.sourceUrl),
  };
}

// Stock photos arrive at their provider's size (Pixabay's are 1280 px wide); a wider rendition
// would only be an upscaled, blurrier copy of the same pixels.
export function fitWidths(wanted: readonly number[], sourceWidth: number): number[] {
  const fitting = wanted.filter((width) => width < sourceWidth);
  return fitting.length === wanted.length ? fitting : [...fitting, sourceWidth];
}
