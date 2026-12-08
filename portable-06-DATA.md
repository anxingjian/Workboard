# Data guide for agents

The empty template is the safest starting point. Model validators in template/src and
scripts/build.mjs are authoritative; do not paste data from another person's board.

board.json has schemaVersion:1, a stable boardId, IANA timezone, language (en/zh-CN),
snapshotDate (actual source date after a read), and arrays projects/tasks/drafts/sources/
meetings/coverage/notes/questions/updates. updatesCoverage is an object containing label,
status (partial/complete/unavailable) and string gaps. Do not use [] for updatesCoverage.

Every source-backed project/task/draft has a stable id and sources array referencing
board.sources IDs. Tasks have projectId if applicable, kind (reply/action/awareness/design),
plannedDate (personal plan, not deadline) and an urgency object with level, reason,
assessedOn and attributed sources. High urgency additionally requires a supported driver.
Never fabricate source links to satisfy validation. User commitments may be recorded as
user-provided evidence, explicitly distinguished from external reads.

Project fields used by the reading view include name, summary, status, next, updated,
waiting and sources. Consult product-memory.js for richer curated milestones. Optional
presentation descriptions are concise views, not replacements for original evidence.
Use stable tasks shared by To-do and Next steps rather than duplicate work records. Do not
turn a guessed requirement or an unread source gap into a current assignment.

Drafts use kind 'Project highlights' or 'Celebrate Wins', title, body, why, gaps, sources
and optional projectId. Both sections are visible even when empty. Draft edits/posting
flags remain personal state. No delivery API exists in the HTML. Legacy kind 'Aperture'
is accepted for compatibility and has stricter attributed Figma-link checks.

Updates need an original HTTPS citation, occurredAt, kind, title, summary, sources,
projectIds and evidence (live-read or previously-verified). Validate with updates.js.
Missing sources belong in coverage, not fabricated update entries.

The Channel updates projection shows only Teams messages explicitly selected in the
private registry's dailyUpdatesChannelScope.channels entries ({channelId,name}).
verifiedChannelLocators maps approved IDs to {channelName}. No channels are selected
by default. Other private-chat/review evidence remains in project context/tasks, not
mislabelled as channel FYI; email/figma kinds appear in the separate feed group.

Radar uses {schemaVersion:1,issues:[]}; validate each issue with radar.js. An issue has
id/asOf/title/summary/evidenceNote/questions/sources/items. Sources record original URL,
label/scope/checkedOn/publishedOn (null if unknown). Items distinguish happened/why/
implications and cite sourceIds; sourceBullets attribute each product statement. Keep
research suggestions separate from approved project direction.

Personal backup wrapper: {schemaVersion:1,type:'workboard-backup',state,history}.
Validate state with Model.validate and history with History.validate for this exact boardId.
Do not handcraft a populated user's wrapper, truncate history or reset ordering/overrides.
Tests contain small synthetic examples of state and data; they are not source findings.
