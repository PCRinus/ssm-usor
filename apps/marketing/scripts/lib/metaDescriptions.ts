/** Bing Webmaster Tools reports an indexed page whose description falls outside these lengths. */
const limits = { min: 25, max: 160 };

export function metaContents(html: string, name: string): string[] {
  return [...html.matchAll(/<meta\s[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => tag.includes(` name="${name}"`))
    .map((tag) => /\scontent="([^"]*)"/.exec(tag)?.[1] ?? '');
}

function characters(value: string): number {
  return [...value.replace(/&(?:#\d+|#x[\da-f]+|[a-z]+);/gi, '_')].length;
}

export function metaDescriptionProblem(html: string): string | undefined {
  if (metaContents(html, 'robots').some((content) => content.includes('noindex'))) return undefined;
  const [description, ...others] = metaContents(html, 'description');
  if (description === undefined) return 'has no meta description';
  if (others.length) return 'has more than one meta description';
  const length = characters(description);
  if (length >= limits.min && length <= limits.max) return undefined;
  return `has a meta description of ${length} characters, outside ${limits.min}–${limits.max}: "${description}"`;
}
