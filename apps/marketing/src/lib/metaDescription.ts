/** Bing Webmaster Tools reports an indexed page whose description falls outside these lengths. */
export const metaDescriptionLength = { min: 25, max: 160 } as const;

export function checkMetaDescription(description: string, path: string): void {
  const { min, max } = metaDescriptionLength;
  const { length } = description;
  if (length < min || length > max) {
    throw new Error(
      `The meta description of ${path} has ${length} characters; it needs ${min} to ${max}: "${description}"`
    );
  }
}
