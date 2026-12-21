# ADR 051: The semi-annual activity report to the ITM

- Status: accepted
- Date: 2026-12-10
- Amends [ADR 023](adr-023-advanced-electronic-signature.md): members sign a document of the organization, with two new slots.
- Amends [ADR 029](adr-029-billing-plans-and-trials.md): "Exportă tot" carries the organization's reports. The report is in every plan, as the rule of that ADR already says.
- "Exportă tot" is the „Export date” tab since [ADR 029's amendment of 2026-12-20](adr-029-billing-plans-and-trials.md#amendment-2026-12-20-the-organization-archive-and-the-employees-download), whose kind of content holds what is listed here.
- Uses the work-accident cases of [ADR 050](adr-050-work-accidents.md) for the report's event columns.
- Issue #1230. Questions to the SSM contact: #1391.

## Context

An accredited external prevention and protection service has to report on its work twice a year:

- **The duty.** H.G. 1425/2006 (the Norme) art. 34 (1) has the service draw up a semi-annual activity report "potrivit modelului prevăzut în anexa nr. 10". Art. 34 (2) has it sent within 15 days after the semester ends to the ITM of the service's registered office.
- **The sanctions.** Art. 41 (1) withdraws the certificate of authorization after two consecutive reports not filed on time. Legea 319/2006 art. 40 fines a missing report 5,000–10,000 lei.
- **Enforcement.** ITMs do enforce it: ITM Botoșani's commission met on 16.02.2026 to withdraw three certificates over missing reports.

The law was read on 2026-12-02 and 2026-12-10 in the consolidation of 07.03.2022 on legislatie.just.ro, the latest the portal lists:

- **Anexa nr. 10** is a scanned image of the 2006 form.
- **Footnote \*2)** carries the wording H.G. 955/2010 gave it: "Se vor completa activitățile de prevenire și protecție desfășurate, dintre cele prevăzute la art. 15 din normele metodologice". The image still shows the old one.
- **Column numbering.** The image numbers the controls column 15 a second time.
- **Art. 15 (1)** lists 33 points of prevention and protection activity.

**No online filing exists.** A service files on paper or by email. A draft emergency ordinance of 17 Nov 2026 would create an online inbox of the Labour Inspection (SPV-IM). It was not adopted when last checked (4 Dec 2026), and it does not name this report.

**The ITMs' own forms.** All 42 ITMs were checked on 2026-12-02 and 2026-12-09 (Ialomița and Vaslui could not be). Several publish or send a form of their own. Every one keeps the 18 columns of anexa nr. 10, numbered 0 to 17, except Brașov and Covasna, which number 0 to 16 and leave the remarks column unnumbered; they differ in the header, in how cells are filled and in the file type:

| Format                    | ITMs                                                | Evidence                                                                                                          | How it differs from anexa nr. 10                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Timiș                     | Timiș                                               | An Excel model the ITM emails to services, with instructions in cell comments; a report filed with it for S1 2026 | Header adds e-mail and a "Semestrul __ / ____" line. One row per client, written once. Event columns hold counts (0 if none); "Nu" always 0. Col. 13 is the cause written in the FIAM. Col. 15 is hours in the semester, digits only. Col. 16 is the type of control (tematic, campanie, verificare măsuri, autorizări (L126, L319), determinări de noxe, sesizări, dosare de cercetare). The TOTAL row holds the number of the service's people who did the work and the sum of hours. Filed even with no activity ("pe 0"), by email and at the registry, not reformatted. |
| Bihor                     | Bihor, Iași, Neamț                                  | The same Excel published by the three ITMs, with a filled example                                                 | Header adds e-mail (Neamț's copy has no postal code, fax or e-mail line). Col. 1 holds the point numbers of art. 15 (1), several in one row. Event columns hold counts. Col. 13: "conform P.V. cercetare avizat și înregistrat nr./data". Col. 15: hours. Col. 16: number and date of the last control in the last 3 years, with the inspector's name. Bihor and Iași also want the Excel by email, for their database.                                                                                                                                                      |
| Caraș-Severin             | Caraș-Severin                                       | A published Word form with a filled example                                                                       | Title "RAPORT DE ACTIVITATE PENTRU SEMESTRUL … ANUL …". Beneficiary as "denumire; sediu". Event types abbreviated (AU, AM, AT, IP, BP). Col. 1 as "Art. 15 pct. 1; pct. 2; …". Col. 13 is the cause code of the FIAM. Col. 16 holds only the semester's controls, with their sanctions.                                                                                                                                                                                                                                                                                      |
| Brașov                    | Brașov, Covasna                                     | Published Word forms                                                                                              | Adds a "Semestrul … / Anul …" line. Drops the fax and the trade-register date. "Accidente de traseu" without "sau de circulație".                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Anexa nr. 10 as published | Argeș, Botoșani, Suceava, Dâmbovița                 | Published Word forms                                                                                              | None.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| None found                | 29 others; Ialomița and Vaslui could not be checked | –                                                                                                                 | –                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

The ITMs' instructions contradict each other on columns 13 and 16, and a service files with one ITM only: the one of its registered office.

**How a service fills it in today.** The SSM contact's report for S1 2026 and her answers of 2026-12-09 show a report filled from paper:

- the headcount from her last periodic visit;
- "all workers" as participants;
- hours planned in the training themes rather than spent;
- the same "punctele 1-14, 17, 19" for every client, including those with no work in the semester;
- only the clients still served on the semester's last day.

She prints the report, signs and stamps it, scans it and emails the PDF.

**What the app holds.** It has better data than paper for most of the columns:

- employees with their hire and leaving dates;
- trainings with their date, duration and attendees;
- tests;
- issued documents and who issued them;
- the work-accident cases of ADR 050.

**What the app does not hold:**

- occupational diseases;
- the ITM's controls at a client;
- time spent on work other than trainings;
- a postal code, an e-mail or a trade-register date for the organization;
- the head of the external service.

Its document engine writes Word only, and the PDF converter takes Word only.

**Competitors.** One competitor advertises the report, as a paid add-on.

## Decision

### One report per semester, on the organization

A **semi-annual report** (_raportul semestrial de activitate_) belongs to the organization, not to a client: one per semester, S1 (January–June) or S2 (July–December) of a year, by the calendar in Romanian time (Europe/Bucharest): an event or an issue dated by a timestamp falls in the semester of its Romanian day. Only owners open it. Like the certificate of authorization, it is the service's own filing, not a client's document, and it lists every client with the hours spent on it.

The report is in every plan. ADR 029 says a plan is about scale and team, never about compliance, and this report is the service's legal duty. Gating it was considered and left for later.

### The values come from the app, cell by cell

The app computes every value of the report from what it holds, at the moment the report is opened. An owner can **override** any cell. The report stores only the overrides and the values the app cannot compute; everything else follows the data until signing starts or the report is marked sent, whichever comes first. Either one stores the values as they stand, and from then on the report shows them. A changed headcount or a training entered late therefore shows up without anyone retyping it. Each computed cell says where its value comes from ("lucrători la 31 decembrie", "3 instruiri, 6 h"). An overridden cell is marked and can return to the computed value.

The values aim at what happened, not at what was practical on paper. The contact's practice was weighed and set aside where the app knows better:

- **Which clients.** Every client served at any time in the semester, one row per client, written once.
  - A client is served from its service contract's start date. A non-renewing contract ends on its start date plus its duration, less one day, as the organization's statuses already count it. Archiving the client also ends it.
  - When the app is set up and clients are typed in, their records are created after the work began, so the date a client was created or promoted never counts.
  - A client without a contract is served from its first recorded occupational safety work (a training, a test, an issued document or an accident case), until it is archived. Without any recorded work, it is left out.
  - An owner can exclude or include any client by hand.
  - A client that ended in May got work from January to May, and the report is about that work.
  - Clients with no work in the semester appear with zeros.
  - A semester with no clients still gives a report, which Timiș asks for.
- **Col. 2, beneficiary.** The client's name without "S.C.", with its legal form at the end, through the shared list of legal forms.
- **Col. 3, profile.** The client's CAEN code, written as text so that a code such as 0119 keeps its zero. Its current value: the app keeps no history of it.
- **Col. 4, total employees.** The client's employees on the semester's last day: hired on or before it and not left by it, leaving out rows archived as mistakes. The app does not know which workers hold an employment contract, so the number is the workers registered, which the specialist corrects where it matters.
- **Col. 5, participants.** The distinct employees with an occupational safety training of any phase, or an occupational safety test result, dated in the semester. It counts trainings of any source, the paper ones included: a training dated in the semester was held in it.
- **Col. 1, activities.** The points of art. 15 (1) the app sees done for the client in the semester, from the table below, as "Art. 15 alin. (1) pct. 1, 2, 7 din H.G. 1425/2006". A client with nothing seen gets an empty cell to fill in. One phrase for every client was rejected: it claims work that was not done, in a report the service signs.
- **Cols. 6–12, events.** The accident cases of ADR 050 whose event happened in the semester and that the client's own registers list, as `buildEventRegisters()` sorts them. A case being deleted counts nowhere. Only the victims the client registers decide a case's column: a victim registered by another employer is that employer's event.
  - **An accident case** goes by its worst known consequence among those victims. **Col. 9** if any victim has temporary incapacity, invalidity or death. **Col. 8** if every victim's consequence is minor, or minor and not yet known.
  - **Col. 10:** a commuting or road case, whatever the consequence.
  - **Col. 11:** a dangerous incident.
  - **An accident with no victim recorded, or whose every victim's consequence is not yet known,** counts in no column. Col. 17 notes it as an event whose character is not yet settled, as Bihor's instructions ask, and the specialist moves it to a column by hand if the ITM wants it counted.
  - **A case ended as „Nu este accident de muncă” or „Declarație arhivată”** counts nowhere.
  - **Col. 12:** occupational diseases, which the app does not record, so the specialist types them.
  - **Col. 6 ("Da"):** the sum of cols. 8–12.
  - **Col. 7 ("Nu"):** 0 in the formats that ask for counts. Timiș's instructions say so. The standard format marks an X under Da or Nu instead, below.
  - **A disappearance** has no column; it is noted in col. 17.

  Cases count, not victims.

- **Col. 13, cause.** For a case with a FIAM, the causes chosen in it, as their text (Caraș-Severin's format takes their codes). Otherwise typed.
- **Col. 14, person.** The members who did the work: the trainers of the semester's trainings who are members (through their trainer signature slot, or a trainer name equal to a member's), and the members who issued the semester's documents. Several names are separated by commas. Trainings held by the client's own managers are not the service's work, but the app cannot always tell them apart, so the cell stays open to correction.
- **Col. 15, time allocated.** Hours with at most one decimal:
  - The duration of the client's occupational safety trainings held in the semester, once per training, not per attendee.
  - A training without a duration, a paper one, counts 0 and says so.
  - The specialist adds the time spent on other work, which the app does not track.
- **Col. 16, ITM controls.** Typed. The app keeps no record of controls. The meaning follows the format, below.
- **Col. 17, remarks.** Typed, empty by default.
- **Filling a whole column.** An owner can type one value into every row of a column at once, as overrides: a phrase for col. 1, a number of hours, a word for col. 16. A service that starts using the app partway through a semester has few records for it, and its first report would otherwise be filled in row by row.
- **The TOTAL row.** The sums of the event-type columns 8–12 and of col. 15. The count formats sum cols. 6 and 7 too, since their TOTAL row has cells there. The standard keeps anexa nr. 10's TOTAL label across cols. 0–7, so it has none. and in col. 14 the number of distinct people named in the rows. In an Excel format the sums are formulas, so a sheet edited by hand adds up again.

**Which documents count as which point of art. 15 (1).** Only an issued revision counts, dated by its issue in the semester; drafts and covers count for nothing. A bulk regeneration writes drafts, so it counts only when someone issues them. The mapping, for Mircea to check:

| What the app sees in the semester                             | Point of art. 15 (1) |
| ------------------------------------------------------------- | -------------------- |
| 9.1 risk assessment; 1.2 decision on the risk evaluation team | 1                    |
| 10 prevention and protection plan                             | 2                    |
| 3.1 own instructions                                          | 3                    |
| 13 SSM duties for job descriptions                            | 4                    |
| A worker's acknowledgement of their duties signed             | 5                    |
| 2.1 introductory general training material                    | 6                    |
| 4.1 training themes and programme                             | 7, 8                 |
| 1.1 decision on training; a training held; a test taken       | 7                    |
| 5.1 hiring test                                               | 8                    |
| 1.4 decision on serious and imminent danger                   | 9                    |
| 9.2 record of high and specific risk zones                    | 10                   |
| 14 H.G. 355 risk-factor sheets (ADR 048)                      | 13                   |
| 8 control report; 12 internal control regulation              | 17                   |
| 6 internal list of protective equipment                       | 20                   |
| An accident case with a step or a document in the semester    | 22                   |
| 7.1 event registers; a FIAM issued                            | 23                   |
| 1.5 decision on workers' representatives                      | 26                   |
| 1.3 decision on first aid; 11.1 employer briefing             | 33                   |
| 15 annex on electronic signing; fire-safety (SU) documents    | none                 |

Fire-safety work is left out of the report. Anexa nr. 10 and every ITM format ask for occupational safety activities and events only.

### The header

The header comes from the organization:

- its name;
- its registered office, with county and locality;
- its postal code, phone and e-mail;
- its CUI;
- its trade-register number and date;
- its certificate of authorization number and date;
- the semester and its year.

Three fields are new, on the Date firmă tab:

- a **postal code**;
- an **e-mail** of the organization, the address the report shows. The invoice address is not used for it.
- the **trade-register date**, beside the number.

The fax is not added: a layout that has the line leaves it empty.

The report's own **registration number and date**, footnote \*1), are the service's outgoing number. They are typed on the report.

**The head of the external service** (_conducătorul serviciului extern_) is new on the Abilitări tab, next to the risk evaluator and the fire-safety technician, and kept the same way: a name, not a member role. It can be linked to a member, which lets them sign in the app. In the contact's report it is a different person from the certificate holder.

**The certificate holder's signature block** names the organization's legal representative with their role, as Timiș asks ("funcția, numele și prenumele reprezentantului legal").

### Formats: the ITM's own where we have it, ours everywhere else

A **report format** (_modelul raportului_) is the layout and the filling rules of one ITM. Five are built; a county without its own gets the standard:

| Format            | Default for                                                                                               | File  |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ----- |
| **Standard**      | every county without its own; Argeș, Botoșani, Suceava and Dâmbovița, whose forms are anexa nr. 10 itself | Word  |
| **Timiș**         | Timiș                                                                                                     | Excel |
| **Bihor**         | Bihor, Iași, Neamț                                                                                        | Excel |
| **Caraș-Severin** | Caraș-Severin                                                                                             | Word  |
| **Brașov**        | Brașov, Covasna                                                                                           | Word  |

**The default.** The default format follows the county of the organization's registered office, since that is the ITM it files with. The standard is always offered as the alternative. The format is chosen per report and can be changed until signing starts or the report is marked sent.

**The standard format** is anexa nr. 10 to the letter, with the 2010 wording of footnote \*2), and two changes:

- the controls column is numbered 16;
- a "Semestrul … anul …" line follows the title, so the report says which period it covers, as three ITM formats do.

Its col. 16 holds the controls at the client in the semester, typed. Its event-type columns hold counts. Its "Dacă s-au înregistrat evenimente" columns answer the form's yes-or-no question with an X under Da or under Nu, since a count under both answers nothing in the law's own form.

**The county formats** keep each ITM's cell positions, header lines and filling rules from the table in the context:

- Col. 1 is written the way the format asks. Bihor's takes the point numbers alone, "1;2;7"; Caraș-Severin's takes "Art. 15 pct. 1; pct. 2; …".
- Caraș-Severin's col. 13 asks for the FIAM's cause code; it is filled where the case has one, written with its list letter and without the box number (a.01), as the ITM's example writes it.
- Bihor's col. 13 asks for the cause "conform P.V. cercetare avizat și înregistrat nr./data". The cases hold no such number, so one event gets the FIAM's cause text and several are typed.
- Bihor's col. 16 asks for the last control in the last three years, with the inspector's name.
- Brașov's form gives no rule for the Da and Nu columns, so it marks an X like the standard. Caraș-Severin's filled example writes the words DA and NU, and its format does the same.

A format's rules for cols. 13 and 16 are said beside the cells, so the specialist types what that ITM wants.

**File types.** Every format comes out as its file and as a PDF of the same pages. The app writes current types only, .docx and .xlsx; an ITM that wants the old .xls converts it, or the specialist does. A Word format is a template of the document engine, as every other document. An Excel format is an .xlsx template of our own, drawn from the ITM's layout; nothing of a service's real report is copied into it. Two things are planned and still to be proven in step 3:

- filling the template by writing its sheet XML, since the API already zips and unzips files;
- the PDF converter taking .xlsx, which LibreOffice reads.

**Branding.** None: the file goes to the ITM's records, and Timiș asks it not to be reformatted.

### Signing

The report is signed with the advanced electronic signature of ADR 023, in the PDF, by two people:

- **the certificate holder** (_titularul certificatului_): the organization's legal representative;
- **the head of the external service.**

Each slot goes to the person it names, or to paper, never to someone signing on their behalf, as ADR 023 says of the employer's slot:

- **Head of the external service:** the member linked to that role.
- **Certificate holder:** the member whose name equals the legal representative's.

When the owner starts the signing, they confirm or decline each proposal. A slot without a member is left for paper.

The PDF is fixed when signing starts. A change afterwards voids the pending requests and the signatures given, as ADR 023 voids a request, and makes a new version whose signing starts over. A signer who is a specialist signs from their own signatures list, as for a trainer slot, without opening the report.

**Starting again.** A round with nobody left waiting, where a slot went to paper or its signer lost standing, can be started again without an edit. The restart voids the round with the signatures given in it, keeps the rows and values it was signing, and takes the signers and the header that names them from the organization as it is now, as a first start does. It is refused while a request still waits, and once both slots are signed: that report then changes only by an edit, which voids the round. The owner's page names the round it saw, so a page that missed a later round or signature reloads instead of voiding them.

**Signing by hand.** The unsigned PDF can always be downloaded, to print, sign, stamp and scan, as services do today.

**No qualified signature.** Mircea decided on 2026-12-10 that the app's advanced signature is the one it offers, and that a service wanting another signs the unsigned PDF itself. ADR 023 records the ITM contacts' word of October 2026 that an advanced signature suffices for what the app generates. That word was given with training records in view, not a filing to the ITM.

**No stamp.** The signed PDF carries none. A private legal person is taken not to be obliged to stamp what it files with a public authority (O.G. 17/2015 art. V, as amended by O.U.G. 49/2017 and Legea 169/2019). This rests on secondary sources; the consolidated text was not read, and Mircea is to check it.

The Excel file is not signed. It travels beside the signed PDF, for the ITMs that keep a database.

**What signing needs from ADR 023.** A signature request today belongs to a client. This one belongs to the organization:

- the request's client becomes optional, with the report as a new kind of signed item;
- the slots `legal_representative` and `head_of_service` are added;
- the evidence row is the one of ADR 023;
- the file is stored under `{organizationId}/itm-reports/{year}-{half}/`;
- for a format made from an .xlsx, the PDF the converter returns has no form fields, and the signer signs only an existing empty field. The app adds the two empty signature fields to that PDF before signing starts, under the two signature labels, which it finds on the converted pages, since the number of rows moves them. If step 6 shows that cannot be done reliably, the signed PDF of an Excel format is drawn from a Word twin of the same layout.

### Sent, and the reminder

**Marking it sent.** An owner marks the report as sent, with the day and, optionally, the registration number the ITM returns. The app does not send it: the specialist emails it or takes it to the registry.

**The reminder.** For the latest semester that has ended, and only for an organization that existed before it ended: from the first day after the semester until its report is marked sent, „Ce ai de făcut” shows the report to owners with its deadline, the 15th of January or of July. It turns red once the deadline has passed. No email.

**A report sent back.** An ITM that sends a report back is a support case, handled one at a time. Nothing is built for it.

### Exportă tot

When ADR 029's export is built (its step 12), it carries each report of the organization:

- the signed PDF with its evidence, or the unsigned PDF when it was signed by hand;
- the file in its format;
- the day it was marked sent and the ITM's registration number.

### Help

A help article, _Raportul semestrial pentru ITM_, goes in the Organizație area. It covers:

- the duty and its deadline;
- where each value comes from and how to override it;
- the formats and how the default is chosen;
- signing in the app or by hand;
- what the ITMs ask for on filing: email, the registry, the Excel copy.

It names the acts: Legea 319/2006 art. 40; H.G. 1425/2006 art. 15, 34 and 41 and anexa nr. 10; H.G. 955/2010; O.G. 17/2015 art. V. The pull request lists them for Mircea to check.

## Left out

- **Fire safety.** No equivalent report to the ISU was found. OUG 17/2026 has authorized fire-safety providers register each client contract on an IGSU platform; the methodology that could add a report is not published (#705).
- **Recording occupational diseases and ITM controls per client**, so that cols. 12 and 16 fill themselves. They stay typed until a provider asks.
- **A time log.** Time beyond trainings stays typed per report.
- **Filing online**, until SPV-IM or another channel takes the report.
- **The .xls type, a qualified signature, and reports sent back.**
- **More county formats.** One is added when evidence of it appears; the standard covers the rest.

## Consequences

- **Once the app holds a semester's work,** an owner prepares the report in minutes. They check the computed values, type the time, the controls and the remarks, sign, download and send.
- **The first report after a service starts** has few records behind it. Cols. 1, 5, 14 and 15 come out mostly empty and are filled by hand, a column at a time.
- The report is as accurate as the app's records. Hires, leavers, trainings and cases entered late change it until it is signed. Each computed cell says where its value comes from, so a gap shows.
- The five planned formats are five templates to keep. A change to anexa nr. 10, or to an ITM's form, is a template change.
- Signing gets its first document that belongs to the organization, not to a client. The same path will serve other documents of the service.
- The organization gains four fields: the postal code, the e-mail, the trade-register date and the head of the external service.
- Test fixtures and screenshots use invented clients and people. A real report shared by a provider is never committed, nor anything copied from it.

## Order of work

The S2 2026 report is due on 15 January 2027. Steps 1–5 give a service a report it can file, signed by hand. Signing in the app can follow, since a printed report is how services file today. A service new to the app fills most of that first report by hand, a column at a time.

1. **Organization fields.** The postal code, e-mail and trade-register date on Date firmă, the head of the external service on Abilitări, with the migration and the contracts.
2. **The report's data.** The semester's clients and every computed value with its source, the overrides and typed values stored per report, the format and the sent state. API and contracts. It starts after step 1's migration, and the contract it writes is what steps 3 and 4 build against.
3. **Files.** The standard Word template and the Timiș Excel template. The .xlsx writer, and the converter taking .xlsx. Built against step 2's contract, beside step 4.
4. **The screen.** The design canvas first, as the product-design skill says, then the page under Organizație: semester, format, the table with sources and overrides, download, mark as sent. Built against step 2's contract, beside step 3.
5. **The reminder and the help article.**
6. **Signing.** The organization's signature request, the two slots and their evidence.
7. **The Bihor format**, then **Caraș-Severin** and **Brașov**.
8. **The reports in "Exportă tot"**, with ADR 029's step 12.
