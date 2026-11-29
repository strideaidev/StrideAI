---
name: Story splitting
description: How to split a large story into small, independently valuable ones
match: [split, "too big", slice, "break down", smaller stories]
---

When a story is too large, split it along these lines, in this order of preference:

1. Workflow steps: each step a user takes becomes its own story (enter data → review → confirm).
2. Business rules: one story per rule or variation (standard customer, VIP customer, blocked customer).
3. Data variations: one story per input or output type (CSV import first, Excel later).
4. Happy path first, then error handling and edge cases as separate stories.
5. Platform or channel: web first, mobile later, API later.
6. Spike: when nobody knows how, create a time-boxed investigation story with a question to answer.

Rules for every split:

- Each resulting story must deliver something a user or stakeholder can see or use on its own.
- Keep the original story as the parent (Feature) or close it with a comment that lists the new stories.
- Carry over acceptance criteria to the story they belong to; do not duplicate them.
- Propose the split as a list first and create the items only after the person agrees.
