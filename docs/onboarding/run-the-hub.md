# Run the hub

For maintainers. Learn what drives the site, how to add a project, and what to check each week and month. For the full design, read [ARCHITECTURE.md](../../.github/ARCHITECTURE.md).

> [!IMPORTANT]
> **Educational information only.** Access To is not legal, medical, mental health, financial or safety advice, and using it creates no professional relationship. **In danger now? Call 911. For crisis support, call or text 988.** Confirm anything important with the official source or a licensed professional. Read the full [disclaimer](../../DISCLAIMER.md).

## What drives what

Change the config files. Scripts and workflows do the rest.

```mermaid
flowchart LR
    R["<b>repos.json</b><br/>Every project"] --> V{"validate-config.sh"}
    J["<b>journey.json</b><br/>Homepage words"] --> V
    L["<b>labels.json</b><br/>Shared labels"] --> V
    V -->|"Pass"| H["<b>render-hub.sh</b><br/>Updates README,<br/>homepage and about page"]
    V -->|"Fail"| F["Fix the config"]
    H --> P["Pull request<br/>and checks"]
    P --> M["Merge to main"]
    M --> S["Site, labels, content<br/>and narration update"]

    style R fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style J fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style L fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style V fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style H fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style F fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style P fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style M fill:#4F6F3A,stroke:#1A1A1A,color:#fff
    style S fill:#4F6F3A,stroke:#1A1A1A,color:#fff
```

## Add a project

```mermaid
flowchart TD
    A["Create the repo on GitHub"] --> B{"Is the pillar new?"}
    B -->|"Yes"| C["Add the pillar to the schema,<br/>validate-config.sh,<br/>labels.json and icons.json"]
    B -->|"No"| D["Run onboard-repo.sh"]
    C --> D
    D --> E["Add it to repos.json"]
    E --> F["Add its adoption entry<br/>to journey.json"]
    F --> G["Stamp the disclaimer<br/>with sync-disclaimer.sh"]
    G --> H["Validate, render and test"]
    H --> I["Open a pull request in each repo"]

    style A fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style B fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style C fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style D fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style E fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style F fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style G fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style H fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style I fill:#4F6F3A,stroke:#1A1A1A,color:#fff
```

```bash
# 1. Set up labels, the project board and a checklist issue in the new repo
.github/scripts/onboard-repo.sh access-to-NAME PILLAR nationwide

# 2. After you edit repos.json and journey.json
.github/scripts/validate-config.sh .github/config
.github/scripts/render-hub.sh
npm ci && npx jest --ci

# 3. Stamp the shared notice into a checkout of the new repo
.github/scripts/sync-disclaimer.sh access-to-NAME ../access-to-NAME
```

- Scope is `missouri`, `nationwide` or `global`.
- A new pillar goes in `repos.schema.json`, `validate-config.sh`, `labels.json` and `icons.json`.
- For a private repo, set `visibility` to `private`. The site then hides its repo link.
- When a skill's web app is online, add its address as `live_url`. Its card then shows **Open the web app** next to **Install in Claude**. Then add the same button and a project card to the skill's own page on the hub. Copy them from `seniors.html`. The tests fail until you do.

## The regular checks

| When (UTC) | What runs | What you do |
|:-----------|:----------|:------------|
| Every pull request | Tests. Config and link checks when those files change | Do not merge until they pass |
| Every day, 09:00 | Project board sync | Nothing, unless it fails |
| Monday, 08:00 | Health check | Read the report |
| Day 3 of the month | Drift, install zip, crisis and model name checks | Work through the issue it opens |
| Day 5 of the month | Link check | Fix each broken link |

## When the monthly check finds something

```mermaid
flowchart TD
    I["Monthly issue opens"] --> K{"What did it find?"}
    K -->|"Disclaimer is out of date"| A["Run sync-disclaimer.sh<br/>for that repo"]
    K -->|"Install zip is old or not complete"| B["Fix the files, then run<br/>skill-package.yml in that repo"]
    K -->|"911, 988 or location check is missing"| C["<b>Do this first</b><br/>Fix that repo's SKILL.md"]
    K -->|"A repo names a different Claude model"| D["Use the shared model,<br/>or add an exception with a reason"]
    A --> P["Pull request in the project repo"]
    C --> P
    D --> P
    B --> R["Run the check again"]
    P --> R
    R --> Z["The issue closes when<br/>nothing is left"]

    style I fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style K fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style A fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style B fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style C fill:#8A3A2E,stroke:#1A1A1A,color:#fff
    style D fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style P fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style R fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style Z fill:#4F6F3A,stroke:#1A1A1A,color:#fff
```

The model name check has its own guide: [Shared Claude models](../shared-models.md).

## Keep it safe

- Keep keys and tokens in repository secrets. Never put them in a file, an issue or a log.
- Give each token the fewest rights it needs. The drift check needs read access only.
- Never remove crisis, legal or benefits information just to make a check pass.
- Merging a change to `repos.json` or `journey.json` can start new narration, which uses ElevenLabs credits. Run `.github/scripts/generate-narration.sh --dry-run` first, and check that the ElevenLabs account has enough credits left. If a clip can't be recorded, its Listen button stays hidden. To try again, open the Generate Narration workflow on GitHub and select **Run workflow**.
