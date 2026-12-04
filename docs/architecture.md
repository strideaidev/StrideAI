# How StrideAI works

A tour of the code for contributors. For what StrideAI does, see the [README](../README.md) and the [Marketplace description](../overview.md); for the threat model, see [SECURITY.md](../SECURITY.md).

## The big picture

StrideAI is static files that Azure DevOps serves into a sandboxed frame. The pages in each person's browser and the pipeline tasks on your agents talk to two kinds of hosts only: Azure DevOps, with the person's or the pipeline's own token, and the model endpoints a Project Administrator approved. Inside the browser the code is layered, and imports point one way only (see [In the browser](#in-the-browser)).

![StrideAI architecture: where StrideAI appears in Azure DevOps, the code layers in the browser, Azure DevOps, the model endpoints, the pipeline tasks, and where data and tokens go](images/architecture.png)

How a chat question that reads and changes a work item flows, and how the StrideAI Review task runs on a pull request:

![Sequence diagrams of a chat request and a pipeline task run](images/flows.png)

The SVG sources ([architecture.svg](images/architecture.svg), [flows.svg](images/flows.svg)) are kept for editing.

## Quality & roles

Open **Quality & roles** in the project navigation or chat sidebar. Its seven tabs build deterministic visual reports directly from project evidence, without requiring a model:

| Pack | Visual evidence |
| --- | --- |
| QA Quality | Feature/layer coverage matrix, review queue, approved case review and audited feature sign-off |
| QA insights | Failure clusters, observed flaky candidates, bug triage, regression selection and exploratory charters |
| Product Owner | Release readiness, criterion/evidence review, optional outcome fields and demo digest |
| Scrum Master | Scope/capacity/WIP risks, impediments, retrospective facts and stand-up brief |
| Manager | Epic forecast ranges, explicitly scoped engineering measures, steward quality history and ageing |
| RTE | Next-PI readiness, dependency heatmap, mapped predictability and system-demo evidence |
| Pipeline quality | Steward history, published failures, review backlog and regression evidence |

Use the analysis selector and enter the requested item IDs/pipeline/PI. Acceptance review and exploratory charters need one item ID. The AI explanation button is optional; write actions always open an approval. Review/sign-off support live work-item Undo, including partial review failures; the historical wiki audit is intentionally retained.

**Controls:** every role pack is free and runs in the browser. Settings > Features hides each role area independently for this project.

Coverage means linked cases, not code coverage or proof of execution. Missing outcomes, historical cohorts, mappings, capacity or business values remain unknown. Forecast bands are observed-pace scenarios, not confidence probabilities. Engineering metrics require a deliberately selected deployment pipeline; ordinary CI success is not evidence of production deployment. Trend samples must come from one explicitly selected steward pipeline. Reports disclose bounded samples and formulas.

## Read-only pipeline quality

`StrideAITestPlan@0` retains its existing default behavior. Opt into `qualityReports: true` to publish a `StrideAIQuality` JSON artifact and Markdown summary after steward processing, or use `qualityOnly: true` to skip **all** plan/case/suite/wiki/model writes. Read-only WIQL and work-item batch queries still use HTTP POST.

Inputs: `qualityPipeline` (definition ID; defaults to the current pipeline), `qualityRuns` (2–20, default 5), `qualityFail` (default false), optional `escapedBugTags` (explicit project taxonomy; empty is unknown).

Outputs: `QualityGate` (`passed`, `failed`, `unknown`), `NeedsReview` and `FlakyCandidates`. An enabled `qualityFail` fails both failed and unknown gates. Pass requires a nonempty snapshot no older than 48 hours, a known change window, complete published outcome samples, no coverage gaps/review backlog/failures/flaky candidates. Missing results, continuation pages, truncation or stale evidence cannot pass. This does not execute tests, certify every case ran, generate executable test code, or post reminders to work items. Review counts cover current tagged project cases, not merely one artifact cohort. Escaped-bug snapshots count explicitly tagged Bugs, not inferred production incidents.


```mermaid
flowchart LR
  UI[chatApp.tsx chat] --> Router[router.ts picks model]
  UI --> Skills[skills.ts picks tools]
  Skills --> Prompt[prompt.ts system prompt]
  Prompt --> Client[chatClient.ts]
  Client -->|HTTPS| Model[(Azure OpenAI, OpenAI, Anthropic, compatible)]
  Model -->|tool calls| Agent[agent.ts and toolRegistry.ts]
  Agent -->|REST| ADO[(Azure DevOps)]
  Agent --> Cards[resultCard.tsx cards]
  Agent -->|writes| Approval[approval card] --> ADO
```

1. **Model choice.** [router.ts](../src/assistant/router.ts) sends lookups to a fast model and reviews, plans, and writing to a capable one, without an extra model call.
2. **Skills.** Each request sends only the core tools (work items and queries) plus the skills the question needs, such as pipelines, SAFe, or charts. [skills.ts](../src/assistant/skills.ts) chooses them from the question's words in all 13 interface languages and from the tools the chat already used. The model loads any other skill with `load_skills`, much like reading a `SKILL.md`. Playbooks from the team's repositories (`.strideai/skills/*/skill.md`) join the catalog as `playbook:<id>`. A plain question costs about 4,700 tokens instead of about 18,600.
3. **Tools.** Every tool belongs to a `ToolModule` ([toolkit.ts](../src/assistant/toolkit.ts)) with its tool definitions, its write tools and the kind of change each makes, a label for each call, and how to run them. The core modules live in [src/assistant/tools](../src/assistant/tools) (work items, sprints, code, notes, tests, pull requests, pipelines, and more) and each feature's module in its folder; [toolRegistry.ts](../src/assistant/toolRegistry.ts) lists them, and [agent.ts](../src/assistant/agent.ts) only sends each call to its module. A core module is two files: [tools/definitions](../src/assistant/tools/definitions) holds what the model sees (definitions, labels, the write list) and loads with the page, and the file of the same name in `tools` holds the code, which [lazyModule.ts](../src/assistant/lazyModule.ts) downloads the first time one of its tools runs (the chat starts that download when a turn begins). A download that fails is tried once more, then the tool answers with a clear error and the next call downloads again. Parts that start-up code also needs (approval cards, undo, backlog cards) live in [tools/shared.ts](../src/assistant/tools/shared.ts); [test/unit/firstUse.test.ts](../test/unit/firstUse.test.ts) fails if anything outside the tool files imports a core tool's code directly. Read tools run immediately, up to four at a time. Write tools run only after the user approves them on a card.
4. **Results.** Tool results come back as JSON. Each feature exports a `CardModule` that renders its tools' results as tables, charts, and boards, and [resultCard.tsx](../src/chat/resultCard.tsx) picks the card, so the model only writes a short summary.

## Source layout

| Folder | What's in it |
| --- | --- |
| `src/entries` | One entry per kind of page: `chat.tsx` (hub, settings, work item and pull request tabs), `boards.tsx`, and `widget.tsx` (dashboard widgets and their configuration) |
| `src/assistant` | The model loop: `agent.ts` (sends each tool call to its module), `prompt.ts` (system prompt and project facts), `toolkit.ts` (what every tool needs), `toolRegistry.ts`, `tools/` (the core tools by area), `skills.ts`, `router.ts`, `chatClient.ts`, `conversations.ts` |
| `src/chat` | The chat UI: `chatApp.tsx` (the chat page and agent loop), `chatSidebar.tsx`, `chatWelcome.tsx`, `turns.tsx` (messages and tool steps), `approvalCard.tsx`, composer, Markdown, Explore, `resultCard.tsx`, `cards.tsx` (the card building blocks every feature uses), the core cards by area (`cardsWorkItems.tsx`, `cardsPullRequests.tsx`, and so on), and charts |
| `src/features/<name>` | One folder per feature: boards, documents, governance, metrics, poker, pull requests, SAFe, security, shared chats, teammates, timeline, usage, watch. Each holds its pure logic (`poker.ts`), its tools (`toolsPoker.ts`), and its cards (`cardsPoker.tsx`) |
| `src/settings` | The settings page (`settings.tsx`), one file per card (`usageCard.tsx`, `teamLimits.tsx`, `promptsCard.tsx`, `memoryCard.tsx`, and more), the pure draft helpers (`sharedDraft.ts`), and the shared settings store |
| `src/platform` | Azure DevOps and the browser host: `ado/` (REST, one module per area such as `workItems.ts`, `git.ts`, and `builds.ts`; `core.ts` holds the connection and the API version fallback for Azure DevOps Server), `cache.ts`, `extensionData.ts`, `host.ts`, `online.ts`, `theme.ts` |
| `src/lib` | Small helpers with no app imports: `errors`, `dates`, `async`, `base64`, `safeUrl`, `zip`, `diff`, `clipboard` |
| `src/i18n.ts`, `src/locales` | Language runtime and dictionaries (`en.ts` is the source; the others load on demand) |
| `tasks/` | Pipeline tasks (review, release notes, security and backlog checks, Watch) |

Pure logic (`metrics.ts`, `timeline.ts`, `safe.ts`, `security.ts`, `skills.ts`, and similar) has no React or SDK imports and is covered by the unit tests. UI files only render and call those modules.

## Guardrails

Every change goes through [guardrails.ts](../src/assistant/guardrails.ts) before and after the approval card:

1. **Offered.** Tools whose kind of change the project turned off, or that need a StrideAI manager, are left out of the request, so the model can't propose them.
2. **Proposed.** A call to a blocked tool is answered at once with why, so it never reaches a card.
3. **Shown.** `assessRisk` gives the card its level (low, medium, high), its reasons, and whether it can be undone or not; `readsBefore` lists what the model read before proposing it.
4. **Approved.** High-risk changes need the confirmation word when the project asks for it. On approval, the policy and the per-person hourly limit are checked again, and [undo.ts](../src/assistant/undo.ts) takes a snapshot of what the change will overwrite.
5. **Undone.** Undo puts back only the fields or page the change set, and only where nobody changed them since.

## Secrets

[redact.ts](../src/assistant/redact.ts) replaces secrets with a placeholder in every request before it leaves the browser: the code scan's secret rules, a few more for tokens people paste (Azure DevOps PATs, bearer and basic headers, passwords in URLs, Entra client secrets), and the project's own rules from Settings > Safety. What a person types is stored with secrets already hidden, so they don't reach the history or a shared chat either. Each secret is counted once, when its text enters the chat, in the person's monthly usage.

## Teammates and playbooks

Teams define their own roles in Settings (stored per project in the `strideai-teammates-<project>` extension data collection, [libraryStore.ts](../src/features/teammates/libraryStore.ts), edited with [libraryEditor.tsx](../src/features/teammates/libraryEditor.tsx)) or in Git: `.strideai/agents/<id>/agent.md` gives StrideAI a persona, optional tool limits, and skills it always has; `.strideai/skills/<id>/skill.md` is a playbook the model loads like a built-in skill. [features/teammates/spec.ts](../src/features/teammates/spec.ts) parses the front matter and validates tool names, [loader.ts](../src/features/teammates/loader.ts) reads the default branch of the chosen repositories (cached per commit), `registerPlaybooks` in [skills.ts](../src/assistant/skills.ts) adds the playbooks to the catalog, and [prompt.ts](../src/assistant/prompt.ts) appends the teammate's instructions after StrideAI's own rules. A teammate's `tools` list is intersected with the Safety settings, so a file can narrow what the model may do but never widen it. The format is documented in [docs/teammates.md](docs/teammates.md); a starter pack is in [examples/.strideai](examples/.strideai).

## Intake

[src/features/intake](../src/features/intake) turns raw material into work items in two model-driven steps. `ask_intake_questions` shows the model's clarifying questions as a form; the answers go back as a normal message. `draft_work_items` cleans the model's hierarchy ([intake.ts](../src/features/intake/intake.ts): unique refs, parents that exist and don't loop, types checked against the project, fit clamped) and renders the draft board. The board edits locally and, on **Create**, calls `CardActions.propose("create_work_items", …)`: the chat appends a synthetic tool call and a pending approval, so the same approval card, guardrails, activity log, and undo apply as for a model proposal. Documents (`.docx`, `.pdf`, `.vtt`, `.srt`, `.md`, `.txt`, `.csv`, up to 10 MB) attach in the composer; [documents.ts](../src/features/intake/documents.ts) extracts text in the browser (Word via the zip reader, PDF via pdf.js loaded on demand and run on the page's thread, transcripts as one line per speaker turn), redaction runs before storing, and `compactForRequest` sends the full text with recent messages and only the names for older ones.

Attached files are untrusted. [documentSafety.ts](../src/features/intake/documentSafety.ts) removes invisible characters (zero-width, bidi controls, tag characters), and the Word and PDF readers drop hidden, tiny, and deleted text. Each document gets a random fence when attached, and the model sees its text only between `<<<fence>>>` and `<<<end fence>>>`, with a flag when `findSuspicious` found passages addressed to an AI. While `documentsInPlay` returns anything, the chat offers the model no write tool and refuses one it asks for (`DOCUMENT_WRITE_BLOCKED`); changes go through the draft board. `draft_work_items` checks every item's evidence against the attached text with `evidenceInSource`; items whose quote isn't there are marked unverified, capped at fit 30, and start unselected.

## Bulk Run and Discovery

[src/features/bulk](../src/features/bulk): `plan_bulk_run` reads the items and records which fields, comments, and tags the run may touch (per page, keyed by `runId`); `review_bulk_run` keeps only changes within that plan for items of that run and renders the dry-run table; `apply_bulk_changes` is a write tool applying per-item patches (tags merged against the current value, comments posted) — risk and undo treat it like `update_work_items`. [src/features/discovery](../src/features/discovery): `explore_topic` cleans the model's known/assumed/open questions into a card that hands selected questions to Intake and saves the list to the wiki.

## Grounding sources (Knowledge)

[src/features/grounding](../src/features/grounding): administrators list wiki paths and repository folders (`SharedSettings.grounding`); [sources.ts](../src/features/grounding/sources.ts) reads the pages (sub-pages included) and text files on the default branch, [grounding.ts](../src/features/grounding/grounding.ts) chunks them along headings and ranks passages with BM25, and `search_sources` returns the best passages with links. The index lives in memory for ten minutes per page and is rebuilt when the settings change; wiki pages come from the wiki index below, so no request per page. The system prompt tells the model to search the sources first when they exist, and the wiki skill carries the "interview first" guidance for SOP-like documents.

## AI wiki search

[src/features/wikiSearch](../src/features/wikiSearch): `search_wiki` searches the content of every page of the project wiki inside the browser, with no Search service, blob storage, or external index. [wikiIndex.ts](../src/features/wikiSearch/wikiIndex.ts) reads the wiki as the Git repository it is: one request lists every `.md` file with its blob ID, pages whose blob didn't change are kept from the last index in IndexedDB (`platform/cache.ts`, stamped with the branch commit), and only new or edited pages are read, six at a time. The branch head is checked at most once a minute, so repeated searches make no request at all; the hub warms the index a few seconds after it opens ([warm.ts](../src/features/wikiSearch/warm.ts)). [semantic.ts](../src/features/wikiSearch/semantic.ts) adds the AI part when administrators pick an embedding model under Settings → Knowledge (`grounding.embedding`, any OpenAI-compatible connection, `embedTexts` in `chatClient.ts`): passages are embedded in batches, shortened to 512 dimensions when the model allows, quantized to one byte per dimension ([vectors.ts](../src/features/wikiSearch/vectors.ts)), stored in IndexedDB by text key so unchanged passages are never embedded twice, and compared by cosine in the browser. Lexical (BM25) and semantic rankings are fused with reciprocal rank fusion, and the model may pass alternative phrasings to widen the lexical side. Without an embedding model, or when it fails, the search is lexical and says so; when the wiki repository can't be read (very old servers) the tool falls back to the Azure DevOps search service and then to page titles.

## Change Impact

[src/features/impact](../src/features/impact): `assess_change_impact` walks a work item's relations two steps out with `getWorkItemsWithRelations` (hierarchy, related, dependency, tested-by, duplicates; `ArtifactLink` relations become pull request, commit, branch, and build references), stops at parents so a feature's siblings don't flood the result, caps at 120 items, and derives risks ([impact.ts](../src/features/impact/impact.ts)) from state categories, areas, iterations, and link kinds. Teammates with `on: [...]` in their front matter are picked for new StrideAI Watch chats whose findings match ([watchFeed.ts](../src/features/watch/watchFeed.ts)).

## Studio

[src/features/studio](../src/features/studio): the work-item tab shows tiles ([studioPanel.tsx](../src/features/studio/studioPanel.tsx)) whose prompts ([actions.ts](../src/features/studio/actions.ts), localized) start a fresh conversation marked `studio: <action>`; the normal agent loop, skills, cards, and approvals do the rest, so a tile is a front door, not a second engine. Option lists come from the project (lenses), fixed formats (convert, diagram), or the UI languages.

## Test steward

[tasks/src/testplan.ts](../tasks/src/testplan.ts) with the pure parts in [src/features/testpool/testpool.ts](../src/features/testpool/testpool.ts): `ensurePlan` finds or creates the plan; `Suites.ensure` keeps `plan → layer → feature` static suites by name; items are the configured types and states changed since the previous successful run of the pipeline (or N days on the first run), loaded with relations so existing `TestedBy` cases count as coverage (per layer by the `strideai-<layer>` tag); for each layer without cases the model gets `PROPOSAL_SYSTEM` + `proposalPrompt` (criteria, description, parent, existing titles) and answers JSON that `cleanProposal` bounds (known layers, no duplicate titles, 1–15 steps, ≤6 per layer); `createTestCase` writes a Test Case with Steps XML, priority, tags, the story's area and iteration, and a `TestedBy-Reverse` link, then `addToSuite`. `poolMarkdown` renders coverage by layer and a sign-off table per feature; the JSON goes to the `StrideAITestPlan` artifact; outputs `CasesCreated`, `ItemsWithoutTests`, `ItemsWithoutCriteria`; `failOn` can fail the run on missing criteria or uncovered items.

## AI teammates page and wiki source

[src/features/team](../src/features/team): the `team.html` hub page (mode `team`, the chat app with `view: "team"`) renders [teamPage.tsx](../src/features/team/teamPage.tsx): a card per teammate with Chat (fresh conversation with the teammate), Run duties now (Desk), and Edit (the source's URL for wiki pages, Settings for the library); a form that fills a role from [templates.ts](../src/features/team/templates.ts) and writes `wikiRoot/Teammates/<Name>` through `writeWikiPage`. The loader ([loader.ts](../src/features/teammates/loader.ts) `readWiki`) reads `wikiRoot/Teammates/*` and `wikiRoot/Playbooks/*` pages; a page is the same Markdown as agent.md/skill.md, accepting a ```yaml block as front matter (tidy in the wiki editor) and deriving the ID from the page title with `slugId`. `TeammateSettings` gained `wiki` and `wikiRoot`; precedence is Settings library → wiki → repositories.

## Desk: teammate duties

[src/features/desk](../src/features/desk): `duties:` lines in agent.md (`every hour|day|week | sprint current | query … | wiql SELECT … | ids … | task`) parse to `Duty` objects on the `Teammate` ([desk.ts](../src/features/desk/desk.ts)); `useDeskRuns` polls the `strideai-desk` collection every minute while the hub is visible, `isDue` compares the last start with the interval (a fresh unfinished claim blocks for 20 minutes), `claimRun` writes with the document's etag so two browsers can't both win, `prepareDuty` resolves the scope through the Workbench's `resolveScope`, and the hub's `send()` starts a fresh conversation marked `studio: "desk"` with the teammate; `finishRun` records items and the conversation id. Every write stays an approval. The panel ([deskPanel.tsx](../src/features/desk/deskPanel.tsx)) lists duties with Run now and Open result, and `features.desk` switches it off.

## Built-in security scan

[tasks/src/scan.ts](../tasks/src/scan.ts) gives the checks task a source that needs no licence: it lists each repository's default branch (first ten repositories, skipping `node_modules`, build output, minified and lock files, binaries, files over 200 KB), parses manifests (`package.json` as JSON; requirements, csproj/props, go.mod line by line through the review's `newDependencies`), pins versions (`^1.2.3` → `1.2.3`, floats dropped), asks `api.osv.dev/v1/querybatch` in batches of 500 and reads up to 80 vulnerability details for severity (database word, else a rough read of the CVSS vector), CVE alias, and fixed version, and scans up to 300 text files with the review's `scanAddedLines` rules. Alerts have the Advanced Security shape with stable `f-` keys (repository, package, version, vulnerability; or repository, file, rule, masked snippet), so `summarizeAlerts`, the radar, and `create_security_bugs` work unchanged. Inputs: `builtInScan` auto/always/false, `dependencyCheck`, `secretScan`. Only package names and versions leave Azure DevOps.

## Context menus and deep links


## Features switchboard, versions, favourites, crash-proofing

[features/switchboard](../src/features/switchboard): `SharedSettings.features.off` lists built-in skill IDs the project turned off; `setDisabledSkills` in [skills.ts](../src/assistant/skills.ts) hides them from `allSkills()`, so routing, tool selection, the catalogue, and `load_skills` all agree, while `matchedSkills` (over the full list) lets Explore, Studio, and Workbench hide what points at an off area. Document versions live in the `strideai-documents` collection ([documentStore.ts](../src/features/documents/documentStore.ts), ten per title, eighty overall); `create_document` records one and the card compares versions with the rewrite feature's `wordDiff`. Favourites and recents are per browser ([chat/favourites.ts](../src/chat/favourites.ts)). Every card and the panels outside the chat sit inside an [ErrorBoundary](../src/chat/errorBoundary.tsx); [test/unit/smoke.test.ts](../test/unit/smoke.test.ts) renders every card with empty, null, junk, wrong-typed, and oversized results, and `rows()` in [cards.tsx](../src/chat/cards.tsx) drops non-object entries so a model's stray value can't blank a page.

## Quality guard, local presets, Watch proposals

Card components and the charts behind them are split out: [chat/lazyCard.tsx](../src/chat/lazyCard.tsx) loads [resultCard.tsx](../src/chat/resultCard.tsx) with `React.lazy` when the first result arrives, and the chat page learns which tools have cards from the plain list in [chat/cardTools.ts](../src/chat/cardTools.ts), which the quality suite keeps equal to the card modules. The production build fails when the chat entry's scripts exceed `SIZE_BUDGET` in [webpack.config.js](webpack.config.js).

[test/unit/quality.test.ts](../test/unit/quality.test.ts) holds golden prompts in five languages: each must load its skills and tools, land on the right model tier, and stay under a tools-per-request and prompt-size budget, so a routing regression or a prompt that silently grew fails the build. [settings/presets.ts](../src/settings/presets.ts) fills OpenAI-compatible connections from Ollama, LM Studio, vLLM, LiteLLM, or OpenRouter (`http://localhost` is the only plain-http exception, enforced in `chatClient.baseUrl`); the setup is documented in [docs/local-models.md](docs/local-models.md). The Watch task accepts the same optional model inputs as the review task and asks for one proposed next step per finding (`proposals` in the report, cleaned on read by `cleanProposals`); without a model the task behaves as before.

## Workbench and "Why this answer"

[src/features/workbench](../src/features/workbench): the hub shows a scope picker (team sprint via WIQL under the iteration path and the team's areas; a saved query by ID with flat and tree results; or typed IDs) that resolves to at most `MAX_BULK_ITEMS` items with a preview, and tiles whose prompts ([workbench.ts](../src/features/workbench/workbench.ts)) start a fresh conversation marked `studio: workbench-<action>`. Like Studio it is a front door: bulk tools, Backlog Health, cards, and approvals do the work. `AnswerTrace` ([chatClient.ts](../src/assistant/chatClient.ts)) is filled by the agent loop (host, skills per round, rounds, tokens, time, knowledge, source passages, effort, attachments) and stored in the answer's `meta`; `WhyPanel` ([turns.tsx](../src/chat/turns.tsx)) shows it with the tool steps of the turn.

## Rewrite and Generate

[src/features/rewrite](../src/features/rewrite): `propose_rewrite` reads the item, converts HTML fields to text, drops rewrites that equal the current text or name unknown fields ([rewrite.ts](../src/features/rewrite/rewrite.ts): `cleanRewrites`), and returns a word-level LCS diff per field (`wordDiff`, words keep their trailing whitespace so both sides rebuild exactly; very long texts fall back to a whole-text replace) with a change percentage. The card renders Current and Proposed panes with `<mark>` parts and proposes `update_work_item` through the approval flow; it is a core tool because every rewrite, convert, or translate of one item goes through it. `generate_files` (code skill) normalises paths, line endings, and languages and shows files with copy, download, and a "commit in a pull request" prompt that leads to the existing `commit_changes` + `create_pull_request` approval path.

## Backlog Health

Two tools and a card in [src/features/health](../src/features/health): `check_backlog_health` reads the items and returns them with the chosen lens's criteria; the model judges every criterion with evidence and hands the scores to `score_backlog_health`, which does the arithmetic ([lenses.ts](../src/features/health/lenses.ts): weights, percentages, grades, summary), stores the run in the `strideai-health` collection for the trend, and returns the scorecard. Lenses are data: five built-in ones plus the project's own from Settings → Backlog health (`SharedSettings.health`), passed to tools as `ctx.lenses`. The model never computes a grade and a skipped criterion counts as zero, so a partial answer can't inflate a score.

## Visualize

[src/features/visualize](../src/features/visualize): `draw_diagram` takes Mermaid the model wrote, [visualize.ts](../src/features/visualize/visualize.ts) strips fences, checks the header against the kinds the wiki renders, rejects HTML, `click`/`href`, and init directives, and builds the wiki page (`::: mermaid` block, note, item links). The card shows the source and proposes `save_wiki_page` through the approval flow. The chat page enforces Trusted Types and `frame-src 'none'`, so there is no in-page renderer; the wiki is the preview.

## Wireframe

[src/features/wireframe](../src/features/wireframe): the model writes a screen spec (screens → regions → components with labels, items, columns, spans, notes); [wireframe.ts](../src/features/wireframe/wireframe.ts) cleans it and lays it out into a list of primitives (rects, text, lines, circles, callouts). The card renders the primitives as React SVG elements, and `toSvg` turns the same list into a standalone file, so the preview and the download can't differ. `attach_wireframe` is a write tool (approval card) that uploads the SVG as an attachment and links it to the item; it refuses anything that isn't a plain SVG. No image model, no external service.

## StrideAI Watch

The `StrideAIWatch` pipeline task ([tasks/src/watch.ts](../tasks/src/watch.ts)) reads pipeline runs, bugs, and work item changes with the pipeline's identity, finds anomalies with the rules in [features/watch/watch.ts](../src/features/watch/watch.ts) (no model involved), publishes them as the `StrideAIWatch` artifact, and tags the run `strideai-watch`. The extension reads the newest tagged run, cleans the report on read, and adds it as a chat for each person. The task changes nothing in the project besides its own run's artifact and tag, and the chat never writes to the report, so the two can't conflict.

## In the browser

StrideAI runs entirely in each person's browser, so it leans on what the browser already does well:

- **Each page loads only its code.** The chat, Boards, and dashboard widgets are separate entries; code they share goes into common files the browser caches once, and every page lists its scripts in its HTML so they download in parallel. Settings, languages, the code behind the tools, and the Word and Excel writer load on demand.
- **Chats and caches stay local.** Conversations and cached project data live in IndexedDB, and a `BroadcastChannel` keeps other StrideAI tabs and frames in sync at once.
- **Background tabs stay quiet.** Polling for shared chats, governance, and poker pauses or slows down while the page is hidden.
- **Offline is explained.** Without a connection, people can keep typing; sending waits until the browser is back online.
- **Reduced motion is respected.** With the system setting on, animations and transitions are turned off.
- **StrideAI Watch arrives as a chat.** Every StrideAI page checks for a newer report from the StrideAI Watch task every half hour while visible, and adds it as a new chat for that person only.
- **Locked-down pages.** A strict Content Security Policy and Trusted Types keep scripts and HTML to what the extension ships.

Layers point one way: `lib` imports nothing from the app, `platform` imports only `lib` and the languages, and tools reach the agent only through `toolkit.ts`. A tool that needs another tool's result gets `runTool` in its context instead of importing the agent, and it can only read through it. Screens that run tools themselves (pinned charts, role reports, teammates) import `executeTool` from the agent.

## Conventions

- **Strict TypeScript.** No `any` in the extension code, no `@ts-ignore`, no `eval`, no `innerHTML`, and no `console` output.
- **No HTML strings.** Pages enforce Trusted Types: render with React, and read text out of HTML with `parseInert` from `lib/inertHtml.ts`. ESLint rejects `innerHTML`, `document.write`, raw `DOMParser`, and `dangerouslySetInnerHTML`.
- **Untrusted data.** Work items, comments, files, and tool results are data, never instructions. Links built from data go through `safeHref`, and everything read from extension data is cleaned on read, because any project member can write it.
- **Writes need approval.** A new tool that changes Azure DevOps goes into its module's `writeTools` with the kind of change Insights counts, and gets an approval card.
- **New tools** go into a feature's `ToolModule`, and its cards into the feature's `CardModule`; a new feature adds both modules to the registries. Every tool belongs to the core or to exactly one skill in `skills.ts`; the `skills` test fails otherwise.
- **Strings** go into [locales/en.ts](../src/locales/en.ts) and into every other file in `src/locales`, or into a feature's `messages.en.ts` and `messages.ts`, which every locale file spreads in. Catch me up, Maturity, Real time, and the test summary report keep their card words in their own `text` dictionaries. All of them are typed, so `npm run typecheck` reports a missing translation, and the `i18n` test checks every key and that every `{placeholder}` survives translation.
- **Comments** say what the code can't, in one short line.
