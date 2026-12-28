# StrideAI release notes

Release notes for StrideAI, newest first. The Marketplace page describes the features; this file records what changed in each version.

## 0.99.0

Both new features are on for every project. A project administrator can turn either off in **Settings > Features**.

- **Tag clean-up.** A new **Tags** page in the StrideAI section lists every tag with how many items carry it and a cloud of the most used. It groups tags that are one tag written differently, such as front-end, Frontend and front end, or one typo apart. **Merge into** on a group, or pick tags and merge or rename them. A confirm step says how many items change, and an item someone changed in the meantime is read again first. No AI.
- **Print cards.** **Print cards** in the StrideAI menu on backlogs, boards and query results opens wall board cards for up to 200 picked items, with ID, type, state, title, parent, tags, owner and estimate. Colour them by parent or type and pick one of three sizes. **Print** opens the print window (Save as PDF works there) and **Download page** saves the cards to print later.

## 0.98.2

- **Shared chats explain what is wrong.** On Azure DevOps Server, **Share** no longer hides when the browser can't encrypt: it says why, for example that the page must be opened over https. A short failure while reading your keys no longer creates new ones, which used to hide your shared chats from others. **Settings > Check setup** has two new rows that show whether encryption works, whether your keys are ready, and how many chats are shared with you or hidden.
- **Trust a changed key.** When someone set StrideAI up again, their key changes and sharing with them stopped for good. The share list and the chat page now offer **Trust new key**, after which you can share with them again. Chats they signed with their old key still can't be opened.
- **Fix:** after turning Quick sums on or off in **Settings > Features**, your first right-click on a backlog or board now shows the new menu.
- **Fix:** the StrideAI box no longer says "Nothing below this item yet." on a Task, which never has items below it.

## 0.98.1

- **A simpler first screen.** An empty chat now shows three ways in, each in its own colour: **Ask a question**, **Backlog from a document** and **One action, many items** (the Workbench). Under them, **What is your role?** offers every role in one row, with none picked for you, and the suggestions follow the role you pick. The message box is marked **Type your question here**. Search, favourites, team prompts and every other action are behind **See all actions** and the grid button in the message box.

## 0.98.0

- **Every feature is on.** Quick sums, Task templates, Sprint goals, Checklists with Definition of Ready and Done, Similar items and parent summary, Add to dashboard and Notify me are now on for every project. A project administrator can turn any of them off in **Settings > Features**, and that choice is kept.
- **Fix:** the **Check the checklist** card now lines up each line with its dot and has room at the edges.

## 0.97.0

Both new features are off until a project administrator turns them on in **Settings > Features**.

- **Checklists with Definition of Ready and Done.** Set up Definition of Ready, Definition of Done and checklist templates for a work item type and, if you like, one team. The StrideAI box on each item shows them with a progress ring, lets you tick lines and add the item's own lines, and warns when an item is in progress with Ready lines open or resolved with Done lines open. **Check the checklist** in Studio (or the button in the box) asks the AI which lines the item already shows, with the evidence.
- **Parent and similar items.** The StrideAI box shows the parent's progress and up to three items that look alike, with how alike they are. **Mark as duplicate** adds the link to the open form, and nothing is saved until you save the item.

## 0.96.2

- **Security:** the tool that packages StrideAI now uses glob 14.0.8, which closes GitHub advisory GHSA-c6wh-w8c3-cv3g. Nothing changes in the extension itself.

## 0.96.1

- **Fix:** **Sprint review dashboard** on Boards could not build the dashboard in most languages. Azure DevOps allows at most 32 characters for a dashboard name and 128 for its description, and StrideAI now keeps to both.

## 0.96.0

**For organization administrators:** this version asks for two new permissions, Team dashboards (manage) and Notifications (write). An administrator approves them once in **Organization settings > Extensions** before the update installs; until then the organization stays on 0.95.0. Both new features are off until a project administrator turns them on in **Settings > Features**.

- **Add to dashboard.** A button under a pinned chart, under every pin on Boards, and on the Capacity and Maturity pages puts the widget on a team dashboard you pick, already set up and below what is there. StrideAI only adds: it never removes, moves or changes widgets or dashboards.
- **Sprint review dashboard.** On Boards, one click builds a dashboard for a team with sprint health, goal, capacity, burnup, cumulative flow, real time and notes. It follows the current sprint, so it is right again every sprint.
- **Notify me.** **Settings > Alerts** sets up email alerts that Azure DevOps sends you when an item in a team moves to a state such as Blocked, a new bug lands in a team's area, or a pipeline fails. **Follow this and everything below** in the StrideAI box follows an Epic or Feature and up to 50 items under it. You can also ask in the chat. StrideAI only changes alerts it created.
- **Check setup shows each permission.** It now tests every permission StrideAI asks for with one read and says which ones work for you.
- **AI teammates appear sooner.** The AI teammates page and the chat show each teammate as soon as it is found and send far fewer requests, which matters most on Azure DevOps Server.
- **Fix:** a Maturity or Real time widget set to a team now finds that team.

## 0.95.0

**For organization administrators:** this version asks for three new read-only permissions: Analytics, Graph and Identity. An administrator approves them once in **Organization settings > Extensions** before the update installs; until then the organization stays on 0.94.2. StrideAI never changes people, groups or memberships.

- **Faster history charts.** Burnup below an Epic or Feature, the team's cumulative flow and Real time read their history from Azure DevOps Analytics in a few queries. Real time measures up to 200 items instead of 40. When Analytics is off or closed to you, StrideAI reads the history item by item as before.
- **Find anyone in the organization.** Person fields in Backlog from a document offer **Someone else…** to search the whole organization by name or email, and the chat can find people and list who is in a security group such as Project Administrators.
- **See which page starts slowly.** **Settings > Check setup** now shows how long each StrideAI page took to open the last time, step by step (connect, server check, project, settings, language), and marks a page that took more than 5 seconds. Send it along when a page feels slow, on Azure DevOps Server above all.
- **Lighter start.** Settings, the StrideAI box and the other small pages load less code, and the chat loads its settings while it reads your saved chats.

## 0.94.2

- **Teammates are now called AI teammates.** People asked whether a teammate is AI or a colleague. The menu entry, the page, the Settings tab and the buttons say **AI teammates** in all 13 languages. Every teammate card and chat chip carries an **AI** mark, the row above the message box reads **Ask AI**, and answers given in a role are signed "Name (AI teammate)". A box **What is an AI teammate?** on the page says it plainly: it is AI and not a person in your team, it uses your model and your Azure DevOps permissions, and it changes nothing without your approval. Asking one never messages, assigns or notifies anyone.
- **Backlog from a document has a door.** A new chat starts with a card **Backlog from a document** and a **Choose a file** button: pick or drop a Word file, a PDF or a meeting transcript, and StrideAI designs epics, features and stories for you to review. Nothing is created before you approve it. The same door is a row in the chat sidebar, an entry in the catalogue (search for "upload", "meeting" or "SharePoint"), and **Add from a document** on every Epic and Feature, in the StrideAI box and on the backlog's right-click menu, which puts the new items under that item.
- **Files in SharePoint, OneDrive or Teams.** StrideAI has no connection to them and does not open links. The card's **My file is in SharePoint, OneDrive or Teams** shows how to get the file: download it, download the Teams transcript, or save slides and sheets as PDF. Pasting such a link into the message box shows a reminder with **Choose a file**.
- **Charts count today's work.** A burnup, delivery outlook or cumulative flow counted today as of midnight UTC, so items created or closed today were missing. Today's point now uses the items as they are.
- **Check setup: "nothing saved yet" is not a failure.** A person who never saved private settings saw the server's raw answer as an error in **Check setup**, on Azure DevOps Server too. That step now passes, and a real failure reads as one sentence.
- **Smaller fixes.** Change impact links to pull requests, commits, branches and builds open as pages. After **Create** on a card, the model no longer apologises for a change you started. Asking how the team works with no knowledge sources chosen no longer shows a failed step. A Quality fix no longer writes Markdown stars into a rich text field, and the approval card shows rich text as text. A release note line no longer repeats its title, and a pipeline that runs under ten minutes shows its duration with one decimal.

## 0.94.1

- **A tidier chat sidebar.** **New chat** and **Quality & role workspace** were two identical boxes that touched each other. New chat stays the one button, and the workspace is now a quiet row below it that is marked while the workspace is open. Long names in other languages shorten instead of wrapping.

## 0.94

Three new features come switched off. A project administrator turns each one on in **Settings > Features**.

- **Quick sums on a selection** (off by default). Pick items on a backlog, a board or in query results, right-click, and choose **StrideAI > Quick sums**. A small dialog shows the totals of what you picked: Story Points, Effort, Size, Original Estimate, Remaining Work and Completed Work, each only when the project has the field, with percent done by items and by hours and a bar by state. It only reads and uses no AI.
- **Task templates in one click** (off by default). The StrideAI box on a story or bug gets a **Task templates** button. Pick a saved template or start blank, edit the child tasks in the outline, and create them with one approval. Save an outline as a template for a team or the whole project; `{title}` and `{id}` in a saved title stand for the item it is applied to. **Fit to this item** is an optional AI pass that may only reword titles and set hours.
- **Sprint goals** (off by default). One goal per team and sprint. A **Goal** tab on the sprint page shows the goal with a ring that fills as its items are done, lets you tick the stories and bugs that carry it, and from the sprint's last day on mark it achieved, partly or missed. The StrideAI box shows the goal of an item's sprint in one line, a **Sprint goal** dashboard widget shows the team's current goal, and **Draft with AI** proposes a goal from the sprint's backlog for you to edit and save. While the switch is off, the tab and the widget say the feature is turned off.
- **The chat recovers by itself.** When a model is busy, rate limited or the connection drops, the chat asks again up to three times before it shows anything, and a model that stays silent for five minutes is asked again instead of spinning. When a tool fails or finds nothing, the model tries another way first. Errors are one plain sentence, with the provider's words under **Technical details**. Problems with a key, quota or access are never retried, and nothing that changes Azure DevOps is retried.
- **Continue an answer that never finished.** A chat that ends on a question or a broken-off answer, for example after a reload, shows "This answer didn't finish." with **Continue**. If the page itself stops, it says so and offers **Reload** instead of going blank. Your chats are saved in both cases.
- **A steady Quality score.** Checking the same, unedited item again keeps the last result instead of moving a few points between runs. The card says since when nothing changed, and **Score it again anyway** scores on purpose.
- **The StrideAI menu shows on backlogs, boards and queries.** The right-click entry did not appear on current backlogs, board cards, query results and the query tree. It does now.
- **"Nothing saved yet" is no longer an error.** Pinned boards, document templates, the teammate library and backlog drafts treated an empty store as a failure, and some messages read "Couldn't finish: [object Object]". Both are fixed.
- **Links from the menu run once.** After the right-click menu opened StrideAI with a selection or an action, a reload ran it again. The address is now cleared.
- **Security and stability.** A meeting transcript with a malformed speaker tag could freeze the tab. The pull request review task now also keeps links and images built from nested parts out of its comments, and every pipeline task masks secrets before any text goes to a model. Saved Backlog Health runs, Desk runs, document versions and maturity snapshots are checked when they are read, so a malformed entry cannot break a page. A test run whose results can't be saved is closed as aborted instead of staying in progress.
- **Catch me up is per person.** "Since your last look" is now kept for each signed-in person, so people who share a browser profile no longer see each other's. Everyone's last look starts fresh once after this update.

## 0.93

- **Quality Lens: one item, one click, with the evidence.** On a story, feature or epic, press **Quality** in the StrideAI box, or ask *"Check the quality of #4312 with INVEST"*. StrideAI scores the item against a public framework and shows a radar of the criteria with a target ring and, from the second check on, the earlier shape behind it. An evidence map shows the item's own title, description and acceptance criteria with the exact words behind each score highlighted, and lists what is missing. Quotes are checked against the item, and a quote the item doesn't contain is dropped. The score, the grade and the gains are computed by StrideAI, not by the model.
- **Fix first.** The suggested additions are ordered by the points each one adds to the score. Tick the ones you want and review them on the usual approval card. Nothing is written before you approve it, and nothing is written if the item was edited after the check.
- **Nine public frameworks.** **INVEST**, **Card, Conversation, Confirmation**, **SMART**, **INCOSE characteristics**, **EARS patterns**, **STRIDE threats**, **FURPS+**, **ISO/IEC 25010 quality** and a **SWOT** view sit next to StrideAI's own lenses and the ones your team wrote, and switch with one click. A criterion that does not apply to an item is marked as such and left out of the score. The scored frameworks also work in Backlog health for a whole sprint.
- **Backlog health as a picture.** The scorecard draws the average per criterion as a radar and an items by criterion grid, so a weak column reads at a glance.
- **Change impact map.** The Change impact card opens with a map: the changed item in the middle, its direct links on the inner ring and the items one step further on the outer ring. Every item gets an impact level from 1 to 5, worked out from the kind of link, the distance and the state, never guessed by AI. The **Change impact** tile and button run it in one click.
- **A smaller download and a lighter start.** The extension package went from 23 MB to 10.8 MB with no screenshot removed. The chat downloads about 66 KB less when it opens, and the code that runs the core tools loads the first time a tool runs.
- **Traditional Chinese everywhere.** About 250 lines that still showed Simplified Chinese are now Traditional Chinese.
- **Settings > Memory.** The remembered notes heading shows its own text instead of "Release notes".
- **Azure DevOps SDK 5.** StrideAI moved to version 5 of the Azure DevOps extension SDK. Nothing changes in how it works. It was tried on Azure DevOps Services; if a page stays empty on Azure DevOps Server, please open an issue.

## 0.92

- **The attach button shows what it takes.** The chat's attach button is now a paperclip, and its tooltip lists every kind of file it reads: PDF, Word (.docx), meeting transcripts (.vtt, .srt), screenshots, .md, .txt and .csv. A new chat shows the same as a hint under the message box, and dragging files over the box shows what can be dropped. SharePoint and OneDrive files need to be downloaded first, because links are not read.
- **The Delivery track starts from the item's state.** The strip opens with the state and since when, for example "New since Nov 24, 2026 · not started", and splits the stages into **Ready to start** and **Delivery**. Delivery counts only after the state has moved: a branch, pull request, deployment or test pass found on an item that hasn't started is shown but not counted, with a warning. Each missing stage says what to do.
- **One rating per answer, and a reset.** Thumbs up or down now counts once per answer, stays after a reload, and pressing the other thumb changes it or the same thumb takes it back. Thumbs show only on answers that read wiki pages. **Settings > Memory** shows how many answers you rated in the project and has **Reset my ratings**. Ratings still stay in your browser.
- **Planning poker invites go away when the session is over.** An invite no longer shows once every item has an agreed value, disappears as soon as the session ends, and has a close button that is remembered for the project in this browser.

## 0.91

- **A whole backlog from one document.** Attach a requirements document, a spec or meeting notes and ask StrideAI to design the backlog. It reads the whole document in several passes and designs epics, features, user stories with Gherkin acceptance criteria, tasks, bugs and test cases at your process's own levels (Agile, Scrum, CMMI and Basic). Items are written in the document's language, with estimates, dependencies and every field your work item types have, including custom fields, filled from the document where it says so. Nothing is copied over as it is. Text the document doesn't support is marked as an AI guess, and people fields are never picked by AI. No fields, areas or sprints are created, and the process isn't changed.
- **The Backlog designer.** The design opens in a side panel where you review the tree, edit any item (acceptance criteria, test steps, points, hours, fields, dependencies), let AI rewrite one item, and leave out what you don't want. **Needs a look** lists what to check first. Sprints are suggested from the team's velocity and are set only when you tick **Set the suggested sprints**. One approval creates everything: Azure DevOps first checks the fields of every new item, and nothing is created if one of them would be refused. Test cases are linked to their stories with Tested By, and the document is attached to the top items as text. If creation stops, **Create the remaining** continues it, and **Undo all** moves the created items to the Recycle Bin. Designing the same document again offers updates to the items it created instead of duplicates.
- **Product knowledge.** In **Settings > Knowledge**, an administrator can choose product areas and teams. StrideAI then keeps a wiki page for each one under **/StrideAI Memory/Products** and **/StrideAI Memory/Teams**, written from the work items they finished. Ask *"What is Checkout?"* or *"What does the Payments team deliver?"* and the answer comes from that page, with a link. Pages are updated at most once a day, in the browser of someone who has StrideAI open and may edit the wiki, with a fast model. Only titles, types, tags, descriptions and dates of finished items are read, never people fields. Notes your team adds under the last heading are kept exactly as written. It is off until an administrator turns it on.

## 0.90

- **Wiki search in every language.** AI search now finds pages written in Russian, Chinese, Japanese and Korean, which it could not read before, and matches word forms in all 13 languages: "deployed" finds "deployment", "dağıtımları" finds "dağıtım". Exact words still rank first. No model, download or new service is involved.
- **Team memory.** The bookmark button under an answer saves it to a wiki page under **/StrideAI Memory**, with the pages it used as sources and who saved it, after the usual approval. Everyone's StrideAI then finds those answers and ranks them a little higher. When you correct StrideAI or ask it to remember something, it offers the same save. Memory pages are ordinary wiki pages: Azure DevOps permissions and history apply, and anyone can edit or delete them.
- **Thumbs up or down on answers.** A thumbs up moves the wiki pages that answer used a little higher in your own searches, a thumbs down a little lower. It stays in your browser.

## 0.89.1

- **The StrideAI box matches dark themes.** In an Azure DevOps dark theme, the box on a work item's Details tab showed a near-black background. It now shows the form's own background, like the fields around it.

## 0.89

- **StrideAI Licences is now License Manager for Azure DevOps AI.** The licence listing (0.89.1) has a clearer name on the Marketplace and in Organization settings, where the page is now called **License Manager**. Nothing else changed, and installs keep working.
- **StrideAI Licences, a separate read-only listing.** It adds **Licence usage** to **Organization settings**: everyone with a paid access level, when they last signed in, who has not used it for 30, 60 or 90 days or never, and what moving them to Stakeholder would save each month and year at prices you set. It never changes or removes an access level; it prepares a note for the organization owner to copy or email, and a CSV. It is its own Marketplace extension because reading licences needs a permission StrideAI does not ask for. Azure DevOps Services only.
- **Test case outlines with parameters, and Shared Steps reused.** When the same journey runs with different values, or the story has a Gherkin Scenario Outline with Examples, **Test cases** writes one test case with `@parameters` and a row of values per run, saved the way Azure Test Plans reads them. New test cases also reuse the project's Shared Steps, such as signing in, when one does exactly what a step needs; the card and the approval show which.
- **Saved units on the Maturity page.** **Save for the team** keeps the unit you measure (the project, a team, an area path or a tag, with its deployment pipeline) for everyone in the project. Saved units appear above the controls; one click measures one, and × removes it.
- **Real time follows your working day and team days off.** In **Settings > Features**, under Real time, an administrator sets the working day (9:00 to 17:00 until changed). Team days off entered in the sprints' capacity are no longer counted as working or waiting time, and the card says how many were left out.
- **Desk duties start by themselves only when you turn it on.** Due Desk duties no longer run on their own in everyone's browser. Each person turns on **Run due duties by themselves in my browser** in the Desk panel, because duties come from repository files and run with that person's AI model and key. **Run now** works as before.
- **Your Azure DevOps sign-in stays with Azure DevOps from the first moment.** Before a StrideAI page has learned its server's address, requests carry the sign-in only to Azure DevOps Services hosts; anything else waits until the page knows its server.
- **Commits to existing files work.** Approving a commit that changed a file already in the repository, such as **Implement** fixing a bug, failed with "Unexpected token ... is not valid JSON" and nothing was committed. Changes to existing files are now committed and the draft pull request opens.
- **Code in Inspect bug reads as code.** File names and code in Inspect bug and Code impact results, and the repository folders on the Team page, were shown with their backticks. They now show as code, as in the chat.
- **Easier to find the new widgets.** The Maturity and Real time widgets now show up when you search the widget catalog for StrideAI.

## 0.88

- **Implement as a draft pull request.** **Implement** on a Story, Bug or Task (under **More** in the StrideAI box, and as the delivery track's next step when work hasn't started) opens the chat, which finds where the change goes, reads the item and the files it will touch, and proposes the change as a diff on an approval card. Only after you approve does it create a branch named after the item, commit, and open a **draft** pull request linked to the item. It never commits to the default branch and never merges.
- **Delivery lead teammate.** **Team** offers a **Delivery lead** role: it reads each Story and Bug, says which delivery stage it has reached (Shaped, Refined, Estimated, Tests ready, In progress, In review, Deployed, Tested, Done) and proposes the one next step by the name of its StrideAI button, such as Estimate, Implement or Run tests. Every day it goes through the sprint and lists what is stuck, and every week it shows which fixes reached which environment. It only reads and proposes.
- **Maturity and Real time widgets.** Add **Maturity** to a dashboard for the score of the project, a team, an area path or a tag, and **Real time** for where the hours of a team's current sprint, or of one item, really went. Both show the same card as the chat, read with the viewer's own access, and follow the switches in **Settings > Features**.
- **Your own row in Real time.** Everyone now sees their own working hours in **Real time** on a Feature, Epic or sprint, next to the team totals. Project administrators still see every person's row.

## 0.87

- **Delivery on every work item.** **Delivery** in the StrideAI box on a Bug, Story, Task, Feature or Epic shows where the change went: the linked pull requests (open, merged or abandoned, with source and target branch), the builds that ran with it (or, when none is linked, the first run on the target branch after the merge), and the environments its pipeline stages and classic releases reached, such as Dev, Test and Production, with dates. One line says where it is, for example *Merged to main on 28 Nov · In Test since 29 Nov · Not yet in Production*. On a Feature or Epic it shows each Story and Bug below against the environments. Ask *"Is the fix for bug 123 deployed?"* in the chat for the same card. No AI is involved in what it shows.
- **Delivery track in the StrideAI box.** A Story, Bug, Feature or Epic shows its stages from Shaped to Done: Shaped, Refined, Estimated, Tests ready, In progress, In review, Deployed, Tested and Done, each worked out from the item (description, acceptance criteria, size, Tested By links, linked pull requests and builds, test results and state). On a Feature or Epic each stage counts the Stories and Bugs below and lists the ones still to do. The next stage is marked, with a button for its one-click action, such as Improve, Estimate, Test cases, Code impact, Run tests or Test summary report.
- **Catch me up.** The StrideAI box remembers when you last opened an item in this browser and offers **Catch me up**: the fields that changed with their old and new values and who changed them, new comments, added or removed links, pull requests opened or completed, builds that finished, and the items below that changed. Ask *"What changed on 123 since Monday?"* in the chat for any date. Settings > Features turns the delivery track and Catch me up off.
- **Inspect bug.** A bug's StrideAI box now has its own buttons: **Inspect bug**, **Test scenarios** for regression tests and **Improve**, with the rest under **More**. **Inspect bug** reads the repro steps, system info, comments, the parent Story and the last result of the linked test cases, searches your repositories for the error messages and names in them (the same repository choice as Code impact), and shows the likely root cause with how sure it is, the files and folders where the fix most likely goes, a fix plan, how to verify the fix with a regression test, and what the report is missing. Save it to the bug as a comment or write the regression tests from the card. Nothing in the code changes.
- **Maturity score.** **StrideAI > Maturity** scores the whole project, a team, an area path or a tag (for a product) on six dimensions from the last 90 days: Backlog (acceptance criteria, estimates, old stories), Flow (cycle time, steady throughput, work in progress per person), Predictability (done against planned over a team's last three sprints), Quality (bugs closed against created, closed stories with test cases), Delivery (deployments per week, failed deployments and time to restore of the pipeline you choose) and Code review (time to complete a pull request, approved by someone else). Each gets a score from 0 to 100 and a level from 1 to 5, with every number behind it and the score from 3, 6 and 12 months earlier. Numbers that can't be measured say why instead of counting as zero. Ask *"How mature is the Payments team?"* in the chat for the same card. No AI is involved in the numbers, and Settings > Features turns it off.

## 0.86

- **Code impact for a Story or Feature.** **Code impact** reads the item and its child items (up to 25), searches your repositories, and lists the folders and files the work will touch, grouped by repository, with the reason for each. On a Feature it shows which Story lands where. Repositories that the item's past commits and pull requests touched rank first. Save it to the item as a comment.
- **Choose the repositories.** Code impact and Find in code search all of a project's repositories by default. **Choose repositories** opens a searchable list, and StrideAI remembers your choice for the project in this browser. Without Code Search, StrideAI reads file names in up to 10 repositories, past-work ones first, and says which ones it skipped.
- **More in the StrideAI box.** The box on the Details tab keeps four buttons that fit the item's level, and **More** lists every other action for that level. They all open in the side panel without the chat.
- **Run tests from the work item.** On a Story, Feature or Epic, **Run tests** lists every test point of the linked test cases with their steps. Mark each one Pass, Fail, Blocked or Not applicable, note the step that failed and what happened, and save them as a real test run in Test Plans with one approval. Failures can then become bugs with the repro steps, the expected and actual result, and links to the test case and the Story. The Tests strip in the StrideAI box has a **Run tests** button too.
- **Test summary report for audits.** On a Story, Feature, Epic or test suite, **Test summary report** writes a Word document from the real results: document control, key figures, a Green, Amber or Red status with a Go, Go with conditions or No-Go recommendation from fixed exit criteria (95% executed, 95% pass rate, no open critical or high bug), results by Story, Stories without tests, every test case result, defects, residual risks and a sign-off table. Download it as Word, PDF or Excel, use your own Word template, or attach the Word file to the work item: the attachment and a comment carry its SHA-256, so an auditor can check the copy.
- **More from Test cases.** Each proposed test case now has a priority (P1 to P4) and the test data a tester needs, both editable before you create it, and the cases written for gaps say which gap they cover; a gap that no case covers is listed. Below the card, **More tests** writes Smoke, Negative and edge, Security (OWASP Top 10), Accessibility (WCAG 2.2) or Performance test cases for the same story, without repeating the ones it has. On a bug, Test cases writes regression tests from its repro steps and links them to the bug.
- **Real time from what happened.** **Real time** on a Story, Bug, Feature or Epic shows how long the work really took, in working hours on the team's working days: Working, In review while a linked pull request is open, Waiting for deploy from the merge to the linked build, Testing, Waiting when moved back, and Blocked. A Story shows its timeline with who had it, the pull requests and the build; a Feature or Epic adds up the Stories and Bugs below it, next to the original estimate and completed work. Ask *"How long did the sprint's stories really take?"* in the chat for a sprint. Working time is also shown focus-adjusted, sharing a person's hours between the items they had in progress at once. Per-person totals are shown to project administrators only, and Settings > Features turns it off. Nothing is stored and no AI is involved in the numbers.

## 0.85.1

- **Box buttons open their result again.** Selecting a button in the StrideAI box on the Details tab left the side panel loading forever. It now opens and shows the result.
- **The whole box shows.** The box grows when its Tests strip loads, so its buttons are no longer cut off at the bottom, and the buttons stay in place above the strip instead of moving down as it loads.
- **Steady buttons in the StrideAI box.** The box on the Details tab no longer shows a first set of buttons that disappears a moment later. It waits until it knows the item's backlog level, then shows that level's buttons.
- **QA reports run again.** QA Quality's coverage report and the bug triage in QA insights failed with "TF51006: The query statement is missing a FROM clause". They now run.
- **The role workspace asks for what each report needs.** Each report shows only the fields it uses, marks the required ones, and says what is missing before it runs instead of showing an error such as "'pipeline' is required". The pipeline field suggests your project's pipelines as you type.
- **Manager reports with new epics.** The delivery outlook no longer fails when an epic is less than a week old. That epic shows its current numbers and a note that it needs a week of history, and the leadership digest shows the parts it could build.
- **Plain error messages.** When Azure DevOps refuses a request, the role workspace and the other StrideAI pages say what happened in a sentence, such as missing access, and keep the original message under Details.
- **Charts fit their card at every zoom.** At StrideAI zoom above 100%, charts such as the backlog health scorecard were drawn wider than their card. They now fit at every zoom level and on narrow screens.

## 0.85

- **Capacity across teams and people.** A new **Capacity** page in the StrideAI section shows several teams' sprints in one place: remaining work against the capacity left, with green bars when it fits and red when it doesn't. Read it by team, by person (one row per person across their teams) or by Activity, show only who is over, and download it as CSV, PNG or PDF or copy it as a table. The **Sprint capacity** dashboard widget shows the same for the teams, sprint, view and filters you pick, and the chat answers "who is over capacity across my teams?" with it. The numbers follow the Work details panel on the Sprints page, including each team's working days and days off. Turn it off in Settings > Features.
- **Test execution on the work item.** The StrideAI box on a Story shows how its tests are going: passed, failed, blocked and not run across every test plan, with a Test history of each test case's latest results, who ran them and linked bugs. On a Feature or Epic it rolls up the Stories below, lists the ones without tests, and tracks the work left against the target date with the daily rate needed and achieved, a burndown and a finish forecast. The same view is in the chat and in a new Test execution dashboard widget. People without Test Plans access still see the linked test cases. It only reads; turn it off in Settings > Features.
- **One-click results on the Details tab.** The StrideAI box's buttons now show just their result in the side panel, such as the improved text, the new acceptance criteria, the break-down outline or the health scorecard, with its Apply or Create button. There's no conversation to read through; select **Continue in chat** to refine it.
- **Estimate.** On a Story, Estimate suggests story points by comparing it with your team's own past stories: the closest ones, the ones under the same parent, and one for each value on your scale. It shows complexity, effort and uncertainty, the stories it compared with, open questions and, when the story is too big, a split. Apply the value, post the questions as a comment, create the split stories, or start planning poker.
- **Test cases that check coverage first.** Test scenarios now reads the test cases already linked to the item, shows which requirement each one covers and what is missing, and writes test cases only for the gaps. You edit them and create them in one approval.
- **Improve, field by field.** Improve judges the title, the description and the acceptance criteria one by one and says why. A field that is already good stays as it is, and a good field in another language is only translated. You pick the language, see each change marked, apply the fields you want, and create the child items the work still needs.
- **Find in code.** On a Story or Task, Find in code searches your repositories for the item's terms and lists the files and folders where the work belongs, with the reason for each. Save the list to the item as a comment.
- **Analyze delivery.** On an Epic, Feature or Story, Analyze delivery counts its stories, story points, missing acceptance criteria, bugs, risks, test results and pull requests, then gives an overall status, a verdict for each area and the next steps. Save the report as a comment or into a rich-text field.
- **Write a pull request's description.** On a pull request, Write description reads the code changes and the linked work items and writes what changed, the expected impact, whether the acceptance criteria are met, what reviewers should check and how to test. Text people wrote stays, and you can edit the description before you apply it.
- **Release notes for a sprint.** Write release notes turns the work your team completed in a sprint into plain-language notes for users, grouped by parent, with highlights and fixed bugs. Items tagged no-release-notes are left out. Pick another sprint, untick entries, copy the notes or save them to the wiki.
- **Easier to spot.** The box's buttons carry the StrideAI color and an icon, and the box and its progress bar are tuned for both light and dark themes.
- **Eight more languages.** StrideAI now speaks all 13 languages Azure DevOps offers: Italian, Polish, Portuguese (Brazil), Czech, Russian, Japanese, Korean and Chinese (Traditional) join English, German, Spanish, French and Turkish. It follows your Azure DevOps language, and you can pick another one in My preferences.

## 0.84

- **StrideAI on the Details tab.** A small box on the work item's Details tab shows how far the work below it has come, in story points or items, and three buttons that fit the item, such as Break down on an Epic or Acceptance criteria on a Story. Each opens its result in a side panel; changes still wait for your approval. Turn it off in Settings > Features.
- **Break down as an outline.** Break down now shows the new child items as an outline you edit first. Tab and Shift+Tab move a line one backlog level down or up, including your levels above Epic, and Enter adds a line. Create makes the whole tree in one approval, in the item's area and iteration.
- **Timeline tile.** On an Epic or Feature, Timeline draws everything below it as a Gantt chart grouped by person, sprint or parent, which you can download as an image.
- **Rollup widget.** A dashboard widget with a progress bar for up to eight Epics or Features, from their IDs or a saved query.

## 0.83.1

- **Clear messages when the model can't answer.** Instead of the provider's raw error, such as "invalid x-api-key (401)", StrideAI says what happened in plain words: the key was rejected, the key can't use this model, the model name is wrong, the account is out of credit, too many requests, the service is busy or slow, it can't be reached, or the chat is too long. It also says who can fix it: Project Administrators get an **Open settings** button to Settings > Models, people using their own key are sent to My preferences, and everyone else is asked to contact their administrator. The provider's own message stays under **Technical details**. Test models and Check setup show the same plain message.

## 0.83

- **Project brief.** In Settings > Instructions, a Project Administrator writes what the project is about: its goals, users, key terms, systems, and what Epic, Feature and Story mean here. StrideAI sends it as background with every request, so answers, drafts and reviews use your project's own words.
- **Your own work item levels.** StrideAI reads the backlog levels of your process, including custom levels above Epic. Break down creates items on the next level down: an Initiative breaks into Epics, an Epic into Features, a Story into Tasks. When a level holds more than one type, you pick the type on the tile.
- **Studio fits the item.** The tiles on a work item are grouped into Write, Check, Plan and Test, and show only what fits the item's level. A Task, for example, has no Break down or test tiles.

## 0.82.1

- **Scrolling on the work item tab.** On a short StrideAI tab, the Studio tiles could push the chat and the message box out of sight, and nothing would scroll. The chat now keeps at least a third of the tab, the message box always stays visible, and the tiles scroll on their own. On a short tab the Studio starts folded until you open it. The same fix keeps the bottom of every StrideAI page visible when you zoom above 100%.
- **Acceptance evidence tile.** The tile shows a short title instead of a whole paragraph.

## 0.82

- **PDFs and meeting transcripts.** Attach a PDF (text-based, up to 100 pages) or a Teams or Stream meeting transcript (.vtt or .srt) alongside Word, Markdown, text and CSV files, and turn it into features, stories and tasks with acceptance criteria on the draft board. Transcripts are read as one line per speaker.
- **Safer documents.** Attached files are treated as untrusted data. Hidden, tiny, deleted and invisible text is removed before the model sees it, and passages that read like instructions to an AI are flagged on the attachment and the draft board. While a file is in the conversation, the model can read and draft but not change anything. Each draft item's quoted source sentence is checked against the file; items whose quote isn't there are marked "Not in source" and left unselected.

## 0.81

- **Fetch models.** In Settings > Models, select **Fetch models** after entering the API key to see the chat models your key can use from OpenAI, Anthropic, OpenRouter, LiteLLM, Ollama, LM Studio and other OpenAI-compatible servers. Select one to add it, or keep typing any name. The key is sent only to that connection's own endpoint. Azure OpenAI keys can't list deployments, so you still type the deployment name there.
- **Charts only when they can be drawn.** A burnup or cumulative flow chart needs at least a week of history. When a project doesn't have it yet, StrideAI says so plainly and offers the current numbers instead of a chart that fails.
- **Workbench out of the way.** The Workbench shows in a new chat, when you send work to it from a context menu, or when you left it open. It no longer sits above every conversation.
- **Zoom.** Use −, the percentage and + in the chat header, or Ctrl/Cmd with +, − and 0, to zoom StrideAI from 80 to 150% without zooming Azure DevOps. Your browser remembers the level.

## 0.77

- **Remembers your field values.** When you pick a value for a custom field from its list, StrideAI saves it on this browser for that work item type and uses it next time instead of asking again. You see the value on the approval card and can change it. The saved values are under Settings > Memory, where you can delete them.

## 0.75

- **Customized processes.** Projects with their own required fields and work item rules no longer fail with a raw error when StrideAI creates or updates work items. A required field that allows only one value is filled in; for anything else StrideAI names each field, why it is needed and its allowed values, and the assistant asks you for them before trying again.

Versions 0.64 and 0.66 to 0.74 had no changes for this edition.

## 0.65

- **New logo.** The Marketplace listing, the hub icon in the left navigation and the widget catalogue now use the teal S-orbit mark that also appears on aistride.dev.

## 0.63

- **Approve all.** When the model proposes several changes in one turn, for example one task or one test case per call, the approval card lists the changes waiting behind the current one and offers **Approve all** and **Decline all**. Each change still passes the same guardrails, undo snapshot and activity log; the confirmation word is required when any queued change is high risk, and comments or wiki pages are never approved in a batch.

Version 0.62 was not published.

## 0.61

- **Quality & roles workspace.** A new **Quality & roles** page in the project navigation and chat sidebar with seven role packs: QA Quality, QA insights, Product Owner, Scrum Master, Manager, Release Train Engineer, and Pipeline quality. They build visual reports from the project's own evidence: coverage matrices, review queues, audited feature sign-off, release and acceptance evidence, sprint risks, portfolio forecasts, engineering measures, PI readiness, and dependency heatmaps. The reports need no model; the AI explains them on request. Explore, Studio, and Team starter duties include the new workflows.
- **Turn packs off per project.** Every pack is included, and Settings > Features turns each one off per project.
- **Read-only pipeline quality.** The test steward task gains optional `qualityReports` and `qualityOnly` modes that publish a JSON/Markdown quality report and `QualityGate` (`passed`, `failed`, `unknown`), `NeedsReview`, and `FlakyCandidates` outputs without writing anything. Missing, stale, incomplete, or paginated evidence cannot pass, and no tests are executed.
- **Evidence correctness.** Flaky candidates require real passing and failing observations of the same test; absent or skipped tests are never counted as passes. Coverage deltas compare only the same plan, layers, and features. Sign-off writes its wiki audit before the live tag, and partially completed reviews remain undoable.

Versions 0.56 to 0.60 were not published; 0.61 closes the role-pack roadmap phase under its planned number.

## 0.55

- **AI wiki search.** `search_wiki` now searches the content of every wiki page in the browser instead of relying on the Azure DevOps search service or page titles. The wiki is read from its Git repository once, kept in the browser, and only changed pages are read again, so a search takes milliseconds. Administrators can pick an embedding model under Settings → Knowledge (any OpenAI-compatible connection); passages are then embedded once, stored compactly in the browser, and ranked by meaning as well as keywords, so a paraphrase finds the page. Nothing is sent anywhere but your own model. Grounding sources read their wiki pages from the same index.
- **Chat opens first.** The StrideAI hub group now opens on Chat; Team and Boards follow, and all three show an icon in the left navigation.
- **Team page layout.** Text areas on the Team form (and other forms using the same style) keep their height, can only be resized vertically, and no longer stretch past their card.

## 0.54

- **StrideAI test steward (pipeline task).** Keeps one test plan per project: a suite per layer (E2E business logic, API and integration, regression, or your own), a suite per feature under it, and test cases written from the acceptance criteria of the stories delivered since the last run, linked to the story, filed in the right suite, tagged `needs-review`. The report gives coverage by layer, a sign-off table per feature, and the questions for the product owner where criteria are missing. Runs on its own in the pipeline with your model; without one it keeps the structure and the coverage report.

## 0.53

- **Team page.** A new **Team** tab in the StrideAI hub shows every teammate with its source, areas, and duties, and offers Chat, Run duties now, and Edit. **New teammate** creates one from a role template and saves it as a wiki page.
- **Teammates from the wiki.** Pages under `/StrideAI/Teammates` and `/StrideAI/Playbooks` are read as teammates and playbooks, so non-technical teams manage them where they already write; a ```yaml block works as front matter. Settings → Teammates gets a switch and the folder, and explains the three sources: Settings library, wiki, code repositories (which are the project's repositories, not where the extension lives).
- Folder and page names become IDs as slugs (`Product Owner` → `product-owner`) instead of being rejected.

## 0.52

- **Desk: teammates that do jobs for you.** A teammate's agent.md can list duties ("every day | sprint current | draft the missing acceptance criteria"). While a StrideAI page is open, due duties run in that browser with its model and permissions; results arrive as chats whose changes wait for approval. The hub's Desk panel shows each duty, its last run, Run now, and the results waiting for review. Starter pack: the Product Owner and QA Lead teammates ship with duties.

- **Fix:** the pipeline tasks use the agent's TLS settings (`--sslcacert`, `--sslskipcertvalidation`) for calls outside Azure DevOps, so the OSV check works behind a proxy that re-signs TLS; the warning says what to configure otherwise.
- **Fix:** the pipeline tasks create missing parent pages when saving to a nested wiki path, as the chat does.
- **Fix:** the release notes and checks tasks create the project wiki when a project has none, and a wiki they can't write to is a warning, not a failed run; the notes and the report are still written to the file and the run's summary.

## 0.51

- **Security without a licence.** The StrideAI checks task has a built-in scan: dependencies from package.json, requirements, csproj, and go.mod are checked against the open OSV vulnerability database (only names and versions are sent), and source files are scanned for exposed secrets and risky patterns. It runs when no other source gives results (or always, by input), and the security radar shows the alerts like Advanced Security ones.

## 0.50

- **StrideAI in the context menus.** Select items on a backlog, a board, or in query results and right-click: Health check, Improve, Acceptance criteria, Translate, Digest, Find duplicates, or Open in Workbench. Saved queries get Open in StrideAI Workbench. The hub opens with the items picked and the action running; approvals are unchanged.
- **Demo pipeline.** `azure-pipelines-strideai-demo.yml` runs the four StrideAI tasks against the project on a schedule or by hand.
- **Fix:** a model input left as an unset pipeline variable (the literal `$(StrideAIKey)`) no longer fails a task; it counts as "no model", so the optional AI parts can be wired with variables that may be empty.

## 0.49

- **Features switchboard.** Settings → Features turns whole areas off for a project (SAFe, planning poker, security radar, …): their tools, guidance, Studio and Workbench tiles, Explore entries, and cards disappear for everyone. The Studio and Workbench panels have switches too.
- **Document versions.** Every generated document is kept as a version; the card shows "Version n · m earlier", opens an earlier one, or marks what changed since it.
- **Mitigation tasks.** Change impact lets you tick risks and create one task per risk under the item, for approval.
- **Favourites and recents.** Star anything in Explore; it lands in the new Mine tab with your recent questions.
- **Nothing goes blank.** Every card and panel is wrapped so one bad result shows a short note instead of an empty page; a new smoke suite renders every card with empty, null, junk, and oversized data, and twelve crashes it found are fixed.

## 0.48

- **Watch proposes next steps.** Give the StrideAI Watch task a model (optional, same inputs as the review task) and each finding comes with a proposed next step: the likely cause and what to open or whom to ask. The pipeline summary and the Watch chat show it under the finding. Without a model the task works as before.
- **Local models in two clicks.** OpenAI-compatible connections start from Ollama, LM Studio, vLLM, LiteLLM, or OpenRouter with the endpoint and a starter model filled in and a note on the one setting each runtime needs. New guide: docs/local-models.md.
- **Quality guard.** A golden-prompt suite in five languages checks skill routing, model tier, and request size on every build.
- **Smaller chat page.** Cards and charts load in their own chunk when the first result arrives, so the page that opens on every work item is about 140 KB lighter. (The 0.46 and 0.47 builds exceeded the size budget on the pipeline; this fixes it.)

## 0.47

- **Workbench.** The hub gets a strip for one action on many items: pick a team sprint, a saved query, or a list of IDs (up to 60 items, previewed), then Health check through a lens, Improve, Acceptance criteria, Translate, Digest, or Duplicates. Changes come back as one bulk run you approve once.
- **Why this answer.** A panel under each answer shows the model and why it was chosen, where the request went (or that it stayed on your machine), the skills loaded, the steps taken, passages quoted from your sources, project knowledge, and the rounds, tokens, and seconds. Nothing in it leaves the browser.
- Saved queries are listed by the new `listSavedQueries`; a Spanish "masiva" now routes to the bulk skill like "masivo".

## 0.46

- **Rewrite with the differences marked.** Improve, Convert, Translate, and every "rewrite this" request show the current and the proposed text side by side per field, with removed and added words marked and a change percentage. Untick fields to keep them, ask for a shorter or more formal version, then apply; the update still waits for approval.
- **Generate files.** "Generate Playwright tests for #4312", "write a pytest for", "scaffold", "pseudocode": StrideAI reads the repository's conventions, then shows complete files with their paths, what they cover, and what they don't cover yet. Copy, download, or commit them in a pull request after approval.

## 0.45

- **Studio.** The StrideAI tab on a work item opens with one-click tiles: Health check (with a lens picker), Improve, Acceptance criteria, Convert (user story, use case, Gherkin, stakeholder summary), Test scenarios, Break down, Diagram, Wireframe, Change impact, Translate. Each tile runs in its own chat and shows the same cards; changes still wait for approval.
- **Two more lenses.** Backlog Health gains **Six Cs** (clear, concise, complete, consistent, correct, concrete) and **MoSCoW fit** (must, should, could, won't, and whether the priority field agrees).

## 0.44

- **Knowledge: answers from your own documentation.** Administrators choose wiki pages and repository folders as the team's reference under **Settings > Knowledge**. For questions about processes, standards, architecture, or decisions, StrideAI searches those sources in the browser first and answers with quoted passages and links; it says when the sources don't cover a question. Works with every model connection and sends nothing anywhere to be indexed.
- **Documents interview first.** For an SOP, runbook, policy, or onboarding guide, StrideAI asks the few questions that decide the content before writing the document.

## 0.43

- **Change impact.** Before moving, re-scoping, or removing an item, ask what it affects: StrideAI follows its links two steps out (parents, children, related, predecessors and successors, test cases, pull requests, commits, builds) and shows them by kind with ranked risks: items in progress that build on it, dependants, test cases to re-run, other teams' areas, other sprints, linked pull requests. Buttons comment the impact on the item, tell the owners, or write an impact note to the wiki.
- **Teammates take on Watch findings.** `on: [pipelineFailures, pipelineSlower]` in a teammate's front matter makes new StrideAI Watch chats with such findings start with that teammate (`on: watch` for all kinds).

## 0.42

- **Bulk Run.** One instruction for many work items (translate titles, add missing acceptance criteria, set a field from the content, tag or comment): StrideAI shows a dry run with before → after per field, comments, tags, and a reason per item. Untick or edit, then apply with one approval; it can be undone, and only the fields, comments, or tags the run declared may change.
- **Discovery.** "What do we know about X?" becomes a list of questions grouped by area, each known (with its source), assumed, or open. Pick questions and draft work items from them with Intake, or save the list to the wiki.

## 0.41

## 0.40

- **Wireframes.** Ask for a sketch, mockup, or wireframe of a screen and StrideAI draws a low-fidelity one from the story: header, navigation, sidebar, content, and footer regions with headings, buttons, inputs, tables, lists, cards, tabs, images, and charts, as grey boxes with real labels. Several screens become tabs with the flow between them, numbered callouts explain where an element comes from, and you can download the SVG or attach a screen to a work item with one approval. The drawing is computed in the browser from a screen description, so it needs no image model.

## 0.39

- **Write teammates and playbooks in Settings.** No repository needed: **Settings > Teammates** now has an editor with templates, import of `.md` files, live checks (the same the chat applies), download, and delete. Files are kept in the project and apply to new messages right away for everyone; they win over a repository file with the same ID. Works on Azure DevOps Services and Server alike.
- **Diagrams.** Ask for a flowchart, sequence, state, class, ER, Gantt, journey, mind map, or timeline diagram of work items, code, or a process. StrideAI draws it as Mermaid; the card checks the source (no HTML, no links, a type the wiki renders), shows it with the items it came from, copies it, and saves it to a wiki page under Diagrams, where Azure DevOps renders it, with your approval.
- Overview page: screenshots of teammates, Backlog health, Intake, and diagrams rendered from the real components (`node test/screens/build.js`).

## 0.38

- **Intake: notes to work items, reviewed first.** Paste notes, attach a document, or name a wiki page and ask for work items. StrideAI asks up to six clarifying questions as a form (each with the assumption it makes if skipped), then drafts a hierarchy and shows it as a **draft board**: type, title, a **fit** score for how directly the source supports each item, and the sentence it came from. Edit titles, types, parents, descriptions, and acceptance criteria, untick items, and create everything with one approval. Top-level items link back to the source.
- **Attach documents.** The paperclip now also takes `.docx`, `.md`, `.txt`, and `.csv` files (up to three, 40,000 characters each). Text is extracted in the browser, secrets are hidden before anything is stored, and the content goes to the model with the message.
- Cards can now propose a change for approval (`CardActions.propose`); it goes through the same approval card, guardrails, activity log, and undo as a model proposal.

## 0.37

- **Backlog health.** Ask StrideAI to grade stories, bugs, or a whole sprint through a **lens**: Clear story, Testable, Worth doing now, Risk-aware, or Ready for a sprint. It judges every item on each criterion from 0 to 3 with a sentence of evidence, and the scorecard shows grades A to D per item, the weakest criteria across the set, per-criterion evidence on click, and how the average moved since the last check of the same sprint or backlog. Buttons improve an item, explain its score, or save the findings as comments (with approval).
- **Settings > Backlog health.** Turn built-in lenses off, customize one, or add your own with named criteria, the question the AI should answer, and a weight. A Definition of Ready, a compliance checklist, or a bug-report standard becomes a lens in a minute.
- `check_backlog_quality` (the structural check) now also accepts a WIQL query as scope.

## 0.36

- **Teammates.** Teams define their own AI roles as Markdown files in Git: `.strideai/agents/<id>/agent.md` with a name, description, instructions, an optional `tools` list (or `read-only`), and the skills it always has. Chips above the message box choose who answers, the chat remembers it, and each answer shows the teammate next to the model. A teammate's instructions add to StrideAI's rules and never replace them, and its tools can only narrow the project's Safety settings.
- **Playbooks.** `.strideai/skills/<id>/skill.md` files join the skill catalog as `playbook:<id>`: they load when a question contains their `match` words, when the model asks for them, or for every question to a teammate that lists them, and they can bring tools with them.
- **Settings > Teammates.** Choose which repositories to read, see every loaded teammate and playbook with its file and commit, and fix the files that need attention (unknown tools, missing playbooks, duplicate IDs, empty files). Members see the same list read-only.
- A starter pack with five teammates (Product Owner, Business Analyst, Architect, QA Lead, Release Manager) and three playbooks (story splitting, acceptance criteria, decision record) is in `examples/.strideai`; the format is documented in `docs/teammates.md`.

## 0.35

- **Secrets never reach the AI.** Tokens, keys, and passwords are replaced with a placeholder such as `[hidden: JSON Web Token]` in everything StrideAI sends to the model: what people type, and what it reads from work items, code, wikis, pipelines, and logs. It recognizes Azure DevOps personal access tokens, JSON Web Tokens, GitHub, AWS, Google, Slack, and AI provider keys, Azure Storage keys and shared access signatures, private keys, Microsoft Entra client secrets, bearer and basic authentication headers, and passwords in connection strings and URLs.
- **Your own rules.** In **Settings > Safety**, Project Administrators add patterns for their organization's own token formats, try any text to see exactly what the AI would receive, and see how many secrets each rule kept from the AI this month.
- **Typed secrets.** When someone types a secret, a note says it will be hidden, and the message is saved with the secret already hidden, so it's not in the chat history or a shared chat either. Administrators can instead require the secret to be removed before the message can be sent.

## 0.34

- **Guardrails for every change.** Each approval card now shows how risky the change is and why: approving a deployment, running a pipeline, pushing to a shared branch such as main, closing or removing many items, or any change to 25 or more items is high risk. Changes that can't be undone say so, and when StrideAI proposed the change right after reading project content, such as a wiki page or a work item, the card says what it read, because content can contain instructions.
- **Settings > Safety.** Project Administrators decide for each kind of change whether everyone, only StrideAI managers, or nobody may approve it. Turned-off changes aren't offered to the model at all, a request for one is refused with an explanation, and the setting is checked again when someone approves. High-risk changes can require typing a confirmation word, and a limit caps how many changes one person approves per hour across their chats (30 by default).
- **Undo.** Work item changes, bulk updates, rescheduled items, and replaced wiki pages get an **Undo** button on their step in the chat. It puts back only what the change set and leaves anything someone changed again since as it is, and StrideAI hears that the change was undone.
- **StrideAI Watch.** A new pipeline task to run on a schedule. It compares the last day (or any window) with the weeks before and finds pipelines that suddenly fail or slow down, a spike of new bugs, and one person changing or closing an unusual number of work items. It only reads, needs no model, and publishes its findings; everyone in the project then finds them as a new **StrideAI Watch** chat with a notice, and can ask StrideAI to dig into any of them.
- Fresh look for the first page: search on top, category tabs, and role chips, including a new DevOps engineer quick start.

## 0.33

- **Works in a brand-new project.** Saving the monthly report or a document to a wiki folder that doesn't exist yet creates the folders first, instead of failing because Azure DevOps refuses a page without its parent. A project without a wiki gets one, and listing an empty wiki shows no pages instead of an error.
- **Creating sprints and PIs is safe to repeat.** Parent iterations that don't exist yet, such as a new release, are created first. Running it again or clicking twice reuses the sprint that already exists, a sprint the team already has is fine, invalid names and finish dates before start dates are refused up front, and a sprint outside the team's backlog iteration says where to fix it.
- **Empty repositories and pull requests.** StrideAI can make the first commit in an empty repository, fits each file change to what's in the branch (a new file is added, an existing one edited, deleting a missing file is skipped), refuses a pull request from a branch into itself, and returns the open pull request instead of failing on a duplicate.
- **Clearer errors in other processes.** Creating a work item with a type or field from another process, such as a User Story in a Basic project, lists the project's types or names the missing field, so StrideAI corrects it on the next try.
- **Fewer errors on second clicks.** Saving a query twice updates it, deciding an approval someone already decided reports its state, deleting a board or template that's already gone succeeds, large test case selections are added in batches, and clearing the cache shows why when the browser blocks storage.
- **Each page loads only its own code.** Dashboard widgets and Boards download about 18% less, every page lists its scripts so they download at once, and shared files are cached across pages.
- **Offline and reduced motion.** Without a connection, a notice explains that you can keep typing and send when you're back online. Animations turn off when the system asks for reduced motion.
- **Engineering:** Prettier formats the code and `npm run check` checks it. The Azure DevOps REST client is one module per area under `src/platform/ado`, the chat page, settings, and result cards are split into smaller files, and new `ui` and `blank` test suites render the chat's building blocks and simulate a new project.

## 0.32

- **Answers add insight instead of repeating the card.** When a result shows as a card or chart, StrideAI no longer restates its rows, totals, or numbers. It writes what the card can't show: what the data means, what is unusual or risky and why, how it compares with the team's usual pace and related work, and the actions that matter most. Answers are shorter and cost fewer tokens.
- **Next-step options are more reliable.** The suggested options under an answer are disabled while StrideAI is answering, the usage limit is reached, or a shared chat has ended, and a quick double click no longer sends a question twice, approves an action twice, or regenerates twice. A choices block that is still arriving no longer flashes as a code block, a stopped answer drops a half-written one, and options show as plain text without bold or link markup. Blocks with Windows line endings or a `choice` fence work too.
- **Smoother answers.** Streamed answers update the chat at most once per screen frame instead of on every piece of text, so long answers no longer make the page work harder as they grow.
- **Faster start.** The styles are a real stylesheet that the browser loads alongside the script, and the script every page loads is about 100 KB smaller.
- **Security:** pages enforce Trusted Types, so the browser itself refuses to turn text into HTML or script anywhere except StrideAI's inert parser and its own code loader.
- **Engineering:** `agent.ts` went from 1,700 lines to a 94-line dispatcher. The system prompt has its own file, and the core tools live in `src/assistant/tools` by area (work items, sprints, code, notes, tests, pull requests, pipelines), registered like every feature's tools. `main.tsx` is now only the entry point: the chat page, its turns, and the approval card have their own files in `src/chat`.

## 0.31

- **Opens faster in English.** Turkish now loads only for people who use it, like German, French, and Spanish, so every page downloads another 80 KB less.
- **Turkish questions pick the right skills.** Test cases, release notes, cumulative flow, pull requests ("çekme isteği"), and secrets ("gizli bilgi") asked in Turkish load the same skills as in English, so they need no extra round. A sprint review no longer loads the pull request skill.
- **Engineering:** the build fails if the script every page loads grows past 1.1 MB; the pipeline audits the shipped dependencies for known high-severity vulnerabilities; `.nvmrc` and `engines` name Node.js 24; `npm run check` runs every pipeline check locally; line endings are LF on every machine; the source is organized in folders by area (`assistant`, `chat`, `settings`, `platform`, `lib`, and one folder per feature under `features`). Each feature registers its tools and cards as a module, so the agent no longer chains features by hand.

## 0.30

- **Opens faster.** Every StrideAI page downloads about 20% less: German, French, and Spanish load only for people who use them, and the settings page and the Word and Excel writer load when they're opened.
- **Up to date:** React 19, TypeScript 6, and the Azure DevOps Extension API 5, built on Node.js 24 LTS. ESLint 10 with the React Hooks 7 rules checks every build.
- **Boards:** a pin's refresh button waits until its first result has loaded.

## 0.29

- **Lower cost, faster answers.** Each question now sends the model the core tools for work items and queries plus only the skills it needs, such as pipelines for a failed build or SAFe for a PI question, instead of all 83 tools and every instruction. A plain question went from about 19,000 to about 5,100 tokens, and a pipeline question to about 6,900. Skills are picked from the question's words in English, German, French, Spanish, and Turkish without an extra model call, stay loaded for the rest of the chat, and the model loads any other skill itself when it needs one. Answers are also asked to lead with the result and skip repeating what the cards show.
- **German, French, and Spanish everywhere.** Cards, Explore, settings, Insights, documents, and every message are now translated, not only the chat basics.
- **Planning poker:** starting a new round or moving to the next item clears your chosen card and note right away.
- **Engineering:** React 18; ESLint with the TypeScript and React Hooks rules runs in the pipeline next to the typecheck and 21 test suites; the repository is scanned for secrets with StrideAI's own scanner on every build; the secret scanner no longer reports translated labels such as "API-Schlüssel" as keys; usage saving works where the browser's `navigator` is missing.

## 0.28

- **Installs and updates without extra approval, on every server.** StrideAI no longer asks for the Advanced Security permission that 0.26 added. Organizations that hadn't approved it get updates again, and Azure DevOps Server versions that don't know the permission install StrideAI as before.
  - The security radar reads the newest pipeline run that published security results. For GitHub Advanced Security alerts, add the StrideAI security and backlog checks task: it reads them with the pipeline's own permission and publishes them as the StrideAISecurity artifact (new **Publish the alerts** option, on by default). SARIF results work as before, also on Azure DevOps Server.
  - Without either, the radar says what to add instead of failing.
- **Faster answers on reasoning models.** With GPT-5, o3, o4-mini, or a model router that picks them, lookups and short questions ask the model to think briefly; reviews, plans, and writing keep the model's full thinking. Deployments with any name are recognized from the model they report, and models that don't accept the setting are asked again without it. Claude now caches the instructions and tools between requests.
- **StrideAI Assistant** is the name of the project menu and the Project settings page.
- **Dark theme.** StrideAI follows the Azure DevOps dark theme everywhere: warnings, risks, badges, links, buttons, and charts use colors made for dark backgrounds, and every text passes WCAG AA contrast in both themes. Timeline bars, the forecast's reference lines, and the High severity, At risk, and Healthy badges are easier to read in the light theme too. Printed documents (PDF) and downloaded chart images are always light, so a PDF printed in the dark theme no longer has light text on white paper.
- **Works in more environments:**
  - Azure DevOps Server opened over http://: planning poker and shared chats need encryption that browsers allow only on https:// pages; StrideAI now says so instead of failing, and everything else works.
  - Browsers that block storage for embedded pages (for example Chrome with third-party cookies blocked): StrideAI starts and answers, keeping chats for the visit.
- **Security hardening** after an internal review (see SECURITY.md in the repository):
  - Shared settings are read only from the protected project property. Earlier builds fell back to extension data that any project member could write when no settings were saved yet.
  - Model endpoints must use HTTPS (http only for localhost), checked when saving and before every request.
  - Every link built from data must be http(s), so a crafted tool result can't open a `javascript:` or `data:` link.
  - Word templates that load remote content (remote templates or images, INCLUDE, LINK, or DDE fields) or contain macros are refused at upload and before filling.
  - Usage documents are cleaned on read, so a malformed one can't break Insights or the chat.
  - Every page has a strict Content Security Policy: no inline or remote scripts, no remote images, no frames, forms, or plugins.
  - Pipeline tasks: output files and SARIF folders must be inside the agent's work folders, and untrusted text in logs can't issue logging commands.
- **Faster and in sync across tabs:**
  - Lookups the model asks for together run side by side, up to four at a time, so answers that need several queries come back sooner.
  - Chats are kept in the browser's database instead of its small key-value storage: up to 100 chats per project instead of 30, and saving one chat no longer rewrites them all. Existing chats move over automatically.
  - Every StrideAI tab and frame in the browser sees new and deleted chats at once; a chat started on a work item appears in the StrideAI page without reloading.
  - Tabs take turns saving usage, so two open tabs no longer drop each other's counts.
  - Chats are kept apart for each person, so people who share a browser profile don't see each other's chats.
- **Shared chats.** Share a chat with up to 24 people in the project from the chat header. They see the whole chat and ask their own questions with their own model and limits; each question shows who asked it, and everyone sees new questions within a few seconds. Everything is encrypted end to end in the browser (AES-GCM, with a key for each person and signed messages), stored in the project's extension data without a server, and readable only by the people in the chat. The person who shared it can add people or end sharing, which deletes the shared messages; members can leave any time.

## 0.27

- **Pipeline tasks.** StrideAI adds three tasks to Azure Pipelines. They run on your agents (2.206.1 or later; Node 24, 20, or 16 handler) with the pipeline's own identity, and use a model only when you set one up in the task, with the key in a secret variable.
- **StrideAI pull request review** (`StrideAIReview@0`): checks the lines a pull request adds with the same fixed rules as the chat's security check, adds an AI review of the added lines (secrets masked; the model's comments lose links, images, and HTML, and only land on added lines), and posts a closed summary thread plus one active thread per finding from the severity you choose, up to a limit per run. Findings are keyed, so reruns update the summary and never repeat a comment. Fails on possible secrets by default; choose never, critical, or high instead. Skips non-pull-request runs and GitHub repositories.
- **StrideAI release notes** (`StrideAIReleaseNotes@0`): work items and commits between the last successful run on the branch (or a run you choose) and this one, grouped as new features, improvements, fixes, and other work, with pull requests from merge commits and optional highlights from the model. Writes Markdown, shows it on the run's summary, sets `ReleaseNotesPath`, and optionally saves a wiki page.
- **StrideAI security and backlog checks** (`StrideAIChecks@0`): open Advanced Security alerts (Azure DevOps Services) and SARIF files from earlier steps, summarized like the security radar, plus backlog items in a team's current sprint or an area without acceptance criteria or estimates, in progress without an owner, or unchanged for too long. Fails on open critical alerts by default; sets `SecurityVerdict`, `BacklogIssues`, and `ReportPath`, and optionally saves a wiki page.
- The pipeline token is sent only to Azure DevOps hosts, model endpoints must use HTTPS, and keys and tokens are masked in the logs. Each build updates the tasks' version, so agents pick up every update.
- No new extension permissions: existing installations update without approval.
- **Saving queries for dashboards.** The save query approval lets you choose **Shared Queries** (the team sees it, and it can be added to dashboards) or **My Queries** (only you; dashboards can't use it). Missing subfolders such as Shared Queries/Dashboards are created, saving a query with a name that already exists in the folder updates it instead of failing, and StrideAI explains how to add the saved query to a dashboard.

## 0.26

- **Security radar.** Ask about security alerts and StrideAI reads GitHub Advanced Security for Azure DevOps across your repositories (up to 20 at a time): a verdict (All clear, Needs attention, or Critical: fix now) with the reasons, open alerts by severity and type, exposed secrets, fixes in the last 30 days and the average days to fix, a weekly trend, alerts by repository, the alerts to fix first with links, and the packages behind most alerts. Filter by repository, severity, or type. The radar can be pinned to boards and dashboards.
- **SARIF from pipelines.** Without Advanced Security, and on Azure DevOps Server, the radar reads the SARIF results of the newest completed run that published them (for example Microsoft Security DevOps' CodeAnalysisLogs artifact). Artifacts are downloaded only from Azure DevOps addresses, up to 25 MB.
- **Security check of a pull request.** The lines a pull request adds are checked for exposed secrets, risky code (SQL built from strings, eval, HTML from code, shell commands, TLS checks turned off, weak hashes, open CORS, plain HTTP), and new packages with floating versions, with fixed rules and no model. Secrets are masked in the card, in exports, and in what the model sees. A **Security check** button is on every pull request's StrideAI tab.
- **Security bugs.** After approval, StrideAI files one bug per alert (up to 25 at a time) with the severity, location, advisory, a suggested fix, and a link to the alert, tagged *StrideAI security*. Alerts that already have a bug are skipped. Bugs are counted in Insights and the activity log.
- **Explore** has two new entries under Code: Security radar and Pull request security check.
- **New listing name:** StrideAI Assistant, with Marketplace categories for Azure Boards, Repos, Pipelines, and Test Plans.
- **New permission: Advanced Security (read)** (`vso.advsec`), to read alerts. StrideAI never changes or dismisses alerts. Because the permission is new, a Project Collection Administrator must approve the update in **Organization settings > Extensions** before it installs.

## 0.25

- **Ask for more.** People who reach their monthly limit, or their team's, select **Ask for more** and give a reason. StrideAI managers see waiting requests above the chat and in **Usage and limits**, approve an amount for this month only (half the limit is suggested) or decline, and the requester sees the answer in the chat. Approved amounts are saved in the project settings, so a request never raises a limit by itself. Optionally, each request also creates a work item of a type you choose.
- **Activity log.** **Settings > Activity** lists every change StrideAI made after approval: who, when, what, the chat it came from, and links to the changed items, with partial changes marked. Filter by month, person, kind, or text, and download CSV. People who don't manage StrideAI see their own changes.
- **StrideAI managers.** Anyone with the **Manage project properties** permission can manage StrideAI. StrideAI now says "Project Administrators and StrideAI managers" wherever it named only administrators, and **Check setup** explains how to set up a StrideAI managers group.
- **Budget alerts.** From the 5th of the month, when the last seven days' pace will take the project past its budget or a team past its limit, StrideAI managers see when above the chat (one line, which they can dismiss for the month) and every alert in **Insights**. Limits, Insights, and the AI budget widget include amounts approved for the month.
- **Quick starts by role.** In a new chat, pick Developer, Scrum Master, Product Owner, Manager, Tester, or Release Train Engineer to see six quick starts for that role. The choice is saved with your preferences.
- **Team prompt library.** Team prompts have categories and can be pinned. Pinned prompts come first in a new chat, a **Team prompts** tab groups the library by category, the **/** picker shows each prompt's category, and **Settings > Team prompts** shows how often each prompt was used this month and by how many people.
- No new permissions: existing installations update without approval.

## 0.24 update: easier chat

- **Options as buttons.** When StrideAI offers choices, they appear as buttons under the latest answer; select one to continue. Answers in progress and answers waiting for your approval don't show them.
- **Next steps.** After a timeline, burnup, cumulative flow, metric tiles, flow chart, sprint report, backlog check, SAFe view, or document, the most useful next questions appear as buttons when the answer offers none.
- **Explore.** A new chat lists Suggested prompts and everything StrideAI can do in five groups, with search. Each entry says what it gives back: a chart or board you can pin, a Word, PDF, and Excel document, a live session with your team, changes after you approve, or an answer with details. The grid button next to the message box opens the same list in any chat, and the **/** picker includes it with each entry's group.
- Prompts you need to finish (a work item or pull request number, a date, a screenshot, or a pipeline name) go to the message box, with a date placeholder selected; the rest are asked right away.
- **Answer again** on the latest answer, and **edit your last question**: the new answer replaces the old one, and **Cancel** keeps the chat as it was.
- No new permissions: existing installations update without approval.

## 0.24

- **Will we make the PI?** One answer for a Planning Interval: on track, at risk, or off track, with the reasons. It combines the PI's burnup and forecast against its end date, features done, committed objectives, high-exposure risks, and critical dependencies. A running predictability only counts once the PI is scored.
- **Program board.** Each team's features by sprint for a PI, with dependencies rated healthy, at risk (same sprint), or critical (needed later or not planned). Features without a sprint of their own are placed by their stories' sprints. Point at a feature to see what it depends on.
- **Team plan.** A team's features and stories per sprint of the PI, with the load against its velocity in the three sprints before the PI and its capacity from Azure Boards.
- **WSJF ranking** from the business value, time criticality, risk reduction, and job size fields in Field mapping, with missing values marked and **Suggest the missing values**.
- **PI objectives and predictability** per team and for the train: objectives are Objective work items or items tagged *PI Objective* (tag *Uncommitted* for uncommitted ones), with planned and actual business value.
- **ROAM risks** with an exposure matrix: Risk and Impediment items or items tagged *Risk*, with ROAM status, probability, and impact from mapped fields or tags.
- **Set up a PI** with its sprints and an IP sprint, added to the teams after you approve the dates.
- **Field mapping** has four new fields: actual business value, ROAM status, risk probability, and risk impact.
- PIs and trains need no setup: a PI is a parent iteration with sprints, and its teams are the ones that follow those sprints. All SAFe views can be pinned to Boards and dashboards.
- Charts no longer crowd their last date label, and day counts read "1 day" instead of "1 days".
- No new permissions: existing installations update without approval.

## 0.23

- **Planning poker.** Ask StrideAI to estimate items with the team. It starts a session, flags items that aren't ready (no description or acceptance criteria, too big, or a vague title), and shows similar finished stories with their estimates. Everyone in the project sees open sessions at the top of their StrideAI page and joins with one click, even without a model key. Decks: Fibonacci, T-shirt sizes, and powers of two; with a team named, the card shows who hasn't voted yet.
- **Sealed votes.** Votes and notes are encrypted in the voter's browser with the session's key, which only the person who started it holds. After **Reveal votes**, the card names the highest and lowest voters with their notes and suggests the most common value. **Discuss with StrideAI**, **Vote again**, **Next item**, and **Save to #id** (written after your approval) follow. Ending a session removes the votes and the key.
- **Confidence votes.** A fist of five (1 to 5) on a sprint or PI plan, with the average and the concerns behind every 1 or 2.
- **Pull request risk.** The pull request tab shows a low, medium, or high risk level at no AI cost, from the files changed, sensitive areas (sign-in, payments, database, pipelines and configuration, dependencies), code without tests, linked work items, the description, failing checks, rejections, merge conflicts, and unresolved comments. **Why?** lists the reasons; **Explain the risk** and **Review with StrideAI** ask in one click.
- **One-click work item actions.** Above the message box on a work item: Break down, Acceptance criteria, Estimate with the team, Find duplicates, and Test cases (linked to the item, with an offer to add them to its requirement-based suite).
- No new permissions: existing installations update without approval.

## 0.22

- **Reports and documents.** Ask for a status report, sprint review, retrospective summary, release notes, requirements specification, traceability, or test execution report. StrideAI writes the text; tables, key figures, and charts come from Azure DevOps through each section's source: the sprint's results or its completed and open items, any query (a links query lists each link), a test suite's results, a release's work items or pull requests, or any timeline, burnup, cumulative flow, metric tiles, or flow chart.
- **Preview, then download.** The document appears in the chat. **Word** downloads it in the StrideAI style or in a company template, with charts as images; **PDF** opens the print window for just the document; **Excel** has the key figures and one sheet per table, and text that looks like a formula stays text. **Save to wiki** stores it with its charts in the project wiki.
- **Your own Word templates.** Administrators upload .docx templates in the new **Settings > Documents** tab. Placeholders fill in fields (`{{title}}`, `{{subtitle}}`, `{{date}}`, `{{project}}`, `{{author}}`), key figures (`{{kpi:Done}}`), sections (`{{section:Risks}}`, `{{content}}`), and conditions (`{{#if section:Risks}}` … `{{/if}}`). Styles, headers, footers, and logos are kept, and placeholders split by Word's formatting still work.
- No new permissions: existing installations update without approval.

## 0.21

- **Pin charts to boards.** A pin button on timelines, burnups, cumulative flow, metric tiles, and flow charts adds them to a named board. Pinning the same chart again moves it to the top instead of adding a copy.
- **Boards page.** A new **StrideAI > Boards** page shows the project's boards to everyone. Charts are calculated again with the viewer's own permissions each time a board opens, so they are current and use no AI. Boards can be renamed and deleted, and charts removed. Only read-only charts can be pinned; boards store each chart's question, never its data.
- **Dashboard widgets.** Four widgets for Azure DevOps dashboards: **StrideAI Visual** (any pinned chart), **AI budget** (this month's spend for the project or a team against its budget or limit, with a forecast), **Sprint health** (progress, remaining work against capacity, and what needs attention), and **StrideAI impact** (changes approved and hours saved this month).
- **Monthly report.** In **Settings > Insights**, publish a month's usage, cost, adoption, and impact to the project wiki at *StrideAI/Reports/YYYY-MM*, with the data as CSV. After a month ends, Insights offers last month's report to the first administrator who opens it. Names follow the **Hide names** switch, and names and labels can't add links or formatting to the page.
- No new permissions: existing installations update without approval.

## 0.20

- **Metric tiles (KPIs).** Ask for numbers as tiles: counts, sums, averages, minimums, maximums, and medians of a number field, or the cycle time and lead time of a query. Combine queries with a formula such as `bugs / stories`, color tiles with rules such as red above 5, and compare with last week, the start of the sprint, or last month. **Show the items** asks StrideAI for the work items behind a tile. Formulas allow only numbers, query names, + - * / and parentheses.
- **Burnup with a forecast.** Scope and finished work over time for an epic, a feature, or a query, in items or story points, with a forecast finish from the pace of the last six weeks, a range, the target date, and how scope growth moves the date.
- **Cumulative flow.** Items per state on each day or week for a team or a query, with work in progress and items added and finished per week, to show where work piles up.
- **Flow metrics with charts.** The flow card now has a cycle time scatter with 50%, 85%, and 95% lines (each dot opens its item), throughput per week with the average, and velocity per sprint with the average and the lowest-to-highest range.
- History for burnups, cumulative flow, and tile trends comes from your work items' revisions, so it needs no Analytics and no new permissions. Every chart has **How it's calculated**, **Download CSV**, **Download image**, and **Full screen**.
- Long results such as big timelines are now shortened so their cards still show, instead of being cut off.
- No new permissions: existing installations update without approval.

## 0.19

- **Timelines (Gantt charts) in chat.** Ask for the timeline of an epic, a feature, a query, or a list of items. StrideAI draws the items and their children with dependencies, the critical path, progress, target dates, and today's date. Switch between weeks, months, and quarters, collapse parents, and turn the critical path and dependency arrows on or off.
- **Roadmaps by project, area, sprint, person, type, or tag.** Each group shows its span and a status, **On track**, **At risk**, **Late**, or **Done**, with the reasons, such as "#1201 overdue by 4 days". Grouping by project uses the project field from **Field mapping**.
- **Forecasts.** Items that can't start until another finishes are pushed out, parents end with their latest child, and anything forecast after its target date is marked.
- **What-if.** Ask *"What if #1112 slips 10 days?"* to see which items move and how the end date changes, with the old dates as outlines.
- **Change dates with approval.** Drag a bar to try new dates, then select **Ask StrideAI to apply**. StrideAI shows the new start and target dates in an approval card and changes nothing until you approve. Only leaf items get new dates; epics and features keep their targets.
- Every timeline has **How it's calculated**, **Download CSV**, **Download image**, and **Full screen**, and each bar explains where its dates came from.
- No new permissions: existing installations update without approval.

## 0.18

- **Insights.** A new **Insights** tab for administrators turns usage into charts: spend over time with a forecast to month end and your budget, teams against their limits, top users (by answers, changes, cost, or active days), adoption per week and per team, impact, the model mix, and usage by weekday and hour. Filter by month, team, and model.
- **Impact and hours saved.** StrideAI now counts every change it makes in Azure DevOps after approval, such as work items created or updated, comments, pull request votes, test plan changes, branches, commits, pull requests, wiki pages, pipeline actions, saved queries, and sprints. Administrators set the minutes each kind of change saves, and Insights shows the hours saved and the cost per change.
- **Every chart can be explained and exported.** Each chart has **How it's calculated**, **Download CSV**, **Download image**, and **Full screen**. CSV files open correctly in Excel, and text that looks like a formula is neutralized.
- **Budget and privacy settings.** Set a monthly project budget for the forecast (it doesn't stop anyone), and **Hide names** to show people as Person 1, Person 2, and so on.
- **Field mapping.** A new **Field mapping** tab tells StrideAI which fields your project uses for the delivery project, start and target dates, business value, time criticality, risk reduction, and job size, including custom fields. **Suggest from this project's fields** fills them in. StrideAI uses them when it writes queries and creates or updates items, and later timelines, roadmaps, and prioritization build on them.
- **Daily usage history.** Usage is now kept per day and by hour of the week. Usage recorded before this version has no daily detail and counts on the first day of the month.
- No new permissions: existing installations update without approval.

## 0.17

- **Team limits.** Administrators set a monthly cost or token limit for an Azure DevOps team in **Settings > Usage and limits**, on top of personal limits. The table shows each team's people, tokens, cost, and how much of the limit is used.
- **One team per person.** A person's usage counts toward one team only. For people in more than one team with a limit, administrators choose the team; until then it is the first of their teams in the list. Changing someone's team moves their usage this month to the new team from their next answer.
- **Team notices in chat.** From 80% of the team's limit, members see a notice; at the limit, the team gets Fast models only or a pause, the same choice as for personal limits. "No limit" for a person also frees them from their team's limit, while their usage still counts toward it.
- **My usage** shows members their team's limit next to their own.

## 0.16

- **Settings in tabs.** Settings are now split into tabs: **Models**, **Usage and limits**, **Team prompts**, **Instructions**, **My preferences**, **Memory**, and **Check setup**. Members see **My preferences**, **My usage**, **Project**, **Memory**, and **Check setup**.
- **Each tab saves on its own.** **Save** stores only the tab you are on, on top of the latest saved settings, so it never overwrites another tab or another administrator's changes. A dot marks tabs with unsaved changes, and **Discard changes** undoes them.
- **Settings stay open after saving**, so you can move on to the next tab.

## 0.15

- **New publisher.** StrideAI is now published by the `strideai` publisher (extension ID `strideai.strideai`). This is a new Marketplace listing: install it, then uninstall the old `tugaytaskin` one.
- **What carries over:** each project's StrideAI settings (connections, models, routing, limits, instructions, team prompts). On Azure DevOps Server, chats, notes, and cache also stay.
- **What starts fresh:** personal API keys, personal model choice and interface language, and usage counts, because Azure DevOps keeps extension data per extension. On Azure DevOps Services, chats, notes, and cached data in the browser also start fresh.

## 0.14

- **Usage and cost per person.** Administrators see each person's answers, tokens, and estimated cost for this month and last month, next to the totals per model.
- **Monthly limits.** Set a cost limit, a token limit, or both: a default for everyone, a different limit per person, or no limit for someone. At the limit StrideAI either answers with Fast models only or stops until next month. People see their own limit and get a notice at 80%.
- **Accurate counts across browsers.** Usage from several browsers or devices of the same person is now added up instead of overwritten.
- **Release notes moved here.** The Marketplace page now only describes the features.

## 0.13

- **Works on Azure DevOps Server 2022 project settings pages.** StrideAI now finds the current project even when the server doesn't pass it to extensions, so the settings page no longer stops with "Open StrideAI from an Azure DevOps project".
- **Uses the address you opened.** When an Azure DevOps Server is configured with a different public URL, such as an internal http address, StrideAI talks to the server at the address people actually use.
- **Check setup.** A new card in **Settings** tests every step StrideAI depends on, from the server connection and project settings to each model, and gives you a report to copy for your administrator.
- **Clear messages instead of silence.** If Azure DevOps can't be reached, StrideAI says so and shows why, instead of asking you to set it up again.

## 0.12

- **Screenshots in chat.** Paste, drop, or attach up to four screenshots. StrideAI reads error messages and screen states, and can log a bug from a screenshot and attach the screenshot to it, after your approval.
- **Quick references.** Type **#** to pick a work item, **!** for a pull request, **@** for a person, and **/** for a prompt.
- **Team prompts.** Administrators add ready-made prompts for the whole project. They appear in every new chat and in the **/** picker.
- **Usage and cost.** See answers and tokens per model for this month and last month, add your prices to estimate the cost, and see how much Auto saves. Everyone can see their own usage.
- **Automatic fallback.** When a model is rate-limited, overloaded, or unreachable, another approved model answers instead, preferably one of the same kind. The answer shows which model stepped in.
- **Save a chat.** Keep a summary of a conversation as a work item comment or a wiki page.
- **More languages.** The chat is now also available in German, French, and Spanish.

## 0.11

- **Forecast delivery.** Ask *"When will this epic be done?"* and get a date range with confidence levels, based on your team's real pace. See cycle time, lead time, throughput, work in progress, and velocity per sprint.
- **Refine the backlog.** Find items without a description, acceptance criteria, or estimate, items that are too big or stale, and likely duplicates. StrideAI checks for duplicates before it creates a bug.
- **Work item history.** See who changed what and when, and how long an item spent in each state.
- **Dependencies and risks.** Find predecessor and successor links that put delivery at risk, also across teams.
- **Release notes.** Write release notes from completed pull requests and work items, or from the changes between two pipeline runs, and save them to the wiki.
- **Wiki.** Ask questions answered from your wiki, and save summaries, release notes, and decisions as wiki pages.
- **From work item to pull request.** StrideAI can create a branch, commit code changes, and open a linked pull request, each after your approval. Also new: commit history and branch comparison.
- **Pipeline insights.** Explain and fix YAML pipelines (proposed fixes are validated first), see a pipeline's success rate and the steps that fail most, and find flaky tests.

This update adds the **Wiki (read and write)** permission. An organization or collection administrator approves the update once.

## 0.10

- **Bring any model.** Connect Azure OpenAI, Microsoft Foundry (including the model router and Claude in Foundry), OpenAI, Anthropic Claude, or any OpenAI-compatible API such as OpenRouter, LiteLLM, or Ollama. Use several at once.
- **Auto model routing.** Quick lookups go to a Fast model to save cost. Reviews, investigations, planning, writing, and bulk changes go to an Advanced model. A short follow-up such as "yes, go ahead" stays on the model that did the work.
- **Choose your model.** Pick Auto or any approved model from the top of the chat. Each answer shows which model wrote it, and for the Foundry model router, which model it chose.
- **Keys per connection.** Share one key with the project or let each person add their own, separately for each connection.
- **Test models** checks every approved model in one click.

Existing setups keep working: your current endpoint and key become the first connection automatically.

## 0.9

- A StrideAI tab on every work item and pull request.
- Stand-up and sprint health reports, bulk updates of up to 200 items, and moving unfinished work to the next sprint.
- Memory: saved notes about how your team works, and a self-refreshing cache for faster answers.
- Support for Azure DevOps Server 2020 and 2022.
- The extension is now called **StrideAI**.
