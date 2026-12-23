# Start here: onboarding guides

New to Access To? Pick the path that fits you. Each guide has one main diagram and takes about five minutes to read.

> [!IMPORTANT]
> **Educational information only.** Access To is not legal, medical, mental health, financial or safety advice, and using it creates no professional relationship. **In danger now? Call 911. For crisis support, call or text 988.** Confirm anything important with the official source or a licensed professional. Read the full [disclaimer](../../DISCLAIMER.md).

```mermaid
flowchart TD
    Q{"What do you want to do?"}
    Q -->|"Use a tool"| U["<b>Use a skill</b><br/>Add it to Claude and try it"]
    Q -->|"Bring it to my team"| O["<b>Run a small pilot</b><br/>Test with adults first"]
    Q -->|"Fix or improve something"| C["<b>Contribute</b><br/>Send a pull request"]
    Q -->|"Run the project"| M["<b>Run the hub</b><br/>Add repos and keep checks green"]

    style Q fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style U fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style O fill:#4F6F3A,stroke:#1A1A1A,color:#fff
    style C fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style M fill:#3E4C6B,stroke:#1A1A1A,color:#fff
```

| You are... | Read this | You will be able to |
|:-----------|:----------|:--------------------|
| A caseworker, teacher, advocate or neighbor | [Use a skill](use-a-skill.md) | Add a skill to Claude and check its answers |
| A leader at a school, agency or nonprofit | [Run a small pilot](run-a-pilot.md) | Test a tool safely before anyone depends on it |
| A developer, writer or subject expert | [Contribute](contribute.md) | Make a change in the right repo and send it in |
| A maintainer | [Run the hub](run-the-hub.md) | Add a project and handle the regular checks |
| A maintainer planning a web app for a skill | [Feature lists](../feature-lists.md) | List a skill's features once and check the skill, its install zip and its app against the list |
| A maintainer of an app that calls Claude | [Shared Claude models](../shared-models.md) | Use the same models in every app and act before a model's end date |

## How the pieces fit

```mermaid
flowchart LR
    P["You"] --> S["<b>dougdevitre.org</b><br/>Find a project"]
    S --> K["<b>Skills</b><br/>Work inside Claude"]
    S --> A["<b>Apps and games</b><br/>Open in a browser"]
    H["<b>access-to</b><br/>This repo: the hub"] -->|"builds"| S
    H -->|"shares rules and checks"| R["<b>Project repos</b><br/>One for each tool"]
    R -->|"publish"| K
    R -->|"publish"| A

    style P fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style S fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style H fill:#3E4C6B,stroke:#1A1A1A,color:#fff
    style R fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style K fill:#4F6F3A,stroke:#1A1A1A,color:#fff
    style A fill:#4F6F3A,stroke:#1A1A1A,color:#fff
```

For the full list of projects and their status, see the [project directory](../../README.md#project-directory).
