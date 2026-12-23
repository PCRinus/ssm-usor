# ADR 047: The blog on ssmusor.ro, and the pipeline that drafts its posts

- Status: accepted
- Date: 2026-12-02
- Amends [ADR 025](adr-025-non-production-environment.md): a merge that changes only blog posts reaches production without a release.

## Context

The marketing site has six pages, and the home page alone tries to rank for SSM, SU, dossiers and training. Google has indexed half of them, and almost no other site links to ssmusor.ro. The searches a new site can realistically win are long, specific questions from the people who buy the app: how an external service is accredited (abilitare), the semi-annual report, the training rules. Today the only answers to those questions are inspectorate PDFs and a few competitor blogs.

A blog answers those searches. Mircea wants it to take little of his time: one post a week, after a launch batch, each approved by him before it goes live. Drafting is done by a model, as the release update's headline is drafted ([ADR 026](adr-026-updates-and-release-review.md)) and as the legislation fix checks its notes ([ADR 017](adr-017-legislation-monitoring.md)).

### What was tried before deciding

The voice was tested before anything was built (1–2 December 2026). Every model got the same brief, the same fact sheet built by hand from H.G. 1425/2006 and the same prompt. Five models wrote the same post, and Mircea read the drafts blind: Claude Haiku 5.5, Claude Sonnet 5.5, GPT-6 Luna, GPT-6.1 Terra and GPT-6.1 Sol.

- **Round one** used a plain, friendly prompt. The drafts sounded alike and too impersonal.
- **Round two** used a prompt modelled on the tone of a Romanian business newsletter:
  - it talks to the reader as „tu”;
  - it mixes short sentences that land a point with longer ones that explain;
  - it restates rules plainly with „Pe scurt,” and „Mai simplu spus,”;
  - headings may be the reader's question;
  - it ends with practical advice.

  Mircea preferred Sonnet and Sol, and chose Sol: it was shorter and cost about half as much.

- **The cheaper models made legal errors.** In both rounds Haiku turned an appeal against a certificate's withdrawal into an appeal against the inspectorate's proposal, and added claims the law does not make. Luna gave the law's lettered list new letters. Sonnet and Sol made no legal error on either topic.
- **A second topic** (instruirea periodică, norms art. 76–100) kept Sol accurate and its voice consistent.

**Measured:** the writer call alone, about $0.04 per post with Sol at high effort. The whole chain was then measured on one hand run (see [Cost and limits](#cost-and-limits)).

- **The reviewer on Haiku's draft.** The review step was run on Haiku's round-two draft of the accreditation post, against the articles read from the portal. It caught five of its six known errors:
  - the art. 44 appeal described as being against the inspectorate's proposal rather than the withdrawal (wrong);
  - "your" ITM, which the law does not name (unsupported);
  - a late file waiting for the next meeting (unsupported);
  - "most" certificates being lost (unsupported, and its grammar);
  - the typos ("ți lipsesc", "toate trei condițiile", "cei mai mulți certificate").

  It missed „nu e valabil pe vecie”. A second run, after the prompt was told to read figures of speech for the rule they imply, caught the same five and missed it again. Both runs flagged three more points: the three conditions of art. 42 alin. (4) turned into alternatives, the 10-working-day deadline widened to "any change", and the exception of art. 45¹–45⁴ left out, which the fact sheet had left out on purpose. The reviewer flags a deliberate omission too, so Mircea still reads every post.

## Decision

### The blog

- **Where it lives:** posts are Markdown files in an Astro content collection of the marketing site, one file per post. The site stays plain Astro with scoped CSS.
- **Addresses:**
  - a post at `/blog/<slug>/`, so it keeps its address if its topics change;
  - the blog's home at `/blog/`;
  - each topic at `/blog/<topic>/`.
- **Front matter:** the title (at most 65 characters), the description (at most 155), the lede (at most 160: the sentence under the title, written for the reader, where the description is written for the search result), one or two topics, the published date and the updated date. It also lists the sources: each act by its legislation id, with the articles the post relies on. The photo and its credit are optional in the schema; the pipeline always tries to supply one.
- **One or two topics** (23 December 2026, for the post on the year's SSM and PSI documents): a post on two subjects is listed on both topics' pages and names both. The first is its main topic: the breadcrumb and the drawing in place of a photo use it. Two is the limit, or every topic's page would list nearly every post.
- **Byline:** "Echipa SSM Ușor" is the author. Under it reads "Revizuit de Mircea Casapu, fondator SSM Ușor", linked to his LinkedIn profile. There is no author page and no line saying the post was written with AI.
- **Markup:**
  - BlogPosting markup, with the organisation as author and the true dates;
  - BreadcrumbList markup;
  - an RSS feed at `/blog/rss.xml`;
  - sitemap entries with the updated date.

  The 404 page shows its Blog card once the blog exists.

- **The post page** (decided on the design canvas of 2 December 2026, its layout „C”, and recentred the same day after he saw it on non-prod): everything sits on one column centred on the page. A small line with the date and the topics, the large title and the lede, all centred; then a photo wider than the text but not the whole container, cropped wide (21:9 on desktop, 16:9 on phones), with its credit under it („Foto: <author> / Pixabay”, or Unsplash, the site's name linked to the photo's page; an author named after a photo site is left out, so it reads „Foto: Pixabay”). The byline (author and reviewer) is one line above the text. A post with at least three sections gets a table of contents: on wide screens a list in the left margin beside the text, sticky while reading and marking the current section; on narrower screens a bar under the site header that names the current section and opens the list. The end is quiet: the sources and a one-line signup in the text column, then three related posts under „Mai citește” (amended 24 December 2026; see below). There is no uppercase line above the title and no band that takes the whole width.
- **Links between pages** (added 24 December 2026). The posts linked nowhere on the site, and „Mai citește”, which showed the two newest posts of the topic, left the older ones with no link to them.
  - A post's text may link to the blog, a free tool or a feature page with a relative Markdown link. Links to other sites stay forbidden, since the sources are listed under the text. The writer is told to link only to free tools and to addresses its brief gives.
  - „Mai citește” shows three posts, picked by position and not by date alone: the next post in each of the post's topics, then the rest of them, then others. A post that shares no topic with any other is taken by the one published just after it. So every post is linked from another one.
  - `apps/marketing/src/lib/blog/crossLinks.ts` pairs posts with the free tools and feature pages on their subject. The post lists them under its sources, and each of those pages lists the posts under „De citit pe blog”. A post not yet published is left out.
  - Publishing a post does not refresh the sitemap dates of the other pages, so „De citit pe blog” is left out of what dates a page.
- **The lists** (`/blog/` and each topic, layout „C”): cards with the post's image, a line with the topics and the date, the title and the lede. Three cards a row on wide screens, two on tablets, one on phones.
- **Images:**
  - **Photo:** every post should carry a stock photo that shows its subject. A post without one shows a drawing of its main topic in the brand colours instead, so a missing photo never breaks the page.
  - **Drawings in the text:** where a post explains something a drawing shows better (a sequence of steps and deadlines, what goes in a dossier, who signs what), the pipeline draws it, as an SVG in the brand style placed in the text with a caption. Nothing fixes in advance which kinds of drawing exist: a model decides whether a post needs one and what it shows, and most posts need none. The site puts the drawing's SVG into the page, in a cream frame with its caption, so its text uses the site's fonts; the build refuses a drawing that holds anything but plain shapes and text, since a model wrote it.
  - **Where images live:** a post's photo and drawings are files in `apps/marketing/src/assets/blog/posts/`, named after its slug.
  - **Social card:** the SVG card drawn from the title and topics stays the social preview.
- **Call to action:** the page adds its own call to action below each post. A post's body never describes or promises a feature of the app.

### The pipeline: a fixed chain of calls, not an agent

A package `packages/blog` holds the prompts as Markdown files, versioned like `packages/release-notes/prompts`. It also holds the code that chains the calls. It calls models through the Cloudflare AI Gateway (with Unified Billing by default, or optional `ANTHROPIC_API_KEY` passthrough via `x-api-key` for Claude steps so they can draw from monthly Claude Ultra API credits while keeping gateway logs).

Running a coding agent headless, or scheduled jobs on personal ChatGPT or Claude accounts, was rejected:

- The steps are known in advance, so a fixed chain is cheaper and repeatable.
- The prompts are reviewed like code.
- Secrets and logs stay in GitHub.

For one post the chain is:

1. **Topic.** The next entry of a curated backlog. Each entry holds:
   - the slug and one or two topics, the main one first;
   - the search phrase and its related searches;
   - who the reader is and what they should leave with;
   - a suggested outline;
   - the acts and articles the post rests on.

   Mircea approves the backlog, not each topic as it comes up.

2. **Law text.** The cited articles are fetched as they read today, with `@ssm-usor/legislation`. A runner reads the portal only through the home relay ([ADR 017](adr-017-legislation-monitoring.md)). If the relay fails, the run stops: nothing legal is written from a model's memory.
3. **Fact sheet.** One call turns the articles into numbered facts. Each fact cites its article, and a list for the writer only names what the source does not cover. The fact sheet exists to shape the post; it is never the authority.
4. **Draft.** Originally GPT-6.1 Sol at high effort (amended 19 December 2026 to Claude Opus 5.5 and 22 December to Opus 5.6; see below). The writer gets the voice prompt from the test, the brief and the fact sheet. It returns the title, the description, the lede and the body. The prompt carries the fixes the test found:
   - every list uses list markers;
   - who decides, checks and hears an appeal stays exactly as the law says;
   - an article is cited once per rule, in parentheses;
   - nothing the fact sheet does not cover is mentioned;
   - verbs vary, and article numbers are written as 80¹.
5. **Mechanical checks.** Code, not a model.
   - **Corrected:** ş/ţ with a cedilla become ș/ț, straight quotes become „…”, and `^1` becomes ¹.
   - **Reported:**
     - a title or description over its limit;
     - a body outside 900–1,400 words;
     - a cited article that was not fetched;
     - a link other than a relative one to a page of the site (amended 24 December 2026; see below), or the name SSM Ușor, in the body;
     - "conform art." used as a citation tail;
     - an em dash anywhere, or a spaced en dash in the body (added with the style pass below).

   (Amended 2 December 2026; model updated to GPT-6.2 Sol on 19 December 2026.) **The style pass.** The first drafts read as written by a model: em dashes, „nu X, ci Y” contrasts, a slogan as the last line, „Pe scurt,” before a rule already said plainly. The writer's prompt had asked for some of these, and no longer does. After the checks, GPT-6.1 Sol edits the wording of the checked draft once, with `prompts/style.md`: the list of tells to remove and of what must not change. Sol and Sonnet 5.5 edited the same three published posts with that prompt: Sol left none of the listed tells and kept every number, while Sonnet kept a few „nu doar” and „…, nu …” contrasts and, in one post, repeated two numbers, which the guard undid. Sol also cost about a third less. The title and description are kept from before the pass. Code then compares the edited text with the text before it, and undoes the pass when anything a rewording cannot change has moved: the image lines, the link addresses (added 24 December 2026), the set of cited articles, the numbers (counted with repeats, lede and body together), or the number of headings or list items. An undone pass is listed in the pull request under the mechanical checks; the post goes on with the text before it. The checks run again on what is kept. The pass comes before the review, and again after the revision, before the second review, so the legal review is always the last to read the text after a model touched it.

   (Amended 16 December 2026.) **Officialese.** The prompts listed the tells of a model and said nothing about office language and translated phrases („pune-ți un memento săptămânal”, „neînrolarea în termen”). Mircea found them in the first post written by hand, outside the pipeline. Both `writer.md` and `style.md` now ask for the Romanian people speak, and `AGENTS.md` sends posts written by hand through the same two files.

   (Amended 16 December 2026.) **Whom a post talks to.** The prompts knew only specialists and people starting a service, so even the post on SPV-IM, a duty proposed for every employer, spoke of „clienții tăi”. The `reader` in the backlog now decides who „tu” is. New entries name a specialist for posts on the specialist's own work and an employer for a duty any company has. A secondary reader gets at most one section, at the end, named in its heading.

   Posts already published are edited by hand with `pnpm --filter @ssm-usor/blog style <slug>`. It runs only the pass and its guard, keeps drawing lines in their places, and writes back the lede and the body, leaving the rest of the front matter as it was. No review follows it, so `review` is run on the result before it is merged.

6. **Legal and language review.** A model of another family checks the draft against **the fetched law text**, not against the fact sheet. Each claim gets one of three verdicts: supported (with the article), unsupported, or wrong. The same call reports Romanian errors.
7. **One revision.** When the review finds anything unsupported or wrong, the writer revises once with the findings, and the review runs again. What still remains goes to the top of the pull request, and the pull request opens as a draft.
8. **Drawings.** Originally Claude Sonnet 5.5 (amended 19 December 2026 to Claude Opus 5.5 and 22 December to Opus 5.6; see below). The illustrator reads the reviewed post and decides whether a drawing would help the reader. If so, it draws at most two, as SVG in the brand colours and fonts, each with its place in the text, a Romanian alt text and a caption that names the articles it rests on. Code keeps only plain drawing elements (no scripts, links or embedded content) and renders each drawing to a picture. The model looks at the picture once, at desktop and phone width, and fixes what overlaps or is too small to read. The legal reviewer then checks every word and number in the drawings against the law, like the text; a drawing it finds wrong is dropped, not argued with. The model chooses the kind of drawing, so a new kind needs no code.
9. **Photo.** One call writes a few search phrases in English for the post's subject. The pipeline searches Pixabay with them for landscape photos, and a model (originally Claude Haiku 5.5; amended 19 December 2026 to Claude Sonnet 5.5 and 22 December to Sonnet 5.6; see below) looks at the candidates and picks the one that best shows the subject, with its Romanian alt text. The photo is saved with the post's images, with its author and page in the front matter. Pixabay asks that its photos be downloaded and served from our own site, which is what the site does with every image. Pexels was chosen first, but it had paused new API keys on 2 December 2026. Unsplash is the fallback: when Pixabay has no key, fails or finds nothing that fits, the same phrases search Unsplash (leaving out its paid Unsplash+ photos) and the same model picks once more, and the pull request says why. Its photos are downloaded and served like Pixabay's, with the photographer's credit linked to the photo's page. That goes against Unsplash's API guidelines, which ask for its images to be shown from its own servers and each download to be reported; Mircea accepted the risk on 2 December 2026: Unsplash may revoke the key, and the pipeline then falls back to Pixabay alone, or to no photo. The step goes through one small interface, so another source can be added. Without either key, or when no candidate from either fits, the post goes out without a photo and the pull request says so.
10. **Pull request.** The branch is `blog/<slug>`. The pull request is opened by the legislation bot's GitHub App, so CI runs on it.

- **Its description:** the search preview, the review report (every claim and its article), the sources and the run's cost.
- **It carries no `## Actualizări` block:** the marketing site is not something members see in the app.
- **Discord:** the blog channel gets a message with the link and the review's verdict. (Amended 2026-12-09.) There are two blog channels, split by stage: `blog-non-prod` gets the pipeline's work in progress (the news digest, a new draft, an empty backlog, posts waiting for a release) and `blog-prod` only says when a post is live on ssmusor.ro.

Three reviewers from the first proposal of 26 November are dropped:

- **SEO:** step 5 checks the title, description and length in code.
- **Originality:** the writer never sees a competitor's text, only the topic and the law. A competitor's blog may suggest a topic, never wording.
- **Product claims:** the body may not mention the app at all, and step 5 checks that.

### Schedule and review

- **The workflow:** `.github/workflows/blog-draft.yml` runs once a week and by hand. By hand it can take a slug, which is how the launch batch is drafted.
- **No pile-up:** a scheduled run skips while an earlier post's pull request is still open, so drafts never pile up.
- **Merging is the approval:** Mircea approves each post by merging its pull request.
- **(Amended 2026-12-09.) Published date is the merge day:** a draft starts with `published` set to today in `Europe/Bucharest`. Because a pull request may sit open for days before Mircea merges it, `.github/workflows/blog-date.yml` runs shortly after midnight Bucharest time (and by hand) and, for each open `blog` pull request opened by the legislation App whose newly added post has a `published` date different from today, pushes one commit as the legislation App updating `published` to today with `pnpm --filter @ssm-usor/blog date` (leaving the rest of the front matter byte for byte). Human pull requests with the `blog` label keep their chosen date, existing launch posts on `main` keep their hand-set backdated dates, the build never depends on git history, and no extra commit lands on `main` after merge.
- **A preview:** the bot's pull requests get a preview of the post as it will look on the site. For example, a Cloudflare version preview of the marketing Worker, uploaded without being promoted. Until that exists, he reads the post rendered in the pull request's Markdown view.

### News: the „Noutăți” topic and a weekly scan

Besides the evergreen topics, the blog has a topic for news that changes how an external service works:

- a draft law or a new act;
- a new form or a digital channel to the ITM;
- a national inspection campaign, announced before it starts.

The topic's page appears with its first post. News posts come after the launch batch.

**Finding the news.** A weekly job, `.github/workflows/blog-news.yml`, reads a fixed list of sources kept in code, in this order of trust:

1. **The legislation monitor's own changes** to the acts it tracks, already in the database ([ADR 017](adr-017-legislation-monitoring.md)).
2. **Draft acts before they pass:**
   - the labour ministry's public consultations (transparență decizională);
   - the bills before the Senate and the Chamber of Deputies, kept to those that touch Legea 319/2006, Legea 307/2006 or their norms.
3. **The authorities' own announcements:** Inspecția Muncii, the ITMs and IGSU.
4. **Everyone else, through Google News.** Saved searches are read as RSS, for example „Inspecția Muncii”, „ITM digitalizare” or „servicii externe SSM”. They catch what the business and legal press reports.

The job keeps no record of what it has seen. It reads only the items dated in the last eight days, so a weekly run overlaps the one before by a day, and it drops the copies of an item within the run by its link and its title. Each item goes to a cheap model, Claude Haiku 5.5: it answers through the gateway's structured output, so its answer always fits the schema, and it costs what GPT-6 Luna does. The model answers whether the item matters to an external service, gives the reason in one line, and names the official document behind it if the item links one. The monitor's own changes are shown without asking the model, since they are to the acts the app cites. The items that matter go to the Discord blog channel as a digest. Mircea picks the ones worth a post, and each pick joins the backlog as a topic whose source is that official document.

**Writing a news post** follows the same chain, with three differences:

- **The source** is the official document, fetched and given to the reviewer as the law text is: the draft act, the ministry's note or the authority's announcement. A news article is only a pointer to it and never reaches the writer. Its wording belongs to its publisher, and its dates and details are often wrong.
- **The wording:** a change that has not passed is written as uncertain („proiectul prevede”, „ar putea”), and the post says its status and date.
- **Updates:** when the draft is adopted or dropped, the post is updated by hand and gets a new updated date.

**What a GitHub runner can reach** was tested on 2 December 2026, from two runners, with a browser user agent:

| Source                                                       | From a runner                                    |
| ------------------------------------------------------------ | ------------------------------------------------ |
| Inspecția Muncii, ITM București, Timiș and Cluj, IGSU        | answers                                          |
| Senate, Monitorul Oficial                                    | answers                                          |
| Google News RSS, the business and legal press                | answers                                          |
| Labour ministry (mmuncii.gov.ro), its consultations included | refused: one runner got 503, the other timed out |
| Chamber of Deputies (cdep.ro)                                | timed out                                        |
| legislatie.just.ro                                           | refused, as known                                |

The ministry and the Chamber of Deputies are therefore read through the home server, as the law portal is. Every other source is read directly. The relay without its token answered with Cloudflare's challenge page, which says nothing about how it answers with the token. One real fetch through the relay with the token is still needed (Order of work, step 3).

(Amended 2 December 2026, when the scan was built.) The legislation relay forwards to the law portal only: its configuration names `legislatie.just.ro`. The ministry and the Chamber each need a relay hostname of their own on the home server, behind the same Access token. The scan reads them through a relay set per host, and skips them, saying so in the digest, until both exist. The other choices made then:

- **Parliament:** the Senate is searched by the numbers of the watched acts and by „incendiilor” in a bill's title, and a bill is dated by the latest step on its page. The Chamber's list of the year's bills is filtered the same way and dated by its stage. Neither site needs JavaScript; the Senate's search is a form post.
- **The ITMs:** 29 inspectorates share one news page, `/ro/articole/`, and are read. Of the other thirteen, eight moved to pages on inspectiamuncii.ro, four answer 404 there and Mehedinți gave no answer over https; they are left out.
- **Google News:** each search asks for the last eight days itself (`when:8d`). A plain search returns its 100 most relevant articles, and none of the 100 for „Inspecția Muncii” was a week old.

(Amended 16 December 2026.) **What the classifier leaves out.** Of the 26 items in the digest of 11 December, 22 were inspection results, fines and county campaign notices, and the one item worth a post, a bill amending Legea 319/2006, was easy to miss among them. The classifier now leaves out what inspections found, whoever publishes it, the county inspectorates' own notices, and reactions to a law; a doubtful item is kept only when it comes from the ministry, Parliament, Inspecția Muncii or IGSU itself, and news told by several items of one batch is shown once. On the 65 items of 9–16 December the old prompt kept 16; the new one, run six times, kept both bills of the 60 left without Vietnam.vn every time and one further item once. Articles from Vietnam.vn are dropped in code: it publishes Vietnam's labour-safety law in Romanian without naming the country. A dry run prints what was left out, with the reason.

**Cost:** the classifier reads titles and short summaries. Runs from a laptop on 2 December 2026 read 43 to 45 items in the window, 40 to 42 after copies, and cost $0.0022 each.

### Publishing without a release

A merge to `main` deploys non-prod, as every merge does. Production otherwise changes only with a release ([ADR 025](adr-025-non-production-environment.md)).

**The exception:** a merge that changes blog posts deploys the marketing site alone to production, provided nothing else under the deploy's `marketing` filter differs from the last production deployment. The filter's shared parts and `packages/ui` count. When anything else in it differs, the post waits for the next release, and the Discord message says so.

**How it runs** ([deployment guide](../deployment.md#blog-posts-without-a-release)):

- **Non-prod first:** the check runs after each successful non-prod deploy, so production only gets a commit non-prod has run.
- **The comparison:** with the commit production's marketing site runs, the later of the last successful release and the last blog deploy that deployed it. A run that failed or deployed nothing does not count.
- **The deploy:** the release's own path, validation and tests included, limited to the marketing site.
- **What else holds a post back:**
  - a release that is running or waiting for approval;
  - since the shared part of the filter counts, a dependency bump or a workflow change merged since the last release.

**After a production deploy that brings a new or changed post:**

- the post's address is sent to IndexNow, so Bing reads it the same day;
- the Discord blog channel says it is live.

(Amended 2026-12-09.) Full production releases (`.github/workflows/deploy-production.yml`) now do
the same after a release that deployed the marketing site succeeds, comparing the released commit
with the same previous marketing deployment so posts already published by `blog-deploy.yml` are
not announced twice and failures of IndexNow or Discord only warn.

### Cost and limits

- **The cap:** spend is capped by the AI Gateway's prepaid credits, with automatic top-up off. There is no separate monthly limit.
- **Measured on one post:** $0.18 and 3 minutes 14 seconds, on 2 December 2026, for the semi-annual report post. It rests on five articles of two acts. The first review flagged one claim, so the writer revised once and the second review passed all 20 claims:

  | Step          | Model             | Tokens in | Tokens out | Seconds |  Cost |
  | ------------- | ----------------- | --------: | ---------: | ------: | ----: |
  | Fact sheet    | GPT-6.1 Sol       |     2,149 |      1,753 |      30 | $0.02 |
  | Draft         | GPT-6.1 Sol       |     2,282 |      3,789 |      87 | $0.04 |
  | Review        | Claude Sonnet 5.5 |     6,268 |      3,071 |      16 | $0.04 |
  | Revision      | GPT-6.1 Sol       |     4,507 |      2,323 |      38 | $0.03 |
  | Second review | Claude Sonnet 5.5 |     6,196 |      2,934 |      15 | $0.04 |
  | **Total**     |                   |           |            |     194 | $0.18 |

- **A post on many articles costs more.** The review of the accreditation draft read 25 articles: 15,149 tokens in, 12,096 out, $0.15. A post that long, revised once, costs about $0.45, two thirds of it the reviews. One that passes the first review costs about half.
- **The fact sheet:** $0.02 with Sol, so a cheaper model would save almost nothing.
- **The style pass** (added 2 December 2026) adds one Sol call per draft, two when the post is revised: $0.02–0.03 per post in the comparison above.
- **Reading the law:** 7.9 seconds for those five articles, straight from the portal on a home network; the total above includes it.

### Amendment 2026-12-19: Opus 5.5 for writing and drawings, GPT-6.2 Sol for style and legal review

A four-way comparison on `planul-de-prevenire-si-protectie` (GPT-6.1 Sol, GPT-6.2 Sol, Claude Sonnet 5.5 and Claude Opus 5.5, all at high effort on the same brief and fact sheet) showed Claude Opus 5.5 writing noticeably clearer, more natural Romanian and stronger structure than the other three, while GPT-6.2 Sol improved on GPT-6.1 Sol and stayed strictest against the fact sheet. With monthly Anthropic API credits available via `ANTHROPIC_API_KEY` passthrough, the pipeline now assigns models by strength while keeping writer and legal reviewer in different families:

| Step                                        | Model               | Billing path                                                 |
| ------------------------------------------- | ------------------- | ------------------------------------------------------------ |
| Fact sheet                                  | `claude-sonnet-5-5` | Anthropic (`ANTHROPIC_API_KEY` if set, else Unified Billing) |
| Writer and revision                         | `claude-opus-5-5`   | Anthropic (`ANTHROPIC_API_KEY` if set, else Unified Billing) |
| Style pass                                  | `gpt-6.2-sol`       | OpenAI (AI Gateway Unified Billing)                          |
| Legal and language review (post + drawings) | `gpt-6.2-sol`       | OpenAI (AI Gateway Unified Billing)                          |
| SVG drawings and visual check               | `claude-opus-5-5`   | Anthropic (`ANTHROPIC_API_KEY` if set, else Unified Billing) |
| Photo search phrases, pick and alt text     | `claude-sonnet-5-5` | Anthropic (`ANTHROPIC_API_KEY` if set, else Unified Billing) |
| Weekly news scan                            | `claude-haiku-5-5`  | Anthropic (`ANTHROPIC_API_KEY` if set, else Unified Billing) |

- **Fact sheet and photo steps:** moving the fact sheet to `claude-sonnet-5-5` keeps the same $2/$10 list rate while shifting extraction onto Anthropic credits; moving photo phrases, selection and alt text from Haiku to Sonnet trades ~$0.01 per post on Anthropic credits for stronger visual selection.
- **Cost:** the 2 December table above reflects the initial Sol + Sonnet setup (~$0.55/post with drawings and one revision). With Opus 5.5 writing and illustrating ($4/$20 per million tokens), a full post is roughly $1.20–$1.60 at list price (~85% billed through `ANTHROPIC_API_KEY`).
- **Gateway:** `packages/blog/src/gateway.ts` now supports OpenAI strict `json_schema` structured outputs (including base64 `image_url` blocks for drawing review) alongside Anthropic structured outputs.

### Amendment 2026-12-22: Opus 5.6 and Sonnet 5.6

Every step that ran on Claude Opus 5.5 or Claude Sonnet 5.5 now runs on `claude-opus-5-6` or `claude-sonnet-5-6`, at the same prices. The other models stay as in the table above, and every step keeps its effort level.

- **Opus steps need `ANTHROPIC_API_KEY`:** on 21 December 2026 the gateway's Unified Billing refused `claude-opus-5-6` and served `claude-sonnet-5-6`. The writer, the revision and the drawings therefore have no Unified Billing fallback: without the key they fail. Mircea accepted this, since these steps are meant to use the Anthropic credits.
- **Data retention:** Opus 5.6 is served only to Anthropic organizations that keep the standard 30-day retention. The blog sends public law text and its own drafts, never client data.
- **Checked before the switch:** on Sonnet, the photo phrases, the alt text and the release update's draft ([ADR 026](adr-026-updates-and-release-review.md)) gave valid answers comparable to 5.5.

## Confirmed with Mircea

He accepted these on 2 December 2026, with the rest of this ADR (model assignments amended 19 and 22 December 2026 above):

- **The topics:** „Noutăți” for news, which he asked for, and three evergreen topics:
  - **servicii externe:** accreditation, the semi-annual report, contracts;
  - **SSM:** training, risk assessment, the documents;
  - **SU (PSI):** emergency situations, with "SU (PSI)" in titles as decided on 26 November.
- **The reviewer's model:** Claude Sonnet 5.5. It is of another family than the writer, and it was accurate in both rounds of the test.
- **The fact sheet's model:** Sol, as the writer, unless the measured run shows a cheaper one is enough.
- **The backlog lives in this repository.** It shows the coming topics and their search phrases some weeks early, the same exposure as the draft pull requests he accepted.
- **The page design** (2 December 2026, after the first build looked machine-made to him): the post page is canvas layout „C” (that day, after seeing it on non-prod, he had the margin with the date and authors removed so the page reads centred, the photo made smaller and wider, the credit made unambiguous and a table of contents added, after OpenAI's posts), with a stock photo for every post and drawings like the timeline of layout „B” where a post needs one. He asked that no kind of drawing be fixed in code: a model draws what the post needs, when it needs it. The lists are layout „C” with three cards a row, going down to two and one. Photos come from Pixabay (Pexels, his first choice, had paused new API keys). The same day he added Unsplash as the fallback when Pixabay finds nothing that fits, its photos downloaded and served by us against its API guidelines, accepting that the key may be revoked.

## Left out

- **A topic picker fed by search data.** It would choose from Search Console's queries and autocomplete. The legislation monitor's changes reach the blog through the news scan instead. It needs a Search Console service account and comes after the launch batch.
- **Refreshing a post when a law it cites changes.** The front matter already lists the acts and articles, so the legislation fix can later name the posts a change touches.
- **Social media drafts** for LinkedIn, Facebook and Instagram.
- **A monthly job** that rewrites the titles of posts that show in Google but get no clicks.
- **Publishing without approval.** Every post is approved, at least for the first 8–10. Whether posts that pass every check could publish on their own is decided later, against the review reports.
- **Sources other than the law for evergreen posts** (inspectorate and IGSU guidance pages), until a post needs one. News posts use them from the start.

## Consequences

- **Search:** the site gains pages that answer specific searches, each legal claim naming its act and article.
- **Approval:** Mircea's part is reading one pull request a week and merging it.
- **The law stays the source:** a law that cannot be fetched stops a run instead of producing an unchecked post.
- **Publishing:** production can change without a release, but only by blog posts.
- **Rollback:** redeploying an earlier release tag also takes the marketing site back to that tag. Posts published after it disappear until the next release or blog deploy.
- **Drafts are public:** posts are visible in the public pull requests a few days before they go live.

## Order of work

1. This ADR.
2. **One hand run of the whole chain**, on a laptop, for one post. It measures every step's cost and quality. Haiku's draft from the test, with its known errors, goes through the review step to see whether the reviewer catches them.
3. **One real fetch of an article from a GitHub runner through the relay.** Until now only the legislation Worker has used the relay, and the Worker's first untested fetch failed for all 50 acts.
4. **The blog pages:**
   - the collection, the blog's home, the topic pages and the post layout;
   - the markup, RSS and sitemap dates;
   - the header card and its social preview;
   - the 404 page's Blog card.

   The first post is the accreditation post from the test, after the legal check.

5. `packages/blog`: the chain, its prompts and the mechanical checks, with a command that drafts one post locally.
6. `blog-draft.yml`, with the App's token, the gateway, the relay and Discord.
7. The blog-only production deploy and the IndexNow ping.
8. The launch batch: about nine posts, three per evergreen topic, drafted by hand runs and approved one by one. Then the weekly schedule is switched on.
9. The news scan, `blog-news.yml`: the source list, the date window, the classifier and the Discord digest. The relays for the ministry and the Chamber, in the homelab repository. Then the „Noutăți” topic, with its first post.
