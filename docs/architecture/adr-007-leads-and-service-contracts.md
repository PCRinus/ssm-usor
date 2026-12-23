# ADR 007: Leads and Service Contracts

- Status: accepted
- Date: 2026-09-21

## Context

A provider's work with a company starts before the company is a client: someone asks for a price, a contract is drafted in Word, sent by email, signed, and only then does the safety work begin. The app starts at the last step. Neither the product scope nor an earlier ADR mentions leads; the scope only lists "contract period" and "service package" among a client's data and rules out building a signing flow of our own (section 6.6).

One provider's service contract was read for what it is made of. It has about 5,200 words in some twenty articles, nearly all fixed text. What varies is the number and date, the two parties, the prices, the start date with a duration and an automatic renewal, and the date and place of signing. It sells two services in one document, occupational safety and fire safety, each with its own chapter of services and of client obligations. Its articles refer to each other by number. It prints provider details the app does not hold: a phone, a bank account, the _certificat de abilitare_, and the fire-safety technician. It has no data protection clause, although the provider processes the personal data of the client's employees.

Every document, revision and PDF in the app belongs to a client ([ADR 005](adr-005-document-generation.md)), and the client's row is readable by the whole team.

## Decision

### A lead is a client that is not served yet

A **lead** (_client potențial_) is a row of the clients table in an earlier stage. A separate table was rejected because of the contract: the documents, revisions, storage paths and policies all take a client, so a lead of its own would need either a second owner on every document or a copy of the contract at promotion, which breaks the hash of the issued file. With one table the contract is already in the client's documents on the day the lead becomes a client.

What one table costs is that every list of clients must leave the leads out. The row policy carries the rule that matters: only owners can read a lead, so a filter forgotten in the API shows an owner too much and never shows a specialist a lead.

Only owners work with leads. A lead carries prices and a negotiation, and a specialist has nothing to do for a company until it is a client.

There are two stages, lead and client, and no funnel to maintain by hand. A lead that goes nowhere is archived, as a client is, and is restored as a lead. Where a lead stands is read from its contract: none, draft, sent, signed.

A client can still be created directly. A provider who joins brings clients whose contracts were signed years ago.

### What a lead holds

The CUI is required from the start, as for any client: the company lookup fills in the rest, the contract cannot be drafted without it, and the constraint and the duplicate check stay as they are. A lead also has an optional contact (name, email, phone), who is often not the legal representative, and whose email is needed when the contract is sent.

**Notes** are one free-text field for the owner, with no dates and no reminders. They stay visible to owners only after promotion, so they are not a column of the client row.

A lead has its data, the contact, the notes, the contract details and its other documents. Employees, job positions, workplaces and the documentation set are hidden and refused by the API, so that work is not started on a record the team cannot see.

Leads are entered by hand. There is no public enquiry form, no follow-up dates, and no activity history.

### The service contract

The **service contract** (_contract de prestări servicii_) is a document like the others: generated from a template, edited, issued, with a PDF. It is the first type of a second group of document types, the **other documents** (_alte documente_): documents about the client that are not part of its documentation set. "Anexe" was rejected as the name: the contract itself calls its annexes that. The "Documente" tab keeps showing the documentation set only, a new "Alte documente" tab shows the rest, and on a lead it is the only one of the two. A document type can be marked for owners only, and the service contract is, before and after promotion: its own confidentiality clause covers the prices. Uploading any file there is left out. (Amended by [ADR 013](adr-013-client-files.md): uploaded files are what "Alte documente" holds, as client files, and the service contract is not one of them.)

An owner can also draft a service contract for an existing client.

(Amended 2026-09-29. The contract left "Alte documente" for a "Contract" tab of its own on the client's page, which only owners see, with its editor under it; on a lead's page it stays among the lead's cards. "Alte documente" is hidden until it has uploaded files to hold, and the documentation set's tab is now "Documente SSM". Who signs for the client is the client's legal representative, the same field the Detalii tab edits.)

The built-in template is a starter in our own words, following the structure of the contract that was read, with diacritics. The user adapts it in the editor or issues it as it is, which is the position the app takes for the documentation set. The fire-safety chapter and the fire-safety obligations are printed only when that service is sold. A template of the organization's own is left to a later issue; until then a draft can be replaced by an uploaded file. (Amended 2026-12-11: uploading a Word file as a document's new draft was removed across the client's documentation sets — see [ADR 005](adr-005-document-generation.md), amendment of 2026-12-11; drafts are edited in the in-app editor or regenerated from the client's data, and existing documentation is brought in through AI import.)

### The contract's details

A record of its own, readable by owners only, holds what the app needs to know about the contract: the number and date, the start date, the duration in months, whether it renews by itself, and which of the two services it covers. They are required before generating. Columns on the client were rejected: the row policy cannot hide a column from a specialist, and an amendment later needs a second record beside the first, not an overwritten one.

(Amended 2026-11-11, Mircea's decision. An offer is always made for both services, so the contract no longer records which it covers: the two checkboxes, the two columns and their check are gone, and the starter template prints the occupational safety and the fire-safety chapters and obligations every time. The fire-safety technician is therefore asked before every contract, not only before one that covered fire safety. [ADR 016](adr-016-fire-safety-documents.md) had already stopped reading the flag for the fire-safety set and expected the checkboxes to go.)

The number continues the provider's own register: the app proposes the last number plus one and the owner can change it.

Prices are not stored. The price article is generated with gaps and the owner fills it in the editor, in whatever pricing model they use. A stored price would be a second copy that falls out of step the first time the file is edited, and nothing in the app uses one yet. Storing them, for a view of expected income, is an issue of its own, with the ways of keeping the two in step.

The dates in the record and in the file can disagree after an edit by hand too. That is accepted, and the form says that the record is what the app reads.

### Provider details

The organization gains a phone, a bank account with its bank, the _certificat de abilitare_ (number, date, issuer), whether it pays VAT, which decides the sentence about VAT beside the prices, and the fire-safety technician with their certificate, as text, because that person may not be a member. All are optional, and only generating a contract needs them: the refusal lists what is missing and links to the settings.

### Sending and signing

Signing happens outside the app. The owner sends the issued PDF from the app: an email to the contact through the mail service of [ADR 002](adr-002-transactional-email.md), with the file attached and replies going to the owner. The send is recorded with its time and address. The file can always be downloaded and sent by other means.

What comes back, a scan or a file signed with the company's own certificate, is attached to the issued revision as its **signed copy** (_exemplar semnat_): a PDF stored with its hash. The app cannot tell whether a file is signed, only that one was attached. It is the place a signature made in the app will fill when that arrives, with its own ADR.

### The return link (amended 2026-09-24)

The first version asked the recipient to reply with the signed file, which works, since replies go to the owner, but leaves the owner to attach it by hand, and the email left from a no-reply address, which said the opposite of what the footer promised. The amendment closes the loop without building signing.

Each send carries a **return link**: a random token, stored hashed on the send, to a public page of the app. The page names the provider, the company and the contract, offers the PDF that was sent, says how to sign (with the company's own qualified certificate, which every Romanian company holds for its tax filings, or on paper and scanned), and takes one PDF back. What arrives is a **received copy**: stored where the signed copy lives, with its hash, marked as coming from the client and not confirmed. The owner is emailed, opens it from the lead's page and confirms it, replaces it or removes it; only a confirmed copy makes the contract signed. The recipient may upload again until then; after confirmation the page says to write to the owner instead. The link also dies when a newer revision is issued, since the copy would be of a superseded text, when the client is archived, and after sixty days.

No login, no CAPTCHA: the token is the capability, thirty-two random bytes that only the mailbox has, and a send accepts a bounded number of uploads. The public routes run with the secret key, so every path and revision is derived from the token and never taken from the request. The email now leaves from `contracte@`, in the owner's name, and says in the body that a reply reaches the owner, with the address. A qualified electronic signature is not verified by the app; it is expected, and the legal review (#61) covers the wording, the privacy line on the page and the form requirements for the contract. Signing inside the app, with a trust service provider, stays a later ADR.

Rejected: an inbound address per send, with the reply parsed for its attachment, which adds a mail-receiving surface and forwarding rules for one gain; a signature drawn on the page, which is at best an advanced signature and not what a contract needs.

### Promotion

"Transformă în client" is a button an owner presses. It works without a signed copy and says so when there is none: contracts are also signed on paper, with the scan arriving later, and the copy can be attached afterwards. A received copy that is not confirmed counts as none, and the warning says one is waiting. Promotion records who and when, makes the client visible to the team, and cannot be undone; a client whose contract ends is archived. Nothing is generated and nobody is emailed.

### In the app

"Oferte" is an entry of the sidebar that only owners see, with the clients' table: company, contact, contract state, date added, and a view of the archived ones. A lead's page has its own address and reuses the client page's parts; after promotion it leads to the client's page.

### On the plans (amended 2026-11-14)

Offers are a Profesional feature ([ADR 029](adr-029-billing-plans-and-trials.md#plan-features)). On Start an owner keeps reading the leads, downloading their contracts and files, archiving, restoring and promoting them, and changes nothing else about them; a service contract drafted for a client is untouched. The gate follows the client's stage, so a promoted lead's contract is the client's and every plan works on it.

### Order of work

1. Continuing from an issued revision, for every document (the amendment to ADR 005).
2. The stage on clients with its row policy, the contact, the notes, and every existing list of clients leaving leads out.
3. The leads list and the lead's page, archiving included, and promotion.
4. The provider details in the organization's settings.
5. The group of other documents, the "Alte documente" tab, the contract's details, and the starter template.
6. Sending by email, and the signed copy.

Steps 2 and 3 already give an owner a list of leads that become clients.

(Amended while building. The contract's details also keep who signs for the client, saved on the client, because a lead has no other form for it. Sends are kept one by one, with their revision: "sent" and "signed" are about the revision in force, so a revision issued later starts again from "issued". The owner is copied on the email. The signed copy is a table beside the revisions, not a column, because an issued revision never changes. The starter template departs from the contract that was read where that one was harsher or silent; the pull request that added it lists where, for the legal review.)

## Consequences

- ADR 005 is amended: a new draft can start from the issued revision's file. Without it a price change in a contract, or any correction to an edited document, meant redoing every edit.
- Every query that lists clients gains a stage filter, and the e2e seeds a lead to prove that a specialist never sees one.
- The mail provider gains attachments and a reply address per message. Resend accepts 40 MB per email; a contract is well under one.
- The starter contract is legal text under our name. Its review joins issue #61, together with what the contract that was read lacks or overstates: a data protection clause, the penalty clause, the non-compete clause, the late-payment rate.
- Fire safety is recorded as a contracted service while the app produces nothing for it.
- The return link adds the app's first public page that writes a file, and the first email to a person who is not a member that asks them to do something. Both are limited to the one send they belong to.
- A document exists once per client, so a renegotiated contract is a new revision, not a second contract. The amendment (_act adițional_), several contracts per client, reminders before a contract ends, stored prices, the organization's own template, an onboarding checklist for the provider details, and signing in the app are left out on purpose. Each can be added without undoing this.
