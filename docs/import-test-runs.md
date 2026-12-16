# Import test runs

The test runner reads the improvement copies of confirmed imports again with today's reading and
compares each new proposal with what the member confirmed ([ADR 037](architecture/adr-037-import-quality-and-alerts.md),
"Test cases"). A copy's files are the question and the member's confirmed result is the answer, so
a change to a prompt, a schema, a model or the code after the model can be measured on real
packs before it ships.

It reads client data from the environment it names, production included, with that project's
secret key, and sends it to the models through the AI Gateway as an import does. **Only Mircea
runs it, from his machine.** It never runs in CI or on a server.

```sh
pnpm --filter @ssm-usor/api import:test-run --env production --kind client --limit 5
pnpm --filter @ssm-usor/api import:test-run --env production --kind client --limit 5 --trial --yes
pnpm --filter @ssm-usor/api import:test-run --env production --kind client --limit 5 --yes --max-cost 2
```

The script is `apps/api/scripts/import-test-run.ts`; its parts are in
`apps/api/scripts/lib/import-test-run/`.

## Flags

| Flag                                                         | What it does                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `--env non-prod\|production`                                 | The project read. Required.                                                                                    |
| `--import <id>`                                              | A copy of this import and of its parts. Repeatable.                                                            |
| `--organization <id>`                                        | The copies of one organization.                                                                                |
| `--kind client\|employees`                                   | Imports of this kind. With `--kind` alone no part is read.                                                     |
| `--part instructions_ssm\|instructions_su\|risk_evaluations` | Library parts of this kind. Repeatable. With `--part` alone no import is read; with neither, both are.         |
| `--confirmed-only` (default), `--no-confirmed-only`          | Only a confirmed copy has an answer. A copy that ended otherwise is compared with its proposal as it was left. |
| `--limit <n>`                                                | The newest `n` copies of the selection.                                                                        |
| `--rescan`                                                   | Reads the page images again too (below).                                                                       |
| `--trial`                                                    | Reads the first copy alone and prints its real tokens and cost by model.                                       |
| `--yes`                                                      | Spends. Without it the run stops after the estimate. Needs `--max-cost`, except with `--trial`.                |
| `--max-cost <usd>`                                           | Starts no copy once the run has spent this many dollars; the copy under way is finished.                       |
| `--out <path>`                                               | Where the report goes; by default `import-test-run-<env>-<time>.json` in the system's temporary folder.        |
| `--show-values`                                              | Prints each difference with its two values on the terminal. They are never written to the report.              |

## Environment

Read from the shell or from `apps/api/.env.test-run`, which git ignores:

| Variable                                                                            | For                                                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `IMPORT_TEST_SUPABASE_URL_NON_PROD`, `IMPORT_TEST_SUPABASE_SECRET_KEY_NON_PROD`     | `--env non-prod`                                                                           |
| `IMPORT_TEST_SUPABASE_URL_PRODUCTION`, `IMPORT_TEST_SUPABASE_SECRET_KEY_PRODUCTION` | `--env production`                                                                         |
| `AI_GATEWAY_URL`, `AI_GATEWAY_TOKEN`                                                | The gateway and token the API uses; needed only to spend.                                  |
| `EXTRACTOR_URL`                                                                     | Optional: a local extractor (`pnpm dev:pdf`), to draw the scanned pages of a client's PDF. |

The project's variables are named apart from `SUPABASE_URL` so that a run reads production only
when it says so, never because the shell kept another script's project.

## The cost guard

Before any model is asked, the run prints the copies selected, the characters of their extracted
text, their scanned pages and the expected cost by model, with the total:

```text
Environment: production.
2 copies, 32,500 characters of extracted text, 2 scanned pages (their kept readings reused).
  gpt-6-luna        $0.0013  (8,000 input, 1,000 output tokens)
  gpt-6.1-terra     $0.2800  (110,000 input, 34,000 output tokens)
  total             $0.2813
Nothing was sent to a model. Run again with --yes --max-cost <usd> to spend about $0.2813, or with --trial --yes to read the first copy alone.
```

The estimate is each step's stored usage (`usage_by_step` of an import, the tokens of a part)
priced at today's rates of the step's current model, a cached token counted as a fresh one.
If a sorting or reading step stored no usage, estimate its input from the selected characters at
3.25 per token. Allow 16,000 output tokens per estimated discovery request, up to 24 requests.
Allow 64,000 per client request, including room for partly filled requests when whole files move
to the next one. This is a planning estimate. The selected character count cannot tell us the
original size of the discovery input, where files split, or how many retries will be needed.
A step that stored no
usage and has no text to guess from, as a library part of an import that recorded none, is left
out of the total, and the estimate counts the copies it left out:

```text
  1 of them stored no usage and no text for a step, so what they cost is unknown and not in the total.
```

Nothing is spent without `--yes`, and `--yes` asks for `--max-cost`: the run starts no copy once
what it has spent reaches the cap, prints `Spending reached --max-cost $2.0000: 3 copies not
started.`, and writes its report with the copies it read. The copy under way when the cap is
reached is finished, so a run can end a copy's cost above it. `--trial --yes` reads the first copy
alone and needs no cap; it is the first step before a run on many copies. An employee copy without
`--rescan` sends nothing to a model and runs without `--yes`.

## How a copy is read again

The run gives the pipeline's own steps an import held in memory: the import and its files as
rows, the copy's objects read from the bucket as a step asks for them, and a queue drained in
order. A client import runs `sort`, `scan`, `read` and `check`; an employee import `sort`, `scan`,
`read` and `check` on its sheets; a part `read-instructions` or `read-risks`, on its import's files
as that import left them and on the client proposal the import's copy kept. Nothing is written
to the database or to Storage.

- **From the kept text.** Each file starts prepared, from the text extracted at the first
  reading, so nothing is extracted again.
- **No scan again without `--rescan`.** A scanned page's reading is kept in the copy and used
  as it is; a file with no text keeps the kind the first reading gave it from its first page. A
  request that would send a page image to the scan or to the sorting is refused and counted
  ("page images not read again"). With `--rescan` the readings are dropped and the pages are read
  again: a photograph from its upright copy, an employee PDF's page from the image kept beside
  it. A client import keeps no image of a scanned PDF page, so `--rescan` and a risk reading of
  such a page draw it with `EXTRACTOR_URL`, or the file fails.
- **The same models and gateway.** The requests go through the API's model client, tagged with
  the gateway metadata `purpose: test-run` beside the organization and the import.
- **Retried as the queue would.** A step that fails with a passing error (the gateway's 429, 5xx
  or timeout, Storage unavailable) is run again after 30 seconds, then after 60, before the copy
  fails, as the import queue retries a delivery with backoff.
- **What is left empty.** The organization's library, the client's risk sheets and the client's
  employees, posts and workplaces: after a confirm they hold what this very import wrote. ANAF is
  not asked.
- **What the first reading was given.** The files' paths, original names and declared pages, the
  provider's name and people and an existing client's name and CUI come from the copy's
  `record.json`. The client a part reads when its import made a new one, and the client's
  training themes, are read from the database, as they are today.

## The comparison

Both sides are put through the code that confirming uses, and compared value by value:

| Kind             | The answer                                                                                                                                   | The new reading                                                   | Sections                                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client import    | `toClientPayload` of the kept proposal and changes, as for a new client                                                                      | `toClientPayload` of the new proposal, no changes                 | `client`, `fireSafety`, `workplaces`, `jobPositions`, `protectiveEquipment`, `employees`, `responsiblePersons`, `fireEquipment`, `fireInstallations` |
| Employee import  | `toEmployeePayload` of the kept proposal and changes, with no match to the client's employees: the sheets' values as the member settled them | `toEmployeePayload` of the new proposal with every person checked | `people`, `trainings` (one row per person and training), `tests`                                                                                     |
| Own instructions | the instructions the member kept, with their title, category, text and posts (`reviewedInstructions`)                                        | the new proposal's, unchanged                                     | `instructions`                                                                                                                                       |
| Risk evaluations | each sheet that writes factors, with its texts and posts, and its factors as the member left them (`reviewedRiskFactors`)                    | the new proposal's, unchanged                                     | `sheets`, `factors`                                                                                                                                  |

For client imports the comparison pairs workplaces by name and location together, then by
name alone, then by location with a nonempty street address. Location includes the street
address, locality, county and registered office status. Each match must be unique on both
complete lists.

When a unique name and a unique address point to different rows, the name wins. This counts
swapped addresses as address errors and keeps units at the named workplace. If a name was
reused during a rename, another site can remain unpaired. A rename at a shared or missing
address stays unresolved. Duplicate rows with identical names and location fields can count
in order, but that order cannot establish links to other rows.

With the same nonempty CUI, a unique workplace match carries over to fire equipment,
installations and responsible persons. If either CUI is absent, only a unique match on both
name and location carries over. Conflicting CUIs prevent workplace pairing and linked matches.
The client fields, including the CUI, and unrelated rows still compare within the same copy.

A rename counts once on the workplace. Units can pair only within a matched site, including
the fallback pass. A responsible person pairs by name, with the workplace link checked
separately. These comparisons change no import decision.

The runner pairs posts and sheets by name. It pairs employees by name, then CNP, and
instructions by file and number, then title. It pairs a factor by sheet, component and
description, and a training by person, domain, phase and day. When no day matches, the next
training of that domain and phase for the same person is used.

Each compared value has one outcome.

- **found** means both sides hold the same value after folding case and diacritics.
- **missed** means only the answer holds it.
- **wrong** means both sides hold a value and they differ.
- **extra** means only the reading holds it. A row the member unticked counts as extra.

A composite identity whose parts are all blank, and a training or test of a person with no name,
pairs nothing by identity: such a row is paired by its group, in order, or not at all.

A row of either side with no partner counts each of its values missed or extra. The **score** is
found over everything counted. Each copy prints its line, its sections, and its spending; the run
ends with the summary.

A copy is **skipped** when it has no answer: it kept no proposal, or its changes no longer read
with today's schema, which would otherwise leave the answer as the proposal before the member
reviewed it. It **fails** when the reading stops, or when its proposal cannot be put through the
confirm's code; the reason in the report is the run's own, never an error's message, which may
quote the copy (`--show-values` prints the message on the terminal). One copy's failure does not
stop the run, and the run exits with code 1 when any copy failed.

## Unresolved workplace links

The copy's score and the run summary always use the strict comparison above. For each affected
section, the terminal and `comparison.unresolvedWorkplaceLinks` also show how many rows depend
on a workplace the comparison could not link, and their field counts. These counts are already
in the strict totals. An expected unit and a read unit at unpaired sites count as two rows.
For responsible persons only the workplace field depends on that link. A missing unit at a
paired workplace stays a content miss.

For example, if fire equipment has 10 missed fields and 5 extra, and the unresolved links
account for 5 missed and 5 extra, the other 5 misses are at paired workplaces. The unresolved
rows alone cannot tell you whether the reading missed a unit or a responsible person.

When the sources support an additional pair, the runner prints a second comparison for that
copy and saves it under `comparison.evidenceComparison`. Its `pairs` give zero-based
`expectedRow` and `readRow` workplace indexes. It compares all fields again, keeping the
name wrong and checking the linked equipment, installations and responsible persons at the
paired site. Any links still unresolved appear in that comparison too.

The diagnostic considers only workplaces left unpaired by the strict comparison. It requires
the same nonempty CUI ignoring the VAT prefix, the same registered office status and no
conflicting street, locality or county. A name or street shared with another site rules out
a pair, as does a quote naming another site. Sites attributed to another company or left out of the import still count when checking
for competing names, streets and citations. They cannot form a pair. A site whose identity
the reviewer edited cannot form an evidence pair either.

Both workplaces must cite exactly one shared passage, with the same upload path and verbatim
quote. The quote must occur once in the file's extracted text, contain at least 20 characters
and four words, and include a complete multiword name of one of the sites after folding. A
citation shared with another site, even one already paired, or competing shared passages
rule out the pair. Without verifiable text, as on a scanned page, no pair is inferred.
The diagnostic uses the copy already in memory and prints and saves no citations.

For an in-memory benchmark, pass the extracted text by upload path as the third argument.
Without that map the comparison still reports unresolved links. Use the runner's report
when saving results, since the in-memory differences include values.

```ts
const result = compareSections(
  confirmedClient(savedProposal, changes),
  readClient(freshProposal),
  new Map([[uploadPath, extractedText]])
);
console.log(result.score, result.unresolvedWorkplaceLinks, result.evidenceComparison?.score);
```

To exercise both comparisons with invented data and no model or Storage access, run

```sh
pnpm --filter @ssm-usor/api exec vitest run scripts/lib/import-test-run
```

## The reading versions

Each copy's line names its stored reading version and today's, `prompts (step model, …)`, so a
run says what changed between the first reading and this one. The report keeps both.

The reading version does not cover the reasoning effort, the token limits or the code after the
model, so the report also keeps the commit the run read with, `code: { commit, dirty }`, `dirty`
when the tree had uncommitted changes, and the summary line ends with it: `code 0123456789ab`, or
`code 0123456789ab with uncommitted changes`. Where git cannot tell, it is `null` and `code
unknown`.

## The report and the disk

The report is JSON: the run's environment and flags with `maxCost`, the commit (`code`), today's
reading versions, and for each copy its status (`compared`, `failed` with its reason, or `skipped`
with its reason), its spending by model, the counts by section and field, and the differences by
section, row, field and outcome. The summary counts the copies compared, failed, skipped and
`notStarted` (left by `--max-cost`), with the totals, the score and the cost. It holds **no value
read**: no name, CNP or text. It is written to `--out`, owner read and write only, through a file
beside it renamed into place, also when the run stops halfway, with the copies read until then.
The run refuses a path inside the repository, which is public, comparing real paths, so a symlink
into the repository or the repository's path in another case on macOS is refused too.

A copy whose `record.json` is gone (the clean-up removed it) is left out quietly; one Storage
could not give for another reason is left out with a warning, so an outage does not pass for an
empty selection.

The copies are read from Storage into memory, one copy at a time, and only the objects a step
asks for. Nothing else of a copy reaches the disk.

## Not yet

ADR 037 shuffles a test case kept past its 12 months: names, CNPs, birth dates and places,
addresses, phone numbers and emails replaced consistently, and the case kept under
`import-copies/<organization>/test-cases/`. That is a later step. Until it is built, a copy is a
test case only during its 12 months, and the 12-month clean-up removes it with the rest.
