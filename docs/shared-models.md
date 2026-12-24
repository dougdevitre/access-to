# Shared Claude models

Every Access To app that calls Claude uses the same models. One file in the hub names them, and one scan finds any repo that names a different one.

> [!IMPORTANT]
> **Educational information only.** Access To is not legal, medical, mental health, financial or safety advice, and using it creates no professional relationship. **In danger now? Call 911. For crisis support, call or text 988.** Confirm anything important with the official source or a licensed professional. Read the full [disclaimer](../DISCLAIMER.md).

## Why one setting

- **Cost and quality are decided once.** Not again in every repo.
- **A model has an end date.** After it, requests to that model fail. One date to watch is safer than one in every repo.
- **A switch is tested, then made everywhere.** No app is left behind on an old model.

## The setting

The file is `.github/config/models.json`. It names one model for each job.

| Job | Model | Use it for | Retires no sooner than |
|:----|:------|:-----------|:-----------------------|
| answers | `claude-sonnet-5-6` | Answers a person reads | 2027-12-21 |
| checks | `claude-haiku-5-5` | Sorting a request, and safety checks | 2027-10-07 |

The dates are the "Not sooner than" dates on Anthropic's model deprecations page, read on 2026-12-23: https://platform.claude.com/docs/en/about-claude/model-deprecations. That page also says a public model gets at least 60 days' notice before it is retired.

## How an app uses it

1. Keep the model id in one place in the app's own code: one constant or one config value, on the server.
2. Copy the id for the job the code does. Use `answers` for anything a person reads. Use `checks` for sorting a request and for safety checks.
3. Run the app's tests and evaluation sets on that same model, so a pass means something.

An app does not download the setting while it runs. If it did, the app would stop when the hub could not be reached. The copy in each repo is kept the same by the scan.

The browser never picks the model. It is fixed on the server.

## What the scan does

```mermaid
flowchart LR
    M["<b>models.json</b><br/>One model for each job"] --> C{"model-conformance.sh"}
    R["<b>A repo's files</b><br/>Code, config and docs"] --> C
    C -->|"Only shared models"| P["<b>Pass</b>"]
    C -->|"A different model"| F["<b>Finding</b><br/>The file and the line"]
    F --> X["Use the shared model<br/>in that repo"]
    F --> E["Or add an exception<br/>with a reason"]

    style M fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style R fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style C fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style P fill:#4F6F3A,stroke:#1A1A1A,color:#fff
    style F fill:#8A3A2E,stroke:#1A1A1A,color:#fff
    style X fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style E fill:#2D5A7B,stroke:#1A1A1A,color:#fff
```

The scan reads text. It finds every Claude model name in a repo's files and puts each one in a group.

| Group | Meaning | A finding? |
|:------|:--------|:-----------|
| Shared | A model in the setting, or a dated snapshot of one | No |
| Allowed | The setting has an exception for this repo, model and file | No |
| Different | Any other model | Yes |

- A model name is `claude-`, then a family and a version, such as `claude-sonnet-5-6`. The older order, such as `claude-3-5-sonnet-20241022`, counts too. `claude-code` is not a model name.
- It skips binary files, links to other files, `.git`, `node_modules`, and the paths in `ignore_paths`. Change logs are on that list, because history names old models.
- It never changes a repo. It never calls Claude.
- It cannot see a model id that code builds from pieces.

## Run it

```bash
# Every public repo in repos.json. Needs gh.
.github/scripts/model-conformance.sh --report models.md

# One checkout on disk. Needs no network.
.github/scripts/model-conformance.sh --checkout ../access-to-food
```

It also runs on day 3 of each month with the other checks. Its report goes into the same issue, "Ecosystem drift (monthly check)".

### Private repos

That issue is public. So the scan never downloads a private repo for it, even when it has a token that could. A private repo is listed as "not reported here".

To check a private repo, run the scan on a checkout. This job does that in the repo's own CI, where the log is private:

```yaml
  models:
    name: Claude model names match the shared setting
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
        with:
          path: repo
          persist-credentials: false
      - uses: actions/checkout@v7
        with:
          repository: dougdevitre/access-to
          ref: main
          path: hub
          persist-credentials: false
          sparse-checkout: |
            .github/scripts
            .github/config
      - run: hub/.github/scripts/model-conformance.sh --checkout repo --repo "${GITHUB_REPOSITORY#*/}"
```

This job follows the hub's `main` branch on purpose, so a change to the setting reaches the repo's next run. The tradeoff: a change in the hub can turn this job red. The job can only read, and it holds no secrets. To stop that, set `ref` to one commit of the hub, and move it each time the setting changes.

## When a shared model nears its end date

From 90 days before a date in the setting, the monthly check reports that model. Then:

1. Read the date on Anthropic's page again. If it has moved, update `retires_no_sooner_than` and stop here.
2. Choose the replacement model.
3. Run each app's tests and evaluation sets on the replacement. Do not switch a live app before they pass.
4. Change the model, its date and `updated` in `models.json`. Change the table in this guide too.
5. Open a pull request in each repo the next scan lists.

## Exceptions

A repo can name another model on purpose. Record it in the setting with a reason:

```json
{
  "repo": "access-for-seniors",
  "path": "tests/content-checks.sh",
  "model": "claude-sonnet-4-20250514",
  "reason": "The test names the retired model to check that no file still uses it."
}
```

- `path` is optional. It is a shell pattern, and `*` also matches `/`.
- The report lists every exception in use, with its reason.
- It also lists an exception that matched nothing, so you can remove it.
