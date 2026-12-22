# ADR 053: The API checks access tokens itself

- Status: accepted
- Date: 2026-12-11
- Builds on [ADR 038](adr-038-admin-area.md) (the admin entrypoint, impersonation and the second factor).

## Context

Every authenticated request to the API asked Supabase Auth about its token (`getUser`): one round trip, about 45 ms on non-prod, before the request did anything. Most requests then made a second round trip to the database, `current_membership()`, to learn the caller's organization.

Both hosted projects and the local stack sign access tokens with ES256 and publish the public keys at `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` and the token issuer at `<SUPABASE_URL>/auth/v1/.well-known/openid-configuration`. Behind a Supabase custom domain (such as production's `https://auth.ssmusor.ro`), Supabase Auth still mints tokens with the project's canonical `.supabase.co` issuer, which the OpenID configuration publishes. A token lives one hour (`jwt_expiry = 3600`).

A signature check alone cannot tell that a token's session has ended. Signing out, or deleting the account, deletes the session in `auth.sessions`, but the token stays valid until it expires. `getUser` refused such a token at once, because Supabase Auth looks the session up.

Such a token already reaches the database: PostgREST accepts any token the project signed until it expires. Anything a route does through row-level security as the caller, the holder of a signed-out token can do directly. What the API adds is the work it does with the secret key, which bypasses row-level security.

## Decision

### The token check

`requireAuth`, the public entrypoint's guard, checks the token in the Worker (`src/lib/auth.ts`):

- **Signature.** ES256 only, against the project's key named by the token's `kid`. A token without a `kid`, or naming another algorithm, is refused.
- **Claims.** `exp` must be present and in the future. `iss` must match the `issuer` published by `<SUPABASE_URL>/auth/v1/.well-known/openid-configuration` (fetched and cached alongside the signing keys). `aud` must be `authenticated`. `sub` must be an account id. `role` must be `authenticated`, so a token minted for the `anon` or `service_role` database role is refused even if signed. A future `nbf` is refused. `iat` is not checked, so a clock a little behind the issuer's still accepts a fresh token.
- **Anonymous sign-ins.** A token with `is_anonymous` is refused.
- **The caller.** `user` (`sub`, `email`), `adminClaim`, `platformAdmin` and `mayImpersonate` come from the claims. `app_metadata.role` is the admin claim, given an admin's power only with `aal2`, as `is_platform_admin()` reads it.
- **Errors.** A token that fails any check gets `401`. Signing keys that cannot be fetched give `503`. The `auth` entry of `Server-Timing` stays.

hono's `verify` does the signature and claim checks. supabase-js `auth.getClaims` was not used: it keeps its keys per client, and the API builds a client per request, so it would fetch them every time.

### The signing keys

- **Cache.** The keys are kept per project in the module, for the life of the isolate. A warm isolate checks a token without a network call.
- **Rotation.** A token naming a key the cache lacks fetches the key set again, so a rotated key is usually picked up by its first token. To keep made-up key ids from causing a fetch per request, that refetch happens at most once in 30 seconds: a token signed by a key that appeared within 30 seconds of the last fetch gets `401` until the next one. Supabase publishes a standby key before it signs with it, which makes this rare.
- **Revocation.** The keys are fetched again once they are ten minutes old. Supabase's key set endpoint may itself be cached at its edge for some minutes, so a revoked key stops being trusted within those ten minutes plus Supabase's own caching, not at once.
- **Failures.** If a refresh fails, the keys already held keep working and the failure is logged. A failed fetch is retried at most once in five seconds, so an outage does not make every request wait on the timeout. With no keys held at all, the answer is `503`.
- **Fetching.** Requests to the same project share a single refresh of the keys and issuer. The request that starts the refresh registers it with `waitUntil`. Otherwise, if that request ends early, the Workers runtime can reject a later request's attempt to wait on its unfinished promise. Each upstream fetch has a three-second timeout. A request waits at most four seconds and a later request can replace a refresh pending longer than that. Each request still verifies its own token.

### Ended sessions, inside the lookups the routes make anyway

A new function `public.session_is_active()` (security definer) says whether the token's `session_id` claim names a session of `auth.uid()` that still exists and is not past its `not_after`, of an account that is neither banned nor soft-deleted, as Supabase Auth checked. A token without `session_id` has none.

`current_membership()` and `current_participations()` raise `SES01` when there is none, and the API answers `401`. A missing membership still gives no rows and `403`. An error was chosen over an extra column: every caller fails closed without having to read it. That includes `GET /me`, which calls `current_membership()` itself and then reads usage with the secret key.

With impersonation, `auth.uid()` and the session are the admin's own: an admin who signs out stops acting as the member at once.

Member routes (`requireMembership`) and portal routes (`requireParticipant`) therefore refuse a signed-out session on the request after sign-out, with no round trip added.

`requireParticipant` first called `accept_participant_invitations()`, before the check. (Amended 2026-12-22.) It calls `resolve_participations()`, which accepts the invitations and reads the participations in one transaction, so a session that has ended accepts nothing.

### Routes that take a token without a membership

| Route                                                                | What it does                                                               | Session                                                                      |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /me`                                                            | Reads through row-level security, and usage with the secret key            | Checked: `current_membership()`                                              |
| `PATCH /me/profile`, `GET /me/invitations`                           | Row-level security, or a definer function, as the caller                   | Token only                                                                   |
| `DELETE /me/impersonation`                                           | Ends the caller's own impersonation through row-level security             | Token only                                                                   |
| `GET /me/support-identity`                                           | Signs the caller's id for PostHog support; no database call, no secret key | Token only                                                                   |
| `POST /organization`                                                 | `create_organization()` as the caller                                      | Token only                                                                   |
| `POST /invitations/join`                                             | `accept_organization_invitation()` as the caller                           | Token only                                                                   |
| `GET /releases`, `GET /releases/{tag}`, `POST /releases/acknowledge` | Row-level security as the caller                                           | Token only                                                                   |
| `GET /companies/lookup`                                              | ANAF, for a member or an account with a confirmed email                    | Checked: `current_membership()`, then Supabase Auth for a caller without one |
| Portal routes and the participant signing routes                     | Read with the secret key once the participation is known                   | Checked: `resolve_participations()`                                          |

"Token only" means the route does nothing the token could not do through PostgREST itself.

### The confirmed email

The token does not say whether the email is confirmed. Only `requireConfirmedEmailOrMembership` needs to know, on `GET /companies/lookup`.

It looks the membership up first. Only for a caller without one does it ask Supabase Auth (`getUser`), which also refuses an ended session. `create_organization()` checks the confirmed email in the database on its own.

### The admin entrypoint

`requireAuthForAdmin` still asks Supabase Auth on every request. Its routes act with the secret key and take no membership, so there is no lookup to carry the session check. They are few and used by one person.

A signed-out admin token now gets `401`. Before, it got `503`: supabase-js reports an ended session as `AuthSessionMissingError` (status 400), which the old check did not count as a refusal.

## Consequences

- **Latency.** A member request no longer waits for Supabase Auth. On a warm isolate the `auth` timing is zero.
- **Session check on member routes.** A member route still makes its membership lookup, now with the session check inside.
- **Admin role.** A removed admin role holds on the public entrypoint until the token expires, within the hour. The role is read from the token's `app_metadata`, not from the account. `is_platform_admin()` already read it from the token, so the API and the database now agree. The admin entrypoint still reads the account.
- **Token-only routes after sign-out.** On those routes a signed-out token works until it expires, as it already did against PostgREST.
- **New routes.** A new route that uses the secret key without `requireMembership` or `requireParticipant` must check the session itself: ask Supabase Auth, or call `session_is_active()`.
- **pgTAP tests.** A test that calls `current_membership()` or `current_participations()` needs a row in `auth.sessions` and a `session_id` claim.

## Alternatives rejected

- **Keep `getUser` on every request.** It is correct, but every request pays a round trip to Supabase Auth, which is most of a member request's wait.
- **Check the token only, and accept the hour.** A signed-out or deleted account would keep reaching what the API reads with the secret key for up to an hour: usage on `/me`, the portal's reads. The check costs nothing inside a lookup the routes already make.
- **Check the session in `effective_user_id()`, so every policy refuses an ended session.** It would cover direct PostgREST access too, but it adds a lookup to every policy evaluation. It also changes far more than this decision needs.
- **An extra column on `current_membership()`.** Every caller would have to remember to read it, and `GET /me` is one that would not have.
