import { z } from 'zod';

export const claimVerdictSchema = z.enum(['supported', 'dated', 'unsupported', 'wrong']);

export const reviewSchema = z.object({
  claims: z.array(
    z.object({
      claim: z.string(),
      verdict: claimVerdictSchema,
      article: z.string(),
      quote: z.string(),
      note: z.string(),
    })
  ),
  language: z.array(
    z.object({
      text: z.string(),
      problem: z.string(),
      suggestion: z.string(),
    })
  ),
});

export type Review = z.infer<typeof reviewSchema>;
export type Claim = Review['claims'][number];

export const flaggedClaims = (review: Review) =>
  review.claims.filter((claim) => claim.verdict === 'unsupported' || claim.verdict === 'wrong');

export const datedClaims = (review: Review) =>
  review.claims.filter((claim) => claim.verdict === 'dated');

export function reviewUser(input: { law: string; brief: string; draft: string }) {
  return [
    '<law>',
    input.law,
    '</law>',
    '',
    '<brief>',
    input.brief,
    '</brief>',
    '',
    '<draft>',
    input.draft.trim(),
    '</draft>',
  ].join('\n');
}

export function revisionFindings(review: Review, mechanical: string[]) {
  const lines: string[] = [];
  const flagged = flaggedClaims(review);
  if (flagged.length > 0) {
    lines.push('## Claims the law does not support', '');
    for (const claim of flagged) {
      const where = claim.article ? ` (${claim.article})` : '';
      lines.push(
        `- ${claim.verdict.toUpperCase()}${where}: „${claim.claim}”. ${claim.note}`.trim()
      );
      if (claim.quote) lines.push(`  The law says: „${claim.quote}”`);
    }
    lines.push('');
  }
  if (review.language.length > 0) {
    lines.push('## Romanian errors', '');
    for (const finding of review.language) {
      lines.push(`- „${finding.text}”: ${finding.problem} Better: „${finding.suggestion}”`);
    }
    lines.push('');
  }
  if (mechanical.length > 0) {
    lines.push('## Format problems', '');
    for (const problem of mechanical) lines.push(`- ${problem}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}
