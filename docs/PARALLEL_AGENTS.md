# Running several agents at once

A plain guide for Daniel. The rules the agents follow are in [`AGENTS.md`](../AGENTS.md).

## The idea

Give each agent one small task. Each one works on its own copy of the code (a branch), and hands back a
pull request (PR). CI checks every PR by itself. You merge the PRs you like, one at a time, and the live
app updates from `main`.

## Three ways to start agents

1. **In the Claude project (easiest, works today).** In the project chat, list the tasks, for example:
   "Start three threads: 1) add a heart-rate zone chart to Analytics, 2) add a SkiErg test type,
   3) improve the Overview empty state." Each thread is a separate agent with its own branch and PR.
2. **Claude Code on the web.** Open claude.ai/code, pick this repo, and start one session per task. They
   run in parallel in the cloud.
3. **On your own computer.** One folder per task with git worktrees, and an agent in each terminal:
   ```bash
   git worktree add ../hyrox-zones -b claude/hr-zones origin/main
   cd ../hyrox-zones && npm ci && claude
   ```

4. **Other platforms (Codex, Jules, Copilot).** They all read `AGENTS.md`. Write the task as an issue
   with the **Agent task** form, label it with its lane and platform (for example `lane:views` and
   `agent:codex`), and give the issue to that platform. Keep engine and storage work with Claude.
   Setup steps for each platform and the monthly cost are in the `hyrox-agent-platform` repo
   (`docs/multi-platform-setup.md`).

## Independent review

Have a different platform review each PR: Codex reviews Claude's PRs (comment `@codex review`), and a
Claude thread reviews PRs from Codex, Jules or Copilot ("review PR #N"). Reviews are advice; CI and your
merge are the gate.

## Picking tasks that do not collide

Agents can work side by side when their tasks sit in different lanes (see the table in `AGENTS.md`):
one on the engine, one on a view, one on docs, for example. Two agents on the same view, or two that both
change the saved-data format, should go one after the other.

A good task fits in one sentence and one PR. "Add heart-rate drift to the prediction" is two tasks: the
engine change, then the view that shows it.

## Merging

Merge one PR at a time. After each merge, ask the other agents to update their branch from `main`; they
fix any small conflicts themselves and CI runs again.

## Two GitHub settings worth turning on

In the repo on GitHub, Settings, Branches, add a rule for `main`:

- **Require status checks to pass**, with the `checks` job from CI. Nothing broken reaches the live app.
- **Require branches to be up to date before merging.** This catches two PRs that each pass alone but
  clash together (for example, both claiming change log version 1.4).

And in Settings, General: **Automatically delete head branches**, so merged branches do not pile up.
