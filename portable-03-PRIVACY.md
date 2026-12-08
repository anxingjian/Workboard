# Privacy boundary

The release is assembled from an allowlist of generic application modules, generic UI
translations, empty catalogs and empty data seeds. No live generated HTML, project records,
channel IDs, original work links, personal state/history, settings, auth material, screenshots,
photos, avatars, recording indexes or local workspace Git history is part of the template.
Generic provider URL parsers are code, not configured accounts. Existing sanitized skill
history remains in this repository; a private workspace was not pushed or attached.

Initialization generates a random board identity and uses only the chosen timezone/language.
It neither contacts providers nor reads system account stores. The browser has a restrictive
CSP with connect-src 'none'. Explicit source links can open remote pages when clicked; those
pages have their own permissions. The board does not authenticate or auto-fetch them.

After you add evidence, the JSON, generated HTML, browser storage, images and backups can
all contain sensitive work. They are **not encrypted**. Keep them on an approved device and
outside this public source repository. Use browser backup/HTML export for recovery; do not
assume browser storage is automatically written to disk or shared with your agent. Follow
company policy before connecting any agent to internal sources.

The initializer excludes personal data from a new instance's .gitignore, but .gitignore is
only a guardrail, not an access-control system. Never force-add personal files. Review any
future release diff, strings, URLs, embedded assets and Git history manually in addition to
the automated scanner. Do not publish a populated board as a demo.
