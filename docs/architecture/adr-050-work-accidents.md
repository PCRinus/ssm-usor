# ADR 050: Work accidents, from the first call to the registers

- Status: proposed
- Date: 2026-12-07
- Extends [ADR 022](adr-022-participants-and-the-portal.md) and [ADR 023](adr-023-advanced-electronic-signature.md): participants give and sign statements in the portal, and a witness from outside the client signs one without becoming a participant.
- Amends [ADR 029](adr-029-billing-plans-and-trials.md): "Exportă tot" and the per-client handover link carry the accident cases.
- Adds a kind of document that belongs to a case, beside the client's set of [ADR 005](adr-005-document-generation.md).

## Context

When a worker is hurt, the employer must report it to the ITM within 24 hours, investigate it and register it. For most of our users' clients, the external service drafts the paperwork. Today that means Word files written by hand, with deadlines tracked in the specialist's head. A sample case from a practitioner showed the start and the end of one case: the note written at the scene, one witness statement, a photo, the ITM's approval of the dossier, the FIAM with its annex and the letter that sent them. The middle, which is the dossier itself, was not in it, and that is the part the law describes in most detail.

The law was read on 2026-12-07 in the consolidated forms on legislatie.just.ro: Legea 319/2006 art. 5 and 26–32, H.G. 1425/2006 (the Norme) art. 108–142 and annexes 13–18, and Ordinul 3/2007 for the FIAM and its annexes.

- **The consequence decides who investigates.** The employer's own commission, of at least three people with the external service on it, investigates an accident followed by temporary incapacity of at least three calendar days. It has 10 working days (art. 120). The ITM approves the dossier within 7 working days, or returns it to be redone in 5 (art. 125). The ITM itself investigates in four cases: confirmed or obvious invalidity, death, a collective accident and a dangerous incident. It has 15 working days. When a temporary incapacity later becomes invalidity or death, the ITM completes the first dossier and writes a new report within 10 working days of the decision (art. 121).
- **Every event is communicated** to the ITM within 24 hours, on annex 13. This includes the minor accident (_accident ușor_, under three days or only first aid), which is registered in annex 17 and gets no FIAM.
- **The dossier** holds what art. 122 lists. Art. 123 adds the conditions. Pages are numbered and signed by the commission members, and the opis gives the page count of each document. Photos and sketches come with explanations. Each statement follows the annex 14 model (g) and comes with "forma tehnoredactată", a typed copy "certificate ca fiind conforme cu originalul și semnate de către … unul dintre membrii comisiei de cercetare" (h).
- **Who receives copies.** For temporary incapacity, the report is made "pentru angajatorul care înregistrează accidentul, inspectoratul teritorial de muncă care a avizat dosarul, asigurător și victime" (art. 132 (1) a)). The victims get one for invalidity too (c), and the families for a death (d). Nobody gets a victim's copy of a dangerous incident's report (e). The FIAM is filled in four copies. The employer keeps one with the dossier "și distribuie celelalte exemplare la persoana accidentată, inspectoratul teritorial de muncă și asigurătorul" (art. 140 (4)).
- **Where the dossier is kept.** For temporary incapacity, "dosarul se păstrează în arhiva angajatorului care înregistrează accidentul" (art. 124 (1) a)). For invalidity, death and collective accidents the original goes to the prosecutor and a copy stays at the ITM (c and d). **No retention period was found** in the Norme, Legea 319/2006 or Ordinul 3/2007. It falls to the employer's archive schedule (Legea 16/1996). Practitioners online speak of very long periods, but no source settles one.
- **Registers.** The employer keeps four registers (art. 141): work accident victims (annex 15), dangerous incidents (16), minor accidents (17), and incapacity of at least four working days (18).

Practice, from published ITM pages and guides rather than law:

- Every county ITM offers the "Comunicare eveniment" form for the 24-hour communication. Iași and Constanța also publish an email address for annex 13.
- No county publishes electronic filing of a dossier or a FIAM. Both still go on paper.
- ITM Argeș asks for a commission investigation and a dossier for approval for a minor accident too.
- The national FIAM guide fills field A2 with the ITM of the employer's seat, even when another ITM approved the dossier.

## Decision

### A case per event, on the client

An event becomes an **accident case** (_dosarul accidentului_, the case in code) on the client, in a new section „Accidente de muncă” in the client home's „Lucrători și instruiri” group. The section's state line shows the nearest deadline, amber when due soon and red when past. The section page lists the cases: what happened, to whom, the consequence, who investigates, and the next step with its deadline. „Anunță un eveniment” is the main button.

The intake dialog asks:

- the date and hour of the event, and when the employer learned of it;
- the place: one of the client's workplaces, or another place with the firm that owns it and a free text „Locul exact” for the spot;
- the kind: accident, dangerous incident (_incident periculos_), accident on the commute (_de traseu_), or road accident (_de circulație_);
- the people: workers of the client picked from the list, or people from outside typed in;
- a few sentences on what happened;
- the consequence as known now. „Nu știm încă” is allowed, because the 24-hour clock runs before anyone knows.

The dialog answers at once who investigates and when the communication is due. Both are computed from the consequence and can be overridden. The case keeps two ITMs apart: the ITM of the place, which approves or investigates, and the ITM of the employer's seat, which the FIAM's A2 names. Art. 135 (3) can move registration to the seat's county, and the case can say so.

Three more ways start a case:

- a worker brings a medical certificate coded as a work accident (art. 134). The case starts from the certificate and asks the worker for a written declaration;
- a minor accident, as a light commission case;
- a change of consequence on an open case.

### The case page is a list of steps

The case page is the list of steps the route needs (design P1, chosen over tabs). Each step has its document, its deadline and its state. The facts, the people, the dossier in opis order and the registration sit below the steps.

| Route                 | Steps                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Employer's commission | Communication (annex 13) · commission decision · scene note · statements · evidence · investigation report and opis · dossier to the ITM · ITM approval · FIAM · FIAM annex · registers |
| ITM investigates      | Communication · record of the scene kept, or of what changed · documents the inspector asks for · ITM report received · FIAM · registers                                                |
| Minor accident        | Communication · commission decision · scene note · statements · short report · dossier to the ITM when it asks for one · register (annex 17)                                            |

A change of consequence moves an open case to the ITM route and keeps what it holds. The first dossier and the decision or medico-legal certificate go to the ITM, as art. 121 asks. Dangerous incidents and disappearances take the ITM route with their own registration: annex 16 and no FIAM for an incident.

### Clocks in working days

Every deadline is computed from its trigger: the event, the commission's appointment, the end of the investigation, the receipt of the approval, the return to work. Most run in working days, so the app gets a table of Romanian public holidays, filled per year and checked by a test that fails when the coming year is missing. A written extension, with the ITM's answer, moves a deadline and is recorded on the step. Steps due today or overdue appear in the dashboard's „Ce ai de făcut” and in the section's state line.

### Documents that belong to a case

Today's client documents are unique per client, type and period. A case's documents belong to the case instead: statements and FIAMs also to a person. They reuse the same machinery: revisions, the editor, the PDF converter and issued copies. The app generates:

- the communication (annex 13);
- the commission's appointment decision, with members picked from the client's people and the organization's specialists;
- the scene note (_nota de constatare_);
- the statements (annex 14) and their typed copies;
- the investigation report (_procesul-verbal de cercetare_) under the headings of art. 128;
- the opis, with page counts;
- the cover letters to the ITM and to the insurer.

Uploaded evidence goes in as client files ([ADR 013](adr-013-client-files.md)) linked to the case, each with the explanation art. 123 e) and f) ask for. The rest of the dossier comes from records the app already keeps:

- the worker's training sheet as it stood on the day of the event;
- the risk-factor sheet of [ADR 048](adr-048-risk-factor-sheets.md), once it is built;
- the employment contract, the fitness certificate and the medical certificates, as uploads.

The **numbered dossier** is one PDF with the generated documents and the evidence in opis order. Page numbers are stamped and counted into the opis. Every page carries room for the commission members' signatures, which art. 123 a) asks for on paper. The stamp is optional everywhere: O.G. 17/2015 art. V lifted the obligation for private employers, though the forms still print „L.S.”.

**Each sending** is recorded: to the ITM, the insurer, Inspecția Muncii or the police. A sending holds its date, what went, the channel (email, mail, in person, SIAMC), the number received and the answer: approved, or returned with what to redo. A returned dossier reopens the steps it names.

### Statements through the portal

A statement is the declarant's own. Workers already sign their training sheets in the portal, so statements are collected there too. Paper stays as the fallback.

- **Request.** On the statements step, the specialist picks who gives one: the injured worker, witnesses, the shift lead. A worker who is a participant sees it on the portal's home. A worker who is not yet a participant is invited the usual way ([ADR 022](adr-022-participants-and-the-portal.md)).
- **Write.** The portal shows the annex 14 form on two columns on a desktop and one on a phone. The left column holds the account and the declarant's details. The right column shows the event and „Datele tale”, read-only from the worker's record, with „Datele sunt corecte” or „Ceva nu e corect?”.
- **What the declarant fills in.** The annex 14 model asks for the parents' first names and the identity document as well, so the declarant fills those in. They are kept on the statement only, never on the worker.
- **The identity document** has a type from the first version: buletin (CI), passport, or residence permit (_permis de ședere_).
- **Reading the ID card from a photo.** „Fotografiază buletinul” reads a Romanian ID card, the old format and the new one, through the AI gateway's image models, and fills in the series, number, issuer and date. It costs 1 credit ([ADR 030](adr-030-import-from-documents.md#usage-is-counted-in-credits)), charged to the organization. Typing is never blocked, with credits or without. Reading foreign documents is idea #1349.
- **Sign.** The declarant signs with the signing session of [ADR 023](adr-023-advanced-electronic-signature.md): a code by email where the person has one, by SMS otherwise. It counts as a signing code under ADR 029's rules. On a trial no SMS goes out, so a declarant without an email gives a paper statement.
- **„Pune în dosar”.** One action by a commission member, in the app, does two things. It signs the form's top line „Dată în fața mea/noastră … Membru comisie”, and it certifies the typed copy art. 123 h) asks for. The member's advanced signature carries both. The statement and its copy then enter the dossier. The statement step shows each statement as Cerută, Semnată, În dosar or Pe hârtie.
- **A witness from outside the client** gets a one-time link by SMS to a Romanian number, or by email. They see the same form with every field to fill. The signing code goes to the same address the link went to. Their certificate names the person the specialist entered, and the evidence records that the code was the only check. They are not a participant: the link opens this one statement, once, and expires after seven days. With no such address, or on a trial without an email, the statement is given on paper.
- **On paper.** The specialist prints the prefilled form, uploads the signed original and types the copy. The app generates the copy for the member's certification.
- **Romanian only** in the first version, though the portal itself is in Romanian and English. Statements written in another language, with a translation, are idea #1350.
- **The art. 134 declaration**, when a worker brings a certificate coded as a work accident, uses the same request. It has no prescribed form, so it has no identity block and no top line.

### Worker facts for the FIAM

The FIAM needs facts about the worker that the app does not hold yet. They are added to the worker, since they stay true after the case:

- the COR code;
- citizenship;
- the date of first employment;
- the date the worker started in the occupation;
- marital status and the number of dependants.

Before the FIAM step the app shows them and asks the specialist to update what is out of date. An update changes the worker for good. When a value on the day of the accident differs from today's and the worker's record should stay as it is, the case can **override** it. The FIAM keeps a snapshot of what it printed.

Some facts are derived and need no field: sex and age from the CNP, the day of the week, the hour of the shift, the company's size from its headcount, the county codes, and the legal form from the name.

The case asks for the facts of the day itself: hours and shifts worked that day, the CAEN of the unit, and the form of ownership.

### FIAM and its annex, on our own template

The FIAM (Ordinul 3/2007 annex 1) and the FIAM annex (annex 2) are our own templates, following the model's sections A to L in order. The draft runs to eleven pages at 10 pt where the model squeezes into six. Every code and meaning stays as the order gives it. Diacritics and the English words left in the order's code lists are fixed, under our template wording policy.

- **The coded part** (J and K) uses pickers with search: type of injury, body part, work environment, process, physical action, deviation, contact, material agent and the four lists of causes. The material agent alone has about 1,475 codes. The lists are extracted from annex 3 of the order at build time and checked against it, list by list, before they ship.
- **The printed form** shows every list whole, with tick boxes, and ticks the chosen code.
- **The template is not a facsimile of the official form.** No rule found requires one. ITMs publish their own retyped variants, and the ITM checks each FIAM before approving it. The risk is a form sent back, and fines fall on the employer. The help article says the specialist checks the FIAM before it is signed.
- **One cover letter can carry both** the FIAM and its annex when the leave has ended before the FIAM goes.

### Registers from the cases

Document 7.1, the event registers, prints the client's cases as rows of annexes 15 to 18 instead of blank pages, with blank rows after them for anything recorded on paper. The four-working-day rule of art. 141 (2) decides which victims enter annex 18, counted from the incapacity periods recorded on the case.

### When the ITM investigates

For invalidity, death, collective accidents, dangerous incidents and disappearances, the app handles what still falls on the employer and the external service:

- the communication;
- a record of the scene as kept, or of what changed;
- the documents the inspector asks for. For a death, the training sheets go in as originals;
- the ITM's report, received as an upload with its number and date;
- the FIAM on that report;
- the registers.

The app writes no investigation report on this route.

### The worker's own copies in the portal

A worker who is a participant finds their case's documents in the portal, under their own records, the way the signed training sheets are there today. They see:

- **their own statement** and its certified copy, once it is in the dossier;
- **the investigation report**, which art. 132 (1) gives the victim, once the ITM has approved the dossier. Before that a returned dossier would be redone. On the ITM route, this is the uploaded ITM report;
- **their FIAM**, which art. 140 (4) gives the injured person, once the ITM has approved it.

Each is the issued PDF, or the signed scan where the step was done on paper.

**The whole dossier was rejected.** It holds other people's personal data: the witnesses' CNP, ID card, home address and parents' names, which the law gives no one but the employer, the ITM and the prosecutor. Overruling this is a choice for later, and would need those parts blacked out.

- **A witness** sees their own statement only.
- **A dangerous incident** gives no victim's copy.
- **A death** sends the copies to the family, who have no portal account. The specialist prints them.

A worker who leaves keeps portal access, as ADR 022 decided. A participant revoked at the employer's request loses it. So what the portal offers "for posterity" is offered while access lasts. The download is how the worker keeps a copy for good.

### Keeping, exporting and deleting

- **The app never deletes a case on its own**, nor any of its documents, while the organization's account lives. An archived client keeps its cases, read-only, as it keeps everything else.
- **The separate ID photo is deleted** once the dossier is approved, or once the case is closed if no dossier was sent. By then the data it was read for sits in the statement, which the dossier keeps. Until then it is kept for the commission to check.
- **"Exportă tot"** of ADR 029 gains, per client, each case as a folder: the numbered dossier, every issued document, the signed statements with their signature evidence, the FIAMs and the sendings.
- **The per-client handover link** carries the same folder. When an account ends, that is how the employer keeps the archive copy art. 124 places with it.
- **Privacy.** A privacy notice is shown before a declarant writes a statement. The privacy policy and the data-processing agreement gain lines on accident data, ID documents and the photo read. All three texts are drafted in the build's pull request for Mircea to check.

### Every plan

Work accidents are in every plan and in the trial. The only costs a case can carry are the ID photo's credit and the signing codes, both under ADR 029's existing rules.

### Legislation watch

The templates cite what they rest on, so the legislation check marks them for review when an act changes ([ADR 017](adr-017-legislation-monitoring.md)):

- H.G. 1425/2006, art. 108–142 and annexes 13–18. Already in the index.
- Legea 319/2006, art. 26–32. Already in the index.
- **Ordinul 3/2007**, annexes 1–3. Added to the index.

Legea 214/2024 and O.G. 17/2015 are not added: no template prints a rule from them.

A draft published in November 2026 proposes an electronic channel to the ITM (SPV-IM) for investigation documents. Nothing is in force. The sendings record is where it would fit.

## Left out

- **Reading foreign identity documents**, idea #1349.
- **Statements in another language** with a Romanian translation, idea #1350.
- **Reading a scanned medical certificate or a handwritten statement** with the import pipeline.
- **Occupational diseases** (Norme art. 143 onward): a different procedure, with the occupational medicine doctor at its centre.
- **Electronic filing to the ITM.** None exists yet; see the legislation watch.
- **The external service's semi-annual report** (#1230), which will read its accident counts and causes from the cases.
- **The family's copies after a death** through the portal.

## Consequences

- A client gains a section and a case model, a new owner for documents beside the client's set, and a public-holiday table behind its clocks.
- Workers gain six facts. Older workers lack them until the first FIAM asks for them.
- The portal gains its first form a participant writes in, and the signing of ADR 023 gains a signer who is not a participant.
- Document 7.1 stops being blank pages for clients with cases.
- The organization's export and handover grow by the cases. Step 12 of ADR 029 is not built yet, so it is built with them.
- The help site gains an area on work accidents: the route by consequence, the clocks, the dossier, statements, the FIAM, and what the specialist checks before signing.

## Order of work

Contracts first, then parallel parts in their own worktrees on one local Supabase, one agent at a time applying migrations.

1. This ADR, with the glossary's new terms.
2. **The contract and the data**, by one agent: the case, its people, steps, deadlines, statements and sendings; the case's documents; the holiday table; the six worker facts; Ordinul 3/2007 in the legislation index. The contracts in `packages/contracts` and the generated client are written before any screen.
3. **In parallel, once 2 is merged:**
   - a. The API: intake, the route and its steps, the clocks, the sendings, the change of consequence.
   - b. The screens: the client section, the list, the intake dialog, the case page with its steps.
   - c. The templates: annex 13, the decision, the scene note, annex 14 and its copy, the investigation report, the opis, the cover letters; the numbered dossier PDF.
   - d. Statements in the portal: the request, the form, the signing, „Pune în dosar”, the outside witness's link.
   - e. Reading the ID card photo, with its credit.
4. **FIAM and its annex:** the code lists checked against the order, the pickers, the worker facts with the override, the template and its cover letter. This can start beside 3 once 2 is merged.
5. **The ITM route, the minor accident, the art. 134 start**, and the dashboard items. After 3a.
6. **Document 7.1 from the cases.** After 4.
7. **The worker's copies in the portal.** After 3d and 4.
8. **The cases in "Exportă tot" and the handover link**, with ADR 029 step 12.
9. **The help articles, the privacy texts and the update's lines**, with the pull request that completes the feature.

The first release is the commission route end to end, up to the ITM's approval, with statements in the portal: steps 2–3. FIAM and the registers follow it, then the ITM route.
