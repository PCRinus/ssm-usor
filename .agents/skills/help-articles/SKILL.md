---
name: help-articles
description: What the help site's articles hold and how they are written. Use when adding, updating, shortening or reviewing an article in apps/help, when a behaviour an article describes changes, and when deciding whether a field gets a "?" link.
---

# Help articles

The reader is an SSM specialist who stopped in the middle of work, opened a "?" and wants to go back to the form. An article answers that one question and lets them go. It is a **lookup**, never a description of the app or a record of how it behaves in every case.

Read [`wording.md`](wording.md) before writing a sentence: it holds the sentence rules, the word for each thing and a worked example. The product's terms are in `CONTEXT.md`. How topics, sources and the build work is in ADR 028.

## What gets a place

A section stays only if it answers one of five questions:

1. **Ce scriu aici?** What a field means, when its label is not enough.
2. **Ce urmează după asta?** What gets printed, counted, paid, sent, locked or lost, when the screen does not say so.
3. **De ce mi se cere?** The rule behind a requirement, with the act and the article.
4. **Cum fac?** A task that crosses more than one screen.
5. **De ce nu merge?** A block, when the message on the screen does not give the way out, or a condition on another page that is worth knowing before starting.

Everything else stays out, however true it is:

| Left out                                                                       | Instead                                                                                                           |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| What the screen shows: columns, colours, where a button sits, the phone layout | Nothing. Name a button only as part of a task, and describe an action only when nothing on the screen hints at it |
| How search, filters and sorting work on a list                                 | Nothing, unless this list does something the reader would not expect                                              |
| Limits the form enforces: length, format, file size                            | Nothing, unless the reader must prepare for it, such as the photos to take before an import                       |
| A message repeated word for word                                               | The way out of it, if the message does not give one                                                               |
| How the app decides inside: matching, recognition, order, retries              | What the reader has to check or correct because of it                                                             |
| A rare case the app explains when it happens                                   | Nothing                                                                                                           |
| How it worked before a change, internal or test accounts                       | Nothing                                                                                                           |
| A rule another article states                                                  | One sentence and a link                                                                                           |

A field whose section could only repeat its label gets no section.

## Which fields get a "?"

A form starts with no "?". One is added only where a specialist who knows the trade would still stop:

- **It comes from our own model**: the app asks for or shows something the trade does not name that way or splits differently. „Post de lucru” beside „Funcția din contract”; a status or a number the app works out, such as „În analiză” on a change in the law.
- **It is complex**: the field raises several questions, or its answer decides something the screen does not show, such as who investigates an accident.
- **It asks for a legal judgement**, or belongs to a legal procedure met rarely: „Condiții normale, deosebite sau speciale”, „La sediul social se desfășoară activitate”, the steps of an accident file. The words are the trade's own, but the right answer or the deadline is in the law, and a wrong one costs.
- **A page, a panel or a group raises several questions.** It gets one "?" on its title, and its plain fields get none.

Every other field goes without, even when it has a section: a name, a date, an address, an email, a note, a field whose hint already says what to write. On the worker form, six are left of the original twenty-seven: the group „Alte date pentru fișă”, „Post de lucru”, „Funcția din contract”, „Punct de lucru” (the sheet prints it joined with the post's work zone, as „Locul de muncă”), „Traseul de deplasare” and „Mijloace de transport”.

- **One topic, one "?" on a screen.** County, town and address do not each get the same one, nor do a group and its first field when both would open the same section.
- **For something the user enters, the "?" stands where the answer is given**, not again beside the saved value on the page that shows it. A status or number the app works out has it where it is shown.
- **A field left empty that blocks something later** is explained where it blocks, not where it is first asked. A CNP is needed for the occupational-medicine sheet, so the download asks for it.
- **An action that cannot be undone** says so in its own dialog. A "?" never carries the only warning.

These are not a "?" beside a field, and the rule leaves them alone: a „De ce?” after an error message, which stays wherever the message does not give the reason, and a link in words inside a text, such as „Află mai mult”.

**The "?" and the section are two decisions.** A section that answers one of the five questions stays when its "?" goes, with its topic: the reader finds it from the search and from the other articles. Where the code requires a topic for every field, change that type rather than keep a "?" to satisfy it.

## Tidy

- **One home per rule.** Before writing a rule, search the articles for it. If it has a home, write one sentence and link there, legal rules included. Check first that the home states every condition and exception of the copy you remove, and add there what is missing. A rule that two articles need lives in the article about the thing it governs: credits in „Consum, credite AI și SMS”, not in each import.
- **One article per page of the app**, in the sidebar area of that page. A job that crosses several pages, such as an import, has its own article. A part that belongs to another page moves there, with its topics and `sources`. The pages under Cum funcționează cover what the whole app shares.
- **A section has one subject and at most 150 words**, not counting the heading and citations. Longer means two sections or text to cut. One field that has both effects in the documents and a legal basis from several acts may reach 250. Headings are `##` and `###` only: the page's contents list shows no deeper level.
- **An article past about 1,000 words** usually holds a second article. A form with many fields that need a section, and a single legal procedure, may run longer.
- **New text replaces old text.** Reread the whole article on every change. Rewrite the section the change touches instead of adding a paragraph after it, and take out what the change made false or needless. An article that only ever grows is going wrong.
- **Order**: what the page is for in one or two sentences, then the most common question first, the exceptions last. Fields follow the order of the form.

## A section

The first sentence answers the question. The reason, the exception and the legal basis come after it. For a field: what to write, an example, what happens with it, the legal basis. Skip a part the label already gives, and start with the block when that is why people open it.

Steps are numbered, one action each, at most seven; a longer task has named stages. Three or more conditions go in a list. A table is for a real two-way lookup, such as deadlines.

## What never changes

Shortening cuts explanations, never rules. This list wins over everything above: a rare exception of a legal rule stays, even when the app explains it. In the rule's one home, these stay:

- who has the duty, the deadline, the number, the condition and the exception of a legal rule;
- the same act, article and paragraph, attached to the rule they support and written in the format of `wording.md`;
- a warning that the specialist answers for something, or that the app does not cover something the law asks;
- the names of buttons, fields and statuses, in bold, as they stand on the screen today.

A legal statement that looks wrong is checked against the law and listed in the pull request. It is not quietly reworded.

## Doing it

1. **Read the screen's code, the article's `sources` and the whole article**, not only the section. Done when every button, field and status you name traces to a string in the app, and every effect you state (what is printed, counted, hidden or locked) traces to the code or the ADR that decides it. A condition keeps the exact test the code makes: „dacă nu există încă un interval” is not „dacă este primul post”.
2. **Sort each section** by the five questions: keep, shorten, move, link or cut. When shortening an existing article, write down every legal statement and citation first; that list is what step 5 checks.
3. **Write** by `wording.md`.
4. **Keep the links working.** Before renaming, moving or cutting a heading, search `apps/app` for its topic id and `apps/help` for links to its anchor. A reworded or moved heading keeps its topic id. A cut section goes together with its topic and its "?". A topic without a "?" is still in use: the app's search lists it. Then run `pnpm generate:help-topics`, `pnpm exec turbo run build --filter=@ssm-usor/help` and `pnpm exec turbo run typecheck --filter=@ssm-usor/app`. They check the topics, the app's links and the links between articles. After committing, `pnpm --filter @ssm-usor/help check:length origin/main` names what grew past the limits above; CI gives the same warning.
5. **Compare with the old text.** Go through the list of legal statements one by one: each is still there or linked to its home in a named article or section. One is cut only when it is wrong or no longer in force, checked against the law, or when the app no longer has the thing it governs. The pull request lists each cut with its reason. Comparing only preserves, and an old text can be wrong, so check each kept citation against the law as well, in a copy that includes the latest changes. When a claim turns out wrong, search `apps/`, `packages/` and `CONTEXT.md` for the same claim.
6. **Get a native read.** Another agent reads the Romanian as an editor, with `wording.md` and the text only. Its corrections may change the wording, never a fact.

The pull request gives each article's word count before and after, and lists the legal statements for Mircea to check.
