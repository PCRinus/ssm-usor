# ADR 049: Radar, the organisations near a provider that probably need SSM and SU now

- Status: accepted
- Date: 2026-12-06
- Amended 2026-12-15: [nearby new firms and shared phone numbers](#who-is-included), [production launch and scheduled imports](#the-feature-and-the-switch).
- Amended 2026-12-16: [ANAF company mobiles and shared numbers](#company-phones-declared-to-anaf), [company rows and Google search](#what-radar-shows).
- Builds on [ADR 007](adr-007-leads-and-service-contracts.md) (offers) and [ADR 029](adr-029-billing-plans-and-trials.md) (plan features).

## Context

Providers find clients by word of mouth and by cold calls. Commercial lists sell "new firms with a phone number" (Companero's "Radar Firme Noi", DataDriven's expiring public contracts), but none says why a firm needs SSM or SU now, and none hands the firm to the provider's own offers. Mircea asked on 2026-12-05 for a page that does both: the firms and public bodies in the provider's area with a public fact that makes them timely, their published contact data, and a way to make one an offer.

The research of 2026-12-05 and 2026-12-06 is kept outside the repository (`~/Documents/ssm-usor-research/radar-2026-12-05/` and `radar-2026-12-06/`): four source sweeps, a legal report and a market report. Decisions taken with Mircea on 2026-12-06:

- **Free and public sources only** for now: no paid vendor, no source we must write to for permission. openapi.ro, Companero, Termene, FirmeNoi and Google Places are out.
- **Contact data was initially required** (amended below on 2026-12-15). A list without phone and e-mail is not worth launching. The initial rule excluded mobiles found only in ANAF’s register because they may reach a founder personally. See the 2026-12-16 amendment below.
- **One quiet line about e-mail.** Legea 506/2004 art. 12 (1) and (4) require prior express consent for commercial e-mail and SMS, legal persons included. Radar says so once per page; it never claims a live call is allowed, since that reading is unsettled. Phone calls are expected to be the main channel.
- **The name is Radar**, though two competitors use the word.
- **Owners only, on plans with offers.**

Where the data can be read from was tested on 2026-12-06 from a GitHub runner: ANAF's web services, ANOFM's job API, Overture's bucket, OpenFreeMap and Photon answer; **data.gov.ro does not** (connection timeouts), the same refusal of datacenter networks that Portal Legislativ showed ([ADR 017](adr-017-legislation-monitoring.md)).

## Decision

### What Radar shows

A **Radar** page for owners: organisations in the provider's **zone** with at least one recent **signal** (_semnal_), each row with the organisation's name, locality, the signal as one plain sentence with its date and source, the contact data, and two actions: **Adaugă la Oferte** (creates an offer, ADR 007, with the contact filled in) and **Ignoră** (hides the organisation for this provider; undoable). An organisation that is already a client or an offer of the provider shows that instead of the first action.

Amended 2026-12-16 with Mircea. Each row groups the name and activity with the signal date and source. The locality opens the map. Phone and e-mail have equal prominence, and missing channels leave no placeholders. Every organisation offers **Caută firma pe Google**, including those with contacts. Only a click opens a search for the original name, CUI, locality and the word `contact`. The search link omits contact details and sends no referrer.

A map beside the list shows the same results, the zone and the provider's office. The layout is the canvas direction with the highest council score on 2026-12-06 (artifact `KJygSnHDjHVFLYLT3Hb1yH`).

Below the list, once: "Ofertele prin e-mail sau SMS cer acordul prealabil al firmei (Legea 506/2004, art. 12)." with the help icon, which opens the help article's section on contacting the organisations Radar finds.

### Signals in the first version

| Signal       | Sentence (example)                                                 | Source                                           | How it is read                                                                                                                                 |
| ------------ | ------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `angajeaza`  | "Caută 3 dulgheri pentru punctul de lucru din Rădăuți."            | ANOFM job offers                                 | Daily, ANOFM's public job API (`mediere.anofm.ro`), whole country (about 8,000 open offers); employer CUI and work locality are in each offer. |
| `firma_noua` | "Înregistrată la 2 decembrie 2026, activitate: fabricarea pâinii." | ONRC open data (CC BY 4.0)                       | When ONRC publishes a new snapshot: firms registered in the last 90 days.                                                                      |
| `crestere`   | "Are 11 angajați în bilanțul pe 2025, față de 0 pe 2024."          | Ministerul Finanțelor balance sheets (CC BY 4.0) | Once a year, the national bulk file: average headcount grew from a written 0 to at least 1.                                                    |
| `achizitie`  | "A cumpărat servicii SSM în martie 2025."                          | SEAP open data (CC BY 4.0)                       | Quarterly bulk files: direct purchases and award notices with SSM or SU CPV codes, by public buyers.                                           |

A job offer from an established employer is a weak signal: every employer needs SSM from its first employee, so it most likely has a provider already (Mircea, 2026-12-06). The `angajeaza` signal therefore carries the context that makes it strong: first employees (at most 2 in the employer's last balance sheet); a young, small firm (registered in the last 24 months, with a headcount unknown or at most 9: a young firm of 159 is not a lead); or a new site (a work locality in another county than the registered office; București and Ilfov count as one county). These come from ANAF's balance-sheet service (`webservicesp.anaf.ro/bilant`, reachable from a runner) and the company lookup. For `crestere` only a jump from a written 0 is strong, and a balance sheet that leaves the headcount blank is not compared at all.

**Radar lists a job offer or a growth only when it is strong** (Mircea, 2026-12-06: the useful leads are firms at the start of the road and new sites of existing ones). Weak job offers stay stored to carry the headcount between runs. The import skips growth from a positive headcount before looking up employers, so those rows do not consume the daily refresh budget. The daily ANOFM run recalculates the strength of every open offer.

A registration stays new through day 90. A job offer stays until it closes. Growth and purchases stay for twelve months.

GitHub runners cannot reach data.gov.ro, which hosts four bulk sources. Until the [home relay](https://github.com/PCRinus/ssm-usor/issues/1296) is available, import ONRC registrations, Ministry of Finance balance sheets, SEAP purchases and the public institutions' contact list from a home connection with `pnpm radar:import`. The GitHub Actions workflow runs ANOFM and ANAF daily and Overture monthly. A manual dispatch can also run any of these three sources.

### Who is included

Amended 2026-12-15 with Mircea. The phone or e-mail requirement hid every one of the 108 recent Suceava registrations in the non-prod sample. Include legal persons registered within 90 days even when neither is available. These follow all organisations with a phone or e-mail in the same list. Only the registration qualifies without contact details. Its row offers a Google search for the firm's public name, CUI and locality, initiated only by a click. **Firme noi** selects just registrations within the existing search and distance.

Within each contact group, put new prospects before existing clients and offers. Rank registrations first, then hiring with a confirmed headcount of at most two, then other strong job offers and first headcount growth, then purchases. Within a priority, lower a firm whose only contact is a shared phone. The original comparison covered ANAF landlines on recent registrations. Compare national phone numbers across distinct CUIs nationwide, before filtering by zone or search, and flag the shared number even if the firm has an email. Break ties in distance bands (through 10 km, through 30 km, farther, unknown), newest first within each band. A locality centre is too approximate to make a one-kilometre difference outweigh the date. Use only in-range signals for the row, marker and ranking. The office defaults to the organisation's locality centre, including Bucharest sector and village/commune address formats.

Sole traders (PFA, II, IF) are left out: their name and address are the owner's personal data. Firms ANAF lists as inactive or struck off are left out.

### Organisation details and contacts

- **Details** (name, legal form, CAEN, address, state): ONRC's file, then ANAF's VAT-registry lookup (`webservicesp.anaf.ro`, v9, 100 CUIs a request, one request a second) for those ONRC does not cover, such as public buyers.
- **Phone, e-mail, website:** Overture Places (monthly GeoParquet, CDLA Permissive 2.0 / Apache 2.0; in Suceava county 78 % of places carry a phone and 53 % an e-mail). Overture has no CUI, so a place is matched to an organisation only when exactly one place in the same locality carries the same normalised name (legal-form words, punctuation and diacritics removed); anything less certain is left unmatched. A wrong firm's number is worse than none.
- **Website** also from ONRC's `WEB` column.
- **ANAF** supplies Romanian landlines (02 or 03) and company mobiles as described below.
- **Public bodies' contacts** from the public institutions' contact list on data.gov.ro, with the bulk import.
- Each contact keeps its source, shown on the organisation's row.

### Company phones declared to ANAF

Amended 2026-12-16. In a dry run on 100 recent Timiș SRLs without a phone or email in Radar, 85 had a valid Romanian mobile in ANAF. The prefix establishes neither ownership nor consent. [ANAF’s specification](https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/doc_WS_V9.txt) identifies the field as the fiscal-domicile phone.

Accept an 07 mobile only when ANAF reports a legal person and a J (company) or C (cooperative) registration. Existing exclusions still apply. Keep the phone on the organisation and label it **Telefon declarat la ANAF**. Never infer a contact name. Keep a matched Overture phone in preference to the fiscal phone. An owner can copy the number into an offer. This records a contact for the firm, without identifying a representative.

**Rollout and rollback.** Decide on the legal basis and notice before merge. Non-prod imports from main, and the next production release includes the notice and importer together. The production importer uses the tag from the latest Deploy production run only after the deployment succeeded. The job that records the update in production runs only after that success. Its own failure does not invalidate the deployed tag. If the run is incomplete, the deployment cannot be confirmed or the tag cannot be resolved, stop instead of using an earlier release.

A rollback changes the code, leaving already stored mobiles visible until refreshed. The previous importer rechecks up to 2,000 organisations per daily run by default. A rollback does not recall copies in offers.

Compare Romanian numbers across distinct CUIs with live qualifying signals, regardless of phone source, age of the firm or provider filters. A match can mean a shared office or intermediary. Only the warning is disclosed, without the other CUIs.

**Privacy assessment for review.** SSM Ușor selects the records and makes them available to eligible owners for B2B prospecting. A company can be reached through a number that also identifies a person. See [CJEU C-710/23, paragraphs 22–25](https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX%3A62023CJ0710#page=8). Where that happens, the proposed interest is connecting local providers with prospective business customers under [GDPR Article 6(1)(f)](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/). The sample shows the coverage gap of relying on landlines and business listings. It does not establish necessity or a favourable balance. A person supplying a fiscal contact may not expect disclosure to multiple providers or repeated sales calls. Restricted access, source attribution and shared-number warnings reduce some risks. A business listing or a company-provided contact would offer stronger evidence of intended use.

The proposed notice identifies SSM Ușor as controller for Radar and names the recipients. It removes the blanket statement “Nu vindem date personale” because paying customers can see numbers that may identify individuals. Review that wording together with the proposed Article 6(1)(f) basis before merge. Individual notice by first disclosure, or a supported Article 14 exception, remains unresolved. The existing privacy email accepts rights requests. Ignoring a firm is a provider preference and cannot implement an individual's objection to marketing under Article 21. Public removal and durable suppression across imports are deferred to [#1518](https://github.com/PCRinus/ssm-usor/issues/1518). A number in Radar does not establish permission for outreach under [Law 506/2004, Article 12](https://legislatie.just.ro/Public/DetaliiDocument/315560).

### Where an organisation sits on the map

At the matched Overture place when there is one; otherwise at its locality's centre, drawn as an approximate position (the canvas's dashed pin). Locality centres come from Overture's divisions theme, loaded with the contacts.

### The zone

Per organization: a list of counties, by default the organization's own county, and the office position, by default the organization's locality centre.

An organisation is in a zone through its listed signals. A job offer at a new site counts in the work county, not the seat's: the organisation is listed to the work county's providers, its row's locality, map position (the work locality's centre, approximate) and distance are the work site's, and the seat's providers see it only if another listed signal puts it at the seat. Of several sites in one zone the row takes the place of its highest-priority signal, then the one nearest the office. Every other signal counts at the seat. An offer in Ilfov from a firm seated in București, or the reverse, counts in both, as one area. Owners change it in **Zona și sursele**, where they also turn signal kinds off. A distance filter (10 to 100 km from the office) narrows the list without changing the zone.

### Data model

- `radar_organizations`: one row per CUI. Public facts shared by every tenant: name, legal form, CAEN, county code, locality, address, position and its precision (`exact`, `locality`), website, phone, e-mail, each contact's source, updated at.
- `radar_signals`: kind, CUI, date, the facts the sentence is built from (`jsonb`), source, the source's own reference (unique per source), first seen, last seen.
- `radar_localities`: county code, name, normalised name, position (for the zone and the approximate pins).
- `radar_settings` (per organization): counties, office position, signal kinds turned off, last visit (for "Nou de la ultima vizită").
- `radar_dismissals` (per organization): CUI, who, when.

The three public tables are written only with the secret key by the import. Members cannot read them directly; the API reads them for an owner of an organization with the feature, and filters by the zone. The two per-organization tables follow the usual member policies, owners only.

### The feature and the switch

Radar is a **plan feature** of ADR 029 that follows offers: where `organization_has_offers` is false, the page and the API refuse with `403` and the reason `radar_not_in_plan`; specialists never see it. Each environment also has a switch, `RADAR_ENABLED`: on in non-prod, off in production until Mircea turns it on. With the switch off the API answers `404` and `/me` says the feature is absent, so the sidebar hides it. The pull request that turns it on in production carries the `## Actualizări` block.

(Amended 2026-12-15.) Mircea approved enabling `RADAR_ENABLED` in production after the initial data import. The scheduled imports refresh production and non-prod one at a time. Manual dispatch defaults to non-prod and can target production explicitly.

### The map

MapLibre GL, loaded only on the Radar page, with OpenFreeMap's vector tiles (OpenStreetMap data, free, no key) restyled to the house palette as on the canvas. The attribution line names OpenStreetMap, OpenFreeMap and Overture. If OpenFreeMap fails, the page keeps the list and shows the map-failed state; serving a Romania extract from our own storage is the fallback, as an issue.

### Sources and credit

The help article lists every source with its licence and what Radar takes from it. Each row links its signal's source.

## Left out

- Paid data, and any source that needs a written permission.
- Signals other than the four above. Each candidate is an issue: employers of non-EU workers (IGI WorkinRomania), ISU authorisations, SITUR tourism units, environmental permits, ADR Nord-Est contracts, EURES offers, schools, pharmacies and clinics, e-mails from firms' own websites.
- A sales pipeline inside Radar: an organisation becomes an offer and lives there.
- Sending anything from Radar.
- Personal contact directories and any inference of who answers a company phone.

## Consequences

- The app now holds data about organisations that are not anyone's clients. The privacy notice describes the sources, the audience and the possibility that a company phone identifies an individual.
- Four bulk sources need a manual import until a relay exists; their signals can lag by a month.
- The import adds a GitHub Actions workflow with a daily schedule.

## Order of work

1. This ADR and the glossary terms.
2. Database: the five tables, the policies, the feature function, a seed for local development.
3. Import: a `packages/radar` package (parsers, the Overture match, the sentence facts), the `radar:import` command for the bulk sources and the `Radar` workflow for ANOFM, ANAF and Overture; first run on non-prod.
4. API: `GET /radar` (filters, paging), `GET/PUT /radar/settings`, `POST /radar/{cui}/dismiss` and its undo, `POST /radar/{cui}/offer`; the contract and the generated client.
5. App: the page, the zone dialog, the sidebar entry, the help article and its topics.
6. Check on non-prod with real data; issues for the left-out sources.
