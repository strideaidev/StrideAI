# AI teammates and playbooks

An AI teammate is StrideAI with a role your team wrote. It is AI, not a person: asking one never messages, assigns or notifies anyone, it works with the asking person's AI model and Azure DevOps permissions, and every change waits for approval. The product shows each one with an **AI** mark and calls the feature **AI teammates**; the files and folders below keep their names.

StrideAI reads two kinds of Markdown files. Write them in **Settings → AI teammates** (kept in the project, no repository needed, works on Azure DevOps Services and Server alike), or keep them in a `.strideai` folder at the root of your repositories (default branch only). Both use the same format; files written in Settings win when a repository has the same ID.

| File                               | What it is                                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| `.strideai/agents/<id>/agent.md`   | A **teammate**: a role with its own instructions, optional tool limits, and skills it always has.   |
| `.strideai/skills/<id>/skill.md`   | A **playbook**: instructions StrideAI loads when a question needs them, like one of its own skills. |

`<id>` is the folder name: lower-case letters, digits, and dashes. A single file `.strideai/agents/<id>.md` works too.

Because the files live in Git, they are reviewed in pull requests, versioned, and easy to share between projects or on GitHub. Changes appear in StrideAI as soon as they are on the default branch (the branch head is checked at most once a minute; **Settings → Teammates → Read again** reads at once).

A ready-to-copy set is in [examples/.strideai](../examples/.strideai).

## agent.md

```markdown
---
name: Product Owner
description: Keeps the backlog valuable, ordered, and ready for the team
tools: read-only
skills: [backlog, sprints, story-splitting]
language: English
---

You help the product owner keep a backlog the team can act on.

- Start from the outcome. Ask what changes for the user once the item is done.
- Prefer small, independent stories; offer to split anything with more than five acceptance criteria.
```

| Field         | Meaning                                                                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Shown on the chip above the message box and on every answer. Defaults to the folder name.                                                                                                                                                                                 |
| `description` | One line, shown as the chip's tooltip and sent to the model.                                                                                                                                                                                                              |
| `tools`       | Optional. A list of tool names the teammate may use, or `read-only` for every tool that doesn't change Azure DevOps. Without it the teammate has every tool the person may use. The project's Safety settings always apply first; a teammate can only narrow them further. |
| `skills`      | Optional. Built-in skills (`sprints`, `estimation`, `safe`, `backlog`, `charts`, `documents`, `queries`, `tests`, `pullrequests`, `code`, `pipelines`, `wiki`, `security`) and playbook IDs loaded for every question to this teammate.                                   |
| `language`    | Optional. The language the teammate answers in unless the person asks otherwise.                                                                                                                                                                                          |
| `on`          | Optional. StrideAI Watch finding kinds this teammate takes on (`pipelineFailures`, `pipelineSlower`, `bugInflow`, `bulkEdits`, `bulkCloses`, or `watch` for all). New Watch chats with such findings start with this teammate, so the team's own SRE or release playbook answers first. |
| `duties`      | Optional. Jobs the teammate does on its own, one per line: `every hour\|day\|week \| sprint current \| query <name or path> \| wiql SELECT … \| ids 1, 2 \| what to do`. See [Duties](#duties) below.                                                                            |

The body is the teammate's instructions (up to 12,000 characters). They are added to StrideAI's own rules and never replace them: approvals, Safety settings, secret redaction, and treating work item content as data all still apply.

## Duties

A duty is a job the teammate does without being asked. Each line has three parts separated by `|`: how often, which items, and what to do.

```yaml
duties:
  - every day | sprint current | Find the stories without acceptance criteria and draft testable Given/When/Then criteria for each
  - every week | query Shared Queries/Open bugs | Find likely duplicates and say which to keep
  - every hour | wiql SELECT [System.Id] FROM WorkItems WHERE [System.State] = 'New' AND [System.Tags] CONTAINS 'customer' | Summarise the customer impact in a comment
```

- **How often:** `every hour`, `every day`, or `every week`, counted from the last start.
- **Which items:** `sprint current` (the current sprint of the person's first team), `query <name or path>` (a saved query), `wiql SELECT …` (a read-only query), or `ids 1, 2, 3`. At most 60 items per run.
- **What to do:** one or two sentences, as you would type them in the chat. The teammate's instructions, skills, and tool limits apply.

Duties appear in the hub's **Desk** panel with their last run, the next due time, a **Run now** button, and a link to each result. They run in the browser of whoever has a StrideAI page open, with that person's model and permissions, one at a time, and only one browser claims a run. Every change a duty wants to make arrives as an approval in the result chat; nothing is applied on its own. When nobody has StrideAI open, nothing runs: for unattended work, schedule the StrideAI Watch and Checks pipeline tasks.

## skill.md

```markdown
---
name: Story splitting
description: How to split a large story into small, independently valuable ones
match: [split, "too big", slice, estimat*]
tools: [save_wiki_page]
---

When a story is too large, split it along workflow steps first, then business rules, then data variations…
```

| Field         | Meaning                                                                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Shown in Settings. Defaults to the folder name.                                                                                                                                     |
| `description` | One line; this is what the model reads in the skill catalog to decide whether to load the playbook.                                                                                 |
| `match`       | Optional. Words that load the playbook with the question, so no extra round trip is needed. Whole words, case-insensitive; a trailing `*` matches the rest of the word.             |
| `tools`       | Optional. Tools the playbook adds while it is loaded, so a playbook can bring the wiki or query tools with it.                                                                       |

A playbook loads in three ways: a question contains one of its `match` words, the model asks for it with `load_skills` (its ID is `playbook:<id>`), or a teammate lists it under `skills`. Once loaded, it stays for the rest of the chat. A playbook can't use the name of a built-in skill.

## Writing them in the wiki

Teams that don't work in Git keep teammates in the project wiki: a page under `/StrideAI/Teammates/<Name>` is a teammate, a page under `/StrideAI/Playbooks/<Name>` is a playbook (the folder is a setting). The page is the same Markdown as above; start it with a ```yaml block instead of `---` lines so the wiki editor shows it as code:

````markdown
```yaml
name: Product Owner
description: Keeps the backlog valuable, ordered, and ready
skills: [backlog, sprints]
duties:
  - every day | sprint current | Find the stories without acceptance criteria and draft them
```

You help the product owner keep a backlog the team can act on.
````

The page title becomes the ID (`Product Owner` → `product-owner`). The **AI teammates** page in the hub creates such pages from a role template with a form, and its Edit link opens the page.

## Writing them in Settings

**Settings → AI teammates → AI teammates and playbooks of this project**: project administrators add a teammate or a playbook from a template, import a `.md` file, or edit an existing one. The editor runs the same checks as the loader while you type (invalid ID, unknown tool, missing instructions, a playbook named like a built-in skill) and saves only when the file parses. Saved files apply to new messages right away for everyone in the project. Members see the list read-only and can download any file; **Download as .md** gives you the file to commit to a repository later.

Files written in Settings are stored in the project's extension data, so they stay in your Azure DevOps organization or server. They are identified as `StrideAI` in the source column and win over a repository file with the same ID.

## Which repositories are read

**Settings → AI teammates** (Project Administrators) lists the repositories to read, one per line; empty means every repository in the project (up to 25). When two repositories define the same ID, the first repository in the list wins (alphabetical order when the list is empty), and the other file is reported under *Files that need attention*. The tab also shows every loaded teammate and playbook with its file and commit, and every problem found while reading: unknown tools, missing playbooks, empty files, and so on.

## Choosing a teammate

Above the message box, chips show **StrideAI** and every teammate. Pick one before writing, or switch in an existing chat; the chat remembers it, and each answer shows the teammate's name next to the model. Shared chats always use StrideAI itself.

## Limits

- 30 teammates and 50 playbooks per repository, 25 repositories.
- 60,000 characters per file, 12,000 of instructions kept.
- Files are read from the default branch only, and only from `.strideai/agents` and `.strideai/skills`.

## Security notes

Anyone who can merge to a repository's default branch can change what a teammate tells the model. Treat `.strideai` like code: protect the branch, review changes, and remember that teammate files can only narrow what StrideAI may do, never widen it. Administrators can turn the feature off in **Settings → Teammates** or limit it to one trusted repository.
