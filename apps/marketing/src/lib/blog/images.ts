const providers: Record<string, string> = {
  'pixabay.com': 'Pixabay',
  'pexels.com': 'Pexels',
  'unsplash.com': 'Unsplash',
};

export function photoProvider(sourceUrl: string): string {
  const host = new URL(sourceUrl).hostname.replace(/^www\./, '');
  return providers[host] ?? host;
}

// Stock photos arrive at their provider's size (Pixabay's are 1280 px wide); a wider rendition
// would only be an upscaled, blurrier copy of the same pixels.
export function fitWidths(wanted: readonly number[], sourceWidth: number): number[] {
  const fitting = wanted.filter((width) => width < sourceWidth);
  return fitting.length === wanted.length ? fitting : [...fitting, sourceWidth];
}
