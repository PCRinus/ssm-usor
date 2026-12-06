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

DRY_RUN_RESULTS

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
