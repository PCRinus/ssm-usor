# Simplifying the help site

Proposed 22 December 2026, awaiting Mircea's decision.

**The question: do we cut the help to what a specialist needs in the middle of work, by the rules below, starting with one pilot area?** I recommend yes. The 37 articles hold about 74,500 words, and much of that text describes the screen or rare cases. Only one article should go entirely, the one about creating an account. Most of the others need to lose more than half of their text.

## One section, before and after

This is the text behind the “?” at **Noxe cancerigene**, on the occupational-medicine sheet. Today it has about 350 words and explains how the app reads the word “fără”. A part of it:

> Un „fără” sau „non” se referă la toate pulberile numite după el, până la un cuvânt care schimbă sensul: „dar”, „însă”, „cu”, „conține” sau „inclusiv”. Așa, „fără azbest și cuarț” și „fără urme de azbest” nu opresc răspunsul, iar „pulberi non-metalice cu silice cristalină” și „caolin fără azbest, dar cu cuarț 2%” îl opresc.

The whole section, rewritten by the rules, in about 150 words:

> Apasă **Nu este cazul** când la locul de muncă nu există agenți cancerigeni. Altfel, scrie care sunt.
>
> La salvare, aplicația șterge răspunsul **Nu este cazul** dacă ai bifat un agent chimic cancerigen sau ai scris la pulberi:
>
> - azbest;
> - silice cristalină, de exemplu cuarț sau siliciu liber, ori silice fără formă precizată;
> - fibre ceramice refractare (HG 1218/2006, anexa 4, nr. 25);
> - praf de lemn, cu excepția celui provenit numai din rășinoase.
>
> Silicea amorfă, fumul de silice, carbura de siliciu, siliciul metalic și silicații, în afară de azbest, nu șterg răspunsul. Scrie-le cu numele lor. Dacă lemnul este numai de rășinoase, scrie specia, de exemplu „praf de lemn de brad”.
>
> Praful de lemn de esență tare este cancerigen (HG 1093/2006, anexa 1, pct. A.5; HG 1218/2006, anexa 4, nr. 18). Dacă este amestecat cu alt praf de lemn, valoarea-limită a esenței tari se aplică întregului amestec (HG 1218/2006, anexa 4, nota 3).

Every legal rule and citation is still there. What went is the description of how the app reads the text, the synonyms it also recognises and the list of softwood species.

## Why the help is long

The sentences are not the main problem: they average 11 to 17 words, within what plain-language guides ask. **The problem is what gets a place.** Over a third of the sections (164 of 459) are longer than 150 words, and they hold 70% of the text. Four kinds of text fill them:

- **What the screen already shows**: columns, colours, where a button sits, what moves on the phone. The phone layout alone comes up 28 times.
- **The same thing in several articles**: search and filters are explained again on almost every list page. The limit of SMS to Romanian numbers is in two articles.
- **How the app decides internally**: how it matches firm names, how it reads “fără” and “non”, how it splits a long document.
- **Rare cases, each with its own exception**, which the app explains anyway when they happen.

The cause is how we work, not one bad article. The help went from about 7,100 words on 26 October to 40,000 on 15 November and 79,700 today, front matter included. Every pull request that changes a behaviour must update its article, and nothing asks it to take text out. The AI import article alone has 14,200 words, a fifth of the site.

We can’t rank the articles by use. Until the first clients are in, the only visits are our own.

## Is there a Romanian STE?

I found none: no controlled Romanian with its own rules and approved words, and no Romanian version of ASD-STE100. The ASRO catalogue refused automated access, so I could not check whether ISO 24495-1, the plain-language standard, has been adopted in Romania.

What exists, and what we take from each:

| Source                                                                                                                                                                                                                                                           | What it is                                                      | What we take                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [ASD-STE100](https://asd-ste100.org/)                                                                                                                                                                                                                            | About 53 rules and a dictionary of about 900 words, in English  | The idea: one word, one meaning; short sentences; one action per step                                                |
| [Redactare clară](http://publications.europa.eu/resource/genpub/PUB_HC0215257RON.1.1)                                                                                                                                                                            | The European Commission’s short guide, in Romanian              | About 20 words per sentence, name who acts, a verb instead of a noun in -are, never change a word only for style     |
| [CLEAR Global](https://clearglobal.org/wp-content/uploads/2022/12/CLEAR-Global-What-is-plain-language-tipsheet-Romanian.pdf)                                                                                                                                     | A short plain-language tipsheet, in Romanian                    | The main information first, common words                                                                             |
| [Microsoft’s Romanian guide](https://download.microsoft.com/download/9/c/d/9cd86a60-685a-477f-9286-a610addd10e8/ron-rou-StyleGuide.pdf)                                                                                                                          | Rules for software text                                         | The imperative for commands, no unneeded pronouns                                                                    |
| [SR EN 82079-1](https://standardizare.wordpress.com/2013/06/03/clientii-dvs-utilizeaza-corect-produsele-pe-care-le-furnizati-ajutati-i-folosind-standardul-sr-en-82079-12013-elaborarea-instructiunilor-de-utilizare-structura-continut-si-prezentare-partea-1/) | A standard for instructions for use, adopted in Romania in 2013 | Nothing directly: it covers structure and content, not vocabulary, and a search result says it was withdrawn in 2023 |

So we write our own. Half of it exists already: `CONTEXT.md` fixes the product’s terms. The Commission’s guide recommends “dumneavoastră”; we keep “tu”, because the app speaks that way everywhere.

## The writing rules

Gemini 4 Neon rewrote three real sections by a first draft of these rules and then criticised the draft. This version includes the corrections I agreed with. I kept two things Neon would change: shorter sentence limits (it proposed 25 and 30 words), because our sentences already fit them, and “email”, explained under the table.

### What gets a place

A section stays only if it answers one of these questions:

1. **Ce scriu aici?** What a field means, when its label is not enough.
2. **Ce urmează după asta?** What gets printed, counted, paid, sent, locked or lost, when the screen does not say so.
3. **De ce mi se cere?** The rule behind it, with the act and the article.
4. **Cum fac?** A task that crosses more than one screen.
5. **De ce nu merge?** A block, when the message on the screen does not give the way out.

Left out: columns, colours and button positions, the phone layout, how search and filters work, limits the form enforces, how the app decides internally, and anything another article already says. That last one becomes a link.

### How it is written

- The first sentence answers the question. The reason and the exception come after it.
- A section has one subject and at most 150 words. Longer means two sections, or text to cut. Each article also has its own word limit, starting from the target in the inventory; raising it is a visible change in the pull request.
- A sentence has at most 20 words in an instruction and 25 in an explanation, without counting the citation.
- We say “tu” and use the imperative: “Alege postul.”, not “Se alege postul” or “Poți alege postul”.
- “Trebuie” is only for an obligation, “poți” only for a real choice.
- Name who acts when it matters: “angajatorul semnează”, not “se semnează”. “Se tipărește” is fine when the app does it.
- In an instruction, the condition comes first: “Dacă clientul are mai multe puncte de lucru, alege unul.”
- Steps are numbered, one action each, at most seven.
- Write “este”, not “e”.

### One word for one thing

| We write                                                     | For                                                       | Not                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------------------- |
| lucrător                                                     | The client’s person                                       | angajat, salariat                                           |
| post de lucru                                                | The job, as the app records it                            | funcție; “funcția din contract” is something else and stays |
| punct de lucru                                               | An address of the client                                  | locație                                                     |
| loc de muncă                                                 | Only where the law says it: “instruire la locul de muncă” | A synonym for the two above                                 |
| instruire                                                    | SSM and SU training                                       | instructaj, except in a document’s title                    |
| dosarul accidentului, dosarul de cercetare, dosarul importat | Three different things                                    | dosar alone                                                 |
| tab, fereastră, secțiune                                     | Parts of the screen                                       | filă, dialog, panou, card                                   |
| rând / câmp                                                  | What you only read / what you fill in                     | One for the other                                           |
| apasă                                                        | A button                                                  | dă clic, folosește                                          |
| alege                                                        | An option, a tab                                          | selectează, optează                                         |
| scrie / completează                                          | Text in a field / a form or a sheet                       | introdu, trece                                              |
| pentru că                                                    | A cause                                                   | fiindcă, deoarece, întrucât                                 |
| dacă                                                         | A condition                                               | în cazul în care, în situația în care                       |
| email                                                        | As the app’s own fields write it                          | e-mail, mail                                                |
| HG 1425/2006, OMAI 163/2007, Legea 319/2006                  | Every citation, in brackets at the end of its sentence    | H.G. nr. 1425/2006, Ordinul MAI nr.                         |

Two of these are a matter of taste, so say if you prefer the other form. The spelling dictionary has “e-mail”, but the app’s fields say “Email”, and the help should match the screen. The app writes both “este” and “e”, with “este” more often.

### What never changes when we shorten

- Who has the duty, the deadline, the number, the condition and the exception of a legal rule.
- The act, article and paragraph cited.
- The law’s own word, even when the table says another: “salariați” stays where the act counts salariați.
- The names of buttons, fields and statuses, in bold, exactly as on the screen.

## What happens to the 37 articles

**The help goes from about 74,500 words to about 32,000.** My first pass came to about 28,000. Neon judged the same articles without seeing it and came to about 31,300. I then compared the two lists, and the table below is the result. All of these are estimates, and they leave out the new articles in the next section, which would add 4,000 to 5,000 words by Neon’s estimate.

| Verdict                 | Articles | Which                                                                             |
| ----------------------- | -------- | --------------------------------------------------------------------------------- |
| Keep, with a light edit | 9        | The six about work accidents, a worker leaving, the data export, the welcome page |
| Shorten                 | 17       | Most list and library pages, the subscription, the ITM report                     |
| Split                   | 6        | Import, portal, training, workplaces, SU documents, clients                       |
| Rewrite                 | 2        | The occupational-medicine sheet, search                                           |
| Merge into another      | 2        | Importuri AI, Persoane responsabile                                               |
| Drop                    | 1        | Crearea contului, which narrates a form you see once                              |

The app has a “?” for 227 of the 371 headings it could open. The other 144 are reached only by search or by reading. All links between articles work.

**The two lists agreed on most articles. The differences that mattered**:

- **The ITM report**: Neon wanted more of it kept, because the differences between counties are what people look up. I agree, and raised its target. The data export went the same way.
- **The occupational-medicine sheet**: about 30 of its fields have a one-line “?”, and most of those lines only repeat the label, such as “**Da** când lucrătorul poartă armă în timpul muncii” for Port-armă. Neon would remove both the text and the “?”. I agree, but this changes the app, so it is your call.
- **Search**: Neon would drop the article. I would turn it into one short page about search and filters, so that the list pages no longer explain them.

**Four things to fix whatever you decide:**

- The investigation file article quotes the rule about the employer’s stamp without saying that the stamp is no longer compulsory for private employers. Our ITM report article and ADR 050 do say it.
- The subscription article tells readers how many credits our test accounts get.
- The subscription article and the SU documents article still explain how things worked before a change, though nobody used the app then.
- The tests article says OMAI 712/2005 asks for two SU tests at hiring, but not that the app covers both with a single test. The worker’s training article does say it.

## Topics with no article

Despite the length, six pages of the app have no article. Today they get a sentence here and there in other articles:

- **Posturi și riscuri**: how to add a post, and what protective equipment and risks change in the documents. Only the occupational-medicine sheet is covered.
- **Program de instruire**: how often each training repeats, and why.
- **Mijloace de apărare**: extinguishers, installations and their checks.
- **Contract**: the service contract with the client.
- **Dashboard**: what its numbers mean.
- **Date firmă** and **Abilitări**: what the organisation’s own data and certificates change in the documents.

Two more subjects have text today, but inside another article: Ofertele (in Clienți) and Planurile de evacuare (in Documentația SU). They get their own articles when those two are split.

I would write the missing ones short, by the same rules, after the existing text has been cut.

## Keeping it short, and the order of work

Without a change to the process, the text grows back. Two rules cause the growth: ADR 028 asks each article to go field by field and to describe every refusal, and `AGENTS.md` asks every behaviour change to update its article. Both need a second half: new text replaces old text, and an article stays within its own word limit.

1. **Rules first.** One pull request adds the writing rules, amends ADR 028 and `AGENTS.md`, and adds a check that warns about sections over 150 words, articles over their limit and words from the “not” column.
2. **A pilot of two articles**: Lucrători, and Adăugarea și modificarea unui lucrător. Together they have 4,600 words, 25 fields with a “?”, legal rules and a lot of screen description. You read the result before anything else changes.
3. **The rest, one sidebar area per pull request**, starting with the import, which is the longest.

Each rewrite gets two checks: one agent compares every legal sentence with the old text, and Neon reads the Romanian as a native editor. When a heading moves, its topic moves with it, so every “?” in the app still opens the right place.

## The full inventory

“Opened from the app” counts the article’s headings that a “?” in the app opens. Words after the arrow are my target.

| Article                                | Words          | Opened from the app | Verdict | What changes                                                                                                      |
| -------------------------------------- | -------------- | ------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| Bun venit în ajutorul SSM Ușor         | 191 → 150      | 0                   | Keep    | Light edit                                                                                                        |
| Crearea contului și a organizației     | 463 → 0        | 0                   | Drop    | The professional title and IBAN facts move to an article about the organisation’s data                            |
| Clienți                                | 2,106 → 950    | 0                   | Split   | Keep statuses, archiving, reactivation. Ofertele gets its own article. The list tour goes                         |
| Adăugarea și modificarea unui client   | 1,127 → 450    | 11                  | Shorten | Keep ANAF, inactive firms, a CUI already used, CAEN                                                               |
| Firmă și puncte de lucru               | 1,275 → 450    | 10                  | Shorten | Keep the representative and who is printed where                                                                  |
| Sediul și punctele de lucru            | 2,978 → 1,700  | 17                  | Split   | Keep the registered-office rule and extinguishers. Substanțele periculoase moves to a Mijloace de apărare article |
| Lucrători                              | 2,074 → 600    | 0                   | Shorten | Keep the statuses and why the number of workers matters                                                           |
| Adăugarea și modificarea unui lucrător | 2,551 → 1,100  | 25                  | Shorten | Keep CNP, post and function, route and transport                                                                  |
| Instruirea și testele unui lucrător    | 3,667 → 1,800  | 7                   | Split   | Training, tests, and the individual sheet                                                                         |
| Plecarea unui lucrător                 | 561 → 450      | 2                   | Keep    | Light edit                                                                                                        |
| Portalul și actul adițional            | 3,894 → 1,400  | 11                  | Split   | The portal, and the addendum. The accident parts move to Dosarul de cercetare                                     |
| Importuri AI                           | 546 → 100      | 1                   | Merge   | Into the import article                                                                                           |
| Importul din documente și din fișe     | 14,235 → 2,400 | 5                   | Split   | Importing a client, and importing workers. Credits are explained only in Abonamentul                              |
| Documentația SSM                       | 2,949 → 1,300  | 0                   | Shorten | Keep the number table, statuses, what the app does not make from 50 workers up                                    |
| Documentația SU                        | 2,190 → 1,500  | 0                   | Split   | Planuri de evacuare gets its own article                                                                          |
| Alte documente                         | 719 → 300      | 2                   | Shorten | Keep limits, who sees a file, permanent deletion                                                                  |
| Persoane responsabile                  | 816 → 450      | 1                   | Merge   | Into a new Program de instruire și responsabili article                                                           |
| Fișa pentru medicina muncii            | 3,788 → 1,400  | 70                  | Rewrite | Keep the legal basis and the fields that are not obvious                                                          |
| Accidente de muncă                     | 396 → 350      | 2                   | Keep    | Light edit                                                                                                        |
| Termenele                              | 451 → 430      | 4                   | Keep    | Light edit                                                                                                        |
| Cine cercetează și cine înregistrează  | 782 → 750      | 4                   | Keep    | Light edit                                                                                                        |
| Dosarul de cercetare                   | 1,359 → 1,500  | 7                   | Keep    | Receives two sections from the portal article; the stamp sentence is corrected                                    |
| FIAM și anexa                          | 614 → 600      | 5                   | Keep    | Light edit                                                                                                        |
| Cazuri și urmări speciale              | 1,045 → 850    | 7                   | Keep    | Two repeated rules become links                                                                                   |
| Evaluări de risc                       | 3,745 → 1,700  | 5                   | Shorten | Keep the method, high-risk zones, what documents 9.1, 9.2 and 10 ask for                                          |
| Instrucțiuni proprii                   | 1,807 → 800    | 3                   | Shorten | Keep pasting text, versions, where they are printed                                                               |
| Teste                                  | 1,031 → 600    | 3                   | Shorten | Keep the legal basis and how a test is made                                                                       |
| Legislație                             | 2,280 → 850    | 4                   | Shorten | Keep the source, what an open change means, what you need to do                                                   |
| Semnături                              | 1,217 → 600    | 1                   | Shorten | Keep what you sign and why it is valid                                                                            |
| Radar                                  | 2,031 → 850    | 2                   | Shorten | Keep who appears, the rule on contacting firms, the licences                                                      |
| Abonamentul                            | 4,443 → 1,600  | 4                   | Shorten | Keep credits, limits, a failed payment, cancelling. Prices stay on the pricing page                               |
| Echipa                                 | 764 → 350      | 2                   | Shorten | Keep the roles and invitations                                                                                    |
| Setările                               | 867 → 550      | 3                   | Shorten | Keep two-step sign-in and what is recorded                                                                        |
| Exportul de date                       | 878 → 650      | 1                   | Keep    | Light edit                                                                                                        |
| Raportul semestrial pentru ITM         | 3,441 → 2,100  | 7                   | Shorten | Keep the county differences and the column table                                                                  |
| Actualizări și versiuni noi            | 706 → 150      | 1                   | Shorten | Keep what happens to text you were writing                                                                        |
| Căutarea în aplicație                  | 490 → 250      | 0                   | Rewrite | Becomes the one page about search and filters                                                                     |
