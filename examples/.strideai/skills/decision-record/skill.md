---
name: Decision record
description: Writing a short architecture or product decision record to the wiki
match: [decision record, "ADR", "why did we decide", "record the decision"]
tools: [save_wiki_page, read_wiki_page, search_wiki]
---

When the team makes a decision worth remembering, write it down in the wiki as a short record.

Page path: /Decisions/<YYYY-MM-DD> <short title>

Sections, each a short paragraph or list:

1. Context: the problem and the forces at play (constraints, deadlines, existing systems).
2. Options considered: two to four, one line each with the main trade-off.
3. Decision: what was chosen and who agreed.
4. Consequences: what becomes easier, what becomes harder, what must be revisited and when.
5. Links: the work items, pull requests, and pages involved.

Before saving, search the wiki for an existing record on the same topic and offer to update it instead of creating a second one.
