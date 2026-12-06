# ADR 049: Radar, the organisations near a provider that probably need SSM and SU now

- Status: accepted
- Date: 2026-12-06
- Builds on [ADR 007](adr-007-leads-and-service-contracts.md) (offers) and [ADR 029](adr-029-billing-plans-and-trials.md) (plan features).

## Context

Providers find clients by word of mouth and by cold calls. Commercial lists sell "new firms with a phone number" (Companero's "Radar Firme Noi", DataDriven's expiring public contracts), but none says why a firm needs SSM or SU now, and none hands the firm to the provider's own offers. Mircea asked on 2026-12-05 for a page that does both: the firms and public bodies in the provider's area with a public fact that makes them timely, their published contact data, and a way to make one an offer.

The research of 2026-12-05 and 2026-12-06 is kept outside the repository (`~/Documents/ssm-usor-research/radar-2026-12-05/` and `radar-2026-12-06/`): four source sweeps, a legal report and a market report. Decisions taken with Mircea on 2026-12-06:

- **Free and public sources only** for now: no paid vendor, no source we must write to for permission. openapi.ro, Companero, Termene, FirmeNoi and Google Places are out.
- **Contact data is required.** A list without phone and e-mail is not worth launching. Phones are shown only where the firm published them itself; a mobile number found only in ANAF's register is likely the founder's own and is not shown (issue to revisit).
- **One quiet line about e-mail.** Legea 506/2004 art. 12 (1) and (4) require prior express consent for commercial e-mail and SMS, legal persons included. Radar says so once per page; it never claims a live call is allowed, since that reading is unsettled. Phone calls are expected to be the main channel.
- **The name is Radar**, though two competitors use the word.
- **Owners only, on plans with offers.**

Where the data can be read from was tested on 2026-12-06 from a GitHub runner: ANAF's web services, ANOFM's job API, Overture's bucket, OpenFreeMap and Photon answer; **data.gov.ro does not** (connection timeouts), the same refusal of datacenter networks that Portal Legislativ showed ([ADR 017](adr-017-legislation-monitoring.md)).

## Decision

### What Radar shows

A **Radar** page for owners: organisations in the provider's **zone** with at least one recent **signal** (_semnal_), each row with the organisation's name, locality, the signal as one plain sentence with its date and source, the contact data, and two actions: **Adaugă la Oferte** (creates an offer, ADR 007, with the contact filled in) and **Ignoră** (hides the organisation for this provider; undoable). An organisation that is already a client or an offer of the provider shows that instead of the first action.

A map beside the list shows the same results, the zone and the provider's office. The layout is the canvas direction with the highest council score on 2026-12-06 (artifact `KJygSnHDjHVFLYLT3Hb1yH`).

Below the list, once: "Ofertele prin e-mail sau SMS cer acordul prealabil al firmei (Legea 506/2004, art. 12)." with the help icon, which opens the help article's section on contacting the organisations Radar finds.

### Signals in the first version

| Signal       | Sentence (example)                                                 | Source                                           | How it is read                                                                                                                                 |
| ------------ | ------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `angajeaza`  | "Caută 3 dulgheri pentru punctul de lucru din Rădăuți."            | ANOFM job offers                                 | Daily, ANOFM's public job API (`mediere.anofm.ro`), whole country (about 8,000 open offers); employer CUI and work locality are in each offer. |
| `firma_noua` | "Înregistrată la 2 decembrie 2026, activitate: fabricarea pâinii." | ONRC open data (CC BY 4.0)                       | When ONRC publishes a new snapshot: firms registered in the last 90 days.                                                                      |
| `crestere`   | "Are 11 angajați în bilanțul pe 2025, față de 4 pe 2024."          | Ministerul Finanțelor balance sheets (CC BY 4.0) | Once a year, the national bulk file: average headcount grew by at least 2, or from 0 to at least 1.                                            |
| `achizitie`  | "A cumpărat servicii SSM în martie 2025."                          | SEAP open data (CC BY 4.0)                       | Quarterly bulk files: direct purchases and award notices with SSM or SU CPV codes, by public buyers.                                           |

A job offer from an established employer is a weak signal: every employer needs SSM from its first employee, so it most likely has a provider already (Mircea, 2026-12-06). The `angajeaza` signal therefore carries the context that makes it strong, and the list ranks those cases first: the employer's headcount in its last balance sheet (first employees: at most 2), its registration date (young: registered in the last 24 months), and a work locality in another county than its registered office (a new site; București and Ilfov count as one county). These come from ANAF's balance-sheet service (`webservicesp.anaf.ro/bilant`, reachable from a runner) and the company lookup. An offer with none of them stays, lower in the list, until the measuring run decides whether to keep it. The same holds for `crestere`: a jump from a written 0 is the strong case, and a balance sheet that leaves the headcount blank is not compared at all.

A signal is shown for twelve months after its date (an open ANOFM offer until it closes), then dropped.

ONRC, the balance sheets and SEAP's bulk files are on data.gov.ro, which a runner cannot reach. They change monthly at most, so their import is a command run from a machine on a home connection (as `legislation:check` once was) until a relay on the home server carries them; that relay is an issue, not part of this ADR. ANOFM, ANAF and Overture run daily or monthly in a GitHub Actions workflow.

### Who is included

Legal persons and public bodies only. Sole traders (PFA, II, IF) are left out: their name and address are the owner's personal data. Firms ANAF lists as inactive or struck off are left out.

### Organisation details and contacts

- **Details** (name, legal form, CAEN, address, state): ONRC's file, then ANAF's VAT-registry lookup (`webservicesp.anaf.ro`, v9, 100 CUIs a request, one request a second) for those ONRC does not cover, such as public buyers.
- **Phone, e-mail, website:** Overture Places (monthly GeoParquet, CDLA Permissive 2.0 / Apache 2.0; in Suceava county 78 % of places carry a phone and 53 % an e-mail). Overture has no CUI, so a place is matched to an organisation only when exactly one place in the same locality carries the same normalised name (legal-form words, punctuation and diacritics removed); anything less certain is left unmatched. A wrong firm's number is worse than none.
- **Website** also from ONRC's `WEB` column.
- **ANAF's phone** only when it is a landline (starts with 02 or 03). Mobiles found only there are not shown.
- **Public bodies' contacts** from the public institutions' contact list on data.gov.ro, with the bulk import.
- Each contact keeps its source, shown on the organisation's row.

### Where an organisation sits on the map

At the matched Overture place when there is one; otherwise at its locality's centre, drawn as an approximate position (the canvas's dashed pin). Locality centres come from Overture's divisions theme, loaded with the contacts.

### The zone

Per organization: a list of counties, by default the organization's own county, and the office position, by default the organization's locality centre. Owners change it in **Zona și sursele**, where they also turn signal kinds off. A distance filter (10 to 100 km from the office) narrows the list without changing the zone.

### Data model

- `radar_organizations`: one row per CUI. Public facts shared by every tenant: name, legal form, CAEN, county code, locality, address, position and its precision (`exact`, `locality`), website, phone, e-mail, each contact's source, updated at.
- `radar_signals`: kind, CUI, date, the facts the sentence is built from (`jsonb`), source, the source's own reference (unique per source), first seen, last seen.
- `radar_localities`: county code, name, normalised name, position (for the zone and the approximate pins).
- `radar_settings` (per organization): counties, office position, signal kinds turned off, last visit (for "Nou de la ultima vizită").
- `radar_dismissals` (per organization): CUI, who, when.

The three public tables are written only with the secret key by the import. Members cannot read them directly; the API reads them for an owner of an organization with the feature, and filters by the zone. The two per-organization tables follow the usual member policies, owners only.

### The feature and the switch

Radar is a **plan feature** of ADR 029 that follows offers: where `organization_has_offers` is false, the page and the API refuse with `403` and the reason `radar_not_in_plan`; specialists never see it. Each environment also has a switch, `RADAR_ENABLED`: on in non-prod, off in production until Mircea turns it on. With the switch off the API answers `404` and `/me` says the feature is absent, so the sidebar hides it. The pull request that turns it on in production carries the `## Actualizări` block.

### The map

MapLibre GL, loaded only on the Radar page, with OpenFreeMap's vector tiles (OpenStreetMap data, free, no key) restyled to the house palette as on the canvas. The attribution line names OpenStreetMap, OpenFreeMap and Overture. If OpenFreeMap fails, the page keeps the list and shows the map-failed state; serving a Romania extract from our own storage is the fallback, as an issue.

### Sources and credit

The help article lists every source with its licence and what Radar takes from it. Each row links its signal's source.

## Left out

- Paid data, and any source that needs a written permission.
- Signals other than the four above. Each candidate is an issue: employers of non-EU workers (IGI WorkinRomania), ISU authorisations, SITUR tourism units, environmental permits, ADR Nord-Est contracts, EURES offers, schools, pharmacies and clinics, e-mails from firms' own websites.
- A sales pipeline inside Radar: an organisation becomes an offer and lives there.
- Sending anything from Radar.
- Founders' mobile numbers (issue).

## Consequences

- The app now holds data about organisations that are not anyone's clients. It is public data about legal persons; personal data is kept out by the sole-trader rule and the mobile rule. The privacy notice gets a line about Radar's sources.
- Three bulk sources need a manual import until a relay exists; their signals can lag by a month.
- The import adds a GitHub Actions workflow with a daily schedule.

## Order of work

1. This ADR and the glossary terms.
2. Database: the five tables, the policies, the feature function, a seed for local development.
3. Import: a `packages/radar` package (parsers, the Overture match, the sentence facts), the `radar:import` command for the bulk sources and the `Radar` workflow for ANOFM, ANAF and Overture; first run on non-prod.
4. API: `GET /radar` (filters, paging), `GET/PUT /radar/settings`, `POST /radar/{cui}/dismiss` and its undo, `POST /radar/{cui}/offer`; the contract and the generated client.
5. App: the page, the zone dialog, the sidebar entry, the help article and its topics.
6. Check on non-prod with real data; issues for the left-out sources.
