# HYROX Performance Lab: working rules

- **Several agents work on this repo at once.** Follow `AGENTS.md`: one task per branch and PR, stay in
  your lane, add change log entries as new files, never push to `main`.
- **White paper must stay current.** Any change to `src/engine/` (formulas, defaults, new inputs or outputs)
  must update `src/whitepaper/` in the same commit: the relevant section text in `WhitePaper.tsx`, the
  assumptions register in `register.ts`, and a new change log file in `src/whitepaper/changelog/`
  (`YYYY-MM-DD-vX.Y-short-slug.json`, next unused version). Keep `docs/METHODOLOGY.md` in step. CI
  (`scripts/check-whitepaper.sh`) fails the build otherwise, and the type of `PARAM_DOCS` fails the build
  if a model setting is undocumented.
- Write the white paper in plain language for athletes. Label every number as race standard, published
  source or model assumption. Show the athlete's live numbers rather than hard-coding examples.
- Never invent benchmark data; cite sources and label assumptions. Never commit secrets.
- Engine code stays pure TypeScript in `src/engine/` with tests in `src/engine/__tests__/`.
