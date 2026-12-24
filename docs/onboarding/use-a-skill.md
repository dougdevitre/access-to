# Use a skill

Add an Access To skill to Claude and try it with a made-up example. A skill is a small file that teaches Claude a special task. You do not need to code.

> [!IMPORTANT]
> **Educational information only.** Access To is not legal, medical, mental health, financial or safety advice, and using it creates no professional relationship. **In danger now? Call 911. For crisis support, call or text 988.** Confirm anything important with the official source or a licensed professional. Read the full [disclaimer](../../DISCLAIMER.md).

## The path

```mermaid
flowchart TD
    A["<b>1. Download</b><br/>Get the zip file.<br/>Do not open it."] --> B["<b>2. Turn on files</b><br/>Settings, then Capabilities"]
    B --> C["<b>3. Upload</b><br/>Plugins, then Add,<br/>then Upload plugin"]
    C --> D["<b>4. Try it</b><br/>Use a made-up example"]
    D --> E{"Is the answer<br/>important?"}
    E -->|"Yes"| F["Check it with the<br/>official source"]
    E -->|"No"| G["Keep going"]
    F --> G

    style A fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style B fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style C fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style D fill:#2D5A7B,stroke:#1A1A1A,color:#fff
    style E fill:#1A1A1A,stroke:#1A1A1A,color:#fff
    style F fill:#8A5A44,stroke:#1A1A1A,color:#fff
    style G fill:#4F6F3A,stroke:#1A1A1A,color:#fff
```

## Steps

You need a computer and a Claude account. The free plan works.

1. Pick a skill from the list below. Its zip file downloads. Do not open or unzip it.
2. Sign in to Claude. Open **Settings**, then **Capabilities**. Turn on **Code execution and file creation**.
3. Select **Plugins** in the sidebar. Select **Add**, then **Upload plugin**. Choose the zip file.
4. Find the skill under **Your plugins**. Make sure its switch is on.
5. Start a new chat and name the skill. For example: "Use the Access to Jobs skill to help a made-up person plan a job search."

Do you still see **Customize** in the sidebar? Select **Customize**, then **Skills**, then the plus sign. Choose **Create skill**, then **Upload a skill**.

## Skills you can install

| Skill | Helps with |
|:------|:-----------|
| [Business](https://github.com/dougdevitre/access-to-business/releases/download/skill-latest/access-to-business.zip) | Starting a business in Missouri |
| [Education](https://github.com/dougdevitre/access-to-education/releases/download/skill-latest/access-to-education.zip) | Lesson plans and Missouri K-12 standards |
| [Experts](https://github.com/dougdevitre/access-to-experts/releases/download/skill-latest/access-to-experts.zip) | Turning a method into guided steps |
| [Health](https://github.com/dougdevitre/access-to-health/releases/download/skill-latest/access-to-health.zip) | Health coverage and benefits |
| [Housing](https://github.com/dougdevitre/access-to-housing/releases/download/skill-latest/access-to-housing.zip) | Housing markets and fair housing rules |
| [Jobs](https://github.com/dougdevitre/access-to-jobs/releases/download/skill-latest/access-to-jobs.zip) | Job search and training programs in Missouri |
| [Peace](https://github.com/dougdevitre/access-to-peace/releases/download/skill-latest/access-to-peace.zip) | Calming conflict and preparing for mediation |
| [Safety](https://github.com/dougdevitre/access-to-safety/releases/download/skill-latest/access-to-safety.zip) | Safety planning and crisis resources |
| [Seniors](https://github.com/dougdevitre/access-for-seniors/releases/download/skill-latest/access-for-seniors.zip) | Connection and services for older adults |
| [Services](https://github.com/dougdevitre/access-to-services/releases/download/skill-latest/access-to-services.zip) | Benefits and community programs |

Some skills also have a web app. It opens in a browser, and you do not need Claude to use it. Some projects are not skills at all. They open in a browser too. The [project directory](../../README.md#project-directory) shows which is which: look for a "web app" or "live" link.

## Stay safe

- Leave out names, case numbers, addresses and other details that identify a person.
- A skill can be wrong or out of date. It cannot decide if someone qualifies for a program. The program office decides.
- On a shared computer, sign out when you finish.

## If something goes wrong

| What you see | What to try |
|:-------------|:------------|
| The upload fails | Download it again. Do not open the zip. |
| You have a folder, not a zip | Download it again. Do not double-click it. |
| The skill does not answer | Check its switch. Then name the skill in your chat. |
| There is no Add button at work | Ask your organization's owner to allow skills. |

**Next:** [bring it to your team](run-a-pilot.md), or [tell us what to fix](contribute.md).
