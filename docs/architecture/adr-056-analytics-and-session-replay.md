# ADR 056: Measure business outcomes by default and let each person choose analytics and replay

- Status: accepted
- Date: 2026-12-17
- Amended 2026-12-21, [below](#amendment-2026-12-21-everyone-answers-before-they-enter): both choices are off until answered, and a screen asks for both answers. It ends the default of the 2026-12-17 amendment.
- Amended 2026-12-21 also on [how long events are kept](#amendment-2026-12-21-events-are-kept-24-months).
- Amended 2026-12-21 also on [the marketing site](#amendment-2026-12-21-a-cookie-card-on-the-marketing-site), which now asks about cookies.
- Amended 2026-12-22 on [the business numbers](#amendment-2026-12-22-the-business-numbers-and-how-each-is-counted): what each measure counts, now that the admin area shows them.
- Amends [ADR 009](adr-009-problem-report-intake.md) on PostHog startup, identity, URLs, Support and event retention, and [ADR 022](adr-022-participants-and-the-portal.md) on the scope of the portal notice.
- Related: [#179](https://github.com/PCRinus/ssm-usor/issues/179) for external members and [#1544](https://github.com/PCRinus/ssm-usor/issues/1544) for marketing cookies.

## Context

We need to know how many organizations reach their first document, even if nobody agrees to a recording. When a participant struggles to sign, seeing which button they pressed can help us improve the portal. These questions need different data.

The [app](../../apps/app/src/app/observability/use-posthog-session.ts) and [portal](../../apps/portal/src/app/observability/use-posthog-session.ts) currently turn on PostHog capture after sign-in, identify people and start replay automatically for eligible sessions. The [app also saves events](../../apps/app/src/app/observability/posthog.ts) during registration and onboarding for later delivery. ADR 009 allowed automatic collection during private testing. The portal's required acknowledgement covers access to workplace records. It says nothing about volunteering for product research.

## Decision

### Measure outcomes from work the service already does

Keep essential operations and approved business metrics independent of browser consent. Start with server-side queries over committed records. Keep organization IDs inside the query when needed to deduplicate or calculate elapsed time. Publish aggregate results internally. Avoid another copy of member activity in PostHog.

| Question                               | Default measure                                                                                                                        | Decision it informs            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Do new organizations get started?      | Share of organizations that generate a first document within seven days of creation, using only cohorts with seven days of observation | Where to simplify setup        |
| Do organizations keep using a feature? | Share of last month's organizations using the feature that complete the same operation again this month                                | Which workflows need follow-up |
| Do trials convert?                     | Share of completed trials with a first paid subscription by trial end                                                                  | Whether to revisit the trial   |
| Is signing reliable?                   | Server-side counts of attempts, completions and failures by bounded failure category                                                   | Which failures to investigate  |

Define the source of truth, time window and retry handling for each measure before shipping it. A retried finalization counts as one completed signature. Exclude test and impersonated activity where identifiable. Combine or suppress breakdowns that could single out a person in a small organization. A count of one can still identify someone.

Keep service health, latency, security and failure diagnostics available by default with the minimum fields needed. Use operation names, status classes and known error codes. Exclude request contents, raw URLs, identifiers and free-form errors from aggregate metrics. Keep security and [audit records](adr-033-audit-log.md) under their own access and retention rules. Browser exception capture stays optional. A failed metrics write must never fail a signature or another business operation.

### Give each person two independent choices

Offer **Analiza utilizării** and **Înregistrarea sesiunilor** separately after sign-in. Both start off. Explain each purpose and give accepting and declining equal prominence. Skip or decline either without losing functionality. Analytics allows approved interactions, page categories and sanitized browser errors. Replay allows masked recordings and only the technical events needed to deliver them. If the SDK cannot isolate a combination, leave the affected capability off. Never enable the other choice implicitly.

- Members can decide after onboarding and revisit both choices in **Setări → Confidențialitate**. Registration, invitation acceptance, required terms and onboarding stay unchanged.
- Participants can decide in the portal independently of **Am înțeles** on the mandatory notice. They can change their choices there at any time. Declining or ignoring the invitation leaves access, training, tests and signing unchanged. Employers and organizations cannot set or inspect a person's choices or view recordings.
- Store the decision per account, application (app or portal) and purpose on the server. Record the notice version and time of each grant, refusal or withdrawal. Keep a refusal until the person changes it. A material expansion needs a fresh grant before the new collection starts.
- Treat an unknown, unavailable or stale grant as off. Before permission, collect no optional events, create no analytics identifiers and queue nothing for later. Remove the app's pending-event buffer. Count completed signups from server records without reconstructing the visitor's journey.
- When someone withdraws consent, immediately stop collecting and sending data for that purpose.
- Keep optional capture off during impersonation and keep [the admin area](adr-038-admin-area.md) free of PostHog.

### Keep support independent

A member can always use **Raportează o problemă**. Open PostHog Support on request only if it can honor the current choices and keep reporter identity separate from routine analytics and recordings. Otherwise offer [contact@ssmusor.ro](mailto:contact@ssmusor.ro). Reporting never grants recording permission. The portal continues to direct participants to their provider.

### Make recordings useful without exposing the people on screen

Share the capture policy, sanitizers and recorder tests in `packages/observability`. Each application owns its eligible screens and copy. Use a session-scoped pseudonym for routine analytics and replay. Rotate it when the account or participation changes. Omit account IDs, names, email, phone, organization and client identities. Disable automatic enrichment that would reintroduce them. Keep recordings in the production EU PostHog project with access limited to authorized SSM Ușor staff for troubleshooting and product improvement. Prohibit employee evaluation and sharing recordings with customers. Use synthetic data and a separate project for testing.

The [app's masker](../../apps/app/src/app/observability/replay-masking.ts) relies on authors marking names and allows some free text. The [portal](../../apps/portal/src/app/observability/posthog.ts) shows reviewed interface copy and masks other text by default. In a synthetic test with the installed recorder, a portal file input emitted the selected filename. Test the serialized events, including changes after the first snapshot.

| Content                                                                                            | What the reviewer should see                        |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Static labels, instructions, loading states and fixed validation copy                              | Readable text such as **Semnează cu cod**           |
| A greeting containing a participant's name                                                         | **Bun venit,** followed by a masked value           |
| Test questions and offered choices, including organization-authored text                           | Readable, with CNP, phone and email patterns masked |
| Inputs, filenames, search terms, other customer text, selected answers, scores and signature codes | Masked, including after edits                       |
| Identity documents, accident statements, PDF previews, signature images and support chat           | Excluded from replay                                |

Allow reviewed static copy and controls. Mask unknown dynamic values by default. Split interpolated values from their labels and use CNP, phone and email detection as a second check. Apply the same restrictions to attributes, event properties, page titles, errors and network metadata. Use route templates without record IDs, query strings or fragments. Exclude signed links, request and response bodies, headers and console output. Stop recording before sensitive screens render and resume only on an eligible screen. Keep authentication, recovery and token-bearing pages outside capture.

### Keep marketing separate

Retain [cookieless measurement](../../apps/marketing/src/lib/analytics.ts) without profiles, replay or automatic interaction capture. Expand the acquisition dashboard with approved campaign codes, referring domains, landing pages, pricing ranges, tool completions and signup clicks. Strip raw query values and arbitrary text. Keep voluntary free-tool feedback separate. Count registrations independently inside the service. A signup click does not establish a completed registration. Never join a marketing visitor to a signed-in account.

Assess browser access for each proposed event before enabling it. [#1544](https://github.com/PCRinus/ssm-usor/issues/1544) will evaluate a banner and persistent identifiers for returning visitors. This ADR leaves that decision open.

## Consequences and release checks

The server measures adoption across the customer base. Recordings explain friction among volunteers, whose behavior may differ from everyone else's. We give up reliable cross-day marketing attribution and the ability to search routine recordings by email. A shared implementation makes privacy fixes apply to both applications.

[Issue #179](https://github.com/PCRinus/ssm-usor/issues/179) remains a release gate before the first external member. Disable today's automatic portal capture before any external participant signs in. Enable the optional portal features only after their own review and tests pass. Neither rollout depends on a marketing banner.

1. Review each purpose and lawful basis, including whether small cohorts remain identifiable, who determines the purpose of portal research and whether participants can choose freely. Internal access limits disclosure. Identifiable work activity still falls under the [GDPR, Articles 4, 6 and 7](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng). Assess browser storage and access separately under [Romanian Law 506/2004, Article 4](https://dataprotection.ro/?page=Comunicat_Presa_26.06.2026) and the [EDPB guidance on device access](https://www.edpb.europa.eu/documents/guideline/guidelines-22023-on-technical-scope-of-art-53-of-eprivacy-directive_en). Review [voluntary consent in employment settings](https://www.edpb.europa.eu/system/files/2026-04/edpb-summary-consent_en.pdf) before offering portal replay.
2. Test the four choice combinations, unanswered prompts, failed preference reads, withdrawal, shared devices and Support fallback. Inspect storage and outbound traffic with synthetic data. Verify that no pre-choice history is sent and no sensitive value survives in a recording, while static copy stays readable. Confirm that declining leaves business counts unchanged.
3. Verify project access, deletion procedures and ADR 009 retention targets in PostHog. Keep replays for 30 days, events and errors for 24 months ([amended](#amendment-2026-12-21-events-are-kept-24-months)) and resolved Support conversations for 12 months after resolution. Update the [privacy notice](../../apps/marketing/src/pages/confidentialitate.astro), [terms](../../apps/marketing/src/pages/termeni.astro) and portal wording to match the verified behavior before rollout.

## Amendment 2026-12-17: on by default during the testing phase

Mircea decided that while the service is tested, both choices are on for anyone who has not answered, in the app and on the portal. Each person can turn either off in a **Confidențialitate** section.

### What changes

- **An unanswered choice counts as granted.** The default is one constant, `analyticsGrantedByDefault` in `packages/contracts/src/analytics-choices.ts`. The API sends it with the choices, so a tab left open on an older build follows a change of the default at its next read.
- **No prompt yet.** The prompt after onboarding and its counterpart on the portal are not built now.
- **The portal's section comes now**, together with the app's in **Setări**, instead of after the portal's own review. Today's automatic portal capture then follows the person's choice instead of being disabled outright.

### Why

Only testers we invited use production, and we want the recordings of the tester round: they show where people get stuck before the first clients do. Without a prompt, a default that is off would yield none.

A default that is on is not consent. It is acceptable only while every account was invited as a tester.

### What does not change

- A choice that is still loading or could not be read is off. A read that fails after an earlier one succeeded is off too.
- A refusal wins over the default, and stays until the person changes it, whatever notice version it was given under.
- A grant given under an earlier notice version no longer counts once the version is raised. Raise `currentAnalyticsNoticeVersion` only for a material expansion.
- The two purposes stay independent, per account and per application. Every grant, refusal and withdrawal is kept with its notice version and time.
- Capture is off during impersonation, whatever the choices say.
- Only the person can read or set their choices. The organization's owner, the employer, the provider and the admin area cannot. The API's secret key has no access to them in the database.
- Masking, excluded screens, session-scoped pseudonyms and the retention targets apply as written above.

### What building the capture session found

- **All four combinations can be isolated.** With replay alone, `before_send` lets through `$snapshot` and, since the amendment of 2026-12-18, the `$set` that names the person the recording belongs to. The request for the project's settings is the one technical request beside them.
- **Web vitals cannot be switched off and on again in an open page**, because their observers cannot be removed. They start when PostHog's code first loads with analytics on, and stay off until the next page load after a withdrawal or on a page that loaded with the recording alone.
- **The project's settings can switch on collection the client has no option to refuse**, console logs among them, whose requests pass no `before_send`. Each arrives as a script fetched from PostHog, so the client fetches none.
- **A failed request waits up to 45 minutes for its retry and cannot be taken back.** Each request carries the grant it was made under and is refused on its way out once that grant ended, also after the choice is granted again or another person signed in.
- **PostHog's servers add the IP address and its location to every event.** The project setting "Discard client IP data" drops the address, but the city and coordinates are looked up before that and stay (found by release check 3 on 2026-12-21). Every event therefore leaves with `$geoip_disable`, which skips the lookup. Verify the project setting in both projects.
- **A plain `reset()` keeps PostHog's device id**, which would join two accounts on one device. Each account, and each new grant after both choices were off, starts with a new one.
- **The Support chat can honor the choices, on a separate client.** On the routine client it sends the recording's address next to the reporter's name, and verifying the reporter ties the account id to the routine session. It also sends the full address of the page with each new report, which the SDK offers no way to reduce.
- **A recording can be traced to a customer by what it shows**: client names, and documents that quote the organization, are readable wherever they are not marked. Since the amendment of 2026-12-18 it carries the account anyway.

### When it ends

Before the registration link is public and the waitlist email goes out, set the default to off and build the prompt. [#1631](https://github.com/PCRinus/ssm-usor/issues/1631), which carries what is left of [#179](https://github.com/PCRinus/ssm-usor/issues/179), tracks both.

Release check 1 still has to be done for the portal, the review of voluntary consent in an employment setting included, before real workers are recorded.

## Amendment 2026-12-18: capture is tied to the account

Mircea decided that the analytics and recordings of a person who allowed them carry their account, so that they can be found by name and email.

### What changes

- **No pseudonym.** The session-scoped pseudonym under "Make recordings useful without exposing the people on screen" and in the 2026-12-17 amendment's "What does not change", the rule there to omit account IDs, names, email, phone, organization and client identities, and the sentence "We give up … the ability to search routine recordings by email" no longer apply.
- **With a grant, capture runs as the account.** The distinct id is the account's user id, identified from the first event, so no anonymous history is merged into it. The person has the name and email, and on the portal the phone number. With analytics, the app adds the role and organization id and groups events under the organization; the portal groups them under the chosen client with its provider's name and adds the participant's kind.
- **With the recording alone**, the recording carries the account as its distinct id, and one `$set` names the person by name, email or phone, so that PostHog lists the recording under them and finds it by email. Nothing else of that event leaves: no address, page, role, organization or client.
- **The app's menu and organization page show the member's organization in recordings again.** They masked it only to keep the pseudonym from being traced.

### Why

The owner has to find the recording of a person who agreed, to help them. A pseudonym made that impossible.

### What does not change

- Capture follows the two choices live. Nothing is loaded, stored or sent while the choices load, after a failed read, with both refused or during impersonation. A withdrawal stops collecting and sending at once.
- The four combinations stay separable.
- Two accounts on one device are never joined: PostHog's ids are renewed when the account changes, at sign-out and when both choices go off, and what PostHog stored in the tab is cleared then.
- Masking, excluded screens, address templates, the removal of page titles, the error-message rule and the retention targets apply as written above.
- The Support chat keeps a client of its own and shares no session or device id with the routine session.

[#1631](https://github.com/PCRinus/ssm-usor/issues/1631) still carries release check 1 for the portal. It now also covers recordings of workers identified by name, email or phone.

## Amendment 2026-12-21: everyone answers before they enter

Mircea chose how the two questions are asked. This ends the testing default of the 2026-12-17 amendment.

### What changes

- **An unanswered choice is off.** `analyticsGrantedByDefault` and the `grantedByDefault` the API sent are gone.
- **The app asks on a screen of its own**, titled "Ne ajuți să îmbunătățim aplicația?", in place of the page the person was going to. It comes after the last onboarding step, for an invited member after accepting, and for everyone else at their next visit. The onboarding steps, registration and invitation acceptance stay unchanged.
- **Both questions need an answer.** Each has **Nu permit** and **Permit**, equal in size and look, with neither chosen beforehand. The button that enters the app is disabled until both are answered. This replaces "Skip or decline either without losing functionality": nobody skips, and declining still costs nothing.
- **Only what is unanswered is asked.** Someone who answered one question already, in **Setări** for instance, sees the other alone.
- **A failure never keeps anyone out.** When an answer cannot be saved, also offline or after 15 seconds without a reply, the button lets the person in, what was not saved stays off, and they are asked again at their next visit. Once sent, the answers can no longer be changed on this screen, only in **Setări**: one may be stored although its reply was lost, and nobody may enter with a choice other than the one they see. When the choices could not be read on the way in, nobody is asked. Once the questions show, a failed read does not take them away.
- **Nobody is interrupted.** The questions come on the way in only. Someone who has begun to type while a slow account read was still running is asked at their next visit.
- **The portal asks the same way**, on a screen after "Am înțeles", once per account however many participations it has. This replaces "Declining or ignoring the invitation". Release check 1 for the portal is a question for the lawyer in [#629](https://github.com/PCRinus/ssm-usor/issues/629) and must be answered before sign-up opens. If a worker's consent is not valid there, the screen and the choices in **Contul meu** go, and nothing is captured in the portal.
- **The notice version is raised**, because the 2026-12-18 amendment tied capture to the account after the earlier grants were given.

### Why

A question that can be passed over is mostly passed over, and then neither side knows what the person wants. Asking for an answer is not asking for a yes: consent stays free as long as refusing is as easy as accepting and changes nothing else.

### What does not change

- A person can change either answer at any time, in **Setări → Confidențialitate** or, in the portal, in **Contul meu**.
- An admin acting as a member is not asked: the answers belong to the person.
- A refusal is never asked about again. A grant given under an earlier notice version no longer counts, so its question comes back.

## Amendment 2026-12-21: events are kept 24 months

Analytics events and errors stay in PostHog for 24 months instead of the 12 of ADR 009. Set the period on both projects; without one PostHog keeps events for 84 months. PostHog deletes whole months, once a month, so an event can stay about a month longer.

Our customers' work follows the calendar year, so what matters is one year against the one before, which 12 months never hold. A period longer than 24 months would need a purpose we do not have. Recordings stay at 30 days, and resolved Support conversations at 12 months.

## Amendment 2026-12-21: a cookie card on the marketing site

This settles what "Keep marketing separate" left open in [#1544](https://github.com/PCRinus/ssm-usor/issues/1544). Mircea wants heatmaps and returning visitors on the public site before paid ads start, and both need consent.

### What changes

- **A small card asks about cookies** on `ssmusor.ro`, with **Nu, mulțumesc** and **Da, accept** equal in size and look. On a phone it waits for the first scroll. It covers no more than its corner and never blocks the page.
- **A yes** gives the visitor a random id in local storage and turns heatmaps on.
- **A no, or no answer, leaves things as they were**: visits are counted in PostHog's cookieless mode, with nothing stored in the browser. Whether that counting may go on without consent is a question for the lawyer in [#629](https://github.com/PCRinus/ssm-usor/issues/629).
- **The answer lasts six months.** „Cookie-uri” in the footer reopens the card with the answer marked. A no given there erases what PostHog stored and stops heatmaps in every open tab. What was gathered in the seconds before it, with consent, is still sent.
- **Heatmaps are on the marketing site alone.** The app and the portal keep them off.

### How it stays separate

The site, the app and the portal send to one PostHog project. PostHog names its storage after the project's token and can share it across subdomains, which would join a visitor to an account at sign-in. The site therefore uses storage names of its own and keeps the answer's cookie on `ssmusor.ro` alone. A browser test in CI checks what each answer stores and sends.

### Why our own card

`vanilla-cookieconsent` keeps the answer, its age and its revision. Its own window is not used: its close button counts as a refusal, and it cannot mark the answer given before. A hosted service such as CookieYes would add a third-party script to every page and one more processor.

### What does not change

No profiles, replay, autocapture or surveys on the site, and nobody is identified there.

## Amendment 2026-12-22: the business numbers and how each is counted

The four measures are on the admin area's [Numbers page](../admin.md#the-numbers-page). One database function, `admin_business_numbers`, answers them live and stores nothing. It returns totals only: no breakdown by organization, member or place, so none of them can single anyone out.

| Measure                          | Counts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Over                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Do new organizations get started | Organizations whose first document revision was written within 7 days of creation, of those at least 7 days old                                                                                                                                                                                                                                                                                                                                                                                       | The last 12 weeks, by week from Monday in Bucharest                      |
| Do organizations come back       | Of the organizations that did something 31 to 60 days ago, those that did it again in the last 30 days: a document written, a training held in the app, a knowledge test finished in the portal, an electronic signature, an AI import confirmed, or any of these                                                                                                                                                                                                                                     | Rolling 30 days, not calendar months, so no month is judged half through |
| Do trials convert                | Trials whose first payment came by 7 days after the day they were due to end. Paying ends a trial at once ([ADR 029](adr-029-billing-plans-and-trials.md#amendment-2026-11-14-choosing-a-plan-ends-the-trial)), so each is judged by its due day: by the day it ended, payers would enter the count before the others who signed up with them. The 7 days are for owners who decide once the account is read-only. Later payments are shown apart. An organization that never had a trial is left out | Trials due to end 7 to 97 days ago                                       |
| Is signing reliable              | Signing sessions by outcome: everything signed, some of it, nothing though the code was accepted, a wrong code three times, a code that expired. A session is one code sent, and a code is spent once accepted, so whoever tries again with a new code counts twice. A session still open is left out                                                                                                                                                                                                 | Codes sent in the last 30 days                                           |

**Sources.** Work is read from the [audit log](adr-033-audit-log.md), which outlives a deleted client, and imports from their own table. What a platform admin did in an organization they are no member of is left out: they can only have been acting as one. So is what the log marks as done while impersonating, which holds even after the admin loses the role; imports carry no such mark. Paper records typed in are left out, since they show data entry and not use. The log starts on 2026-11-01, so an older organization that made its first document before then reads as not started.

**Test organizations** are left out unless the admin asks for them: an organization that is or ever was a tester's (`tester_allowances`, or a change of its subscription that says so), one with a platform admin among its members, and one without a subscription row, which is seeded or older than billing. The page says how many there are.

**What it does not show.** A code that could not be sent leaves no session, and why an item failed to sign goes only to the API's log. An item leaves its session when its training, employee or client is deleted, so a session can lose the part that was not signed, or leave the count. Documents a bulk update writes in the background carry no actor, so those an admin started while acting as a member count as the customer's. Once organizations are deleted 30 days after their access ends ([#1657](https://github.com/PCRinus/ssm-usor/issues/1657)), the ones that never paid would vanish from the trials and the new organizations and make both look better, so that work must keep a count of them.
