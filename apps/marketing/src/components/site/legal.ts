/**
 * While `filled` is false the pages highlight these values and show a note that they are
 * placeholders. Optional fields left empty are omitted from the text.
 */
export const legalEntity = {
  filled: true,
  name: 'Casapu Mircea-Adrian PFA',
  /** Registrul Comerțului number (F… for a PFA, J… for an SRL). */
  registry: 'F2026037073000',
  cui: 'RO55293439',
  /** Empty omits the "cu sediul în" clause. */
  address: '',
  /** Empty falls back to the operator's seat. */
  city: 'Timișoara',
  emailProvider: 'Resend (Plus Five Five, Inc.)',
};

/** The day each text last changed: shown on the page and sent to search engines in the sitemap. */
export const legalUpdated = {
  '/termeni/': '2026-12-21',
  '/confidentialitate/': '2026-12-21',
  '/prelucrare-date/': '2026-12-10',
};
