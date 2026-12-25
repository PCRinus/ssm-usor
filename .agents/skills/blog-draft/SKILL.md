---
name: blog-draft
description: Draft a post for the ssmusor.ro blog by running the drafting pipeline (ADR 047) on this machine. Use when the user wants a new blog post drafted, a backlog topic turned into a post, or a topic added to the blog backlog and drafted.
---

# Blog draft

The pipeline is the command that `blog-draft.yml` runs every Monday: law text, fact sheet, draft, wording pass, legal review, drawings, photo. Here you run that same command, so the prompts, the models and the checks are the pipeline's own. Your part is the backlog entry before it and the pull request after it. If a step cannot run, stop and say which one; a post written by you in its place is not a pipeline draft.

## 1. Entry

The pipeline drafts an entry of `packages/blog/backlog.yaml`. Work in a worktree on a branch `blog/<slug>` from `origin/main`.

- **The entry has a post already** (`apps/marketing/src/content/blog/<slug>.md`): tell the user, with the link. They may want an update of that post, which this skill does not cover.
- **The entry exists without a post:** use it. Ask first if a comment beside it, or an open pull request, says it waits for something.
- **No entry:** write one on the branch, by the rules at the top of the file. Open each act on the Portal Legislativ to take its portal id and to check that the articles you list say what the outline needs. Show the user the entry before the paid run.

Done when the entry is in the file on the branch and `pnpm --filter @ssm-usor/blog test` passes.

## 2. Keys

They live outside the repository, in `~/.config/ssm-usor/blog.env`, readable by its owner only: `AI_GATEWAY_URL`, `AI_GATEWAY_TOKEN`, `ANTHROPIC_API_KEY`, `PIXABAY_API_KEY`, `UNSPLASH_ACCESS_KEY`. Check the names without printing a value:

```bash
node --env-file="$HOME/.config/ssm-usor/blog.env" -e 'for (const k of ["AI_GATEWAY_URL","AI_GATEWAY_TOKEN","ANTHROPIC_API_KEY","PIXABAY_API_KEY","UNSPLASH_ACCESS_KEY"]) console.log(k, process.env[k] ? "set" : "missing")'
```

All five must be set. The command also runs without the last two, but then the post has no photo, unlike the pipeline's. GitHub does not give its copies back, so a missing key comes from the user, through a private secret prompt and never in the chat.

## 3. Run

A post costs about $1.20 to $1.50 and takes about 15 minutes. Tell the user the cost, and start once they have agreed to it for this post. Then, from `packages/blog`, in the background:

```bash
pnpm --filter "@ssm-usor/blog^..." build
node --env-file="$HOME/.config/ssm-usor/blog.env" --import tsx scripts/cli.ts draft --slug <slug> --no-pr --out <absolute folder outside the repository>
```

`--no-pr` is what keeps the command away from git and GitHub; without it the command switches the checkout's branch.

The law is read first, straight from the portal, which answers a home network and refuses datacenters. That fails now and then (`fetch failed`, 429, or 403 from its bot check). Nothing has been paid by then: wait a minute and run again. A failure later on has been paid for, and every model answer is in the output folder, so read it there before you run again.

Done when the folder holds `<slug>.md` and `pull-request.md`.

## 4. Pull request

1. Copy `<slug>.md` to `apps/marketing/src/content/blog/`, and the photo and the drawings' `.svg` files to `apps/marketing/src/assets/blog/posts/`. Commit as `feat(blog): draft „<title>”`, so the pipeline's own text stays readable in the history.
2. Work through what `pull-request.md` lists as flagged, against the `law.md` of the run, and through the length. Reword by `packages/blog/prompts/writer.md` and `style.md`, in a second commit.
3. If you changed the text, run the legal review again on the result. It is paid, but far cheaper than a draft: the same `node` command with `review <absolute path of the post> --slug <slug> --out <folder>`.
4. Open the pull request with the label `blog`, which also makes Monday's scheduled run wait. The title is `feat(blog): <title>` and the body is `pull-request.md`, brought up to date with what you fixed. Without `--no-pr` the pipeline would show the photo and the drawings in it: add them from the pushed branch.

Merging publishes the post on the live site. That is Mircea's approval of the text, so leave the pull request open for him, whatever else is allowed to merge on green.

Reply with the link, the run's total cost and the claims that are still flagged.
