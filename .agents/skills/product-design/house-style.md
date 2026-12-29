# House style

Concrete rules, each checkable against code. Where a note and the code on `main` disagree, the code wins and the rule says so. Rules hold on every screen until Mircea says otherwise.

## Palette and tokens

Source: `packages/design-tokens/src/tokens.css`; dashboard tokens, and the app's own values for the field, grey, amber and table-header tokens below, are in `apps/app/src/styles.css` (portal, admin, marketing and help keep the shared values). Never hard-code a hex that has a token.

| Token                                    | Value                                               | Use                                                                                                                                                                              |
| ---------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--brand-forest`, `--primary`            | #18342e                                             | text, the main action, the back arrow tint                                                                                                                                       |
| `--brand-lime`, `--accent`               | #b6d86f                                             | spent once per screen: the dashboard "Ce ai de făcut" panel, sidebar count pills                                                                                                 |
| `--brand-cream`, `--background`          | #f8f7f1                                             | page background                                                                                                                                                                  |
| `--card`                                 | #ffffff                                             | white blocks, tables, fields                                                                                                                                                     |
| `--secondary`, `--muted`                 | #edf0eb                                             | in-card actions, quiet fills                                                                                                                                                     |
| `--muted-foreground`                     | #5a6962                                             | second line under a value, the em dash of an empty cell                                                                                                                          |
| `--section-tab`, `-hover`, `-foreground` | #e3e8e0, #d8dfd4, #4d5c55                           | summary-list labels, quiet sage fills                                                                                                                                            |
| `--table-head`, `-hover`, `-foreground`  | #e3e8e0, #d8dfd4, #33413b                           | table header: the sage fill of the tabs, darker text                                                                                                                             |
| `--border`                               | #d4ddd5                                             | section and card edges, the line under a table header, chips, non-field outlines                                                                                                 |
| `--input`                                | #8a978f                                             | controls only: field borders (inputs, selects, textareas, checkboxes, radios, comboboxes, date pickers), the switch's off track, the `bordered` button's edge, the drawer handle |
| `--row-rule`                             | #e8ece5                                             | lines between table rows and summary-list rows                                                                                                                                   |
| `--folder`, `--folder-border`, `-hover`  | #edf2ea, #cdd8c9, #9fb5a8                           | folder tiles of the documentation tabs                                                                                                                                           |
| `--warning` family                       | #fdf2d3, border #e9c46a, text #8a5a00               | to do, something to decide (amber)                                                                                                                                               |
| `--destructive` family                   | #b42318; soft #fdecea, border #efb3ad, text #8c1c13 | overdue, blocked, wrong (red)                                                                                                                                                    |
| `--success` family                       | #eff6dc, border #bfd98a, text #2e4712               | done, "La zi", "Are acces"                                                                                                                                                       |
| `--dashboard-panel`                      | #eef5dc, border #d3e5a6                             | the one lime panel: white tiles with solid lime badges                                                                                                                           |

- Fields sit on white (`bg-card`): their border is 3:1 on white but not on cream.
- The header search box is drawn as a field (white, `--input` edge) at the header's 36 px, so it reads as a place to type against the white header and the cream pages.
- Row rules are lighter than section edges: `--row-rule` between rows, `--border` for the white block around them.
- The table header keeps the sage fill; only its text is darker (#33413b), still lighter than the forest cell values.
- Amber text is #8a5a00 (5.3:1 on the amber tint); the older #66470a read brown.
- Colour carries meaning: red = overdue, blocked or wrong; amber = to do or to decide; green = done; everything else forest, cream, white and grey-green.
- Marketing keeps the settled palette and logo (`apps/marketing/public/brand/`): iterate on copy and layout, not brand.
- Radius is `--radius` (0.75rem). White blocks on a tab are flat: a 1 px `--border`, no shadow.

## Typography

- Top-level page h1: `text-3xl font-semibold tracking-tight` (`features/clients/clients-page.tsx`).
- Record h1 (client, worker): `text-xl font-semibold tracking-tight`, facts under it at `text-sm` (`features/clients/record-header.tsx`).
- Section titles (`section-card-title`): 18/600, sentence case, on the cream page above their white block, actions at the right end of the title line (`components/section-card.tsx`). No uppercase micro-labels anywhere.
- Values 14/400 in the normal text colour. Labels 14/400 in `--section-tab-foreground`. Table header 13/600 in `--table-head-foreground` on `--table-head`, at least 48 px high. About four type sizes per tab.
- No section title that repeats the tab name, and none on a tab whose only content is one list.
- Dashboard counts: large tabular numbers with tight tracking.

## Buttons

Variants live in `packages/ui/src/components/button.tsx`.

- `default` (dark forest): the single main action of a page, tab or panel. One dark button per tab or panel, and only when there is a step to take. A second action beside it is not dark.
- `secondary` (#edf0eb, pencil or plus icon): actions inside a white block, such as Modifică and Adaugă on a row (`EditAction` in `components/section-card.tsx`; `SheetAction` in `features/clients/details/sheet-action.tsx`). Never lime for add. Filled grey only on white: on a section's title line, on the cream page, a secondary button takes the `bordered` look (`[data-slot='section-actions']` in `apps/app/src/styles.css`). Page-header actions such as "Importă cu AI" keep their own component.
- Filtre and the selection bar are the only lime. The Filtre look in code is the success-token outline recipe in `components/list-filters/list-filters.tsx` (pale lime, subtle border), not `tonal`.
- `bordered` (no fill, a visible `--input` border, the ghost's hover): a dismissing action that must still read as a button beside secondary ones, such as "Ignoră" on a suggested zone (`features/risk-zones/risk-zones-card.tsx`). Not for the main or the in-card add and edit actions.
- No plain white `outline` as a design choice. Existing outlines stay where a convention holds: the no-results "Șterge filtrele" and the shared failed-load retry. Do not sweep them.
- Consequential but not destructive (move a worker to former workers): the red Filtre recipe, `destructive-soft` (or `destructive-outline`): red border, soft red fill, red text and icon; the dialog's confirm too. The reverse action stays neutral.
- A `⋯` menu only with two or more actions. One action is a visible button.
- Add and create buttons appear only on the tab where the new item lands, never on Arhivate or Foști. Do not copy a precedent's placement.
- Dialog and drawer footers put Cancel first and the main action last. On phones, buttons are 44 px tall and sit side by side when they fit. Longer pairs wrap with the main action on top. The full-width rule applies only to panels.
- Phones: panel actions leave the heading row and become full-width buttons under the content (`max-sm:w-full`).
- Name every button in words that say its outcome ("Descarcă pentru semnare pe hârtie"), never a bare symbol. An edit button carries its label; a pencil means only "edit".
- Marketing free-tool cards: each free tool on the homepage carries the `.pill` "Instrument gratuit" tag above its title, and its open/launch action uses the dark primary button (`.button.primary`), including on companion tools below the flagship.

## Client home and section pages

The client has no tab strip: `/clienti/$clientId` is its home and every section is a page of its own (`features/clients/client-home.tsx`, `client-layout.tsx`, the rows in `client-sections.ts`).

- Home: the record header (back to the list, name, CUI, Lucrători, the client's actions), then **Ce e de făcut**, then the sections in three groups: Lucrători și instruiri, Documentație, Datele clientului. Desktop puts the groups side by side, phones stack them in that order.
- Ce e de făcut: one white block of rows, the waiting import first, then red, amber, plain. Each row is a full sentence with its number bold in the state colour and one named button on the right (under the sentence on phones). The waiting import's "Verifică importul" is the only dark button; the rest are grey secondary. Nothing to do: one calm line, "Nimic urgent pentru acest client." It never blocks the page: while it loads a skeleton, on failure a line with "Încearcă din nou".
- Section rows: the section's icon in a small tinted circle, its label, one short line under it, a chevron; the whole row is the link. The line is the state (green "Complet", amber "de completat" or "3 date de completat", red "termen depășit", or a neutral fact such as "57 lucrători"); until the state is known, a muted one-line description of what the section holds. A fact with a sentence in Ce e de făcut appears in the row only as its short state.
- A client with nothing filled in gets **Primii pași** instead of Ce e de făcut: numbered steps in one white block, one dark button at most, and grey "de completat" states in the groups, never amber.
- Section page: back arrow to the home, the section title as h1, the facts line `Client <name> ›` (the worker header pattern), and the previous and next sections of the same group as forest text links with chevrons, on the title line's right and again under the page (on phones a row of their own under the title). The client's header actions stay on the home. Inner tabs a section has stay underline tabs.
- A page that two rows lead to (Firmă și puncte de lucru) is passed over as one in previous and next; the second row reaches its part by an anchor.

## Record pages (client, worker, organization)

- Shape: record header, then `SectionNav` (`components/section-nav.tsx`), then the open tab in `TabContent` (`components/tab-content.tsx`). No sheet, no panels raised inside one, no boxes in boxes.
- Tabs: an underline row. Label 14/500 with the tab's lucide icon before it (inner tabs that have no icon stay without); the open tab forest with a 2 px forest underline, the others muted; a `--border` hairline under the row. Phones: the row runs to the screen's edges and scrolls sideways, tabs indented to the page gutter (`phoneBleed`, `phoneStripInset` in `components/page-spacing.ts`). Never replace the row with a single-tab menu.
- Sections: each section of a tab is its title on the cream page (18/600, actions on the title line's right) above one white block (`--card`, 1 px `--border`, `--radius`, no shadow; `SectionCard`, `FormSection block`). Sub-sections inside a block are parted by hairlines, not nested cards.
- A tab whose content is one list or table holds it in one white block (`staticData.tabBlock`), with its toolbar inside the block.
- Summary list (`features/clients/details/summary-list.tsx`): a `dl` with labels in a 12.5rem column beside the value on desktop and above it on phones, faint row rules, a `?` help icon where a field confuses people, an em dash for an empty value, Modifică or Adaugă on the row it edits.
- Settings forms (organization Date firmă and Abilitări) stay form-like: one block of fields per section, the save button on the page under the last block. Do not turn a form into read-only summary rows with Modifică; no Completat or Necompletat badges.
- A record whose role matters shows it as a badge beside the name ("Rolul tău: Admin") with a help icon.
- Back: an icon-only arrow in a tinted rounded square left of the title (`components/back-link.tsx`, `BackSlot`). It goes up one record, not one tab. Every nested page has it; sidebar-level pages and their tabs never do. No visible label (the aria-label names the destination), no tooltip, no breadcrumbs, no record icon tile in the header.
- Client sections show lists; what opens from a list gets its own full page.
- Setări: a window over the page on desktop (white section list on the left, sections on cream), a page with underline tabs on phones, never a drawer (`features/settings`, ADR 057).
- A page whose content splits by kind (SSM and SU) uses `SectionNav` tabs, child routes and a folding sidebar group, never a column plus a select filter.
- Tabs are named "Documentație SSM" and "Documentație SU"; "document" belongs to Alte documente.
- Folders (documentation overview, `features/documents/pack-folders.tsx`): each tile has its own sage fill (`--folder`) and outline (`--folder-border`), and its tab is cut from the same piece: sloped right edge, no line between tab and body, square corner under the tab, no shadow. Number chip and the bar's empty part are white on it. Phones keep a plain row list.

## Lists and tables

- One layout, the shared `Table` (`packages/ui/src/components/table.tsx`): edge to edge in its card, outer columns at the card's inset, sideways scroll on phones with an edge shade. Never stack rows into cards, never set edge paddings, `max-sm:` stacking or phone-only labels per page. A wrapping text column gets a min width.
- Header: slate `--table-head`, 13/600, sort icon 6 px after the label.
- Cell colour: the primary value is always the normal text colour, whatever it says. Grey only for the second, smaller line under a value and for the em dash. States that need action are coloured text (amber to do, red wrong), not badges. Existing badges stay; "has access" is a green success badge with a check.
- Filters: one `Filtre` button opening a panel (a sheet on phones) with groups, an applied-filters strip and a search box, as in the clients list. Not the old `FilterChips` pills.
- Active and Arhivate (Actuali and Foști) are tabs inside the list's white block; the main button sits in its toolbar.
- Long histories (Actualizări): one month per view with a picker, not one endless list.

## Empty states

- Friendly: say what will appear and what to do. Use `components/empty-state.tsx`, plus the lime panel where the screen's first step is a call to action, or a numbered steps panel where setup has equal-weight steps.
- An empty section disappears; when everything is done the screen shows the friendly state. Not-applicable documents are hidden completely, with no "Nu se aplică" row.
- Inside a card, panels, tables and bars span the full inner width; cap text runs (about 68ch), never the container.

## Form fields

- Use `Field` and `FieldMark` for member forms. A star means the current action requires a value. “(opțional)” means the user may leave it blank without holding up a document. When the record saves but a document must wait, use `mark={{ for: 'ssmSheet' }}` or the matching document key. Name the output in Romanian.
- Explain timing once with `DocumentFieldsNote` on mixed forms. On a section with one shared requirement, state it once and label the exceptions. Leave fixed values, search controls and single-purpose challenges unmarked.
- Apply current conditions, including active workplaces, selected roles and paired fields. Mark an alternative once on its legend. Keep coverage across records on the list. Keep warnings that allow generation separate from document requirements.
- Only immediate requirements get required semantics on controls. Use the existing missing-data links for outstanding work. Check wrapping and align paired controls with `subgrid`.

## Copy

- Romanian, full phrases that read correctly alone: "Ce ai de făcut", "Situația clienților", "Așteptăm de la angajați". Never fragments such as "La clienți".
- What a field means goes into the help article behind its `?` icon (`apps/help/src/content/docs`), not into an inline hint. Inline hints are for formats such as "zz.ll.aaaa".
- Nothing hides in a tooltip: an edited field's original value, a resend hint, an explanation must be visible on a phone.
- Naming: "Fișa de evaluare a riscurilor" on the client side, "Evaluări de risc" in the library. "SU" (situații de urgență) in the UI and public copy, not PSI.
- Marketing and public copy sell outcomes: no document or section counts, formulas, thresholds, pass marks or archive and format mechanics. Lead with the specialist's day.

## Dashboard

- One item anatomy per screen: badge, number and title on one line; never stacked tiles beside inline rows.
- Show totals; the breakdown is one click away in a filtered list. Nothing whose layout grows with the number of clients.
- Per-domain state is one segmented strip; the bar counts each document once by its most urgent state.
- Trends are single-series monthly bars with readable month labels; the portfolio is a small side card, never the hero.

## Import and review screens

Reuse the client import's review anatomy (`features/imports/review-fields.tsx`: `DecisionRow`, `StatusDot`, `PendingNote`, `EditedTag`, `EditAction`): a status dot per row, an amber row for something to decide, "Modificat de tine" with the original value on the line under it, empty fields kept as "Necompletat" rows. Do not argue for compactness over consistency.

## Rejected, do not propose again

- Bold, cluttered or colourful dashboards; dark hero bands; rising lines, stacked weekly timelines, donut rings, client by area matrices.
- Plain neutral rows without pictograms ("plain, sad").
- Breadcrumbs, a record icon tile in the header, labelled back arrows.
- Chip-row filters; a domain column plus select for split content.
- Coloured state texts as badges; Completat and Necompletat badges on forms; read-only summaries with Modifică for settings forms.
- Boxes inside boxes; row hairlines and section edges in one line weight; a shared group header over two columns.
- White folder tiles on a white block, and a folder tab in a different colour that reads as a separate strip.
- Folder tabs joined to a white sheet with raised panels inside it (replaced by underline tabs and flat blocks, 2026-12).
- Stacking table rows on phones; a left contents column that forces scrolling (documents layout A is being replaced).
- Tooltip-only information; inline explanatory hints; one-item `⋯` menus; add buttons on archived tabs.
- Implementation details in marketing copy.
