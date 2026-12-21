export const defaultPageSize = 25;
export const maxPageSize = 100;

export const sortOrders = ['asc', 'desc'] as const;
export type SortOrder = (typeof sortOrders)[number];

export const listSearchMaxLength = 100;

// Lowercase and without diacritics, as the database's unaccent() leaves a name. Splitting on
// anything but letters and digits also keeps PostgREST's filter syntax out of the terms.
export function searchTerms(q: string | undefined) {
  return (q ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

// Zero-based inclusive row range for a page, as PostgREST expects it.
export function pageRange(page: number, pageSize: number) {
  const from = (page - 1) * pageSize;
  return { from, to: from + pageSize - 1 };
}

export function pageCount({ pageSize, total }: PageMeta) {
  return Math.max(1, Math.ceil(total / pageSize));
}

// "1–25 din 120" style bounds for a pager; both are zero when the page is empty.
export function pageBounds({ page, pageSize, total }: PageMeta) {
  if (total === 0) return { first: 0, last: 0 };
  const first = (page - 1) * pageSize + 1;
  return { first, last: Math.min(first + pageSize - 1, total) };
}
