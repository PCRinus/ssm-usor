# ADR 050: Work accidents, from the first call to the registers

- Status: accepted
- Date: 2026-12-08
- Extends [ADR 022](adr-022-participants-and-the-portal.md): participants give and sign statements in the portal and download their own accident documents there.
- Amends [ADR 023](adr-023-advanced-electronic-signature.md): the signing agreement and the annex to the internal rules cover statements in an accident investigation, not only training records.
- Amends [ADR 013](adr-013-client-files.md): a case's evidence files cannot be deleted once a sending has included them.
- Amends [ADR 029](adr-029-billing-plans-and-trials.md): "Exportă tot" and the per-client handover link carry the accident cases.
- "Exportă tot" is the „Export date” tab since [ADR 029's amendment of 2026-12-20](adr-029-billing-plans-and-trials.md#amendment-2026-12-20-the-organization-archive-and-the-employees-download), whose kind of content holds what is listed here.
- Adds a kind of document that belongs to a case, beside the client's set of [ADR 005](adr-005-document-generation.md).

## Context

When a worker is hurt, the employer must report it within 24 hours, have it investigated and register it. For most of our users' clients, the external service drafts the paperwork. Today that means Word files written by hand, with deadlines tracked in the specialist's head.

A sample case from a practitioner showed the start and the end of one case:

- the note written at the scene;
- one witness statement and a photo;
- the ITM's approval of the dossier;
- the FIAM with its annex, and the letter that sent them.

The middle, the dossier itself, was not in it, and that is the part the law describes in most detail.

The law was read on 2026-12-07 in the consolidated forms on legislatie.just.ro: Legea 319/2006 art. 5 and 26–32, H.G. 1425/2006 (the Norme) art. 2 and 108–142 with annexes 13–18, and Ordinul 3/2007 for the FIAM and its annexes.

- **Communication.** Every event is communicated "de îndată, dar nu mai târziu de 24 de ore de la producerea evenimentului" to the authorities of Legea 319 art. 27 (1) (Norme art. 2 pct. 16). That always means the ITM. It also means the insurer when there is incapacity, invalidity or death, and the prosecutor where the law asks. The model is annex 13, and its minimum content is art. 109. That content includes each victim's marital status, children and other dependants, occupation and seniority.
- **Who investigates.**
  - The victim's employer investigates a temporary incapacity of at least three consecutive calendar days, through a commission it appoints at once (art. 116). The commission has at least three people, one of them from the external service.
  - The ITM of the place investigates five kinds of event:
    - obvious or confirmed invalidity;
    - a death;
    - a collective accident, at least three people hurt at once from the same cause;
    - a missing person;
    - a dangerous incident.
  - The ITM also investigates rarer cases, such as victims who work for foreign employers (art. 116 (1¹)). For exceptional events, Inspecția Muncii takes over.
- **Minor accident** (_accident ușor_): superficial injuries that need only first aid **and** an incapacity under three days (Legea 319 art. 5). It is communicated like any event and entered in the register of annex 17, with no FIAM. The Norme set no investigation for it.
- **Deadlines on the employer** (Norme art. 120, 125, 140):

  | Deadline                                           | Runs from                                         |
  | -------------------------------------------------- | ------------------------------------------------- |
  | 24 hours for the communication                     | the event                                         |
  | 10 working days for the commission's investigation | the event                                         |
  | 5 working days to send the dossier to the ITM      | the end of the investigation                      |
  | 5 working days to redo a dossier the ITM returned  | its return                                        |
  | 3 working days to send the FIAM                    | receiving the ITM's approval, or the ITM's report |
  | 5 working days to send the FIAM annex              | the end of the incapacity                         |

  An extension of the investigation is asked of the ITM in writing, with reasons, before the 10 days end.

- **The dossier.**
  - **Contents:** what art. 122 lists. Art. 123 adds the conditions: numbered pages signed by the commission members, an opis with each document's page count, and explanations beside photos and sketches.
  - **Statements:** each follows the annex 14 model and comes with a typed copy "certificate ca fiind conforme cu originalul și semnate de către … unul dintre membrii comisiei de cercetare" (art. 123 g) and h)).
  - **Scene changes:** any change to the scene before the investigators allow it is recorded in a report the employer signs (art. 111 (3)).
- **Copies.**
  - **The investigation report:** the victims get a copy, or the families after a death (art. 132 (1)).
  - **The FIAM:** the employer keeps one copy and "distribuie celelalte exemplare la persoana accidentată, inspectoratul teritorial de muncă și asigurătorul" (art. 140 (4)).
  - **The dossier:** where it is kept depends on the consequence (art. 124).
    - Temporary incapacity: the registering employer's archive.
    - A dangerous incident: the ITM.
    - Confirmed invalidity, a death or a collective accident: the original goes to the prosecutor and a copy stays at the ITM.
    - Obvious invalidity: the ITM keeps the original and sends the employer a copy.
    - Several employers: each keeps a copy, the registering one the original.
    - A suspected crime: the original goes to the prosecutor.
- **Who registers.** The victim's employer registers the accident, with exceptions in art. 136.
  - Contract work at another firm's premises: the contract decides, or failing that, the firm the investigation finds responsible.
  - A trainee: the firm hosting the practice.
- **No retention period** was found in the Norme, Legea 319/2006 or Ordinul 3/2007. The dossier falls under the employer's archive schedule (Legea 16/1996).
- **Registers.** The employer keeps four registers (art. 141):
  - annex 15: work-accident victims;
  - annex 16: dangerous incidents;
  - annex 17: minor accidents;
  - annex 18: victims with at least four working days of incapacity, not counting the day of the accident.

Practice, from published ITM pages and guides rather than law:

- Every county ITM offers an online form, „Comunicare eveniment”, for the 24-hour communication. Some, such as Iași and Constanța, also publish an email address for it.
- No county publishes electronic filing of a dossier or a FIAM. Both still go on paper.
- ITM Argeș asks for a commission investigation and a dossier for approval for a minor accident too.
- The national FIAM guide fills field A2 with the ITM of the employer's seat, even when another ITM approved the dossier.

## Decision

### What the app does and what the specialist does

The app makes the documents correctly and says what the law asks. The specialist decides and sends.

- **The app's part:** every document follows its official model and carries correct data, every deadline it shows is right, and it neither loses nor leaks anyone's data.
- **The specialist's part:** who receives which copy, the rare investigation routes, and following each authority's reply. The app does not track these. Each step says what the law asks and links to where things are sent. The help article holds the detail of the context above.

### A case per event, on the client

An event becomes an **accident case** (_dosarul accidentului_, the case in code) on the client. It lives in a new section, „Accidente de muncă”, in the client home's „Lucrători și instruiri” group.

- **The state line** shows the nearest deadline: amber when due soon, red when past.
- **The section page** lists the cases: what happened, who was hurt, the consequence, who investigates, and the next step with its deadline. „Anunță un eveniment” is the main button.

The intake dialog asks:

- the date and hour of the event;
- the place: one of the client's workplaces, or another place with the firm that owns it, and a free text „Locul exact” for the spot;
- the kind:
  - accident;
  - dangerous incident (_incident periculos_);
  - accident on the commute (_de traseu_);
  - road accident (_de circulație_);
  - missing person (_persoană dispărută_);
- the **victims**: workers of the client picked from the list, or people from outside typed in with their employer's name;
- the consequence for each victim as known now. „Nu știm încă” is allowed, because the 24-hour clock runs before anyone knows;
- a few sentences on what happened.

From the victims, the app **suggests who investigates**:

- the ITM for any of the five kinds above;
- the minor-accident route when every victim's consequence is a minor accident;
- the employer's commission otherwise.

The specialist can override the suggestion with „Cercetează ITM” for the rarer cases. The help article lists those cases.

Each victim has **who registers**: the client, or another employer named in text. It defaults to the client for the client's workers and to their own employer for people from outside. The specialist changes it when a contract or the investigation decides otherwise (art. 136). A victim registered by another employer gets no FIAM and no row in the client's registers. The case keeps its communication, its statements and the report copy the other employer sends.

A case also starts in two other ways:

- **A medical certificate.** A worker brings a certificate coded as a work accident (art. 134). The case starts from the certificate and asks the worker for a written declaration.
- **Reopening.** A closed case is reopened to change a victim's consequence, as when invalidity or death follows (art. 121). What was issued stays as earlier revisions.

### The case page is a list of steps

The case page is the list of steps its route needs (design P1, chosen over tabs). Each step has its document, its deadline where the law sets one, and its state. The facts, the victims, the dossier in opis order and the registration sit below the steps.

| Route                 | Steps                                                                                                                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Employer's commission | Communication · commission decision · scene note · record of scene changes, when there were any · statements · evidence · investigation report and opis · dossier to the ITM · ITM approval · FIAM · FIAM annex · registers |
| ITM investigates      | Communication · record of scene changes, when there were any · documents the inspector asks for · ITM report received · FIAM · FIAM annex · registers                                                                       |
| Minor accident        | Communication · statements, when the specialist takes them · report, uploaded · dossier to the ITM, when the ITM asks for one · register (annex 17)                                                                         |

A dangerous incident ends with the annex 16 register and has no FIAM. A missing person stays open on the ITM route until the court rules; the help article says what follows.

A case ends in one of three ways:

- **registered:** every victim the client registers has their FIAM annex sent, or their register row written for a minor accident or an incident;
- **„Nu este accident de muncă”:** the investigation found the event was not a work accident (art. 130), so no FIAM and no register row;
- **„Declarație arhivată”:** an art. 134 declaration showed the event did not happen at work. The declaration and a copy of the certificate are kept, and nothing is communicated.

### Deadlines

The case shows the employer's deadlines from the table in the context. Each is computed from its trigger, the date the specialist records for it: the event, the end of the investigation, the dossier's return, the approval's or the report's receipt, the end of the incapacity.

Working days need a table of Romanian public holidays, filled per year. A test fails when the coming year is missing.

- **The ITM's own deadlines** are not tracked.
- **An extension** is the specialist's new date on the investigation step, with a note.
- **Communication outside the 24 hours.** A case opened after the deadline, such as one started from a medical certificate, shows the communication as late from the start.
- **The dashboard.** Steps due today or overdue appear in „Ce ai de făcut”.

### Documents that belong to a case

Today's client documents are unique per client, type and period. A case's documents belong to the case instead, and statements and FIAMs also to a victim or declarant. They reuse the same machinery: revisions, the editor, the PDF converter and issued copies.

The app generates:

- the **communication** (annex 13). It prints every victim's personal facts, so it needs the worker facts below. A missing fact prints as a blank to fill by hand and never blocks the document;
- the commission's **appointment decision**;
- the **scene note** (_nota de constatare_), with the employer's signature line;
- the **record of scene changes** (art. 111 (3)), for the employer to sign;
- the **statements** (annex 14) and their typed copies;
- the **investigation report** (_procesul-verbal de cercetare_), under the headings of art. 128 and 129;
- the **opis**, with page counts;
- **one cover letter** for any sending, naming what it carries.

The step for each sending says who receives it under the law and links to where it goes. A list of the 42 county ITMs holds each one's „Comunicare eveniment” form and, where published, its address and email. The list is checked when it is built. The specialist records each sending: the date, the recipient and the registration number received.

**Uploads.** The rest of the dossier is uploaded, each file with the explanation art. 123 e) and f) ask for:

- the extension request;
- the police report of a road accident;
- the minor accident's report;
- the employment contract, the fitness certificate and the medical certificates.

**Records the app already holds** go into the dossier too:

- the worker's training sheet as it stood on the day of the event;
- the risk-factor sheet of [ADR 048](adr-048-risk-factor-sheets.md), once it is built.

**The numbered dossier** is one PDF with the documents and the evidence in opis order. Page numbers are stamped and counted into the opis. It is a revision like any issued document, so a dossier the ITM returns is redone as a new revision and the sent one stays. Every page has room for the commission members' signatures, which art. 123 a) asks for on paper.

**The stamp** is optional everywhere: O.G. 17/2015 art. V lifted the obligation for private employers, though the forms still print „L.S.”.

**Signatures.** The employer's signatures are given on paper in the first version: on the decision, the scene note, the record of scene changes and the FIAM. ADR 023 has the employer sign in person and never through a member.

**Evidence files** sit in the case, not among the client's files, and only the case shows them. A file can be deleted until the first sending that included it. After that it is locked, and a replacement adds a new version beside it.

### Statements through the portal

A statement belongs to the person who gives it. Workers already sign their training sheets in the portal, so statements are collected there too. Paper stays as the fallback.

- **Request.** On the statements step, the specialist picks the workers who give one: the injured worker, a witness, the shift lead. A worker who is a participant sees the request on the portal's home. One who is not yet a participant is invited the usual way ([ADR 022](adr-022-participants-and-the-portal.md)).
- **Write.** The portal asks for the annex 14 form in five steps: the worker's own data, the identity document, the parents and the home address, what happened, and the reading of the whole statement. The data from the worker's record is read-only.
  - „Ceva nu e corect” tells the specialist what is wrong and changes nothing. The specialist fixes the record.
  - A field the record leaves blank becomes editable and is kept on the statement only.
  - An annex 14 field left empty when its step is left counts as „nu e cazul”, where the declarant may have none. The last step shows these fields before signing. The series, issuer and issue date of a Romanian identity card stay required.
- **What the declarant fills in.** The model asks for the parents' first names and the identity document as well. The declarant fills those in, and they are kept on the statement only, never on the worker.
- **The identity document** has a type from the first version: buletin (CI), passport, or residence permit (_permis de ședere_).
- **Reading the ID card from a photo.** „Fotografiază buletinul” reads a Romanian ID card, old format or new, through the AI gateway's image models, calling Google first (8 s limit) and falling back to OpenAI within a shared 20 s budget if Google is unavailable, times out or gives no usable answer (malformed, refused or cut short); HEIC and HEIF photos have no fallback, as OpenAI does not take them. It fills in the series, the number, the issuer and the date, and warns the declarant, without blocking, when the expiry date printed on the card has passed. The expiry date is not stored.
  - **Cost:** 1 credit ([ADR 030](adr-030-import-from-documents.md#usage-is-counted-in-credits)), charged to the organization.
  - **Typing is never blocked,** with credits or without.
  - **Foreign documents:** reading them is idea #1349.
- **Sign.** The declarant signs in the signing session of [ADR 023](adr-023-advanced-electronic-signature.md). The code goes by email where the person has one, by SMS otherwise, and counts as a signing code under ADR 029's rules. On a trial no SMS goes out, so a declarant without an email gives a paper statement.
- **A signed statement never changes.** A correction voids it, with the reason and who voided it, and asks for a new one. The voided statement stays in the case's history and out of the dossier.
- **„Pune în dosar”.** One action signs the form's top line and certifies the typed copy that art. 123 h) asks for, under the same advanced signature.
  - On the commission and ITM routes, an organization member on the commission files it: the annex 14 rubric reads „Membru comisie de cercetare/inspector de muncă” (with the „Membrii comisiei de cercetare a evenimentului” box) and the typed copy is certified „Conform cu originalul, membru al comisiei de cercetare”.
  - On a minor accident without a commission, only the account that requested the statement (while still a member of the organization) files it: the annex 14 rubric reads „Persoana care a luat declarația”, the „Membrii comisiei de cercetare a evenimentului” box is left out, and the typed copy is certified „Conform cu originalul, persoana care a luat declarația”.
  - What the line attests is the filer's responsibility, and the help article says so.
  - **Route changes.** Each electronically signed annex 14 statement records which form (`minor` or `commission`) it was signed on. A statement signed under one route's wording cannot be filed under the other's: filing is refused (`statement_form_outdated`) and the specialist voids it and requests a new one on the current route's form.
  - Once filed, the statement enters the dossier (including the minor dossier when requested by the ITM) and becomes downloadable by the worker in the portal.
  - The statements step shows each statement as Cerută, Semnată, În dosar or Pe hârtie.
- **In the dossier.** A statement signed in the app goes into the numbered dossier as a print with a page giving its signature's details. The signed PDF itself stays downloadable from the case.
- **People from outside the client** give statements on paper in the first version.
- **On paper.** The specialist prints the prefilled form, has it signed and uploads the original. The app generates the typed copy for the member to certify.
- **Romanian only** in the first version, though the portal itself is in Romanian and English. Statements written in another language, with a translation, are idea #1350.
- **The art. 134 declaration** uses the same request. It has no prescribed form, so it has no identity block and no top line.
- **The signing agreement and the annex to the internal rules** of ADR 023 change from "training records" to SSM documents signed in the app, including statements in an accident investigation. Employees who signed the earlier text sign the new one before their first statement. The new text goes to the same legal review as the privacy texts below.

### Worker facts

Annex 13, the investigation report and the FIAM need facts about each victim that the app does not hold yet. They are added to the worker, since they stay true after the case:

- the COR code;
- citizenship;
- the date of first employment;
- the date the worker started in the occupation;
- marital status;
- the number of children in their care, and how many of them are minors;
- the number of other dependants.

**Asked at the communication.** The communication step shows these facts first and asks the specialist to bring them up to date. An update changes the worker for good.

**A case override.** When a value on the day of the accident differs from today's and the worker's record should stay as it is, the case can override it.

**Victims from outside.** A victim the client registers who is not one of its workers has these facts typed on the case.

Every document keeps a snapshot of the facts it printed.

**Derived, with no field:**

- sex and age, from the CNP;
- the day of the week and the hour of the shift;
- the company's size, from its headcount;
- the county codes;
- the legal form, from the name.

**Asked on the case:** the facts of the day itself, meaning the hours and shifts worked that day, the CAEN of the unit, and the form of ownership.

### FIAM and its annex, on our own template

The FIAM (Ordinul 3/2007 annex 1) and the FIAM annex (annex 2) are our own templates. They follow the model's sections A to L in order. The draft runs to eleven pages at 10 pt, where the model squeezes into six. Every code and meaning stays as the order gives it. Diacritics and the English words left in the order's code lists are fixed, under our template wording policy.

- **The coded part** (J and K) uses pickers with search:
  - the type of injury and the body part;
  - the work environment and the process;
  - the physical action, the deviation and the contact;
  - the material agent, about 1,475 codes on its own;
  - the four lists of causes.

  The lists are extracted from annex 3 of the order at build time and checked against it, list by list, before they ship.

- **The printed form** shows every list whole, with tick boxes, and ticks the chosen code.
- **No facsimile.** The template does not copy the official form's layout, and no rule found requires one. ITMs publish their own retyped variants, and the ITM checks each FIAM before approving it. The risk is a form sent back. The help article says the specialist checks the FIAM before it is signed.
- **The FIAM annex** follows the end of the incapacity, whatever its outcome: return to work, invalidity or death.

### Registers from the cases

Document 7.1, the event registers, prints the client's cases as rows in place of blank pages, followed by blank rows for anything recorded on paper:

- annexes 15 and 18: one row per victim the client registers;
- annex 16: one row per dangerous incident;
- annex 17: one row per minor accident.

**When a row appears:** once the registration is final, meaning the victim's FIAM has been approved, or the incident's or the minor accident's case has ended. A reopened case updates its rows.

**Annex 18** counts working days of incapacity from the leave periods recorded for the victim, leaving out the day of the accident (art. 141 (2)).

### When the ITM investigates

For the five kinds the ITM investigates, and any case the specialist moves to it, the app keeps what still falls on the employer:

- the communication;
- the record of scene changes;
- the documents the inspector asks for. For a death, the training sheets go in as originals;
- the ITM's report, received as an upload with its number and date;
- the FIAM on that report;
- the registers.

The app writes no investigation report on this route.

### The worker's own documents in the portal

A worker who is a participant finds their case's documents in the portal, under their own records, the way the signed training sheets are there today. They see:

- **their own statement**, once it is in the dossier;
- **their FIAM**, which art. 140 (4) gives the injured person, once the ITM has approved it;
- **the investigation report**, which art. 132 (1) gives the victim, **when they are the only victim**, once the ITM has approved the dossier. On the ITM route, this is the uploaded ITM report.

**Cases with several victims.** The report holds every victim's personal and medical details, so it is not published in the portal. The specialist prints the copies the law asks for.

**The whole dossier stays out of the portal.** It holds other people's personal data: the witnesses' CNP, ID card, home address and parents' names.

**Neither the client administrator nor a witness sees the case.** The client administrator sees no cases in the first version. A witness sees only their own statement.

**After a death,** the copies go to the family, who have no portal account, so the specialist prints them.

A worker who leaves keeps portal access, as ADR 022 decided. A participant revoked at the employer's request loses it. The download is how the worker keeps a copy for good.

### Keeping, exporting and deleting

- **No deletion on its own.** The app never deletes a case, or any of its documents, while the organization's account lives. An archived client keeps its cases, read-only, as it keeps everything else.
- **Deleting a case.** A user can delete a case only before its communication is recorded as sent, and only if they are an owner.
- **The ID photo is stored with the statement,** and only commission members from the organization see it — or, on a minor accident without a commission, only the account that requested the statement (while still a member of the organization). It is deleted:
  - when the ITM approves the dossier;
  - or when the case ends, if no dossier was sent;
  - or 30 days after its statement was voided or abandoned.

  By then the data it was read for sits in the statement.

- **No logging of ID reads.** The photo is sent for reading through the gateway with its request logging turned off; the gateway keeps only billing data. Google (paid Gemini API) keeps the request and the response for up to 55 days, and the fallback provider OpenAI for up to 30 days, only to detect abuse, and neither trains on them. The privacy texts name both providers and say so.
- **"Exportă tot"** of ADR 029 gains, per client, each case as a folder:
  - the numbered dossier;
  - every issued document;
  - the signed statements, with their signature evidence;
  - the FIAMs and the evidence files;
  - the record of sendings.
- **The per-client handover link** carries the same folder. When an account ends, this is how the employer keeps the archive copy that art. 124 places with it.
- **Privacy texts.** Three texts change, and all three are drafted in the pull request that ships portal statements, for Mircea to check:
  - a privacy notice, shown before a declarant writes a statement;
  - the privacy policy, which gains lines on accident data, ID documents and the photo read;
  - the data-processing agreement, with the same lines.

### Every plan

Work accidents are in every plan and in the trial. The only costs a case can carry are the ID photo's credit and the signing codes, both under ADR 029's existing rules.

### Legislation watch

The templates cite what they rest on, so the legislation check marks them for review when an act changes ([ADR 017](adr-017-legislation-monitoring.md)):

- H.G. 1425/2006, art. 108–142 and annexes 13–18. Already in the index.
- Legea 319/2006, art. 26–32. Already in the index.
- **Ordinul 3/2007**, annexes 1–3. Added to the index.

Legea 214/2024 and O.G. 17/2015 are not added: no template prints a rule from them.

A draft published in November 2026 proposes an electronic channel to the ITM (SPV-IM) for investigation documents. Nothing is in force yet. If it comes, the sendings step is where it fits.

## Left out

- **Tracking each authority's reply and deadline:** the specialist follows them. The app records what was sent and the answer received.
- **Steps for the rare routes,** such as victims of foreign employers or Inspecția Muncii: the specialist moves the case to the ITM route, and help explains.
- **Notifying other employers and their extra copies** (art. 108 (2), 132 (1) b), 133): described in help.
- **Statements from people outside the client, signed in the app:** a later step, once an identity check exists for them.
- **The employer's signatures in the app,** through the client administrator: a later step.
- **The client administrator's view of cases.**
- **Reading foreign identity documents**, idea #1349.
- **Statements in another language** with a Romanian translation, idea #1350.
- **Reading a scanned medical certificate or a handwritten statement** with the import pipeline.
- **Occupational diseases:** a different procedure, with the occupational medicine doctor at its centre.
- **Electronic filing to the ITM.** None exists yet; see the legislation watch.
- **The external service's semi-annual report** (#1230), which will read its accident counts and causes from the cases.

## Consequences

- **The client:** a new section and a case model, a new owner for documents beside the client's set, and a public-holiday table behind the deadlines.
- **Workers:** seven new facts. Older workers lack them until the first communication asks for them.
- **The portal:** its first form a participant writes in, and its first documents about an accident.
- **Signing:** the signing agreement's text widens, and employees who signed it sign the new version once.
- **Evidence files:** they leave the client's files and lock once sent.
- **Document 7.1:** no longer blank pages for clients with cases.
- **Export:** the organization's export and handover grow by the cases. Step 12 of ADR 029 is not built yet, so it is built with them.
- **Help:** a new area on work accidents. It covers who investigates and who registers, the deadlines, who receives each copy, the dossier, statements, the FIAM, and what the specialist checks before signing.

## Order of work

Contracts come first. Then parallel parts run in their own worktrees on one local Supabase, with one agent at a time applying migrations.

1. **This ADR,** with the glossary's new terms.
2. **The contract and the data,** by one agent:
   - the case, its victims, steps, deadlines, statements and sendings;
   - the case's documents and evidence;
   - the holiday table;
   - the worker facts;
   - the list of county ITMs;
   - Ordinul 3/2007 in the legislation index.

   The contracts in `packages/contracts` and the generated client come before any screen.

3. **In parallel, once 2 is merged:**
   - a. **The API:** intake, the suggested route, the steps and endings, the deadlines, the sendings, the evidence lock.
   - b. **The screens:** the client section, the list, the intake dialog, the case page with its steps, the worker facts in the communication step.
   - c. **The templates:** annex 13, the decision, the scene note, the record of scene changes, annex 14 and its copy, the investigation report, the opis, the cover letter; the numbered dossier PDF.
   - d. **Statements in the portal:** the request, the form, the signing, „Pune în dosar”, the privacy notice, the new signing agreement text.
   - e. **Reading the ID card photo,** with its credit and without request logging.
4. **FIAM and its annex,** which can start beside step 3 once step 2 is merged:
   - the code lists, checked against the order;
   - the pickers;
   - the case override;
   - the template.
5. **The ITM route, the minor accident, the art. 134 start and its archived ending, reopening, and the dashboard items.** After 3a.
6. **Document 7.1 from the cases.** After 4 and 5.
7. **The worker's documents in the portal.** Commission cases after 3d and 4; ITM cases after 5.
8. **The cases in "Exportă tot" and the handover link,** with ADR 029 step 12.
9. **The help articles and the update's lines,** with the pull request that completes the feature.

**Releases:**

- **The first release** is steps 2–3. It covers the communication for every kind of event and the commission route end to end, up to the ITM's approval, with statements in the portal. An ITM or minor-accident case created in it gets its communication. Its later steps read „în curând”, and the FIAM's deadline shows without its form.
- **Then:** FIAM, then the ITM route, then the registers.
