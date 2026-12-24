# Feature lists

Keep a skill and its web app the same. One file in the skill's repo names every feature once, and one check compares everything else to it.

> [!IMPORTANT]
> **Educational information only.** Access To is not legal, medical, mental health, financial or safety advice, and using it creates no professional relationship. **In danger now? Call 911. For crisis support, call or text 988.** Confirm anything important with the official source or a licensed professional. Read the full [disclaimer](../DISCLAIMER.md).

The first web apps for the skills are online, and more are planned. For a new app, the list and the check come first, so the app can be built from the list.

## What gets checked

```mermaid
flowchart LR
    L["<b>features.json</b><br/>Every feature, once"] --> C{"check-features.sh"}
    S["<b>The skill</b><br/>SKILL.md, references,<br/>templates, commands"] --> C
    Z["<b>Install zip</b><br/>What Claude gets"] --> C
    A["<b>Web app</b><br/>What it really runs"] --> C
    C -->|"Everything matches"| P["<b>Pass</b><br/>Counts and a parity number"]
    C -->|"Something differs"| F["<b>Fail</b><br/>A list of what to fix"]

    style L fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style S fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style Z fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style A fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style C fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style P fill:#4F6F3A,stroke:#1A1A1A,color:#fff
    style F fill:#8A3A2E,stroke:#1A1A1A,color:#fff
```

A skill is instructions and reference files that Claude reads. A web app is pages, forms and tools. Without one list, the two drift apart: a command gets added to the skill and never reaches the app, or a guide names a file that the install zip does not carry.

## Three levels

Each feature has a `mode`. The mode says how the feature runs in a web app.

| Level | What a person can do | Mode |
|:------|:---------------------|:-----|
| 1. Library | Read, search, copy and print. Copy a ready prompt for Claude. | `content` |
| 2. Tools | Use a form that needs no AI: a screener, a calculator, a lookup, a fill-in template | `tool` |
| 3. Assistant | Get writing or judgment from the same skill files, through the Claude API | `assistant` |

Every feature has a `prompt`, so every feature can be reached at level 1 by a person who has the skill in Claude. A feature **works** in an app when it runs at the level its mode needs. **Parity** is the share of features that work.

## Write the list

Put `features.json` at the root of the skill's repo. This example has three features.

```json
{
  "format": 1,
  "skill": "access-to-jobs",
  "updated": "2026-12-23",
  "languages": ["en", "es"],
  "audiences": [
    { "id": "job-seeker", "label": "Job seeker" },
    { "id": "staff", "label": "Job center staff" }
  ],
  "command_sources": ["slash-commands/commands.md"],
  "features": [
    {
      "id": "programs",
      "command": "/programs",
      "title": "See programs that may help",
      "audience": ["job-seeker", "staff"],
      "mode": "content",
      "prompt": "What job programs could help me?",
      "references": ["references/state-programs.md"],
      "output": { "type": "list", "formats": ["copy", "print"] },
      "risk": "low",
      "status": "planned"
    },
    {
      "id": "eligible",
      "command": "/eligible",
      "title": "Check which programs I may qualify for",
      "audience": ["job-seeker", "staff"],
      "mode": "tool",
      "prompt": "Help me check which job programs I may qualify for.",
      "inputs": [
        { "id": "laid_off", "label": "Were you laid off in the last two years?", "type": "yesno" },
        { "id": "household", "label": "How many people live in your home?", "type": "number" }
      ],
      "references": ["references/state-programs.md"],
      "output": { "type": "checklist", "formats": ["print"] },
      "risk": "medium",
      "status": "planned"
    },
    {
      "id": "resume",
      "command": "/resume",
      "title": "Build my resume",
      "audience": ["job-seeker"],
      "mode": "assistant",
      "prompt": "Help me build a resume. My work history: {work_history}",
      "inputs": [
        { "id": "work_history", "label": "Your work history", "type": "longtext", "required": true, "personal": true }
      ],
      "references": ["references/resume-template.md"],
      "output": { "type": "document", "formats": ["copy", "print"] },
      "risk": "low",
      "evals": ["evals/output-quality-eval.json"],
      "status": "planned"
    }
  ]
}
```

### Fields for the whole list

| Field | Meaning |
|:------|:--------|
| `format` | Always `1` |
| `skill` | The repo name, as in the hub's `repos.json` |
| `updated` | The date you last compared the list with the skill |
| `languages` | Languages the skill answers in |
| `audiences` | Who the skill serves. Features name these by `id`. |
| `skill_file` | Where SKILL.md is, when it is not at the root |
| `command_sources` | Files that list the skill's slash commands |
| `command_ignore` | Commands in those files that are not features, such as a `/command` placeholder |
| `cover` | Folders where every file must belong to a feature, such as `templates` |
| `cover_ignore` | Files in those folders that are not features |

### Fields for each feature

| Field | Meaning |
|:------|:--------|
| `id` | A short name that never changes |
| `command` | The slash command, if the skill has one |
| `title` | What a person sees, in plain words |
| `summary` | One line under the title |
| `group` | The module, pod or track it sits in |
| `audience` | Who it is for |
| `mode` | `content`, `tool` or `assistant` |
| `prompt` | A ready prompt to copy into Claude. It can hold `{input_id}` blanks. |
| `inputs` | The form: each field's `id`, `label` and `type`. Set `personal` to `true` when an answer can identify a person. |
| `references` | Skill files the feature reads or shows |
| `output` | What comes back (`answer`, `document`, `checklist`, `list`, `table` or `score`) and how it can leave (`copy`, `print`, `download`) |
| `risk` | `low`, `medium` or `high`: how much harm a wrong answer could do |
| `review` | Who must sign off, and the sign-off once it is given |
| `evals` | Test files that cover the feature |
| `status` | `planned`, `built` or `verified` |

The full format is in [features.schema.json](../.github/schemas/features.schema.json).

## Run the check

```bash
# From a checkout of the hub, against a checkout of the skill
.github/scripts/check-features.sh ../access-to-jobs

# Also compare the install zip and the app
.github/scripts/check-features.sh \
  --zip ../access-to-jobs/dist/access-to-jobs.zip \
  --app ../access-to-jobs/app/built-features.json \
  ../access-to-jobs
```

The check reads files. It never changes the skill's repo, and it needs no network.

| It checks | It fails when |
|:----------|:--------------|
| Format | A field is missing, misspelled or has a value the format does not allow |
| List rules | Two features share an `id` or a command, or a prompt has a blank with no matching input |
| Files | A reference, a test file or a command source is not in the repo |
| Commands | A slash command in a command source is not a feature and not in `command_ignore`, or a feature's command is not in any source |
| Cover | A file in a `cover` folder belongs to no feature |
| Install zip (`--zip`) | A reference or a command source is not in the zip |
| App (`--app`) | The app has a feature the list does not, misses one, or runs a "built" feature at too low a level |

Write slash commands in backticks in the command source, like `` `/resume` `` or `` `/plan [goal]` ``. That is how the check finds them.

The app's build writes a small file that says what the app really runs:

```json
{ "skill": "access-to-jobs", "features": { "programs": 1, "eligible": 2, "resume": 3 } }
```

Add `--report report.md` for a summary you can paste into an issue, or `--json counts.json` for the numbers alone.

## High-risk features

A wrong answer about safety, health, a legal deadline or someone's job can hurt a person. Mark those features `"risk": "high"`.

- A high-risk assistant feature must name its reviewer: `"review": { "role": "Employment counsel" }`.
- It cannot be marked `verified`, and an app cannot run it at level 3, until the sign-off is recorded: `"signed_by"` and `"signed_on"`.
- The content and tool versions of a high-risk feature can ship first. They use no AI.

Never put a real person's details in a prompt, an example or a test file.
