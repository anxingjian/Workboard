# Agent entry point

## Determine scope first

Discuss the approach before writes. This repository contains an empty offline app in
`template/` and the Worklens maintenance skill in `workboard-maintenance/`. An existing
personal board is maintained in place; do not initialize a replacement or reset its ID.
Never collect personal work into this repository.

## New installation

1. Read README.md, PRIVACY.md, template/README.md, template/refresh-rules.md and
   workboard-maintenance/SKILL.md plus its linked references.
2. Ask missing setup details in one short exchange: new local destination, timezone
   and language, approved accounts/sources/projects, optional research interests.
   Manual-only is valid. Do not inherit anyone else's settings or infer permissions.
3. Run `node scripts/init.mjs --dest <absolute-new-directory> --timezone <IANA-zone>
   --language <en-or-zh-CN>`. Node.js 22+ is required; do not install dependencies
   without permission. The parent must exist. Never run the builder in template/.
4. Verify generated data/board.json equals index.html's board-data excluding images;
   initial-state/history must share the new board ID. Explain that no sources have
   been checked. The sentinel source date is not a successful delivery.
5. For source access, inspect the user's available connectors/CLI and authentication
   non-interactively first. A local Hive integration may be used if the user has one;
   it is not bundled or assumed. Respect organization policy. Ask the user to handle
   sign-in if required. Never read credentials, copy tokens or bypass an access denial.
6. Configure precise approved source IDs privately in the new instance's registry,
   not this repo. Do an initial actual read only within that authorization. Report
   unread ranges/gaps. User-provided project context is evidence with its own attribution.
7. No automatic schedules, outbound messages, remote comments, posting or publication.
   Offer optional scheduling only if asked; timing must come from this user.

## Maintenance

Follow the instance refresh rules and Worklens references. New source facts, editorial
changes, UI changes and public research are different operations. Preserve personal
state/history and stable IDs. Do not infer completion/approval. Use the complete saved
browser backup when available; embedded state alone cannot establish browser sync.
Make backups and compare live hashes immediately before writing. Retain a separate
candidate on conflict. Never silently rebuild without --state or rerun initialization.
The lightweight checker verifies consistency, not truth or source coverage.

## Privacy and release development

Use synthetic records only in tests. No production data or source-specific fixtures.
Before staging a change run scripts/privacy-check.mjs and tests/portable.test.mjs, then
inspect the full diff and changed filenames. Automated scans are not proof that arbitrary
prose is anonymous. A private instance must never become a release fixture.
No external upload is implied by installing or maintaining a local board.
