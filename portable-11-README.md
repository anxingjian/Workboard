# Your offline Workboard

Open index.html directly. The page makes no background network requests. Your agent
updates local files; the browser is not a collector. Configure only your own approved
sources. Keep this instance private and outside the template repository.

## Save procedure

1. Export a full JSON backup from the board after browser edits, or save the board's
   self-contained HTML. Preserve the same file path and board ID. Do not automatically
   refresh a tab being edited. Embedded state is not a read of browser localStorage.
2. With no other writer active, run:
   `node scripts/daily-check.mjs --prepare /absolute/this-board/private/new-run`
   This creates immutable backups, hash manifest and a validated state/history wrapper.
3. If you have a newer full browser backup, validate/merge it using src/state.js and
   src/history.js; use that complete wrapper for the build. Do not discard personal
   days or sourceDays. Compare board/index to the prepare manifest before writes.
4. Review the candidate and original evidence; follow scripts/check-content.mjs for
   changed project content. Keep stable IDs, unresolved actions, personal plans, notes,
   order, edits and overrides. Atomic writes and a single writer are required.
5. `node scripts/build.mjs --state /absolute/path/to/validated-full-backup.json`
6. For a data-only refresh with unchanged embedded personal state:
   `node scripts/daily-check.mjs --verify /absolute/this-board/private/new-run`
   It writes daily-check.json on success. A changed browser backup requires a dedicated
   check against that validated wrapper instead; do not relax the gate to hide a difference.

The daily gate rejects UI/code changes and Product radar edits. For radar, validate with
src/radar.js, verify old issues are intact, embedded radar equals JSON, board and complete
personal history/state are unchanged, and HTML outside radar-data/build-info is unchanged.
Do not treat a radar update as a work-source delivery.

If validation fails, keep the candidate and restore only if live files still match your
own written hashes. Otherwise report the conflict. Never run a stateless build or rerun
initialization as a repair. Use refresh-rules.md for collection policy.

## Local files

- data/board.json: projects, tasks, text drafts, source evidence, updates and coverage.
- data/source-registry.json: your exact approved sources and locators (initially empty).
- data/product-radar.json: separate public research issues (initially empty).
- src/: generic rendering/models. Empty resource/people catalogs do not imply missing work.
- private/: recovery/audit material. Never publish this, data/ or index.html.

No preconfigured schedule, owner, project or channel exists. The initial 1970-01-01
snapshot is explicitly not a source read. Installing does not connect your work accounts.
