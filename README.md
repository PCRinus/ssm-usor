# SSM Ușor

A product concept for a multi-client SaaS operating system for Romanian external SSM services.

Start with the [working product scope](docs/product-scope.md).

The [pre-launch go-to-market validation plan](docs/go-to-market-validation.md) defines the landing page, provider acquisition channels, and paid-validation gates.

The [technical architecture](docs/technical-architecture.md) records the proposed Astro/React/TypeScript monorepo, application boundaries, rendering strategy, and staged implementation path.

[ADR 001](docs/architecture/adr-001-web-applications-and-cloudflare.md) records the accepted decision to use a static Astro marketing site, a client-only React/Vite dashboard, a shared Worker API, and Cloudflare-first deployment.

[ADR 002](docs/architecture/adr-002-transactional-email.md) records how transactional email is sent: an internal mail Worker with React Email templates, Resend as the provider, and a double opt-in waitlist.

The [deployment guide](docs/deployment.md) covers the public Cloudflare marketing site,
required GitHub secrets, and local Wrangler commands.

The [application deployment guide](docs/app-deployment.md) covers selective, automatic API and SPA
releases to `api.ssmusor.ro` and `app.ssmusor.ro`.

The [CI/CD guide](docs/ci-cd.md) explains change selection, build artifacts, Turbo caching,
and recovery from failed deployments.

See the [mail Worker guide](docs/mail.md) for email templates, the preview server, and the Resend setup.

See the [API client guide](docs/api-client.md) for OpenAPI generation, Orval, and `VITE_API_URL`.

See the [development admin guide](docs/development-admin.md) for local login credentials and `pnpm seed`.

See [local Supabase development](docs/local-development.md) to run Auth and Postgres with
Docker, seed a local user, and connect the SPA/API without using the hosted project.

## Workspace

The pnpm/Turborepo workspace contains:

- `apps/marketing` — the static Astro acquisition site and landing-page concepts;
- `apps/help` — the members' help site, Starlight at `help.ssmusor.ro` ([ADR 028](docs/architecture/adr-028-help-site.md));
- `apps/app` — the client-only React/Vite application shell;
- `apps/portal` — the participants' portal, a second React/Vite SPA ([guide](docs/portal.md));
- `apps/admin` — the platform owner's admin area, a React/Vite SPA behind Cloudflare Access ([guide](docs/admin.md));
- `apps/api` — the Cloudflare Worker API;
- `apps/mail` — the internal Worker that renders and sends email;
- `apps/sms` — the internal Worker that sends text messages through Twilio ([guide](docs/sms.md));
- `apps/database-backup` — the encrypted export and [isolated restore drill](docs/database-backup.md). No workflow deploys it.
- `apps/pdf` — the internal Worker that turns a Word file into a PDF, with its container ([guide](docs/pdf.md));
- `packages/contracts` — runtime schemas and shared transport types.
- `packages/api-http` — the fetch adapter both SPAs' generated API clients call;
- `packages/spa-runtime` — the session store, auth context, captcha hook, query defaults and route-guard refresh the app, portal and admin SPAs share;
- `packages/design-tokens` — shared brand colors, typography, radii, and Tailwind theme;
- `packages/help-topics` — the help topics the app links to, generated from the articles (`pnpm generate:help-topics`);
- `packages/ui` — shared shadcn React primitives and the Tailwind CSS entry point.

See [shared UI and styling](docs/shared-ui.md) for component imports, Astro usage, and adding
components with `pnpm ui:add <component>`.

See [dashboard setup and authentication](docs/app.md) for Supabase browser configuration,
routes, session handling, and tests.

See [API setup and authentication](docs/api.md) for the Hono Worker, local Supabase bindings,
bearer-token verification, and the `/health` and `/me` routes.

Use Node.js 24 or newer. The `.nvmrc` tracks the Node 24 major line, so with nvm run `nvm use`, then:

```bash
pnpm install
pnpm dev:marketing
pnpm preview:marketing
```

`pnpm install` installs the Git hooks. After pulling a change to [Lefthook](lefthook.yml),
run `pnpm exec lefthook install` to refresh them. The `commit-msg` hook checks the
[commit subject format](AGENTS.md#commits) and leaves the body untouched.

The landing page is served at `http://localhost:4321/`. Its copy lives in
`apps/marketing/src/components/site/copy.ts`; the page, shared header, footer and legal-page
shell are under `apps/marketing/src/components/site/`, with tokens in `src/styles/flux.css` and
the layout in `src/layouts/FluxLayout.astro`. The terms (`/termeni/`) and privacy
(`/confidentialitate/`) pages use the same shell, and the operator's details come from
`src/components/site/legal.ts`. Fonts load from Google Fonts. Common commands:

```bash
pnpm dev
pnpm typecheck
pnpm build
pnpm lint
pnpm deploy:dry-run
```

The three `deploy:*` scripts publish the corresponding application with Wrangler after Cloudflare authentication and domain configuration are in place.

## License

The source is public, but SSM Ușor is not open source. It is licensed under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md): you may read, run, change and share it for
personal, research, educational and other noncommercial purposes, but not use it in a
commercial product or service. For a commercial license, write to contact@ssmusor.ro.
