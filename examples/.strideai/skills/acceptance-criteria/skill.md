---
name: Acceptance criteria
description: Writing acceptance criteria a tester can check
match: [acceptance criteria, "acceptance criterion", "definition of done", testable]
---

Write acceptance criteria so that someone who was not in the conversation can decide pass or fail.

Format, one criterion per line:

- Given <starting situation>, when <action>, then <observable result>.

Rules:

- One behaviour per criterion. Split "and" into two criteria.
- Observable results only: what the user sees, what is stored, what is sent. Never "works correctly" or "is user-friendly".
- Include the unhappy paths that matter: invalid input, missing permission, timeout, empty state.
- Add measurable limits where they exist: response time, maximum file size, number of retries.
- Keep between three and eight criteria. More than eight usually means the story should be split.
- Use the team's domain words exactly as they appear in the work items and the wiki.
