<br />
<p align="center">
  <img src="images/strideai-icon.png" alt="StrideAI" width="96" />
</p>

<h3 align="center">StrideAI - open source AI assistant for Azure DevOps</h3>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><img src="https://img.shields.io/visual-studio-marketplace/v/strideai.strideai?label=version" alt="Version" /></a>
  <a href="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml"><img src="https://github.com/strideaidev/StrideAI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/strideaidev/StrideAI/commits/main"><img src="https://img.shields.io/github/commit-activity/m/strideaidev/StrideAI" alt="Commit activity" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT licence" /></a>
</p>

<p align="center">
  <a href="https://aistride.dev"><b>Website</b></a> ·
  <a href="https://marketplace.visualstudio.com/items?itemName=strideai.strideai"><b>Install</b></a> ·
  <a href="https://aistride.dev/docs/"><b>Docs</b></a>
</p>

<p align="center">
  <b>English</b> |
  <a href="docs/readme/README.de.md">Deutsch</a> |
  <a href="docs/readme/README.fr.md">Français</a> |
  <a href="docs/readme/README.es.md">Español</a> |
  <a href="docs/readme/README.it.md">Italiano</a> |
  <a href="docs/readme/README.pt.md">Português (Brasil)</a> |
  <a href="docs/readme/README.pl.md">Polski</a> |
  <a href="docs/readme/README.cs.md">Čeština</a> |
  <a href="docs/readme/README.tr.md">Türkçe</a> |
  <a href="docs/readme/README.ru.md">Русский</a> |
  <a href="docs/readme/README.ja.md">日本語</a> |
  <a href="docs/readme/README.ko.md">한국어</a> |
  <a href="docs/readme/README.zh.md">中文（繁體）</a>
</p>

StrideAI is an AI teammate that lives inside Azure DevOps. Ask in plain language and it reads your work items, sprints, code, pull requests, pipelines, test plans, and wiki, answers with tables and charts, and does the work for you. Nothing changes until you approve it on a card.

It runs entirely in your browser with **your own models**: Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic Claude, any OpenAI-compatible API, or a model on your own machine. There is **no StrideAI server**, no account, and no telemetry: your browser talks only to your Azure DevOps and to the model endpoints your administrator approved.

![StrideAI: your AI teammate inside Azure DevOps](images/overview/banner.png)

## What it does

- **Stand-ups and sprint health in seconds**: what each person finished, what is in progress, what is blocked, and who is over capacity.
- **Better work items with less typing**: break stories into estimated tasks, write acceptance criteria and test cases, rewrite with the differences marked.
- **Pull request reviews**: findings by severity with file and line, checked against the linked work item, plus a risk level at no AI cost.
- **Pipelines and security**: find out why a run failed, see open vulnerabilities and exposed secrets, and run review, release notes, and security checks as pipeline tasks with your own model.
- **Charts, timelines, and documents**: burnup, cumulative flow, forecasts, roadmaps, diagrams, and wireframes, pinned to Boards or exported in your template.
- **Delivery you can see**: on every work item, the pull requests, builds, and environments a change reached, a delivery track from Shaped to Done, what changed since your last visit, and *Implement* to open a draft pull request after your approval.
- **Testing on the work item**: test progress and history, run tests and record results, and a test summary report as a Word document for audits.
- **Team health without AI guesswork**: maturity scores for a team, area, or product, and where the real hours went, on hub pages and dashboard widgets.
- **Quality & roles**: visual reports for QA, Product Owners, Scrum Masters, managers, and Release Train Engineers, built from your project data.
- **Sprint and board helpers without AI**: sprint goals, quick sums of a selection, task templates, checklists with Definition of Ready and Done, similar items, a Tags page to merge look-alike tags, and wall board cards to print.
- **Works where you work**: Azure DevOps Services and Azure DevOps Server 2020 and later, in the 13 languages Azure DevOps offers.

| Stand-up and sprint health | Plan the work inside a work item |
| --- | --- |
| ![Stand-up report with progress, capacity per person, and items that need attention](images/overview/standup.png) | ![Breaking a user story into estimated tasks from the work item form](images/overview/workitem.png) |
| **Review pull requests** | **Why this answer** |
| ![Pull request review with findings by severity](images/overview/review.png) | ![Why this answer panel: the model, the skills loaded, and the steps taken](images/overview/why-panel.png) |

The full tour, with every feature and screenshot, is in the [Marketplace description](overview.md).

## Get started

1. Install StrideAI from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) into your organization. For Azure DevOps Server, download the `.vsix` from [Releases](https://github.com/strideaidev/StrideAI/releases/latest) (the same file as on the Marketplace, with its SHA-256 checksum) and upload it to your server. To build and publish your own private copy under your own publisher instead, follow [Publish StrideAI privately](docs/self-publishing.md).
2. A Project Administrator opens **Project settings > StrideAI**, adds a model connection (Azure OpenAI, Microsoft Foundry, OpenAI, Anthropic, any OpenAI-compatible API, or a [local model](docs/local-models.md)), selects **Test models**, then **Save**.
3. Open **StrideAI > Chat** in the project menu, or the **StrideAI** tab on any work item or pull request, and ask: _"Prepare today's stand-up"_.

The [documentation](https://aistride.dev/docs/) covers requirements, permissions, pipeline tasks, and administration.

## Supported models

Bring your own model and key; StrideAI ships with neither. Any model with tool (function) calling works:

| Provider | Example models | Where it runs |
| --- | --- | --- |
| Azure OpenAI / Microsoft Foundry | `gpt-4.1`, `gpt-5`, `o4-mini`, model router, Claude in Foundry | Your Azure subscription |
| OpenAI | `gpt-4.1`, `gpt-4.1-mini`, `gpt-5` | OpenAI's cloud |
| Anthropic Claude | `claude-sonnet-4-5`, `claude-haiku-4-5` | Anthropic's cloud |
| OpenAI-compatible API | OpenRouter (Gemini, Mistral, Llama…), LiteLLM, vLLM | The gateway or server you choose |
| Local runtime | Ollama, LM Studio (`llama3.1`, `qwen2.5`) | Your own computer |

All of them work on Azure DevOps Services and Azure DevOps Server. Endpoints, pipeline task support and where keys are kept: [docs/models.md](docs/models.md).

## Privacy and security

- Your browser talks only to your Azure DevOps and to the model endpoints your administrator approved. Check it yourself in the browser's Network tab.
- StrideAI sees only what the signed-in person can see, and every change waits for that person's approval.
- Secrets such as access tokens, keys, and connection strings are replaced with a placeholder before anything is sent to a model.
- Which providers and models work, and where keys are kept: [docs/models.md](docs/models.md).
- Personal model keys are stored in each person's own extension data, never visible to others.

![StrideAI architecture: the StrideAI pages in each person's browser and the pipeline tasks on your agents talk only to Azure DevOps and to the model endpoints you approve](docs/images/architecture.png)

[How a chat request and a pipeline task run flow](docs/images/flows.png) step by step, and [docs/architecture.md](docs/architecture.md) for the layers. The SVG sources are next to them in [docs/images](docs/images).

[SECURITY.md](SECURITY.md) describes the threat model and how to report a vulnerability.

## Develop

You need Node.js 24 and npm 11.

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the exact dependency versions from package-lock.json |
| `npm run check` | Typecheck, lint, formatting, unit tests, and build: the same checks as CI |
| `npm test -- skills i18n` | Runs only the named test suites from [test/unit](test/unit) |
| `npm run build` | Builds the extension into `dist/` and the pipeline tasks into `taskdist/` |
| `npm run package:dev` | Builds a private test package (`strideai-free-dev`) into `out/` |
| `npm run images` | Shrinks new screenshots under `images/` to about a third of their size (needs `pngquant`); the package check fails when images outgrow their budget |
| `npm run own-publisher -- --publisher <id>` | Moves the extension to your own Marketplace publisher ([guide](docs/self-publishing.md)) |

[docs/architecture.md](docs/architecture.md) explains how the code is organised: the agent loop, tools and skills, guardrails, and the layers. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request.

## Licence

StrideAI is free and open source under the [MIT licence](LICENSE).
