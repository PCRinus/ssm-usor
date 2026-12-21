import { z } from 'zod';

import {
  defaultPageSize,
  listSearchMaxLength,
  maxPageSize,
  pageBounds,
  pageCount,
  type PageMeta,
  pageRange,
  searchTerms,
  type SortOrder,
  sortOrders,
} from './list-paging';

export {
  defaultPageSize,
  listSearchMaxLength,
  maxPageSize,
  pageBounds,
  pageCount,
  type PageMeta,
  pageRange,
  searchTerms,
  type SortOrder,
  sortOrders,
};

export const sortOrderSchema = z.enum(sortOrders);

// Query parameters arrive as strings; coercion keeps the OpenAPI document numeric.
export function listQuerySchema<const Keys extends readonly [string, ...string[]]>(
  sortKeys: Keys,
  defaultSort: Keys[number]
) {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(maxPageSize).default(defaultPageSize),
    sort: z.enum(sortKeys).default(defaultSort),
    order: sortOrderSchema.default('asc'),
  });
}

export const listSearchSchema = z.string().trim().max(listSearchMaxLength);

// One value arrives as a string and a repeated parameter as an array.
export const repeatedQueryValue = <Value extends z.ZodType>(value: Value) =>
  z.preprocess(
    (input) => (typeof input === 'string' ? [input] : input),
    z.array(value).min(1).max(50)
  );

export function pageSchema<Item extends z.ZodType>(item: Item) {
  return z.object({
    items: z.array(item),
    page: z.int().min(1),
    pageSize: z.int().min(1).max(maxPageSize),
    total: z.int().min(0),
  });
}
