# Portal

The `@ssm-usor/portal` workspace is what a participant sees ([ADR 022](architecture/adr-022-participants-and-the-portal.md)):
a client-only React/Vite SPA at `portal.ssmusor.ro`, beside the app at `app.ssmusor.ro`, on the
same stack (TanStack Router with file routes, TanStack Query, Supabase, `@ssm-usor/ui` and the
design tokens) and with nothing of the app's shell. A participant signs in with a one-time code;
the portal has no password.

## Pages

| Route                                       | What                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| `/sign-in`                                  | One field, email or phone, then the six-digit code                               |
| `/alege`                                    | Which client to open, for an account with several participations                 |
| `/`                                         | _Acasă_; for a client administrator also the client's responsible persons        |
| `/instruiri`                                | _Instruiri_: what the worker has to do, then their trainings and tests           |
| `/instruiri/$recordId`                      | One training: what was taught, by whom and who signed                            |
| `/instruiri/test/$domain/$test`             | A knowledge test: the study card, the sitting and the result                     |
| `/documente`                                | _Documente_: sheets, test sheets, the agreement, accident documents, all at once |
| `/contul-meu`                               | _Contul meu_: the person's data, the settings, the privacy choices, sign out     |
| `/contul-meu/…`                             | _Datele mele_ in three pages, and what the analytics choices let us see          |
| `/informare`                                | The privacy notice, read-only                                                    |
| `/angajati`                                 | _Lucrători_: the client's workers with a search by name, for an administrator    |
| `/angajati/$employeeId`                     | One worker: where the training stands, the sheets and the trainings              |
| `/angajati/$employeeId/instruiri/$recordId` | One of the worker's trainings, as on `/instruiri/$recordId`                      |
| `/angajati/semnaturi`                       | _Semnături_: the agreements to countersign and what the firm waits for           |

Everything but `/sign-in` sits under `_participant` (a session, then `useGetPortalMe`; a `403`
says the account has no access and offers to sign out) and, but `/alege`, under `_portal`
(a chosen participation, the privacy notice, the analytics questions, the shell). One participation is chosen by itself;
the choice among several is kept in `localStorage` per account and changed from _Contul meu_.

**Signing in.** A value with `@` is an email; anything else is a phone, normalized to E.164 with
Romania as the default (`normalizePhone` from the contracts, built on `libphonenumber-js`): a
foreign number is typed with its `+` or `00` prefix, and the field has no country picker. The auth store's `requestCode`
calls `signInWithOtp` with `shouldCreateUser: false` and reports only whether the request
reached Supabase: an address nobody invited, a number the Send SMS hook refuses and a rate
limit all show the same "if the address has an account, you get the code", so the page never
says which addresses exist. `verifyCode` calls `verifyOtp` with type `email` or `sms`. Another
code can be asked for after 60 seconds, Supabase's limit per address.

**The privacy notice** is shown before any place while the participation's `noticeVersion` is
null or older than `currentPrivacyNoticeVersion` (`packages/contracts/src/participants.ts`);
"Am înțeles" records the current version. Raise the constant when the text changes and every
participant reads it again. It links the privacy policy at `https://ssmusor.ro/confidentialitate`.

**The analytics choices** of [ADR 056](architecture/adr-056-analytics-and-session-replay.md) are the
_Confidențialitate_ section of _Contul meu_ (`src/features/account/analytics-choices-section.tsx`):
usage analytics and session replay, each a switch with a short description, saved at once. The full
explanation is one tap away, on `/contul-meu/ce-vedem`. They belong to the account, not to one
participation, and are separate from "Am înțeles": no page depends on them. The notice only says
that they exist and where to change them. Whatever has no answer yet is asked once per visit, on a
screen after the notice (`src/features/analytics-consent/analytics-consent-page.tsx`), which the
person can only leave by answering, or after a failed save. The participant gate decides at the
visit's first read of the account, and the app's own screen saves through the same hook,
`useAnalyticsAnswers` of `@ssm-usor/spa-runtime`.

**Acasă** (`src/features/home/`) opens with one list of what the person has to do: one entry for
everything there is to sign, one for each test that awaits and one for each statement asked of them,
each leading straight to its step. With nothing to do it says so, and when one of the lists cannot
be read it says that instead. An employee then sees the state and the next day of their training per
domain, the way to _Documente_, and the provider with a call button. A client administrator sees the
workers overdue, those due and the signatures the firm waits for, named, and the responsible
persons, whose job title, workplace and roles open under the name. An administrator who is also a
worker sees their own training and documents too. The privacy notice tells an administrator that
they see the employees' records and sheets on the employer's behalf, under the same laws.

**Instruiri** (`src/features/training/`) is one list of trainings and test results. Below 1024 px
_De făcut_ comes first (the tests that await, then the test sheets and trainings that wait for the
worker's own signature), then the rest by year; from 1024 px it is one table with the same order.
What waits is read from the slots of the records and results, not from the signature requests, so
the list never shows what the person signs for somebody else. A row opens the training, the test or
the test sheet; a test sheet that waits for a signature opens `/semneaza`, and a result from paper,
which has no sheet, the test's page. One training says what was taught, the facts of the record and
who signed, and _Semnează instruirea_ opens `/semneaza?instruire=<record id>` with only that
training ticked.

**Documente** (`src/features/documents/`) holds every file of the worker: the individual sheets, the
test sheets, the agreement, a section for each accident, and _Descarcă tot_, the archive of
`GET …/archive`. An empty group does not appear, and one that cannot be read says so without hiding
the others. A row opens its document (`src/components/document-opening.tsx`); one that cannot open
yet says what the specialist still has to fill in. The agreement's row also says where it stands
beyond the worker's signature: it waits for the employer, for a newer text, or was withdrawn.

**Lucrători** (`src/features/employees/`) is the client administrator's list. Below 1024 px
_De rezolvat_ comes first, each worker with one line that says what is wrong: overdue, never
trained, due, a test to take, a signature that waits, in that order (`worker-attention.ts`), then _La
zi_. From 1024 px it is one table in the same order, except that signatures, which have no column,
do not count. When the signature requests cannot be read the workers are still listed, under a
notice, and nobody is called _La zi_. One worker's page has the state of the training and of the
tests per domain, the sheets, drawn by the same rows as _Documente_, and the trainings by year. A
training that waits for a signature says whose, unless it is only the worker's own; a test sheet
appears there only while it waits, since the API gives an administrator no other. A signature that
waits for the administrator themselves leads to `/semneaza`: the firm's list does not say which
requests are the reader's, so `useFirmSignatures` (`src/features/signing/waiting-signatures.ts`)
matches it with their own.

**Semnături** (`src/features/signing/client-signatures-page.tsx`), reached from _Acasă_, lists the
agreements that wait for the employer, signed one by one or all at once, those signed by both, drawn
only when asked for, and every document of the firm that still waits for somebody's signature.

**Contul meu** (`src/features/account/`) carries the person's name as its title. Below it, a worker,
also one who is an administrator, has _Datele mele_ (`src/features/my-data/`): three rows, each
opening a page of facts and saying what is inside or which fields are not filled in, and a row that
calls the provider about a mistake. The fields, their values and how a sentence names a missing one
are defined once, in `employee-facts.ts`. _Setări_ has the sign-in address and the firm, with
_Schimbă_ when there are several; below 1024 px also the language and the appearance, whose buttons
on a desktop are in the header.

**The shell** (`src/app/portal-shell.tsx`) is a header, the page and a quiet footer. The places come
from `src/app/places.ts`: an employee has _Acasă_, _Instruiri_ and _Documente_; a client
administrator _Acasă_ and _Lucrători_, plus an employee's own places when they are one too. The
header (`src/app/portal-header.tsx`) shows them in two ways:

- Below 1024 px, behind a menu button beside the logo, as in the app. The panel
  (`src/app/portal-menu.tsx`) slides in from the left: the places, and at its foot the name, the
  firm, _Contul meu_, _Schimbă firma_ when there are several, and _Ieși din cont_. Nothing of the
  portal is fixed to the bottom of the screen, where Safari on an iPhone has its own bar. The panel
  closes when a place is opened, and the phone's Back leaves the page along with it.
- From 1024 px, in a row with their icons, a line under the open one. _Contul meu_ and the rest are
  in the account menu on the right (`src/app/account-menu.tsx`), under the initials and the name; a
  name with no room beside the places leaves only the initials.

The lime number is how many things wait on _Acasă_ (`src/features/home/todo.ts`): one for all there
is to sign, one for each test and one for each statement. Nothing is shown while one of the lists cannot be
read. It sits on the menu button, except on
_Acasă_ itself, and beside _Acasă_ in both lists.

**Pages with one thing to do** (`FocusPage` in `src/components/focus-page.tsx`) leave out the
header, the menu and the footer, so that nobody walks off by mistake. The route says so with
`staticData: { focusPage: true }`, which `PortalShell` reads, and the page renders `FocusPage`: a
cross, the title, the step and a line of progress, then one column of 37.5 rem with its buttons at
the end of the content. The cross goes back to where the person came from in the portal, or to
_Acasă_ when the page was opened from outside; a link from one such page to another replaces it in
the history, so the cross never leads back into a finished one. When the step changes the page
scrolls up and its heading takes focus, unless the step opens with a field that already has it.
Signing (`/semneaza`), the knowledge test (`/instruiri/test/$domain/$test`) and the statement
(`/declaratii/$statementId`) are such pages.

**Signing** (`src/features/signing/signing-page.tsx`) has three steps: what to sign, the code, and
the result. Each document has _Vezi_: the addendum and the person's own test sheet open as PDFs, a
training shows its text, duration and instructor in the list, since one training has no PDF of its
own. A person is told in what role they sign only when it is not their own signature as a trainee.
Leaving while a code waits, or while it signs, asks first (`LeaveSigningDialog`). When all is
signed the page lists what is left to do; when something is not, it says so first, with the reason,
and what stayed signed. The reasons only the specialist can act on read the same (`refusedWith` in
`signing-messages.ts`).

**The statement** (`src/features/work-accidents/statement-page.tsx`) shows the privacy note once, then
five steps: the person's data, the identity document, the parents and the home address, what
happened, and the reading, from which _Schimbă ceva_ goes back to a step and _Continuă_ returns. The
declaration for a medical certificate has three: the data, what happened and the reading. The code
follows as in signing. `statement-values.ts` says which step asks for a field (`stepOf`) and what is
wrong with it (`problemsOf`); a step checks only its own fields. `useStatementDraft` saves while the
person writes, on a _Continuă_ that changed something and when they leave the page or switch to
another app; a browser on a computer asks before it closes one with something unsaved. Signing waits
for the last save, and goes back to the data when the record changed since the person confirmed it. A
field left empty is marked „nu e cazul” (`notApplicable`) only when its step is left, never by the
saving in between, since a mark on the home address hides the first guess from the worker's record.
The person confirms their data on each visit; without it they can write but not sign, which is how
they go on while the specialist corrects a mistake they reported.

The header stays in view while scrolling, except on a phone on its side. The viewport meta has
`viewport-fit=cover`, without which `env(safe-area-inset-bottom)` is zero on iOS. The root is
`min-h-svh`: the small viewport unit is the stable one there, where `dvh` resizes as Safari's
toolbar collapses and `vh` overflows under it.

Pages lay out in a 64 rem column with 20 px gutters on a phone and 32 px from 640 px (`pageColumn`
in `src/components/page.tsx`), in two columns from 1024 px: _Acasă_ with a side column of 25 rem,
_Documente_ in two equal ones, a worker's page and one training with a side column of 22.5 rem, for
the sheets and the signatures, _Semnături_ 5 + 4, _Contul meu_ in two equal ones. The footer names the
provider and links the notice, the privacy policy and the commit version. The public pages, sign-in, `/alege`,
the first-sign-in privacy notice, no access and not found, render inside the portal's own
`PublicFrame` (`src/app/public-frame.tsx`): the logo and the language button on top, a card, and
behind it an animated building site (`src/app/entry-scene.tsx`). The scene is four SVG files, one
for a phone and one for wider screens, each by day and by night, written by `node
designs/portal-entry-scene/build.mjs`. It stands still for a reader who asks their device for
reduced motion.

The portal is light or dark (`src/features/theme/`). It follows the device until the reader picks
_Luminos_ or _Întunecat_ from the sun or moon button beside the language one; the choice
stays on the device, in `localStorage` under `ssm-usor.portal.theme`. The setting is the `dark` class
on `<html>`, put there by a script in `index.html` before the first paint and kept by `theme.ts`
after it. The dark colours are the `.dark` block of `src/styles.css`; they belong to the portal
alone, since the shared tokens also serve the app, which is light only.

A stored sheet, its originals, a signed agreement, a stored test sheet, an accident document and the
issued test material are real anchors to `GET /files/download` (`useFileLink` in
`@ssm-usor/api-http/file-link`, the link signed through the portal's `…/link` routes and renewed
before it expires): the PDF is shown `inline`, in a tab of its own, which the in-app browser of a
mail client can open where it cannot download. A sheet drawn up on the spot, the merged reading copy, an agreement nobody has signed yet and a test
sheet the pass could not draw up have no stored file, so they still open as a PDF in a tab opened
before the request, as the app's preview does; a sheet that is not ready names
what the specialist still has to fill.

## Knowledge tests

The tests of [ADR 024](architecture/adr-024-knowledge-tests.md) live in `src/features/tests/`.
_Acasă_ lists an awaiting test (`TodoPanel`), _Instruiri_ shows it under _De făcut_ and the results
in the history, and the client administrator sees the tests in _Lucrători_ and on the worker's page.
An `unverified` state, a hiring test from paper that could not be verified, shows nothing, since
nothing awaits ([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)). The test page is a page with one thing to do, and keeps its
three screens in local state: the study card with the way to the full material, the sitting (one
question a screen, which is the heading, with „3 din 10” in the header; every option a checkbox since several may be correct, `Continuă` advancing at once while saving answers in order
in the background, jumping back to retry any answer whose save fails, and `Trimite testul`
verifying every answer and draining pending saves before finishing) and the
result, from which a failed attempt is retaken at once.

**The test sheet.** A portal result on _Instruiri_ and in _Documente_ opens its test sheet, a link
to the stored PDF (`GET …/tests/results/{id}/sheet/link`, fetched anew when a slot changes, since a
signature stores a new version); a sheet the pass could not draw up opens from `GET
…/tests/results/{id}/sheet` in a tab opened before the request, which draws it up
(`useTestSheetOpening`). While the trainee's slot is `pending` the row says _De semnat_, and on
_Instruiri_ opens `/semneaza` instead. The result
screen of a pass shows the sheet with the button that signs it; when the pass could not draw it up
yet, the screen says so and points to _Documente_. A paper result has no sheet. Its request is listed and signed
with the records' (`SigningItemText`, the signing screen, the client administrator's pending list),
named through Lingui from `testSheet` rather than the API's Romanian `label`, with the examiner as a
slot of its own.

**Trainings from paper.** A record whose `source` is `paper` reads "Transcrisă de pe fișă.
Semnată pe hârtie." on its page instead of its slots
([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)).

What the pages call, all in the portal's generated client ([API, Portal](api.md#portal)):

- _Acasă_ lists a test that awaits from `GET …/tests`: per domain `status.awaitingTest`, the
  hiring test while `pending`, the annual one once `annual_due`. A test is never sent; nothing
  else says it awaits.
- The test page opens with `GET …/tests/{domain}/{test}/study-card`, the explanations of the
  test's questions and, when the client has one issued, the material it closes, linked from
  `GET …/materials/{domain}/link` and shown inline: the general training material for `ssm`, the IPSU
  with its annexes for `su`. A missing material answers `404 material_not_issued`, and the card
  then shows the explanations alone. `GET …/materials/{domain}` serves the same PDF.
- `POST …/tests/{domain}/{test}/attempts` starts the sitting, or answers the one in progress,
  which `GET …/tests` also returns as `inProgress`: ten questions, one a screen, with
  `chosen` as answered so far. Each answer is saved as it is given with
  `PUT …/test-attempts/{attemptId}/answers/{index}`, so a dropped connection resumes.
- `POST …/test-attempts/{attemptId}/finish` answers the score and `passed`, and for a failed
  attempt the questions answered wrong with their explanations, never the correct option; the
  retake is the same start route again, drawn and shuffled anew. A pass is recorded as the
  employee's test result, which `GET …/tests` lists.

## Languages

Every string the portal shows goes through Lingui 6 (`@lingui/core`, `@lingui/react`; the CLI,
`@lingui/format-po` and `@lingui/vite-plugin` in development, all from the pnpm catalog). The
macros come from `@lingui/react/macro` (`Trans`, `useLingui`) and `@lingui/core/macro` (`msg`,
`plural`); a count passes through `plural` with Romanian's `one`, `few` and `other` ("1 oră",
"3 ore", "25 de ore"). `lingui({ macroTransform: true })` in `vite.config.ts` and
`vitest.config.ts` expands the macros natively in Vite's `pre` stage, so before the React
Compiler of `@vitejs/plugin-react`, and no Babel or SWC plugin is involved.

`apps/portal/lingui.config.ts` has Romanian as the source locale and English beside it
(falling back to Romanian); the catalogs are `src/locales/{ro,en}/messages.po`, without line
numbers so that unrelated edits leave them alone. `pnpm --filter @ssm-usor/portal i18n:extract`
rewrites them from the code and `i18n:compile` writes `src/locales/{ro,en}/messages.ts`, which
`src/app/i18n.ts` imports. Every file is committed, and `pnpm check:generated` runs the two
scripts and fails when any changes: run them after touching a string, and translate the new
`msgstr ""` entries of the English catalog (extract reports how many are missing; keep it at
0). English plurals take `one` and `other` only. Production builds keep only message ids, so a
string missing from the compiled catalog would show its id.

The locale is chosen in this order (`src/features/language/locale.ts`):

1. Signed in, the language saved on the chosen participation (`client_participants.language`,
   `language` in `/portal/me`), applied by `ParticipantGate` (synchronously before paint once the
   catalog is loaded, or as soon as the English catalog finishes loading).
2. Otherwise the choice remembered on the device, in `localStorage` under
   `ssm-usor.portal.language`.
3. Otherwise the browser: Romanian when any of `navigator.languages` starts with `ro`, English
   otherwise.

`activateLocale` loads the English catalog on demand (Romanian is bundled statically) and sets the
catalog, `<html lang>` and the tab title, without a reload. The language button
(`src/features/language/language-picker.tsx`: a globe and the language's own name) opens a list,
or a sheet on a phone. It sits in the header beside the account menu from 1024 px, in a row of
_Contul meu_ at every width, and at the top of every page in the public frame. Where a
participation is chosen it saves the language on it (`PUT
/portal/participants/{participantId}/language`) and updates the cached `/portal/me`; it also
remembers the choice on the device, which is all the sign-in page does. The Playwright configs
pin `locale: 'ro-RO'` and the unit test setup reports a Romanian browser, so tests read Romanian
unless they choose otherwise.

The labels the contracts carry in Romanian (training states, phases, domains, supplementary
reasons, responsible-person roles, missing sheet data, participation kinds) are not shown as
they are: `src/lib/labels.ts` maps each value to a Lingui message. Dates go through
`useFormatDate` (`src/lib/format.ts`), `Intl.DateTimeFormat` for the active locale (`ro-RO`,
`en-GB`), durations through `useFormatDuration` and lists through `useFormatList`.

## Local configuration

Copy `apps/portal/.env.example` to `apps/portal/.env.local`:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
VITE_API_URL=http://localhost:8787
```

The same public values as the app's `.env.local`. Every `VITE_*` value is built into the
browser bundle; never supply a secret key. Without the Supabase values the portal shows an
unavailable screen. Development defaults `VITE_API_URL` to `http://localhost:8787`.

```bash
pnpm dev:portal
```

Open `http://localhost:5174/`. The app keeps port 5173; the two keep separate sessions because
browser storage is per origin.

Local codes arrive through the local stack's auth hooks, which call port 8797: the API the
browser flows start, not `pnpm dev`'s. To sign in by hand, point the hooks at 8787 as
`supabase/config.toml` explains, or read the code from a running flow server's
`/__e2e/emails?to=…`.

## PostHog

The portal reports to the app's EU PostHog project with the same `VITE_POSTHOG_PROJECT_TOKEN`,
through the same proxy (`src/app/observability/posthog.ts`). Locally
it is optional, as in the app ([App](app.md#local-configuration)); without the token no PostHog
code loads.

PostHog starts in `ParticipantGate`, so never on `/sign-in`, and follows the participant's stored
choices from `/portal/me` through the same shared session as the app. What each combination sends
and stores is in [App](app.md#local-configuration). With either choice on, events and recordings
carry the account: the Supabase user id as distinct id, and a person with `name` (the chosen
participation's), `email` or `phone` (the sign-in address). With analytics on, events are grouped
under the chosen client as group type `client` (with its name and `organization_name`), and carry
`participant_kind` and `organization_name`. The provider's organization id stays out of PostHog
because `/portal/me` does not send it. PostHog's device and session ids are also renewed when the
chosen participation changes, in an open page or across a reload.
Replay masks text by default.
Only the direct text of elements marked `data-replay-copy` is readable. Mark reviewed interface
copy such as navigation, headings, field labels and actions. Leave personal values in unmarked
elements, including inside a marked label. Page headers opt in only where both title and
description are fixed. The home page title, for example, holds the participant's first name.

A test shows its question and all offered options, including the organization's own wording.
The shared patterns mask recognizable CNPs, phone numbers and emails. They cannot recognize
arbitrary names. The checkbox covers the option, stays out of replay and autocapture, and drives
the visible check and highlight through CSS. The portal disables heatmaps and
replay pointer movements because positions over a blocked checkbox can give away the selection. The result screen is excluded from both replay and click autocapture.

Both applications use [the shared replay policy](../packages/observability/src/replay.ts) for
file inputs, hidden fields, labels and links. Static assets and layout attributes stay visible.
There is no Support widget. Sign-out stops capture and clears what PostHog stored in the tab.

## New builds and an outdated portal

[ADR 040](architecture/adr-040-client-contract-and-reload-prompts.md) gives the portal the
app's two prompts, worded for a participant (`src/features/reload`, on the app's mechanics in
`@ssm-usor/spa-runtime`):

- **A toast** when a newer build is deployed. The build writes `/version.json` with its commit
  (`VITE_COMMIT_SHA`); an open tab fetches it without cache when it becomes visible and every
  ten minutes while visible, never in a local or dev build. The toast does not time out, has
  **Reîncarcă**, and once closed waits for a build newer than the one it announced, in every tab
  and after a reload too (the closed build is kept in `localStorage`, as the app does).
- **A dialog** when the API answers `426 client_outdated` (`onClientOutdated` in
  `src/api/http.ts`), a route's code file fails to load (`vite:preloadError`), or the lazy English
  language catalog fails to load. It cannot be
  closed, never reloads by itself, and on a phone sits at the bottom like a sheet. Its line of
  reassurance follows the page, which sets it with `useReloadContext`: during a test, the
  answers before the current question are saved (each is saved on **Continuă**), or, when the
  sending of the test is refused, all of them; while signing, nothing is signed yet, or, after a
  partial signing on the same page, what is signed stays signed; elsewhere, nothing already sent
  is lost. A request the page makes right after changing what is true (the sending after the
  last answer is saved) sets the line through the setter `useReloadContext` returns, since the
  next render would come too late. The pages show no error notice of their own for a `426`: the
  dialog speaks. Opened within a minute of a
  reload it started, it says the update is still running and counts **Reîncarcă** down to the
  end of that minute.

The portal does not keep typed text across the reload, as the app does: its only text fields
are the sign-in address, the one-time codes, which expire, and the name search of _Lucrători_.

PostHog receives `update_toast_shown`, `client_outdated_shown` (`client: 'portal'`, `cause`
`426` or `code_file`) and `reload_clicked` (`prompt` `toast` or `dialog`).

## Browser flows

```bash
pnpm --filter @ssm-usor/portal test:e2e:flows
```

`apps/portal/e2e/flows` runs against the local stack like the app's flows: the API served by
Node with an in-memory mailbox on port 8797 and a preview build of the portal on 4176. A member
creates the fixtures and the invitation through the API; the flow then signs in with the code
read from the mailbox. `sign-in.spec.ts` follows an employee through their places,
`administrator.spec.ts` a client administrator through _Acasă_ (the employee count and the
responsible persons), _Lucrători_ and one worker's trainings and sheets. It shares port 8797
with the app's flows, so run the two one after the other.

Every flow runs twice: as `phone` (390 × 844, touch) and as `desktop` (1440 × 900), and
`desktop.spec.ts` runs only at the second, for what a mouse, a keyboard and the wide layout do.
Add `--project=phone` or `--project=desktop` to run one of them.

`signing.spec.ts` has an employee sign their agreement and a training with one code, read from
the mailbox, and the client administrator countersign the agreement. Signing needs
`GOTENBERG_URL`, `SIGNER_URL` and the three `SIGNING_*` values exported in the shell, as the
app's signing flow does ([app](app.md), [Signing locally](local-development.md#signing-locally));
without them the flow checks only what the lists show and stops before asking for a code.

```bash
pnpm dev:pdf
set -a; . <(grep -E '^(GOTENBERG_URL|SIGNER_URL|SIGNING_)' apps/api/.dev.vars); set +a
pnpm --filter @ssm-usor/portal test:e2e:flows
```

## Structure

The same folders as the app ([SPA folder structure](app.md)): `src/app/` (runtime, router,
providers, i18n, the shell and the public frame), `src/routes/` (thin, unexported file routes,
with the committed `routeTree.gen.ts` that `pnpm generate:routes` regenerates for both SPAs),
`src/features/`, `src/components/`, `src/lib/`, `src/locales/` and `src/api/`.

`src/api/http.ts` wires the shared adapter `@ssm-usor/api-http` (origin guard, bearer token,
file downloads, `ApiHttpError`) and sends a failed request to PostHog, as the app does. It is the mutator of the
portal's own generated client, `src/api/generated/api.ts`, which orval writes from the
operations tagged `portal` ([API client](api-client.md#two-clients-from-one-document)) and
nothing else. Do not edit it; `pnpm generate:api` rewrites it with the app's.

The client calls the API's `/portal` routes ([API](api.md#portal)). Every one of them first
links a first sign-in to its open invitations, then answers `403` to an account that is a
participant nowhere. `useGetPortalMe` lists the participations, one per client, each with its
`participantId`; the portal picks one (asking only when there are several) and passes its
`participantId` to every other hook. An employee's places use `useListPortalTrainingRecords`,
`useGetPortalTests`, `useGetPortalSigningAgreementState`, `useListPortalAccidentDocuments`,
`useGetPortalEmployeeData`, `useGetPortalTrainingSheets` and `getPortalTrainingSheet` (a PDF;
`409 missing_sheet_data` names what the specialist still has to fill); the client
administrator's use `useListPortalClientEmployees`, the `…Employee…` variants of the records
and sheets, and `useListPortalResponsiblePersons`. `useRecordPortalNotice` records the privacy notice's version once shown,
and `noticeVersion` on the participation says whether it was.

## Cloudflare deployment

`apps/portal/wrangler.jsonc` defines the `ssm-usor-portal` Worker, serves `dist` with SPA
fallback, and declares `portal.ssmusor.ro` as a custom domain, which Cloudflare provisions on
the first deployment as it does `app.ssmusor.ro`. The **Deploy non-prod** and **Deploy
production** workflows build the portal with the same public `VITE_*` values as the app, deploy
it in **Deploy portal** after the API when the API is selected too, and never wait for the app.
**Verify deployed portal** then runs the Playwright smoke checks in `apps/portal/e2e` against
the environment just deployed (currently advisory):

```bash
E2E_PORTAL_URL=https://portal.ssmusor.ro pnpm --filter @ssm-usor/portal test:e2e
```

For packaging validation without publishing, run `pnpm --filter @ssm-usor/portal build`
followed by `pnpm --filter @ssm-usor/portal deploy:dry-run`.
