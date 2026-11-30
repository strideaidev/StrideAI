# Security

## Reporting a vulnerability

Please don't open a public issue. Use **Security > Report a vulnerability** on this repository (GitHub private vulnerability reporting), with the steps to reproduce, the affected version, and the impact. You'll get an answer within five working days, and a fix or a mitigation plan within 30 days for high and critical issues. Please give us that time before you publish.

Only the latest released version of StrideAI receives fixes.

## How StrideAI is built

StrideAI is a set of static files that Azure DevOps (or Azure DevOps Server) serves into a sandboxed iframe. There is no StrideAI server, database, or telemetry. The browser talks to two kinds of hosts only:

1. **Azure DevOps** (the organization or collection, and its service hosts), with the signed-in person's own token.
2. **Model endpoints** that a Project Administrator or StrideAI manager approved in the project settings.

The pipeline tasks run on your agents with the pipeline's own identity and call the same two kinds of hosts.

## Trust boundaries and controls

| Input or asset | Who controls it | Controls |
|---|---|---|
| Shared settings: model endpoints, shared keys, limits, instructions | Project Administrators and people with *Manage project properties* | Stored only in a project property; never read from extension data or browser storage. Endpoints must use HTTPS (http only for localhost), checked when saving and before every request. |
| Extension data: boards, poker sessions, requests, activity, usage, templates, shared chats | Any project member can write it | Everything is cleaned on read (types, sizes, counts, URL schemes). Pinned charts run only read-only tools. Word templates that load remote content (external relationships, INCLUDE, LINK, or DDE fields) or carry macros are refused. Shared chats are encrypted and signed (see below). |
| StrideAI Watch reports: the StrideAIWatch artifact of the newest run tagged strideai-watch | Anyone who can run a pipeline | Downloaded only from Azure DevOps hosts, up to 2 MB; cleaned on read (known kinds, plain numbers, one-line names up to 200 characters, http(s) links only, at most 50 findings). Names are escaped before they're shown, so they can't add links or formatting. |
| Pipeline artifacts the security radar reads: SARIF files and the checks task's alerts | Anyone who can run a pipeline | Downloaded only from Azure DevOps hosts, up to 25 MB; every alert is cleaned on read (known kinds, severities, and states, lengths, http(s) links only, secrets masked). |
| Chats in the browser | The person, in their browser profile | Kept in the browser's database for StrideAI, apart for each signed-in person; screenshots stay in page memory only. |
| Model output and tool results, including prompt injection from work items, code, pull requests, wikis, logs, and scanners | Anyone who can write project content, or the model | Every change in Azure DevOps needs the person's approval, and the approval card shows the exact arguments. Answers render as text; links must be http(s) and open only on click; images are never loaded from the network. |
| Changes the model proposes | The model, steered by anything it read | Buttons a person clicks themselves (save to the wiki, attach a document, ask for more usage) act directly with their own permissions; everything the model proposes goes through this row. Every change needs the person's approval on a card that shows its risk, why, and what the model read first. Project Administrators can turn kinds of change off or limit them to StrideAI managers in Settings > Safety; blocked tools aren't sent to the model and are checked again on approval. High-risk changes can require a typed confirmation, a per-person hourly limit caps approvals, and work item and wiki changes can be undone without overwriting later edits. No tool deletes work items, pages, branches, or pipelines. |
| The Azure DevOps token | Azure DevOps | Sent only to Azure DevOps hosts; artifact links pointing elsewhere are refused. The pipeline token is masked in logs and sent only to Azure DevOps hosts. StrideAI doesn't request the Advanced Security scope; Advanced Security alerts reach the radar only through the checks task, which uses the pipeline's own permission. |
| Secrets in what's sent to a model: typed messages, work items, code, wikis, logs, and tool results | Anyone who can write project content, or the person typing | Replaced with a placeholder in every model request by the built-in secret rules and the project's own rules from Settings > Safety (validated patterns, no nested repetition, text capped before scanning). Typed messages are stored with secrets already hidden, or refused when the project requires it. Screenshots aren't checked. |
| Secrets found in code | Pull request authors | Masked (first four characters and length) before they're shown, exported, posted, or sent to a model. |
| Pipeline task inputs | Pipeline authors | Output files and SARIF folders must be inside the agent's work folders; untrusted text can't issue logging commands; model endpoints must use HTTPS; keys are masked. |

Every page has a Content Security Policy: scripts only from the extension, no inline scripts, images only from memory (`data:` and `blob:`), no frames, forms, plugins, or `<base>`. It also enforces Trusted Types, so the browser rejects any string written into an HTML or script sink: the only two policies are an inert parser for reading text out of work item HTML (`src/lib/inertHtml.ts`) and webpack's loader for StrideAI's own code chunks. Lint rules keep `innerHTML`, `document.write`, and `dangerouslySetInnerHTML` out of the code.

## Shared chats

Shared chats have no server. They are stored in the project's extension data, which every project member can read and write, so they are encrypted end to end in the browser with the Web Crypto API:

- **Keys.** The first time someone opens StrideAI in a project, their browser creates an RSA-OAEP 2048 key (to receive chat keys) and an ECDSA P-256 key (to sign). Private keys are stored in the person's private extension data, which only they can read; public keys are published in the project's extension data.
- **Messages.** Each shared chat has its own random AES-256-GCM key, wrapped with each member's public key. The title and every turn are encrypted with it; each turn's additional data binds it to the chat, its id, and its author, so it can't be moved or attributed to someone else.
- **Signatures.** The member list is signed by the person who shared the chat, with a version number, and each turn is signed by its author. Unsigned, re-signed, older, or tampered documents are ignored, and a turn only counts if its author is a member.
- **Key pinning.** Each browser remembers the public keys it has seen (trust on first use, kept in the person's private extension data). If someone's published key changes, StrideAI won't share with them until they open StrideAI again, which publishes their real key from their private data.
- **Ending.** The person who shared the chat signs an "ended" record and deletes the turns.

What this doesn't protect against:

- **Metadata.** Project members can see that a shared chat exists, who is in it, the names, and when each turn was written, but not the title or the content.
- **Deletion.** Any project member can delete the documents of a shared chat through the API, which stops it for everyone. They can't read, change, or forge it.
- **First contact.** Someone who can write the project's extension data could publish a key in another person's name before that person opens StrideAI. Pinning detects a change afterwards, but not a key that was replaced before the first share. Share with people who have used StrideAI in the project before, or check with them.
- **Members.** The people in the chat can read and copy everything in it, including what StrideAI found with the access of whoever asked, and their models receive the chat when they ask.

## Known limitations

- **Names in extension data aren't verified.** Who saved a document version, ran a Backlog Health check, or ran a duty is recorded by the browser that did it, and members can edit those records. Shared chats are the exception: they are signed.
- **Usage limits are advisory.** StrideAI has no server, so limits are applied in each browser and usage documents are extension data that members can edit. For a hard cap, set quotas or a budget with your model provider.
- **Shared project keys are readable by project members** through the Azure DevOps API, because project properties are readable by members. Use keys you can rotate and limit, or let each person use their own key.
- **Prompt injection can change what the model says.** It can't change anything in Azure DevOps without the person's approval, and it can't send data anywhere except the approved model endpoint, but answers may be misleading. Check important answers.
- **Model providers see what you send them.** Their data terms apply.

## Security review status

- November 2026: internal review of the extension and the pipeline tasks (rendering, token handling, extension data tampering, templates, prompt injection, pipeline inputs, dependencies). All findings were fixed; automated tests cover them. Shared chats were added afterwards with tests for tampered and re-signed documents, forged authors, turns moved between chats, and outsiders posting.
- 30 November 2026: second review after the 0.85-0.87 features (test execution, capacity, real time, maturity, delivery track, Catch me up, Inspect bug). Fixed: per-person hours hidden from non-administrators in Real time, tools can't change anything through other tools, secrets masked before wiki embeddings and in every pipeline task's model request, the Azure DevOps token never sent before the server's address is known, Maturity, Desk, Backlog Health and document versions cleaned on read, and Catch me up visits kept per person.
- An independent penetration test is planned before the first official release.

Build tools (`tfx-cli` and its dependencies) have moderate advisories that affect only packaging on trusted files in CI; runtime dependencies have none.
