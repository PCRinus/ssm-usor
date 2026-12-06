# @ssm-usor/radar

The import behind Radar ([ADR 049](../../docs/architecture/adr-049-radar.md)). It reads public
sources, keeps the legal persons and public bodies with a recent **signal**, and writes them to
the three public tables `radar_organizations`, `radar_signals` and `radar_localities`, with the
secret key only.

```sh
pnpm radar:import <sources...> [--env local|non-prod] [--dry-run]
```

| Source       | Reads                                                                                  | Writes                                        | Where it runs     |
| ------------ | -------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------- |
| `anofm`      | ANOFM's open job offers (`mediere.anofm.ro`, its public JSON API)                      | `angajeaza` signals; drops closed offers      | workflow, daily   |
| `anaf`       | ANAF's VAT registry (v9) for the organisations refreshed longest ago                   | seat, CAEN, landline; removes struck-off ones | workflow, daily   |
| `overture`   | Overture Places and Divisions for Romania (DuckDB over the public S3 bucket)           | contacts, exact positions, locality centres   | workflow, monthly |
| `onrc`       | ONRC's newest `od_firme.csv` snapshot on data.gov.ro                                   | `firma_noua` signals, seats, websites         | home connection   |
| `mf`         | The Ministry of Finance's balance sheets (`web_bl_bs_sl_an*`, `web_uu_an*`), two years | `crestere` signals                            | home connection   |
| `seap`       | SEAP's quarterly direct purchases and award notifications (xlsx and ods)               | `achizitie` signals                           | home connection   |
| `institutii` | The public institutions' contact list on data.gov.ro                                   | e-mail of communes, towns and counties        | home connection   |

data.gov.ro refuses GitHub's network, so the last four are run by hand from a home connection
until a relay carries them. Every organisation a source names is looked up in ANAF before it is
stored (100 CUIs a request, one request a second); sole traders (PFA, II, IF, AF and one-person
professional offices), inactive and struck-off firms are left out with their signals. A run ends
with the expiry sweep: signals a day past `expires_on`, then organisations left with none.

Options: `--limit <n>` passes at most n signals per source (a trial), `--sample <n>` prints rows
of a dry run, `--dump <file>` writes a dry run's rows as JSON lines, `--anaf-refresh <n>` (default
2000), `--cache-dir <path>`, `--no-sweep`. Downloads are kept in the cache directory and reused.

- `--env non-prod` reads `apps/api/.dev.vars` of the main checkout itself, never prints it, and
  refuses any project but non-prod.
- `--env local` reads the local stack's keys from `supabase status`.
- Without `--env`, `SUPABASE_URL` and `SUPABASE_SECRET_KEY` name the project (the workflow).
- `--dry-run` runs everything against an in-memory store and writes nothing.

`overture` needs the DuckDB command line (`brew install duckdb`, or `DUCKDB_PATH`); the workflow
installs a pinned release. The radar tables are typed in `src/supabase-store.ts` until they are in
`apps/api/src/database.types.ts`.

## How an organisation is matched to an Overture place

Overture has no CUI. A place's county is the county of the commune or town area that holds it; it
is filed under its address locality and under that commune or town. A place is an organisation's
only when, in that county and locality, it is the one place whose normalised name (legal form,
punctuation, case and diacritics removed) equals the organisation's, and the organisation is the
only one there with that name. Names shorter than three letters never match. A place no longer
matched takes back its contacts and its exact position.

## Dry runs of 2026-12-06

From a home connection, `--dry-run` against the real sources, ANAF looking up every new CUI.
Overture release `2026-11-18.0`.

**Daily: `overture anofm anaf`**

| Step     | Read                                                 | Result                                                                                       |
| -------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Overture | 14,410 locality points                               | 13,393 localities (1,017 same name twice in a county, the largest kept); 46 s                |
| ANOFM    | 8,375 offers listed, 8,375 read                      | 8,302 signals of 3,980 employers; 53 without a CUI, 20 sole traders left out                 |
| ANAF     | 3,980 new CUIs                                       | 3,966 organisations, 8,278 signals; 5 sole traders and 9 inactive left out; 124 s with ANOFM |
| Refresh  | 2,000 longest unrefreshed                            | 0 changed (all looked up minutes before)                                                     |
| Places   | 360,569 open places in Romania, 280,466 with a phone | 475 of 3,966 matched (12.0 %), 48 left ambiguous; 445 phones, 379 e-mails, 379 websites      |

**Home: `overture anofm onrc mf institutii`, then `seap institutii overture`**

| Source       | Read                                                                                           | Result                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onrc`       | `firme-04-11-2026`, 4,233,074 rows (208,908 without a usable CUI)                              | 7,485 firms registered in the last 90 days (SRL 7,425, SA 9, other 51); 5,462 new sole traders left out; all 7,485 resolved in ANAF; 202 s                    |
| `mf`         | 2024 (968,594 rows) against 2025 (918,232 rows), both balance-sheet files                      | 55,625 grew (21,411 of them from a blank 2024 headcount); 54,438 signals, 53,149 organisations; 914 inactive, 270 struck off, 2 sole traders left out; 17 min |
| `seap`       | 14 quarterly files of 2025 and 2026 (4.4 million rows; a stray `.xls` of 1–4 Oct 2026 skipped) | 8,338 SSM or SU service purchases in the last 12 months (SSM 6,158, SU 2,180) by 3,861 buyers; 7,432 older ones expired; 3 buyers struck off; 91 s            |
| `institutii` | 3,186 rows, 2,952 units with an e-mail                                                         | 917 of 3,223 public bodies among the SEAP buyers got their council's e-mail                                                                                   |
| `overture`   | as above                                                                                       | SEAP buyers: 696 of 3,858 matched (18.0 %); ONRC + MF + ANOFM together: 3,406 of 64,583 (5.3 %)                                                               |

Forty matches picked evenly from the 3,406 were read by eye: all forty were the same firm in the
same town (`T&O PRODCOM SRL`, Hunedoara ↔ `T&O Prodcom`; `NOTRE PÂTISSERIE S.R.L.`, Pașcani ↔
`Notre Patisserie`). Of 64,583 organisations, 430 had no position; spelling the register's old
`î` as `â` and reading `X Mun. Y` as the village X has since brought that to about 250, villages
Overture lacks or names otherwise (Fundeni in Ilfov, ANAF's `Roșiori de Vede`).

Contacts after the home run without SEAP (64,583 organisations): phone from ANAF 5,508, from
Overture 3,179, none 55,896; e-mail from Overture 2,724, none 61,846; website from ONRC 512, from
Overture 2,420. After SEAP's 3,858 buyers: phone ANAF 1,894 / Overture 573, e-mail
institutions 917 / Overture 455.

A row of each kind, as `--sample` prints it (contacts masked by the command):

```json
{ "cui": "33203290", "name": "HIPER AMBROZIA SRL", "county": "IF", "locality": "Măgurele",
  "position": "locality", "kind": "angajeaza", "happenedOn": "2026-12-06", "expiresOn": "2027-03-05",
  "facts": { "occupation": "ambalator manual", "openPositions": 3, "workLocality": "București",
             "workCountyCode": "B", "offerId": 3464291 } }
{ "cui": "55779820", "name": "DEMEDICI CLINIC S.R.L.", "county": "MH", "locality": "Drobeta-Turnu Severin",
  "position": "locality", "kind": "firma_noua", "happenedOn": "2026-10-30", "expiresOn": "2027-10-30",
  "facts": { "registeredOn": "2026-10-30", "caenCode": "8622" } }
{ "cui": "13485820", "name": "LICCO PROMPT 2000 SRL", "county": "AR", "locality": "Felnac",
  "position": "locality", "kind": "crestere", "happenedOn": "2026-06-11", "expiresOn": "2027-06-11",
  "facts": { "yearFrom": 2024, "employeesFrom": 49, "yearTo": 2025, "employeesTo": 54 } }
{ "cui": "32842406", "name": "CLUBUL SPORTIV SCOLAR", "county": "OT", "locality": "Caracal",
  "position": "locality", "kind": "achizitie", "happenedOn": "2025-12-08", "expiresOn": "2026-12-08",
  "facts": { "domain": "ssm", "cpvCode": "71317000-3", "title": "Servicii SSM+SU", "valueRon": 1200 } }
```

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
