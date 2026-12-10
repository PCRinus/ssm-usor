# ADR 052: The search box

- Status: accepted
- Date: 2026-12-10
- Design: canvas https://claude.ai/artifact/PGXb2n9Hj3AWEzx7DoiGh9, proposal A.
- Later work: #1416 (more kinds of records, optional long text), #1417 (actions from the box, proposal C).

## Context

The app has no search across it. Each list searches its own rows: clients by name, CUI or locality, workers by name or marcă, instructions by title. To reach a worker, a specialist has to know the client first. To reach a page they don't visit often, they have to know where the sidebar keeps it.

An external search engine (Meilisearch, Typesense, Algolia) keeps a copy of the data in its own index. It needs a sync process from the database and its own copy of every access rule. Mircea ran one before and found it one more thing to keep alive.

The database already has the pieces for searching inside Postgres:

- **Extensions.** `pg_trgm` and `unaccent` live in the `extensions` schema.
- **Diacritics.** `public.unaccent_immutable()` folds them out inside an index.
- **Indexes.** The clients list matches `client_search_text` (legal name, CUI and locality) through a trigram index. The workers lists match the folded name and the marcă through two more.

A firm has tens to hundreds of clients and up to a few thousand workers.

## Decision

### The box

- **Opening it.** A field-like button in the header ("Caută clienți, lucrători, pagini…", with the ⌘K or Ctrl K hint) opens the box, as does Cmd/Ctrl+K. On phones a magnifier icon button in the header opens it.
- **The document editor.** The editor keeps Cmd/Ctrl+K, which Word-like editors use to insert a link; the header button still opens the box there.
- **Layout.** On desktop the box is a dialog about 640 px wide, anchored near the top so it doesn't jump while results change. On phones it is the app's `Drawer`.
- **Recent items.** An empty box shows "Deschise recent": the last five records or pages opened from the box. They are kept in this browser, per member, and the box works without them.
- **Short terms.** A term shorter than three characters finds pages and help only, matching the start of a word, with a line saying that clients and workers appear from three letters.
- **No match.** The box shows one line ("Nu am găsit nimic pentru „…”.") and a link to the help site. The help site's search cannot take a term from the address, so the link opens its home.
- **Where the term stays.** The typed term lives only in the box's state. The box never puts it into the app's address, and it never goes into analytics. Analytics records that the box opened (`search_opened`) and which kind of result was picked (`search_result_opened` with `kind`).
- **One exception: the list link.** The link to a list (below) opens that list's own search, which keeps its term in the address as every list does. Analytics and session recordings mask `q` in every address, link and request they capture, so the term reaches neither.
- **Impersonation.** An admin acting as a member keeps no recent items: they would name another organization's records once the admin is back in their own account.

### What it finds

The results come in this order, each group only when it has matches:

1. **Clienți**: legal name, then CUI (with RO for a VAT payer, as the clients list prints it) · locality · number of workers. An archived client says "Arhivat". It opens the client's home.
2. **Oferte**: owners only. Legal name, then CUI · locality. It opens `/oferte/$leadId`.
3. **Lucrători**: last and first name, then client · job title. A former worker says "Fost lucrător", and a worker of an archived client says "Client arhivat". It opens the worker's page.
4. **Pagini**: the sidebar's pages (with its owner-only and feature rules), the organization's tabs, Profilul meu and Setări.
   - On a client's pages, that client's sections join them, leading to that client. Elsewhere the client sections are left out: reaching another client's section is the drill-in of #1417.
   - On a worker's pages, that worker's tabs join them.
5. **Ajutor**: help article titles and their headings. They open in the help tab, with an external-link cue. `pnpm generate:help-topics` emits each topic's article title and heading text, which today it leaves out.

**More results than shown.** When a records group has more matches than it shows, its last line is a link "Caută „…” în lista de clienți" (or "… de lucrători"). It opens the list with its own search, which matches whole substrings only. That is the list's search, so the link names it as such.

The labels are neutral outlined badges (the `Badge` outline variant with muted text). They are states with nothing to do, so they carry no colour.

### Matching

**Pages and help** are matched in the browser:

- The text is folded the way `searchTerms` folds it, and every term must match the item's label or one of its keywords. The keywords are a few written synonyms per item, such as "invitații" on Portal și semnături.
- The cmdk list runs with `shouldFilter={false}`. Its own filter would hide the near-spelling matches the server returns.

**Records** are matched in Postgres:

- **One function.** `public.search_records(p_client_terms text[], p_employee_terms text[])` is a `security invoker` SQL function called through PostgREST with the member's own token. Row-level security therefore decides what each member sees, with no rule written twice.
- **Owner-only results.** Specialists never see offers, because the clients policy already hides them. The workers branch joins `clients`, so the workers of an offer's company disappear with it.
- **Terms.** The API folds the terms before the call: `clientSearchTerms` for the client and offer branches, `searchTerms` for workers. A term that folds to nothing returns empty results, not an error.
- **Rule 1: every term must match.** A term matches when the folded text contains it.
- **Rule 2: near spellings, for letter terms only.** A letter-only term of three characters or more also matches when the text holds a word close enough to it (`operator(extensions.<%)`, the word-similarity threshold). So "popesku" finds Popescu.
- **Rule 3: digits match exactly.** Terms with digits (CUI, marcă) match as written only. A near number is a different firm.
- **Order.** The order follows a score: a text that starts with the term, then a word that starts with it, then a substring, then a near spelling. Ties go to the shorter text and then the name. Each kind returns its best five, plus whether there are more.
- **Indexes.** Row-level security keeps the trigram indexes out of the plan. The matching operators (`like`, `<%`, `unaccent`) are not leakproof, so Postgres applies them only after the policy's `organization_id` check. The function therefore reads the organization's own rows through their `organization_id` index and matches them one by one: about 5 ms for 29 clients and 540 workers locally. A firm with a few thousand workers stays well inside the box's debounce. Tier 1 adds no index, and a faster path is needed only if real organizations prove that wrong.
- **Never searched.** The CNP, e-mail addresses, phone numbers and addresses are never matched, as in the lists.

The API's `GET /search?q=` returns the three groups. The term travels in the request's query string, like the lists' `q`, so the generated client has a query hook. It reaches no app address. The term must be 3 to 100 characters; shorter ones get `400`, and the box doesn't ask for them.

## Alternatives rejected

- **An external engine** (Meilisearch, Typesense, Algolia, a hosted vector index). It needs a sync process from the database and a copy of every access rule (organization, owner-only offers and files), all for a few thousand rows per organization that Postgres already indexes.
- **A search table kept up to date by triggers.** It gives one index and one ranking. It also means triggers on every searched table and a copy of the access rules in a table that row-level security cannot see through. Worth weighing again only for the long-text search of #1416.
- **The box calling every list endpoint.** That means several requests a keystroke, no ranking across kinds, and no near spellings.
- **Postgres full-text search** (`tsvector` with the `romanian` configuration) for names. Stemming does nothing for names and CUIs, and it misses typos. It stays the candidate for the long-text tier of #1416.
- **Actions in the box** (proposals B and C). Deferred to #1417, which chose C.

## Order of work

One stack, merged together:

1. This ADR and the contract: `packages/contracts/src/search.ts`, the `GET /search` route, the regenerated client. The handler answers empty groups until step 2.
2. The search function, its pgTAP tests, the handler and its tests.
3. The box: the header button and shortcut, the pages registry, the help-topic titles, the recent items. Also the help article on searching and the `## Actualizări` block.
