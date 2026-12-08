# Workboard + Worklens

An offline personal work dashboard **and** agent instructions for keeping it useful.
This repository now includes the runnable, empty application—not just the maintenance skill.

## Start with your own agent

Clone/download this repository, then tell your coding agent (including Copilot in a
local agent-capable environment):

> Read AGENTS.md. Help me initialize my own offline Workboard outside this repository.
> Ask for my destination, timezone/language and allowed sources together. Use only my
> authorized accounts. Do not copy anyone else's projects or settings, and do not
> publish my data or create a schedule unless I ask.

No native skill installation is necessary for that workflow. Your agent needs local
file/terminal access and Node.js 22+. A cloud-only chat cannot write a board onto your
computer. Installing a skill does **not** grant Microsoft 365, Figma or other access.

### Manual quick start

From the cloned repository (the destination's parent folder must already exist):

```sh
node scripts/init.mjs --dest /absolute/path/to/MyWorkboard --timezone Europe/London --language en
```

Replace the destination/timezone with your own. Languages: `en`, `zh-CN`. With timezone
omitted the local runtime timezone is used; confirm it on remote computers.
Open the resulting `MyWorkboard/index.html` directly in your browser. No npm install,
server, CDN, account, subscription or network connection is required to use the board.
An existing destination is never overwritten. Each instance has its own random board ID.

The initial board is deliberately empty. `1970-01-01` is a **not-read sentinel**, not a
source check date. Your agent replaces it only after actually reading authorized sources.
You can also add personal tasks/projects without connecting a source.

## Included experience

- **My work:** To-do, planning, project status, Ongoing Progress, context/details,
  work-round handoffs, personal notes, custom tasks/projects and ordering.
- **Daily updates:** source-backed FYI, coverage gaps and source-date history.
- **Ready to share:** Project highlights and Celebrate Wins text drafts, editable
  locally; posted/archive flags never send or publish anything.
- **Product radar:** independent, dated public research and implications.
- Product memory, source links, light/dark theme, English/Chinese UI, personal
  backup/import, offline HTML export and personal/source history.

The layout and core application come from the same offline board. Personal artwork,
photos, project imagery, bundled proprietary font binaries and OS-level desktop
companion/voice integrations are **not included**. System fonts and generic icons are
used. This is the complete offline web board, not a copy of the owner's computer setup.
The portable version exposes **Data / backup** directly, without a personal avatar menu.

## What the agent does

The HTML does not fetch your channels or run an AI model. Your agent reads sources you
approve, reconciles project context and writes local JSON, then rebuilds with your
validated personal backup. [Agent setup](AGENTS.md), [data guide](docs/DATA.md), and
[refresh rules](template/refresh-rules.md) describe that boundary. No owner-specific
account, channel, project, research topic or schedule is preconfigured.

Worklens (`workboard-maintenance/`) provides the editorial skill: original evidence →
project context → reconciled conclusion → curated highlights → relevant next actions.
A reply is not design completion; positive feedback is not approval; completion is not
shipment. Read its linked references, not only SKILL.md. You may separately install the
whole directory using your agent's supported skill mechanism. Initialization also copies
the complete guidance into your private instance's `agent-guidance/` folder.

## Back up and maintain

Browser storage and the HTML file are distinct. Before an agent rebuilds after your
browser edits, use the board's backup/export controls and give the saved backup to the
agent. Keep the same board path and identity; do not regenerate an existing instance.
`daily-check --prepare` only reads embedded state—it does not read your browser storage.
See [the instance README](template/README.md) for the safe save procedure.

Keep your personal board **outside this repository**. Do not push generated HTML,
`data/`, `private/`, screenshots, credentials or backups. The tracked `template/data/`
files are empty release seeds, not a place to collect your work.

```sh
node scripts/privacy-check.mjs
node --test tests/portable.test.mjs
```

Tests use temporary synthetic boards and do not need source-account access. See
[Privacy](PRIVACY.md) for the release boundary and [third-party notices](THIRD-PARTY-NOTICES.md).
