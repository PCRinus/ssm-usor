---
name: blog-draft
description: Draft a post for the ssmusor.ro blog by running the drafting pipeline (ADR 047) on this machine. Use when the user wants a new blog post drafted, a backlog topic turned into a post, or a topic added to the blog backlog and drafted.
---

# Blog draft

The pipeline is the command that `blog-draft.yml` runs every Monday: law text, fact sheet, draft, wording pass, legal review, drawings, photo. Here you run that same command, so the prompts, the models and the checks are the pipeline's own. Your part is the backlog entry before it and the pull request after it. If a step cannot run, stop and say which one; a post written by you in its place is not a pipeline draft.

## 1. Entry

The pipeline drafts an entry of `packages/blog/backlog.yaml`. Without a topic from the user, take the first entry that has no post, as the pipeline does.

First check that nobody drafted it already, because the local command does not:

- **A post** at `apps/marketing/src/content/blog/<slug>.md` on `origin/main`: give the user its link. They may want an update of it, which this skill does not cover.
- **An open pull request or a branch** `blog/<slug>` on GitHub: give the user its link and stop.
- **A comment beside the entry**, or a note elsewhere, saying that it waits for something: ask the user.

Then make a worktree on a new branch `blog/<slug>` from a fresh `origin/main`, run `pnpm install` in it and `pnpm --filter "@ssm-usor/blog^..." build`.

If the topic has no entry, write one by the rules at the top of the file. Open each act on the Portal Legislativ to take its portal id and to check that the articles you list say what the outline needs. Show the user the entry, and commit it on its own.

Done when the entry is committed and `pnpm --filter @ssm-usor/blog test` passes.

## 2. Keys

They live outside the repository, in `~/.config/ssm-usor/blog.env`, with mode 600: `AI_GATEWAY_URL`, `AI_GATEWAY_TOKEN`, `ANTHROPIC_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY`. Check the names without printing a value:

```bash
env -i HOME="$HOME" PATH="$PATH" node --env-file="$HOME/.config/ssm-usor/blog.env" -e 'for (const k of ["AI_GATEWAY_URL","AI_GATEWAY_TOKEN","ANTHROPIC_API_KEY","PIXABAY_API_KEY","UNSPLASH_ACCESS_KEY"]) console.log(k, process.env[k] ? "set" : "missing")'
```

`env -i` is there because a key set in the shell would win over the file, and be billed.

All five must be set. The command also runs without the last two, but then the post has no photo, unlike the pipeline's. The gateway's address is a GitHub variable (`gh variable get AI_GATEWAY_URL`). GitHub does not give the other four back, so a missing one comes from the user, through a private secret prompt and never in the chat.

## 3. Run

A draft costs about $1.50 and takes about 15 minutes, and a legal review after your changes about $0.20. Ask the user to agree to a sum for this post that covers one draft and one review, $2 if nothing went wrong before. Ask again before anything that would go over it, a second draft above all.

From `packages/blog`, in the background:

```bash
env -i HOME="$HOME" PATH="$PATH" node --env-file="$HOME/.config/ssm-usor/blog.env" --import tsx scripts/cli.ts draft --slug <slug> --no-pr --out <absolute folder outside the repository>
```

`--no-pr` keeps the command away from git and GitHub; without it the command switches the checkout's branch.

The law is read first, straight from the portal, which answers a home network and refuses datacenters. That fails now and then (`fetch failed`, 429, or 403 from its bot check). Nothing has been paid by then: wait a minute and run again. A failure later on has been paid for, and every model answer is in the output folder: read it there, and tell the user before you run again.

Done when the folder holds `<slug>.md` and `pull-request.md`.

## 4. Pull request

1. Copy `<slug>.md` to `apps/marketing/src/content/blog/`. Copy the photo, `<slug>.jpg` (or `.png`, `.webp`), and each drawing's `<slug>-<n>.svg` and `<slug>-<n>-narrow.svg` to `apps/marketing/src/assets/blog/posts/`; the drawings' `.png` files are only previews. Commit as `feat(blog): draft „<title>”`, so the pipeline's own text stays readable in the history.
2. Work through what `pull-request.md` lists as flagged, against the `law.md` of the run, and through the length. Reword by `packages/blog/prompts/writer.md` and `style.md`, in a second commit.
3. If you changed the text, run the legal review on the result, with a new output folder: the same command with `review <absolute path of the post> --slug <slug> --out <new folder>`. Its findings are in `review-report.md`. It does not read the drawings, so check a changed drawing or caption against `law.md` yourself. Fix what it still flags if the law text settles it, and leave the rest flagged for the user.
4. Open the pull request with the label `blog`, which also makes Monday's scheduled run wait. Open it as a draft while anything is still flagged, as the pipeline does. The title is `feat(blog): <title>`. The body is `pull-request.md`, brought up to date with what you fixed, plus the photo and the drawings, which `--no-pr` leaves out: `https://raw.githubusercontent.com/PCRinus/ssm-usor/refs/heads/blog/<slug>/apps/marketing/src/assets/blog/posts/<file>`.
5. Get the `Agent review:` that `AGENTS.md` asks for.

Merging publishes the post, so it is Mircea's approval of the text: leave the pull request open for him, whatever else is allowed to merge on green.

The post carries the day it was drafted. A nightly job moves that date for the pipeline's own pull requests and not for this one, so on the day Mircea approves it, run `pnpm --filter @ssm-usor/blog date apps/marketing/src/content/blog/<slug>.md` from the root, commit and push before the merge. Write that at the top of the pull request too, with the command, for a merge that happens without you.

Reply with the link, the total cost, the claims that are still flagged, and that the date has to be set on the day of the merge.
