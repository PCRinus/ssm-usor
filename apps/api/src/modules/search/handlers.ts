import type { RouteHandler } from '@hono/zod-openapi';
import {
  clientSearchTerms,
  type SearchResponse,
  searchResponseSchema,
  searchTerms,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import { createDataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import type { searchRoute } from './routes';

const emptyResults: SearchResponse = {
  clients: { items: [], more: false },
  offers: { items: [], more: false },
  employees: { items: [], more: false },
};

const rpcClientRowSchema = z.object({
  id: z.uuid(),
  legal_name: z.string(),
  cui: z.string(),
  vat_payer: z.boolean(),
  locality: z.string().nullable(),
  current_employee_count: z.int().min(0),
  archived: z.boolean(),
});

const rpcOfferRowSchema = z.object({
  id: z.uuid(),
  legal_name: z.string(),
  cui: z.string(),
  vat_payer: z.boolean(),
  locality: z.string().nullable(),
  archived: z.boolean(),
});

const rpcEmployeeRowSchema = z.object({
  id: z.uuid(),
  client_id: z.uuid(),
  client_legal_name: z.string(),
  last_name: z.string(),
  first_name: z.string(),
  job_title: z.string(),
  employee_number: z.string().nullable(),
  former: z.boolean(),
  client_archived: z.boolean(),
});

function rpcGroupSchema<Row extends z.ZodType>(row: Row) {
  return z.object({
    items: z.array(row),
    more: z.boolean(),
  });
}

const rpcResultSchema = z.object({
  clients: rpcGroupSchema(rpcClientRowSchema),
  offers: rpcGroupSchema(rpcOfferRowSchema),
  employees: rpcGroupSchema(rpcEmployeeRowSchema),
});

export const search: RouteHandler<typeof searchRoute, ApiEnv> = async (c) => {
  const { q } = c.req.valid('query');
  const clientTerms = clientSearchTerms(q);
  const employeeTerms = searchTerms(q);
  if (clientTerms.length === 0 && employeeTerms.length === 0) {
    return c.json(emptyResults, 200);
  }
  const { data, error } = await createDataClient(c).rpc('search_records', {
    p_client_terms: clientTerms,
    p_employee_terms: employeeTerms,
  });
  if (error) throw fromDatabaseError(error, 'search records');
  const raw = rpcResultSchema.parse(data);
  const response = searchResponseSchema.parse({
    clients: {
      items: raw.clients.items.map((row) => ({
        id: row.id,
        legalName: row.legal_name,
        cui: row.cui,
        vatPayer: row.vat_payer,
        locality: row.locality,
        currentEmployeeCount: row.current_employee_count,
        archived: row.archived,
      })),
      more: raw.clients.more,
    },
    offers: {
      items: raw.offers.items.map((row) => ({
        id: row.id,
        legalName: row.legal_name,
        cui: row.cui,
        vatPayer: row.vat_payer,
        locality: row.locality,
        archived: row.archived,
      })),
      more: raw.offers.more,
    },
    employees: {
      items: raw.employees.items.map((row) => ({
        id: row.id,
        clientId: row.client_id,
        clientLegalName: row.client_legal_name,
        lastName: row.last_name,
        firstName: row.first_name,
        jobTitle: row.job_title,
        employeeNumber: row.employee_number,
        former: row.former,
        clientArchived: row.client_archived,
      })),
      more: raw.employees.more,
    },
  });
  return c.json(response, 200);
};
