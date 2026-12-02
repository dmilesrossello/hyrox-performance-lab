# Working on this repo with several agents at once

This file is for any coding agent (Claude Code, Codex, Cursor and others) and for people. Read it before
starting a task. The domain rules in `CLAUDE.md` (white paper, sourced data, pure engine) still apply.

## The workflow in one paragraph

One task, one agent, one branch, one pull request. Each agent starts from the latest `main`, works only
inside its lane (below), keeps the PR small, and opens it as soon as tests pass. CI checks every PR on its
own, so parallel PRs never cancel each other. Nobody pushes to `main` directly; `main` deploys the live app.

## Where tasks come from

Tasks are GitHub issues made from the **Agent task** form. Each has one `lane:*` label, one `agent:*`
label saying which platform should pick it up (`agent:claude`, `agent:codex`, `agent:jules`,
`agent:copilot` or `agent:any`) and a `status:*` label. When you take an issue, set it to
`status:in-progress` if you can, and open your PR with `Closes #N`. Engine and Storage issues stay with
Claude, and only one of each is in progress at a time. Ad-hoc tasks given directly in a chat are fine too.

## Before you start

1. `git fetch origin main` and branch from `origin/main`. Name the branch after your platform and the task
   (`claude/<short-task>`, `codex/<short-task>`, `jules/<short-task>`, `copilot/<short-task>` or
   `agent/<short-task>`; platforms that name branches themselves are fine).
2. Say which lane you are in, in the PR description. If the task needs two lanes, prefer two PRs
   (for example: engine change first, then the view that shows it).
3. `npm ci`, then `npm test` to confirm a green start.

## Lanes (who may touch what)

| Lane | Paths | Notes |
|---|---|---|
| Engine | `src/engine/**`, `src/whitepaper/**`, `docs/METHODOLOGY.md` | Pure TypeScript, no React. Every change adds a change log file and updates the white paper (CI enforces it). Tests in `src/engine/__tests__/`. |
| Storage | `src/storage/**` | Saved data lives in people's browsers. A version bump needs a migration and a test (CI enforces it). **Only one open PR may change `schema.ts` at a time.** |
| State | `src/state/store.tsx` | Shared by every view. Keep edits small and additive; do not reorder or rename existing exports. |
| Views | `src/views/<View>.tsx`, `src/components/<Panel>.tsx` | One agent per view file. New panels go in new files. |
| Shared UI | `src/components/ui.tsx`, `src/components/chartTheme.ts`, `src/index.css` | Add new components and classes; do not change existing ones in a feature PR. |
| App shell | `src/App.tsx` | Navigation only. Adding a page is one line in `GROUPS` and one in the page switch. |
| Infra | `.github/**`, `scripts/**`, `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*.json` | One PR at a time. Dependency changes always update both package files. |
| Docs | `README.md`, `docs/**`, `AGENTS.md`, `CLAUDE.md` | Anyone, but keep edits to the section you need. |

## Files that every branch tends to touch (conflict hotspots)

- **Change log**: never edit a shared list. Add one new file in `src/whitepaper/changelog/`, named
  `YYYY-MM-DD-vX.Y-short-slug.json`, with the next unused version. If another PR merged the same version
  first, rename your file and bump the version when you update your branch (a test fails on duplicates).
- **`src/engine/index.ts`**: append your export at the end; never reorder.
- **`src/App.tsx`**: append your page at the end of its group.
- **`src/state/store.tsx`**: add new fields at the end of the context value.

## Before you open the PR

```bash
git fetch origin main && git merge origin/main   # pick up what other agents merged
npm run lint && npm test && npm run build
```

Fill in the PR template. Keep the PR to one task; if you found something else worth doing, write it in
the PR under "Follow-ups" instead of doing it.

## Checks CI runs on every PR (`.github/workflows/ci.yml`)

1. White paper check: an engine change needs a white paper change and a new change log file.
2. Agent rules (`scripts/check-agent-rules.sh`): saved-data version changes need a storage test, no
   secret files, package files change together.
3. Lint, tests, type-check and build.

## Never

- Push to `main`, force-push someone else's branch, or merge your own PR without the owner's go-ahead.
- Add API keys, paid services or cloud resources without the owner's explicit go-ahead.
- Invent benchmark numbers, or commit secrets or personal athlete data.
- Skip or delete a test to get green.
