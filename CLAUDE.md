# CLAUDE.md — Instructions for Claude Code

## Project overview

Access To is a hub-and-spokes ecosystem of open-source Claude Skills. This repo is the **hub** — it contains the landing site and the admin system that orchestrates all child repos.

## Repository structure

```
.github/
├── config/repos.json       # Source of truth for all repos (name, pillar, scope, connections)
├── config/labels.json       # Shared label taxonomy synced to all repos
├── schemas/                 # JSON Schemas for config validation
├── scripts/                 # Admin scripts (all source lib-log.sh)
│   ├── lib-log.sh           # Shared logging library (always use this, never raw echo)
│   ├── validate-config.sh   # Config integrity checks
│   ├── sync-repos.sh        # Sync repos → GitHub Project
│   ├── sync-labels.sh       # Push labels → all repos
│   ├── sync-templates.sh    # Push issue templates → child repos
│   ├── health-check.sh      # Ecosystem dashboard (includes the drift report)
│   ├── ecosystem-drift.sh   # Read-only disclaimer-drift + stale .skill + install-zip check across all repos
│   ├── ecosystem-zip-check.sh # Read-only completeness check of every published install zip (layout, references, disclaimer, frontmatter)
│   ├── check-skill-frontmatter.py # claude.ai SKILL.md frontmatter rules, used by ecosystem-zip-check.sh
│   ├── crisis-conformance.sh # Read-only scan of every SKILL.md: disclaimer, 911/988, location check, language rule, labelled Missouri numbers
│   ├── check-features.sh    # Read-only check of one skill repo's features.json: format, skill files, slash commands, install zip, web app parity
│   ├── model-conformance.sh # Read-only scan of every public repo (or one checkout) for Claude model names outside the shared setting, config/models.json
│   └── onboard-repo.sh      # New repo setup
├── workflows/               # GitHub Actions (thin orchestration calling scripts)
└── ISSUE_TEMPLATE/          # Shared issue templates

Root files are the static site (HTML/CSS, vanilla JS, no build step):
index.html + app.css + app.js   # homepage app: doors, Distribute Virtue builder, BEACON, narration
about.html + styles.css         # the full hub page (project cards, stats, sections)
<pillar>.html                   # per-pillar pages
fonts/                          # DM Sans and DM Serif Display, fonts.css and their licenses
audio/                          # narration MP3s + manifest.json, written by the Generate Narration workflow
brand/                          # header bands for Docs, emails and repos: one PNG per public project (brand/README.md)
```

## Commands

```bash
# Validate config files
.github/scripts/validate-config.sh .github/config

# Test validation in JSON log mode
LOG_FORMAT=json .github/scripts/validate-config.sh .github/config

# Regenerate generated blocks in about.html, index.html and README.md (or --check for drift)
.github/scripts/render-hub.sh

# Preview narration: which clips would be (re)generated and how many characters
.github/scripts/generate-narration.sh --dry-run

# Stamp the shared disclaimer into a repo checkout (or --check for drift)
.github/scripts/sync-disclaimer.sh <repo-name> <path-to-checkout>

# Check every repo (read-only) for disclaimer drift, stale .skill packages and missing/stale install zips; exit 1 on findings
.github/scripts/ecosystem-drift.sh [--report drift.md]

# Download every published install zip (read-only) and check it is complete; exit 1 on findings
.github/scripts/ecosystem-zip-check.sh [--report zip.md]

# Scan every repo's SKILL.md (read-only) for the crisis and scope rules; exit 1 on findings
.github/scripts/crisis-conformance.sh [--report crisis.md]

# Check one skill repo's feature list (read-only): format, files, slash commands, and optionally its install zip and web app; exit 1 on findings
.github/scripts/check-features.sh [--zip <install.zip>] [--app <built-features.json>] [--report features.md] <path-to-checkout>

# Scan every public repo (read-only) for Claude model names outside the shared setting; exit 1 on findings
.github/scripts/model-conformance.sh [--report models.md]

# The same scan on one checkout, with no network (a repo's own CI, or a private repo)
.github/scripts/model-conformance.sh --checkout <path-to-checkout> [--repo <name>]

# Onboard a new repo
.github/scripts/onboard-repo.sh <repo-name> <pillar> [scope]

# View the site locally
open index.html
```

## Rules

- **No frameworks.** HTML/CSS/JS only for the site. No npm, no bundlers.
- **Config-driven.** Never hardcode repo lists. Read from `repos.json`.
- **Structured logging.** Source `lib-log.sh` in all scripts. Use `log_info`, `log_warn`, `log_error`, `log_action`.
- **Schema-validated.** Config changes must pass `validate-config.sh`. Run it before committing.
- **Accessible.** All HTML must include ARIA labels, work with keyboard navigation, and support dark mode.
- **Idempotent.** All sync scripts must be safe to re-run.
- **Exit codes matter.** Scripts exit 1 on errors — don't mask failures.
- When editing `repos.json`, valid pillars are: `hub`, `housing`, `jobs`, `health`, `business`, `services`, `education`, `safety`, `justice`, `peace`, `civics`, `community`, `food`, `energy`, `care`, `mobility`. Valid scopes: `missouri`, `nationwide`, `global`. Valid roles: `hub`, `pillar`, `tool`, `docs`. Optional site fields: `title`, `status` (`live`, `beta`, `skill`, `pre-pilot`, `spec`), `visibility` (`public`, `private`), `listed` (default `true`), `live_url` (the running app or site, opened with the entry's `cta`; on a `status: skill` entry it is the skill's web app instead: `render-hub.sh` adds an "Open the web app" button beside "Install in Claude" on the card and in the homepage sheet, marks the README directory row "web app", keeps the card's link to its `page`, and keeps the homepage door on the `page`, which works without JavaScript and offers both; the hand-written `page` must then carry the same button under its hero text and a project card for the web app, as `seniors.html` does; `tests/web-app-links.test.js`), `page`, `install_zip` (public repos only: the claude.ai install zip, as an asset filename on the repo's `skill-latest` release or a full https URL; `render-hub.sh` turns it into an "Install in Claude" link on the card and in the homepage sheet), `skill_package_sources` (for a repo whose root `*.skill` package is rebuilt from a few repo files: the repo paths its build copies in, e.g. access-to-services' `scripts/build-skill.sh` OWNED list; `ecosystem-drift.sh` dates the package against these instead of mapping package entries to repo paths by name, so a package's own README.md doesn't false-alarm on root README edits).
- **Project listings are generated, not hand-written.** After any `repos.json` or `journey.json` change, run `.github/scripts/render-hub.sh` and commit the updated `about.html`, `index.html` and `README.md` (badges, ecosystem diagram, pillars, project directory, impact numbers). CI runs `render-hub.sh --check` and fails if they drift. Never hand-edit between `<!-- BEGIN GENERATED:* -->` markers.
- **Root `node_modules/` is not committed.** Run `npm ci` before `npx jest`.
- A new pillar needs: an enum value in `repos.schema.json` and `validate-config.sh`, a `pillar:<name>` label in `labels.json`, and an icon in `.github/config/icons.json`.
- Private repos stay `listed` and show exactly one status label and no repo link ("source opening soon" in its place): `status: beta` shows "Private beta" with an invite-only line; any other status shows "Coming soon". The about.html card, the homepage door and the detail sheet all follow this (`tests/card-labels.test.js`). Set `"listed": false` to hide one entirely.
- `connects_to` entries must reference repo names that exist in the registry.
- **Homepage app content is config.** `journey.json` holds the welcome, the Distributed Virtue framework (BEACON, nine virtues, four gates; canonical in `dougdevitre/distributed-virtue` `lib/beacon/`) and one `adoption` entry (adopter + first pilot) per listed project. A new project needs an `adoption` entry or `tests/app.test.js` fails.
- **Narration.** `narration-clips.sh` composes every spoken script from config; the same text is embedded as the on-screen transcript, so they cannot drift. The Generate Narration workflow speaks changed clips in Doug's ElevenLabs voice (`narration.json`) and commits `audio/`. The API key lives only in the `ELEVENLABS_API_KEY` repository secret. A clip's `sha` covers its words, voice and settings; `render-hub.sh` embeds it as `clip_shas`, and `app.js` offers a clip only when the recording's sha matches, so an old recording never plays over new words. Clips that record are saved even when others fail. Never hand-edit `audio/`.
- **Every app shows the disclaimer** (educational only, 911/988, verify with official sources, no identifying details, no endorsement or warranty).
- **The disclaimer wording lives once, in `.github/disclaimer/`.** `sync-disclaimer.sh <repo> <dir>` stamps it into a checkout: `DISCLAIMER.md`, a notice under the README title, and a once-per-conversation notice in `SKILL.md` (between `BEGIN/END DISCLAIMER` markers; repo-specific disclaimers outside the markers stay). To change the wording, edit the templates, then re-run the script for every repo and open a PR in each. Never edit a synced block in a child repo. Every hub page carries a `.footer-notice` (or `#disclaimer` on the homepage); `tests/disclaimer.test.js` enforces both.
- **The Spanish short notice lives once too,** in `.github/disclaimer/notice.es.json`, for the Spanish pages of web apps. `sync-disclaimer.sh` does not stamp it. When the English in `readme-notice.md` changes, a test fails until the Spanish is updated; set both `reviewed` values back to `false` then. They turn `true` only after a Spanish speaker and an attorney have read it.
- **Ecosystem drift is checked monthly.** `ecosystem-drift.sh` fetches each repo's disclaimer files through `gh api` and runs `sync-disclaimer.sh --check` on them (a repo whose SKILL.md exists only inside a root `*.skill` package has that copy read out of the package and checked), flags any root `*.skill` package whose last commit is older than the newest commit to the paths it contains (or to its `skill_package_sources`, when set), and, for every repo with `install_zip`, flags a missing `skill-latest` release or asset, or a release whose tagged commit is older than the newest main commit touching `SKILL.md`, `references/`, `templates/`, `modules/`, `skill/`, `locales/` or a root `*.skill` (fix: `gh workflow run skill-package.yml -R dougdevitre/<repo> --ref main`). It never writes to a child repo. `.github/workflows/ecosystem-drift.yml` (monthly + manual, not on PRs) keeps one issue, "Ecosystem drift (monthly check)", open with the fix command per repo and closes it when clean. To cover private repos it needs the `ECOSYSTEM_READ_TOKEN` secret: a fine-grained token with Contents and Metadata read-only on the Access To repos; without it, private repos are skipped with a warning. When you rebuild a `.skill` package or re-stamp the disclaimer, run the script to confirm. `tests/ecosystem-drift.test.js` uses a fake `gh` (`tests/helpers/fake-gh.js`), so it needs no network.
- **Install zips are checked for completeness monthly too.** `ecosystem-zip-check.sh` (same workflow, same issue) downloads each `install_zip` asset through `gh api`, unzips it and checks: one top-level folder named after the skill with `SKILL.md` in it; every relative path `SKILL.md` references (markdown links, backticked paths, routing-table cells, globs) exists in the zip, resolving as written or under any folder of the zip; the shared disclaimer passes `sync-disclaimer.sh --check` on the zip's `SKILL.md`, `DISCLAIMER.md` and `README.md`; the frontmatter passes `check-skill-frontmatter.py` (name and description limits, folder name = skill name). A `SKILL.md` line that says its paths are not shipped (phrases in `.github/config/zip-check.json`), or a section whose heading says so, is exempt; the exempt count is reported. The fix is always in the child repo (ship the file, fix the path, or say it is not shipped), then `gh workflow run skill-package.yml -R dougdevitre/<repo> --ref main`. It needs `python3` with PyYAML. `tests/ecosystem-zip-check.test.js` uses the same fake `gh`, which also streams release assets.
- **Crisis conformance is scanned monthly too.** `crisis-conformance.sh` (same workflow, same issue) fetches each repo's SKILL.md through `gh api` (root, `skill/SKILL.md`, or the copy inside a root `*.skill` package; a repo with none is "n/a") and reports, as a table: the shared disclaimer block is present; "911" and "988" each appear in the skill's own text (a number found only inside the stamped notice is "notice only", a finding); a location check ("what state", "outside Missouri", "Missouri only", ...) and a language rule ("language the person writes in", "respond in Spanish", "en español", ...) appear outside the notice; every number with a Missouri area code (314, 573, 636, 660, 816) is on a line that also says Missouri, MO or St. Louis. Every phrase, number, area code and label lives in `.github/config/crisis-conformance.json`, so wording changes need no script edit; keep phrases specific to an instruction, since a loose one passes a skill that has no rule. It is a scan, not a judgement: the fix is always a PR in the child repo (never between its disclaimer markers), and it never writes to one. Private repos need `ECOSYSTEM_READ_TOKEN`, as above. `tests/crisis-conformance.test.js` uses the same fake `gh`.
- **A skill's features are listed once.** A skill repo's `features.json` (format: `.github/schemas/features.schema.json`; guide: `docs/feature-lists.md`) names every feature: audience, `mode` (`content`, `tool` or `assistant`), a ready prompt, inputs, references, output, risk, review and status. `check-features.sh <checkout>` reads its format rules from the schema file and compares the list with the skill's files, the slash commands written in backticks in `command_sources`, the `cover` folders, the install zip (`--zip`) and the web app's built-feature list (`--app`). It reports parity: the share of features the app runs at the level their mode needs (content 1, tool 2, assistant 3). A high-risk assistant feature needs `review.role`, and needs `review.signed_by` and `review.signed_on` before it is `verified` or runs at level 3. The check never writes to the checkout and needs no network. To change the format, edit the schema (a `patternHint` beside a `pattern` is the wording the check prints) and the guide together; `tests/check-features.test.js` builds its fixtures in a temp folder and fails if the guide's example or field tables stop matching the schema.
- **Claude models are named once.** `.github/config/models.json` holds one model per job (`answers`, `checks`), each with the "Not sooner than" retirement date from Anthropic's model deprecations page (`source`); guide: `docs/shared-models.md`. An app copies the id for its job into one server-side constant; it never fetches the setting at run time. `model-conformance.sh` (same monthly workflow, same issue) downloads one archive of each public repo's default branch through `gh api`, finds every model name (`claude-<family>-<version>`, or the older `claude-<version>-<family>`; families in the setting) and reports each as shared (in the setting, or a dated snapshot of one), allowed (an `exceptions` entry with a reason covers that repo, model and path) or different, a finding. It skips binary files, symlinks, `.git`, `node_modules` and `ignore_paths` (change logs, lock files). From `warn_days` before a shared model's date, that job is a finding too. **Private repos are never downloaded by it**, whether marked `visibility: private` in `repos.json` or private on GitHub, even with `ECOSYSTEM_READ_TOKEN`: the report goes into a public issue. They run `--checkout <dir>` in their own CI instead, which also never fails on the date. To change a shared model: run each app's tests and evaluation sets on the new one first, then edit the setting and the guide's table together (`tests/model-conformance.test.js` fails if they differ), then open a PR in every repo the next scan lists. The tests use their own setting and a fixed date (`MODEL_CONFORMANCE_TODAY`), and the same fake `gh`, which also serves `tarball/<ref>`.
- **Fonts are served from this site,** from `fonts/`, never from Google or another host: a font request would give another company the visitor's IP address. A new page links `fonts/fonts.css` before its stylesheet (`tests/fonts.test.js`). Keep the `OFL-*.txt` license files with the fonts.
- **A tagline is also on an image.** When a project's `tagline` changes in `repos.json`, its header band in `brand/header-bands/` still shows the old words. Replace the image under the same name, and update its row in `brand/README.md`. Private projects stay out of `brand/` (`tests/brand.test.js`).
- **CI runs Jest** (`.github/workflows/test.yml`) on every PR.
- **Links are checked** by `.github/workflows/link-check.yml` (lychee over the root `*.html` and `*.md`, not CLAUDE.md, `audio/` or `node_modules`): PRs that touch pages or docs fail on a broken link; the monthly run keeps one "Broken links (monthly check)" issue. Every `.lycheeignore` entry needs a comment saying why. Fix a broken link only with a replacement you have confirmed loads; never delete crisis, legal or benefits information to make it pass.
