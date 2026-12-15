# @ssm-usor/radar

The import behind Radar ([ADR 049](../../docs/architecture/adr-049-radar.md)). It reads public
sources, keeps the legal persons and public bodies with a recent **signal**, and writes them to
the three public tables `radar_organizations`, `radar_signals` and `radar_localities`, with the
secret key only.

```sh
pnpm radar:import <sources...> [--env local|non-prod|production] [--dry-run]
```

| Source       | Reads                                                                                                                                 | Writes                                      | Where it runs     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ----------------- |
| `anofm`      | ANOFM's open job offers (`mediere.anofm.ro`, its public JSON API), and each employer's registration date and last headcount from ANAF | `angajeaza` signals; drops closed offers    | workflow, daily   |
| `anaf`       | ANAF's VAT registry (v9) for the organisations refreshed longest ago                                                                  | seat, CAEN, phone; drops inactive firms too | workflow, daily   |
| `overture`   | Overture Places and Divisions for Romania (DuckDB over the public S3 bucket)                                                          | contacts, exact positions, locality centres | workflow, monthly |
| `onrc`       | ONRC's newest `od_firme.csv` snapshot on data.gov.ro                                                                                  | `firma_noua` signals, seats, websites       | home connection   |
| `mf`         | The Ministry of Finance's balance sheets (`web_bl_bs_sl_an*`, `web_uu_an*`), two years                                                | `crestere` signals                          | home connection   |
| `seap`       | SEAP's quarterly direct purchases and award notifications (xlsx and ods)                                                              | `achizitie` signals                         | home connection   |
| `institutii` | The public institutions' contact list on data.gov.ro                                                                                  | e-mail of communes, towns and counties      | home connection   |

data.gov.ro refuses GitHub's network, so the last four are run by hand from a home connection
until a relay carries them. Every organisation a source names is looked up in ANAF before it is
stored (100 CUIs a request, one request a second); sole traders (PFA, II, IF, AF and one-person
professional offices), inactive and struck-off firms are left out with their signals. A run ends
with the expiry sweep: signals a day past `expires_on`, then organisations left with none.

ANAF supplies the fiscal-domicile phone. A Romanian 07 mobile is eligible only with both
`PERSOANA JURIDICA` and a J or C registration. A valid Romanian 02 or 03 landline remains
eligible for other included organisations. A matched Overture phone takes priority. The ANAF
refresh withdraws a phone it no longer accepts. Radar compares Romanian phones across all
CUIs with qualifying live signals, including other counties and other contact sources.

A signal has strength 2 when it says the organisation most likely has no provider yet: a job offer
from an employer with at most 2 employees in its last balance sheet, registered in the last 24
months with a headcount unknown or at most 9, or hiring in another county than its seat (București
and Ilfov count as one); growth from a written headcount of 0. Radar lists a job offer or a growth
only at strength 2. Weak job offers carry headcounts between runs. Growth from a positive
headcount is discarded before any ANAF requests. Growth is compared only between two written headcounts: a balance sheet that leaves
the indicator blank is unknown, not 0. ANAF's balance-sheet service answers one CUI a request, 1.2 s
each as measured, so `anofm` asks it for at most 500 employers a run (some 10 minutes) and carries
each answer in the employer's offers for the year it covers; until then an offer has no `employees`,
and a young firm's offer is strong until its headcount says otherwise.

Every `anofm` run reads all open offers again and upserts each with the strength worked out on the
day, so a change of the rule reaches every stored offer on the next run. `mf` signals are written
once a year; the from-0 rule has not changed, so they need no rerun.

Options: `--limit <n>` passes at most n signals per source (a trial), `--sample <n>` prints rows
of a dry run, `--dump <file>` writes a dry run's rows as JSON lines, `--anaf-refresh <n>` (default
2000), `--balance-sheets <n>` (default 500), `--cache-dir <path>`, `--no-sweep`. Downloads are
kept in the cache directory and reused.

- `--env non-prod` reads `apps/api/.dev.vars` of the main checkout itself, never prints it, and
  refuses any project but non-prod.
- `--env local` reads the local stack's keys from `supabase status`.
- Without `--env`, the workflow accepts only the non-prod URL and a secret key.
- `--env production` requires `SUPABASE_URL=https://auth.ssmusor.ro` and `SUPABASE_SECRET_KEY`.
  The workflow uses the corresponding GitHub environment. Manual dispatch defaults to non-prod.
  The scheduled runs refresh production and non-prod sequentially. Production checks out
  the tag deployed by the latest Deploy production run, including a rollback. A failed
  post-deployment release note job does not change the deployed tag. If the latest run is
  unfinished or its deployment cannot be confirmed, the production import stops. Retry after
  a confirmed deployment. Non-prod uses main.
- `--dry-run` runs everything against an in-memory store and writes nothing.

On a home connection, run `pnpm radar:import onrc overture --env non-prod` when ONRC publishes a
snapshot. For production, use the same command with `--env production` and the production settings
above, from a clean checkout of the deployed commit. The CLI uses authenticated `gh` to check
the commit. Run `bash packages/radar/scripts/production-commit.sh` to see which commit to use.
Include `overture` to match contacts immediately. Registration signals expire 90 days after
registration. A firm without a published phone or email appears only through such a signal, after
organisations with contact details. Run `mf` with the annual balance sheets and `seap institutii`
for quarterly purchases. Avoid overlapping the scheduled import.

`overture` and `seap` (its `.xlsx` files) need the DuckDB command line (`brew install duckdb`, or `DUCKDB_PATH`); the workflow
installs a pinned release. The rows are typed by the generated `apps/api/src/database.types.ts`,
imported for its types only; `turbo.json` makes the package's typecheck re-run when it changes.

## How an organisation is matched to an Overture place

Overture has no CUI. A place's county is the county of the commune or town area that holds it; it
is filed under its address locality and under that commune or town. A place is an organisation's
only when, in that county and locality, it is the one place whose normalised name (legal form,
punctuation, case and diacritics removed) equals the organisation's, and the organisation is the
only one there with that name. Names shorter than three letters never match. A place no longer
matched takes back its contacts and its exact position.

## Dry runs of 2026-12-06

From a home connection, `--dry-run` against the real sources, ANAF looking up every new CUI.
Overture release `2026-11-18.0`. `seap` ran before the strength rule and the locality fixes, and
`mf` was rerun on the committed code; the last run (`overture onrc anofm anaf`) ran on the code as committed, except that ANAF's
address details were still read.

**Daily sources (`overture anofm anaf`, with `onrc` in the same run)**

| Step     | Read                                                 | Result                                                                                                                                                                         |
| -------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overture | 14,410 locality points                               | 13,393 localities (1,017 same name twice in a county, the largest kept); 46 s                                                                                                  |
| ANOFM    | 8,375 offers listed, 8,375 read                      | 8,278 signals of 3,966 employers; 53 offers without a CUI, 20 by sole traders; 5 sole traders and 9 inactive employers left out after ANAF                                     |
| Strength | 3,966 employers in ANAF, 1,200 balance sheets asked  | 1,780 offers strong: 1,187 work in another county (140 between Ilfov and București, no longer strong), 439 young employer, 284 at most 2 employees; 97 without a balance sheet |
| Time     |                                                      | `anofm` 28 min, of which 22 for the balance sheets; 2,766 employers left for the next runs                                                                                     |
| Refresh  | 2,000 longest unrefreshed                            | 34 s                                                                                                                                                                           |
| Places   | 360,569 open places in Romania, 280,466 with a phone | 496 of 11,434 matched (4.3 %; ANOFM alone, an earlier run: 475 of 3,966, 12.0 %), 49 ambiguous; 61 without a position                                                          |

**Home sources**

| Source       | Read                                                                                           | Result                                                                                                                                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onrc`       | `firme-04-11-2026`, 4,233,074 rows (208,908 without a usable CUI)                              | 7,485 firms registered in the last 90 days (SRL 7,425, SA 9, other 51); 5,462 new sole traders left out; all 7,485 resolved in ANAF; 168 s                                                                                                                                |
| `mf`         | 2024 (968,594 rows) against 2025 (918,232 rows), both balance-sheet files                      | 34,214 grew between written headcounts (3,967 from a written 0, strength 2); 33,848 signals and organisations; 260 inactive, 103 struck off, 2 sole traders left out, 1 unresolved; 11 min (rerun on the committed code; the first run, a blank counted as 0, had 55,625) |
| `seap`       | 14 quarterly files of 2025 and 2026 (4.4 million rows; a stray `.xls` of 1–4 Oct 2026 skipped) | 8,338 SSM or SU service purchases in the last 12 months (SSM 6,158, SU 2,180) by 3,861 buyers; 7,432 older ones expired; 3 buyers struck off; 91 s                                                                                                                        |
| `institutii` | 3,186 rows, 2,952 units with an e-mail                                                         | 917 of 3,223 public bodies among the SEAP buyers got their council's e-mail                                                                                                                                                                                               |
| `overture`   | as above                                                                                       | SEAP buyers: 696 of 3,858 matched (18.0 %); ONRC + MF + ANOFM together: 3,406 of 64,583 (5.3 %)                                                                                                                                                                           |

Forty matches picked evenly from those 3,406 were compared with the place's own address in
Overture: 24 are on the street of the registered seat (21 at the same or a neighbouring number),
14 elsewhere in the same town (a shop or work point, or another firm of the same name; the data
cannot tell), 2 have no street. Without a position: 61 of 11,434 in the last run (69 of 3,966
before the old `î` spelling and `X Mun. Y` were read), the rest villages Overture lacks or names
otherwise (Fundeni in Ilfov, ANAF's `Roșiori de Vede`).

Contacts, home run without SEAP (64,583 organisations): phone from ANAF 5,508, Overture 3,179,
none 55,896; e-mail from Overture 2,724, none 61,846; website from ONRC 512, Overture 2,420. SEAP's
3,858 buyers: phone ANAF 1,894 / Overture 573, e-mail institutions 917 / Overture 455.

A row of each kind in the shape `--sample` prints it (contacts masked by the command); the names,
CUIs and offer number are invented:

```json
{ "cui": "90000103", "name": "LIVADA DE SUS PAN SRL", "county": "BV", "locality": "Codlea",
  "kind": "angajeaza", "strength": 2, "happenedOn": "2026-12-06", "expiresOn": "2027-03-05",
  "facts": { "occupation": "ambalator manual", "openPositions": 3, "workLocality": "București",
             "workCountyCode": "B", "offerId": 3400017, "registeredOn": "2014-05-26",
             "registeredCountyCode": "BV", "employees": 44, "employeesYear": 2025 } }
{ "cui": "90000111", "name": "CLINICA VERDE MED S.R.L.", "county": "MH", "locality": "Drobeta-Turnu Severin",
  "kind": "firma_noua", "strength": 1, "happenedOn": "2026-10-30", "expiresOn": "2027-10-30",
  "facts": { "registeredOn": "2026-10-30", "caenCode": "8622" } }
{ "cui": "90000120", "name": "ATELIER NORD 2000 SRL", "county": "AR", "locality": "Felnac",
  "kind": "crestere", "strength": 1, "happenedOn": "2026-06-11", "expiresOn": "2027-06-11",
  "facts": { "yearFrom": 2024, "employeesFrom": 49, "yearTo": 2025, "employeesTo": 54 } }
{ "cui": "90000138", "name": "CLUBUL SPORTIV EXEMPLU", "county": "OT", "locality": "Caracal",
  "kind": "achizitie", "strength": 1, "happenedOn": "2025-12-08", "expiresOn": "2026-12-08",
  "facts": { "domain": "ssm", "cpvCode": "71317000-3", "title": "Servicii SSM+SU", "valueRon": 1200 } }
```

## First write to a real database, 2026-12-06

`overture onrc anofm --env local --balance-sheets 100` against the local stack, then `anofm --env
local --balance-sheets 0` again; the radar tables were put back to their seed afterwards.

- Written: 13,393 localities; 7,485 `firma_noua` and 8,278 `angajeaza` signals (1,482 strength 2)
  of 11,434 organisations (11,439 with the seed's); 496 exact positions from Overture, 10,884 at a locality centre, 59
  without one. 9 min 37 s in all, `anofm` 323 s.
- Every stored signal parses with `radarSignalSchema` of `@ssm-usor/contracts`; no strength is
  null; no sole trader is stored.
- The second `anofm` read the same 8,375 offers in 134 s: no duplicate `(source, source_ref)`,
  `first_seen_at` kept and `last_seen_at` moved on all 8,278, the 100 headcounts carried from the
  stored offers, every strength unchanged.
- `radar_results` for Suceava within 50 km of the town: 195 organisations, the 7 with a strong
  signal first, then the rest from the newest signal.
- ANAF's balance sheets, timed apart: 1.22 s each, so 500 take about 10 minutes.
- A complete `anofm` read drops every stored offer it did not see, the seed's invented ones
  included, and the sweep then removes their organisations: the seed is lost on any local run.

## Open points

- **The sweep** reads every signal's CUI and every organisation through the API and deletes the
  organisations with none, a few hundred requests once the tables are full. A database function
  would do it in one statement and could not race a run writing at the same moment from home: the
  workflow's concurrency group does not cover a hand run, and an organisation saved but not yet
  given its signal can be swept.
- **Seat churn**: a new organisation takes its seat and legal form from ONRC's file when that has
  it, else from ANAF; later sources leave them alone, and ANAF's refresh then rewrites them in
  ANAF's form, so an ONRC-born row changes once at its first refresh. When the refresh moves the
  seat to another locality, an exact position stays where Overture put it, with its contacts,
  until the next monthly `overture` run no longer matches it.

## Credits and licences

- **ANOFM** job offers, read from its public site; the offers' contact persons are never read.
- **ONRC** open data, the firms snapshot: CC BY 4.0, Oficiul Național al Registrului Comerțului.
- **Ministerul Finanțelor**, balance sheets: CC BY 4.0.
- **SEAP** open data on data.gov.ro (Autoritatea pentru Digitalizarea României): CC BY 4.0.
- **Public institutions' contact list** on data.gov.ro: UK Open Government Licence (`uk-ogl`), as
  the dataset states.
- **ANAF**, the VAT registry web service, within its documented limits.
- **Overture Maps Foundation**, Places and Divisions (release named in each run): Places under
  CDLA Permissive 2.0 and Apache 2.0 (some sources CC0), Divisions under ODbL where derived from
  OpenStreetMap. © Overture Maps Foundation and its contributors; see
  <https://docs.overturemaps.org/attribution/>.
