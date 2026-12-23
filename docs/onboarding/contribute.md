# Contribute

Send your first change. You can fix a typo, improve a skill or suggest a new project. For the full rules, read [CONTRIBUTING.md](../../CONTRIBUTING.md).

> [!IMPORTANT]
> **Educational information only.** Access To is not legal, medical, mental health, financial or safety advice, and using it creates no professional relationship. **In danger now? Call 911. For crisis support, call or text 988.** Confirm anything important with the official source or a licensed professional. Read the full [disclaimer](../../DISCLAIMER.md).

## Find the right repo

```mermaid
flowchart TD
    Q{"What do you want<br/>to change?"}
    Q -->|"What a skill says or does"| A["<b>That project's repo</b><br/>Edit SKILL.md there"]
    Q -->|"The website or these guides"| B["<b>access-to</b><br/>This repo"]
    Q -->|"The project list"| C["<b>access-to</b><br/>Edit repos.json, then<br/>run render-hub.sh"]
    Q -->|"The safety notice"| D["<b>access-to</b><br/>Open an issue first"]
    Q -->|"A whole new project"| E["<b>access-to</b><br/>Open a New Pillar issue"]

    style Q fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style A fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style B fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style C fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style D fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style E fill:#2D5A7B,stroke:#1A1A1A,color:#fff
```

No code? [Open an issue](https://github.com/dougdevitre/access-to/issues/new/choose) and say what you saw and what you expected. Leave out details about real people.

## Send a change

```mermaid
sequenceDiagram
    actor You
    participant Fork as Your fork
    participant Hub as access-to
    participant Checks as Automatic checks
    You->>Fork: Fork, clone and make a branch
    You->>Fork: Make one change and test it
    You->>Hub: Open a pull request
    Hub->>Checks: Run tests, link and config checks
    Checks-->>You: Pass, or show what to fix
    Hub-->>You: Maintainer reviews
    Hub->>Hub: Merge
```

```bash
# Replace YOUR-USERNAME with your GitHub name
git clone https://github.com/YOUR-USERNAME/access-to.git
cd access-to
git checkout -b fix/short-name

# Make your change, then run the same checks the hub runs
npm ci
npx jest --ci
.github/scripts/validate-config.sh .github/config
.github/scripts/render-hub.sh --check

git add -A
git commit -m "Say what changed and why"
git push origin fix/short-name
```

Then open a pull request on GitHub. Say what changed, why, and which pages it affects.

## Four things to know first

1. **Do not edit generated parts by hand.** Anything between `BEGIN GENERATED` and `END GENERATED` comes from the config files. Change the config, then run `.github/scripts/render-hub.sh`.
2. **Do not reword the disclaimer in a project repo.** The wording lives in this repo, in `.github/disclaimer/`, and is copied out.
3. **Keep the site simple.** Plain HTML, CSS and JavaScript. No frameworks.
4. **Show your source.** Link the official page for any law, program or phone number, and give the date you checked it.

## A good first change

- Fix a typo or a broken link
- Make a sentence easier to read
- Report a phone number or program that changed, with the official link

**Next:** read the [skill guide](../../SKILL-GUIDE.md) to write or improve a skill.
