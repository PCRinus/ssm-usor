# ADR 048: The risk-factor sheets for occupational medicine, document 14, and each worker's copy

- Status: accepted
- Date: 2026-12-03
- Moves the annex on the electronic signature of [ADR 023](adr-023-advanced-electronic-signature.md) and [ADR 046](adr-046-ssm-duties-for-job-descriptions.md) from 14 to 15.
- Amended 2026-12-11: a post ticks every kind of work it does, and their answers are combined; see the amendment below.
- Departs from the rule of [ADR 015](adr-015-risk-assessment.md) and [ADR 036](adr-036-risk-library-and-import.md) that the app ships no risk text, for the presets below.

## Context

The legal review of 2026-11-22 (issue #278) found three records the law asks of every employer, whatever its headcount, that the pack did not hold. The risk zones record shipped as document 9.2 ([ADR 045](adr-045-risk-zones-record.md)), and the SSM duties as document 13 ([ADR 046](adr-046-ssm-duties-for-job-descriptions.md)). This ADR covers the third. The text was read on 2026-12-02 in H.G. 355/2007's latest form (19.01.2012), whose annex 3 is the model H.G. 1169/2011 put in place of the original.

- **Every employer:** art. 6 binds "angajatorii din orice domeniu de activitate, atât din sectorul public, cât și din sectorul privat". Nothing in the act depends on headcount.
- **Every preventive exam rests on the sheet:** art. 8 (5): "Examinările medicale profilactice se efectuează în baza fișei de identificare a factorilor de risc profesional, conform modelului prevăzut în anexa nr. 3, completată în mod obligatoriu la toate rubricile și semnată de către angajator." The exams are those of art. 8 (1): at hiring, adaptation, periodic, at the return to work, and special surveillance. The periodic exam is owed to every worker (art. 20). The return-to-work exam follows an absence of at least 90 days for medical reasons or 6 months for any other (art. 23).
- **At hiring the employer also fills in the request:** art. 16 (1) asks for "fișa de solicitare a examenului medical la angajare, conform modelului prevăzut în anexa nr. 2", together with annex 3. Art. 15 extends the hiring exam to a change of workplace, a secondment and a change of trade.
- **The employer's own record:** art. 38: "Angajatorul păstrează lista locurilor de muncă cu riscuri profesionale și fișele de aptitudine." The pack holds no such list.
- **Where the signed sheet ends up:** the occupational-medicine clinic keeps it with the medical file (art. 37). A worker who moves to another employer receives a copy on request (art. 41).

The doctor reads the sheet to choose the exams. Annex 1 holds an exam sheet per exposure: sheet 100 for raised atmospheric pressure, 106 for high temperature, 107 for low temperature, 108 for vibration, 109 for noise. The sheet's questions on microclimate, noise or chemicals therefore ask whether the worker is exposed, so the doctor can apply those sheets. They do not ask for a laboratory result.

The model is long: about sixty items in annex 3, a special part of twenty-four items for ionizing radiation, and seventeen in annex 2. Few of them are data the app holds. Our users are external services for small companies, often without an office of their own at the client, and with no measurements of noise, chemicals or microclimate to quote. The published sheets that were found, from a provider's models and from an employer with an internal service, answer these lines in words: "NORMALA", "atmosferică", "în funcție de anotimp". No product was found that asks for measured values, and no guidance on the wording was found.

The goal is a sheet a specialist can complete in minutes per post that still answers every field of the model, as art. 8 (5) requires.

## Decision

### Document 14: the list and one sheet per post

The document is 14, "Lista locurilor de muncă cu riscuri profesionale și fișele de identificare a factorilor de risc profesional". It is a section of its own, numbered 14, and every client gets it. The annex on the electronic signature, which only a client with participants gets, moves from 14 to 15, so the section that is not always there stays last and no client sees a gap in the numbers. This repeats what ADR 046 did when it placed document 13.

- **First page: the art. 38 list.** Every current position with the occupational risks its sheet records, and the hand-over signatures: the provider's "Am întocmit și predat un exemplar" and the employer's "Am primit și aprobat", as documents 9.2, 10 and 13 carry them.
- **Then one sheet per position**, in the order of the positions table, each on a new page, following annex 3 field by field. The worker's name and CNP lines read "se completează la trimiterea lucrătorului la examenul medical": the binder holds the post's sheet, and the copy for one person is the worker's download below.
- **In the app:** the documentation list shows document 14 as one row, with no sheet listed under it; a post's sheet is answered and read on the post's page.
- **Outside the binder was rejected.** The signed sheet travels to the clinic, which argued for a plain download. But the employer must produce and sign it, the provider is the one who prepares it, and the art. 38 list belongs in the employer's files. As a document of the set it gets the set's gaps, its "data changed" mark, its issued revisions and the whole-set download.
- **One sheet per worker in the binder was rejected.** Everything on it but the name, the CNP and the commute belongs to the post, and the six cashiers of a shop share one sheet. Providers publish sheets per post: one sells them per post, an employer publishes them for vacant posts.

### Each worker's copy

On a worker's page, a download "Fișa pentru medicina muncii":

- **What it holds:** the worker's sheet, copied from their post's sheet in the latest issued document 14 and filled with their name, CNP and commute. With it comes annex 2, the exam request, when the exam is at hiring or after a change of post (art. 15–16). For the other exams annex 2 is offered and can be left out.
- **The exam type** is chosen in the download dialog from annex 2's eight boxes: angajare, control medical periodic, adaptare, reluarea muncii, supraveghere specială, la cerere, schimbarea locului de muncă, altele.
- **A batch download** on the Posturi tab gives the copies for every current worker at once, for the periodic exam.
- **Not stored, not signed in the app.** It is drawn up on demand, like the individual training sheets ([ADR 021](adr-021-training-records-and-individual-sheets.md)), and the employer signs the paper that goes to the clinic.
- **Needs the CNP.** A worker without one gets the download only after it is filled in; the dialog says so.
- **Needs the commute answered.** „NAVETĂ” is a rubric of the model, and a blank would read as „nu”. A worker whose commute nobody has given gets the download once the specialist answers it, in the download dialog or on the worker's page: the minutes one way, or that the worker does not commute, kept as 0 minutes and printed „nu”.
- **Needs what it prints of the client today.** The registered office's full address and the contact's phone, which head the sheet, and the legal representative's name and role, who signs it; the CAEN code only when the download includes the exam request, the one place it is printed. Without them no copy is drawn up, and the app sends the specialist to the client's details.
- **Needs a current workplace.** A worker whose workplace is archived is moved to a current one first, since no sheet describes an archived workplace. A worker without one counts where document 14 counts them, at the registered office (or at the other workplaces while nothing is done at the office), and the copy waits for a new document 14 when the sheet of their post does not describe that place.

### Where the answers are kept

**The position** gets a new section, „Fișa pentru medicina muncii”, beside its equipment, instructions and evaluation. It holds everything the model asks about the work:

- **Organization:** department or section (with "nu este cazul"), team work, hours per day, number of shifts, night shift, organized breaks, conveyor belt.
- **Conditions:** special or deosebite conditions, food sector, carrying a weapon, driving the company's vehicle and the licence category, vehicles only on the premises, field trips with a description.
- **Space:** the work surface (vertical, horizontal, oblique) and the kinds of place (eleven boxes and "altele").
- **Load:** physical effort, the predominant posture, forced positions and their kind, professional gestures, visual, auditory and neuropsychosensory overload, forced and repetitive movements with the nine body zones, manual handling with its six operations, what is handled and the heaviest weight.
- **Exposures:** the nineteen "Risc de" boxes ("mișcări repetitive" prints from the load answers, so the sheet cannot contradict itself) and other risks, chemical agents (rows of agent, below or above the limit, very dangerous, carcinogenic, absorbed through the skin), biological agents and their group, carcinogens, dusts, noise, vibration with its zones, microclimate, radiation and the kind of non-ionizing radiation.
- **Protection:** collective protection and work clothes. Individual protection is the post's equipment of document 6, already kept.

**The workplace** holds what describes the building: the sanitary facilities (vestiar, chiuvetă, WC, duș, sală de mese, spațiu de recreere, altele), the lighting (enough or not; natural, artificial or mixed) and the room size, or that it varies because the work is done in several rooms. A post's sheet prints them from the workplaces its current workers work at, the registered office when they have none; when they work at several, the line lists each workplace's answers. A temporary or mobile site prints "variabile (pe teren / la beneficiar)" for the room size.

**The worker** already holds the name, CNP, date of birth, commute, contract title and qualification that the copy and annex 2 print.

The data the app holds for other documents fills the rest: the client's name, address, phone and CAEN code, the post's name, activities and work zone, and the post's protective equipment.

### Every field answered, in words a specialist can stand behind

Art. 8 (5) wants every field filled, so every question carries an answer the specialist gave, "no" included. A question left unanswered is a gap, never a silent "no".

- **Microclimate** is a choice: „normal (spațiu închis, încălzit și ventilat)”, „temperaturi ridicate”, „temperaturi scăzute”, „în aer liber, variabil cu anotimpul”, with repeated temperature changes yes or no. Pressure prints „normală (atmosferică)”, or „crescută” for the rare post that works under pressure; humidity follows the microclimate answer. Air temperature, pressure and humidity are not asked as numbers.
- **Noise, vibration, chemical agents and dusts** take „nu este cazul” when there is no source, „sub V.L.E.” or „peste V.L.E.” only when a measurement report says so, and otherwise „nu s-au efectuat determinări”. An unknown never prints as below the limit.
- **"Echipament de lucru"** is the ordinary work clothes or uniform. H.G. 1048/2006 art. 3 (2) lit. a) excludes from protective equipment "îmbrăcămintea de lucru și uniformele obișnuite care nu sunt proiectate în mod special pentru a proteja securitatea și sănătatea lucrătorului", so the line is not the post's protective equipment and gets its own short answer („nu este cazul” for an office).
- **Fax**, which the app does not keep, prints "—".

This wording is the app's own; no rule or guidance fixes it, and the SSM contact has not filled in this sheet before. The help article says what each answer means and when to choose it.

### Presets and suggestions

Most posts of our clients are offices, shops, drivers and a few trades, and their answers repeat. Two kinds of preset fill the section, and suggestions fill what the post's data already says.

- **Whole-post presets:** „Birou”, „Vânzare / servire”, „Depozit / manipulare”, „Conducător auto”, „Curățenie / întreținere”, „Construcții / muncă fizică grea”. A preset answers every question of the section but those only the client can answer: the heaviest load, the protection really in place and, by preset, the licence category, the food sector, the work clothes, the microclimate of a warehouse or the carcinogens of a building site, where a ready-made „nu este cazul” would hide silica dust. Those stay questions.
- **Load presets** answer the load questions alone, so an "office" post that works standing takes the standing load without losing its other answers:

  | Preset                         | Effort | Posture                   | Overload         | Movements             | Body zones                | Manual handling              |
  | ------------------------------ | ------ | ------------------------- | ---------------- | --------------------- | ------------------------- | ---------------------------- |
  | Birou, lucru la calculator     | mic    | așezat                    | vizuale, mentale | repetitive            | cervicală, umăr, pumn     | nu                           |
  | Vânzare / servire, în picioare | mediu  | ortostatică               | emoționale       | repetitive            | lombară, genunchi, gleznă | ridicare, coborâre, purtare  |
  | Depozit / manipulare           | mare   | mixtă                     | —                | forțate și repetitive | lombară, umăr, genunchi   | toate șase                   |
  | Conducător auto                | mic    | așezat                    | vizuale, mentale | repetitive            | cervicală, lombară        | nu                           |
  | Curățenie / întreținere        | mediu  | mixtă, cu poziții forțate | —                | repetitive            | lombară, umăr, genunchi   | ridicare, împingere, purtare |
  | Muncă fizică grea              | mare   | mixtă, cu poziții forțate | —                | forțate și repetitive | coloană, umăr, genunchi   | toate șase                   |

  The driver's movements are repetitive because the model takes body zones only under a yes to forced or repetitive movements.

  The heaviest weight handled is never preset: the specialist types it, since no law gives a figure and a made-up one on a legal form is worse than a question.

- **Applying a preset is the specialist's answer.** A preset is never applied on its own, and applying one replaces only the answers the specialist confirms in the dialog.
- **Suggestions from the post's data,** shown as suggestions until confirmed:
  - the "Risc de" boxes, other risks, heat or cold, noise, chemical, biological and dust exposure from the post's risk factors;
  - collective protection from the evaluation's technical measures, which are planned measures and need confirming as present;
  - the operations from the post's activities;
  - chemical agents from the fire-safety set's dangerous substances, which belong to the client and are not linked to a post.
- **Copying from another post** of the same client fills the section in one step.
- **Accepting a suggestion in a dialog adds only its own entry** to the answer being edited, which keeps every edit: a part deleted, a box unticked or an agent changed stays so, since saving the dialog sends that answer over the one accepting stored. A suggestion that would make the answer longer than its question takes, or that names another choice than the one made (heat where cold is chosen), is refused with a note and stays offered.

**Shipping presets departs from ADR 015 and ADR 036**, which keep risk text out of the app so that no provider's judgement reaches every tenant. The presets are kept anyway: they are answers to a fixed legal form, not risk evaluations, the specialist confirms each one, and without them the first client of a kind costs sixty questions per post. Starting with an empty library of presets, as the risk library does, was considered and rejected for that cost.

### Signatures

The sheet prints the employer's line as the model does, with the client's legal representative. The model's second line names "Lucrător desemnat / Serviciul intern de prevenire și protecție", capacities our users do not have; the sheet prints in its place "Serviciul extern de prevenire și protecție", with the provider's name and the specialist who prepared it. Signing under the model's label was rejected because it would state a capacity the signer does not hold. The employer's signature stays the one art. 8 (5) asks for.

### Ionizing radiation

The special part for ionizing radiation is mostly the worker's own dose history: the date exposure began, group A or B, cumulative doses, past overexposures. The app holds none of it, so a post that declares ionizing radiation prints every rubric of the special part, in the model's order, with blank lines and empty boxes, under a line saying it is filled in by hand from the worker's individual dosimetry record before signing; a post without it prints the part's heading with "nu este cazul". Printing one line in place of the rubrics was the first choice and was dropped: art. 8 (5) wants every rubric of the model, and the clinic would receive a sheet without the lines it fills in. The worker's copy prints the same rubrics, and the generate window and the copy's window say they are left to fill in.

### Legislation watch

Every act the document rests on is already in the legislation index: H.G. 355/2007, H.G. 1048/2006, Legea 319/2006 and H.G. 1425/2006. None is added. H.G. 1169/2011, which replaced annex 3, is not added either, since the index follows H.G. 355's consolidated form. The template cites what it rests on in the way the index reads ([ADR 017](adr-017-legislation-monitoring.md)): H.G. 355/2007 art. 8 (5), 16 (1) and 38, and its annexes 2 and 3. A sheet laid out on a form prints no article text of its own, so without these citations a new form of annex 3 would never mark document 14 for review.

### Readiness

The document needs every current position's section answered, the sanitary facilities, the lighting and the room size of each workplace its workers use, and the client's registered office in full (county, locality and street) and contact phone, which the header of every sheet prints: art. 8 (5) wants every rubric filled in, so no sheet prints a dash for them. Each missing answer is a gap that blocks only document 14, as 9.2's gaps block only 9.2: the rest of the set generates without it.

## Left out

- **The answers of the special part for ionizing radiation**, above: the rubrics print blank.
- **The exam results:** the fitness certificate (_fișa de aptitudine_, annex 5) and the dates of the next exam belong to idea #467.
- **The provider's own presets** in the library: saving a post's answers as a preset to reuse at other clients is a later step, once the shipped presets show what providers change.
- **Reading old sheets in the client import**, a later step.

## Consequences

- Every client gains document 14, and the pack holds the art. 38 list it lacked.
- Every position gains a section to answer, mostly by picking a preset; every workplace gains three questions.
- The annex on the electronic signature is renumbered to 15 in every place that shows it.
- The app ships its first preset answers, a deliberate exception to the empty-library rule, limited to this form.
- The wording of the answers is the app's own and goes, with the rest of the new text, to the SSM practitioner on the first render of a sample client (#345).

## Order of work

1. This ADR.
2. Renumbering: the annex on the electronic signature becomes 15 in the contracts, the manifest, the template's file name, the help and the tests.
3. The data: the position's section, the workplace's three questions, the presets, the suggestions, their API and contracts.
4. The screens, after a canvas round: the section on the position page with its dialogs and preset picker, the workplace questions.
5. Document 14: its type, number and section, the merge context and snapshot, the readiness gaps, the clients list's applicability row, and the template, built from the model and checked against it.
6. The worker's copy and annex 2: the download dialog on the worker's page and the batch download on the Posturi tab.
7. The help articles and the update's lines.

## Amendment (2026-12-11): kinds of work, combined

A post is rarely one kind of work: the shop assistant also sits at the till, the office worker also drives the company car. The whole-post presets become **kinds of work**, and the specialist ticks every kind the post does, plus the „În plus” items „Conduce mașina firmei” (the company car, a licence category to ask, field trips to clients and suppliers) and „Merge pe teren” (work or meetings at the clients' premises). Another post of the same client can be ticked like a kind, so copying a post is the same act. The name „post obișnuit” is dropped.

The answers of every ticked source are combined question by question (`combineRiskSheetAnswers` in `packages/contracts`):

- **A yes over a no**, and the heavier over the lighter: effort, the pension law's conditions, noise and vibration, where „nu s-au efectuat determinări” ranks above „sub V.L.E.” because it is an unknown, not a measured safe level.
- **Lists and texts joined**, the same item or the same comma-separated part once, in the order of the catalogue (the kinds of work, then the „În plus” items, then the client's posts in the order of the positions table) whatever order they were ticked in; a decimal comma does not split a part. „nu este cazul” gives way to any real answer. A joined text or list longer than its question takes is left out: the post keeps the answer it has, and the dialog names the question, for the specialist to shorten by hand. Clearing the answer instead was rejected, since applying would then lose what the specialist gave.
- **Seated work beside work on one's feet is „mixtă”.**
- **A microclimate that differs between kinds stays a question** for the specialist.
- **What a kind leaves to the client stays the client's**, over another kind's no: an office beside a building site does not print the office's „no carcinogens”. Only a yes stands beside such a gap, since nothing the client says makes it lighter, and so does what a copied post really says, more than a no: its answers were given for a real post, so a building-site post copied beside „Construcții” keeps its „pulbere de silice cristalină” and its „salopetă”, while its „nu” or „nu este cazul” still gives way to the kind's gap. An „În plus” item only adds: what it leaves out is no answer at all, except the follow-ups its own answers open, such as the licence category.
- **A follow-up counts only the sources whose answers open it**: the office's silence on impulsive noise does not stop the driver's answer.

Applying the combination fills what the post leaves open, and lists what it already answers otherwise for the specialist to tick one by one. A row that only adds starts ticked: a list or text that keeps everything it held and gains more, and the yes of an „În plus” item the specialist ticked, on that item's own question (driving the company car for „Conduce mașina firmei”, field trips for „Merge pe teren”). Every other row starts unticked, a „nu”, „nu este cazul” or no exposure that an answer would replace among them, and a text typed as no answer („nu”, „-”, „nu se aplică”, „n/a”) counts as one: each is an answer the specialist gave, and a kind of work or another post that says otherwise knows the post less well than they do. An unticked row never changes, so a chemical agent or a dust that names a carcinogen beside the post's „nu este cazul” for carcinogens, which saving would clear, goes with the carcinogens: the rows start unticked, ticking any of them ticks them all, the carcinogens and every such agent or dust, unticking any of them unticks them all, and the dialog says they go together. Such a dust filling an empty answer is listed as a row for the same reason. So a specialist who glances at the list and applies loses no answer they already gave, and replaces only what they ticked. This holds in „Completează din nou…” and when copying another post alike. An „În plus” item ticked with no kind of work is combined with the post's own answers, so it only adds to them: the company car beside an office post adds the driving, the operation and the risk of a road accident and leaves the office's answers as they are; its field trips replace the office's „nu”, so that row starts unticked. The questions no kind of work answers (the licence category, the heaviest load, the kind of non-ionizing radiation, the collective protection and the remarks) are never cleared by it.

The ticked kinds are not stored: they are a way to answer, and the answers are what the sheet prints. „Completează din nou…” opens with nothing ticked.

The load presets of the table above stay, offered in the load questions' dialog as „Completează ca pentru”.
