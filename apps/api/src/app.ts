import { Scalar } from '@scalar/hono-api-reference';
import { actingAsHeader, type ApiErrorResponse, clientContractHeader } from '@ssm-usor/contracts';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { timing } from 'hono/timing';

import { checkClientContract } from './lib/client-contract';
import { allowedOrigins, type ApiEnv, marketingOrigin } from './lib/env';
import { ApiError, errorStatus, fromEngineError } from './lib/errors';
import { guardMessagesDuringImpersonation } from './lib/impersonation';
import { documentIdentityConflict, openApiConfig } from './lib/openapi';
import { authHooksRouter } from './modules/auth-hooks';
import { authLimitsRouter } from './modules/auth-limits';
import { billingRouter } from './modules/billing';
import { fromStripeError } from './modules/billing/stripe';
import { clientFilesRouter } from './modules/client-files';
import { clientsRouter } from './modules/clients';
import { companiesRouter } from './modules/companies';
import { contractReturnsRouter } from './modules/contract-returns';
import { dashboardRouter } from './modules/dashboard';
import { documentDataRouter } from './modules/document-data';
import { documentsRouter } from './modules/documents';
import { dutiesAcknowledgementsRouter } from './modules/duties-acknowledgements';
import { employeesRouter } from './modules/employees';
import { evacuationPlansRouter } from './modules/evacuation-plans';
import { evaluationProfilesRouter } from './modules/evaluation-profiles';
import { extrasRouter } from './modules/extras';
import { filesRouter } from './modules/files';
import { fireSafetyRouter } from './modules/fire-safety';
import { healthRouter } from './modules/health';
import { importsRouter } from './modules/imports';
import { instructionModulesRouter } from './modules/instruction-modules';
import { invitationsRouter } from './modules/invitations';
import { itmReportsRouter } from './modules/itm-reports';
import { jobPositionsRouter } from './modules/job-positions';
import { legislationRouter } from './modules/legislation';
import { meRouter } from './modules/me';
import { organizationRouter } from './modules/organization';
import { organizationExportsRouter } from './modules/organization-exports';
import { participantsRouter } from './modules/participants';
import { portalRouter } from './modules/portal';
import { protectiveEquipmentRouter } from './modules/protective-equipment';
import { radarRouter } from './modules/radar';
import { releasesRouter } from './modules/releases';
import { riskEvaluationsRouter } from './modules/risk-evaluations';
import { riskFactorSheetsRouter } from './modules/risk-factor-sheets';
import { riskSheetCopiesRouter } from './modules/risk-sheet-copies';
import { riskZonesRouter } from './modules/risk-zones';
import { searchRouter } from './modules/search';
import { serviceContractsRouter } from './modules/service-contracts';
import { setupRouter } from './modules/setup';
import { signingRouter } from './modules/signing';
import { testsRouter } from './modules/tests';
import { trainingsRouter } from './modules/trainings';
import { waitlistRouter } from './modules/waitlist';
import { workAccidentsRouter } from './modules/work-accidents';
import { createRouter } from './router';

// Every 5xx leaves a line, also from a path that does not log its cause. The ray id is the
// one the SPA reports for a failed request.
export const logServerErrors = createMiddleware<ApiEnv>(async (c, next) => {
  const started = Date.now();
  await next();
  if (c.res.status < 500) return;
  console.error(
    `${c.req.method} ${c.req.path} answered ${c.res.status} after ${Date.now() - started} ms (ray ${c.req.header('cf-ray') ?? 'none'})`
  );
});

export const noStore = createMiddleware<ApiEnv>(async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
});

export function errorResponse(thrown: Error, c: Context<ApiEnv>) {
  const error = fromStripeError(fromEngineError(thrown));
  if (error instanceof ApiError) {
    if (error.code === 'unauthorized') c.header('WWW-Authenticate', 'Bearer');
    return c.json(
      {
        error: error.code,
        message: error.message,
        ...(error.issues ? { issues: error.issues } : {}),
        ...(error.reason ? { reason: error.reason } : {}),
        ...(error.missing ? { missing: error.missing } : {}),
        ...error.extra,
      } satisfies ApiErrorResponse,
      errorStatus[error.code]
    );
  }

  console.error(`Unhandled API error: ${error.name}`);
  return c.json(
    {
      error: 'internal_error',
      message: 'An unexpected error occurred.',
    } satisfies ApiErrorResponse,
    500
  );
}

export function createApp() {
  const app = createRouter();

  app.use('*', logServerErrors);
  // Server-Timing on every answer: the whole request, and the token and membership checks
  // that precede every handler, so a slow page can be read apart in the browser's network tab.
  app.use('*', timing());
  app.use('*', noStore);
  app.use(
    '*',
    cors({
      origin: (origin, c) => {
        if (!origin) return null;
        // The waitlist form is the only thing the marketing site may call.
        const allowed =
          c.req.path === '/waitlist' ? [marketingOrigin(c.env)] : allowedOrigins(c.env);
        return allowed.includes(origin) ? origin : null;
      },
      allowHeaders: ['Authorization', 'Content-Type', clientContractHeader, actingAsHeader],
      exposeHeaders: ['cf-ray', 'Content-Disposition'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      maxAge: 600,
    })
  );
  app.use('*', checkClientContract);
  app.use('*', guardMessagesDuringImpersonation);

  app.route('/', healthRouter);
  app.route('/', meRouter);
  app.route('/', setupRouter);
  app.route('/', releasesRouter);
  app.route('/', dashboardRouter);
  app.route('/', clientsRouter);
  app.route('/', companiesRouter);
  app.route('/', employeesRouter);
  app.route('/', trainingsRouter);
  app.route('/', dutiesAcknowledgementsRouter);
  app.route('/', testsRouter);
  app.route('/', jobPositionsRouter);
  app.route('/', protectiveEquipmentRouter);
  app.route('/', instructionModulesRouter);
  app.route('/', riskEvaluationsRouter);
  app.route('/', riskFactorSheetsRouter);
  app.route('/', riskSheetCopiesRouter);
  app.route('/', riskZonesRouter);
  app.route('/', evacuationPlansRouter);
  app.route('/', evaluationProfilesRouter);
  app.route('/', documentDataRouter);
  app.route('/', fireSafetyRouter);
  app.route('/', documentsRouter);
  app.route('/', clientFilesRouter);
  app.route('/', filesRouter);
  app.route('/', importsRouter);
  app.route('/', serviceContractsRouter);
  app.route('/', radarRouter);
  app.route('/', searchRouter);
  app.route('/', contractReturnsRouter);
  app.route('/', organizationRouter);
  app.route('/', organizationExportsRouter);
  app.route('/', itmReportsRouter);
  app.route('/', billingRouter);
  app.route('/', extrasRouter);
  app.route('/', legislationRouter);
  app.route('/', invitationsRouter);
  app.route('/', participantsRouter);
  app.route('/', portalRouter);
  app.route('/', signingRouter);
  app.route('/', waitlistRouter);
  app.route('/', authHooksRouter);
  app.route('/', authLimitsRouter);
  app.route('/', workAccidentsRouter);

  app.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });
  const document = app.getOpenAPIDocument;
  app.getOpenAPIDocument = (...args) => documentIdentityConflict(document(...args));
  app.doc('/openapi.json', openApiConfig);
  app.get('/docs', Scalar({ url: '/openapi.json' }));

  app.notFound((c) =>
    c.json(
      {
        error: 'not_found',
        message: 'The requested API route does not exist.',
      } satisfies ApiErrorResponse,
      404
    )
  );

  app.onError(errorResponse);

  return app;
}
