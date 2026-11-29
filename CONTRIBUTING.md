# Contributing to StrideAI

Thank you for helping. This guide covers how to propose a change and what a change needs before it can be merged.

## Before you start

- For a bug, open an issue with the steps to reproduce it, what you expected, and what happened. Remove names, URLs, and keys from screenshots and logs.
- For a new feature, open an issue first so we can agree on the approach.
- Report security problems privately as described in [SECURITY.md](SECURITY.md), not in an issue.
- Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Making a change

1. Fork the repository and create a branch from `main`, named like `feature/short-description` or `fix/short-description`.
2. Install dependencies with `npm ci`, on the Node.js version in [.nvmrc](.nvmrc).
3. Make the change, following the conventions in [docs/architecture.md](docs/architecture.md#conventions).
4. Format the code with Prettier, then run the checks CI runs (typecheck, lint, formatting, test, and build):

   ```sh
   npm run format
   npm run check
   ```

5. Add or update tests in `test/unit` for any logic you change. Pure modules are tested directly; code that calls Azure DevOps uses the SDK stand-ins in `test/stubs`; components are rendered to HTML in `ui.test.ts`. Run one suite with `npm test -- <name>`, for example `npm test -- ui`, and register a new suite in `test/webpack.config.js`.
6. Open a pull request into `main` that explains what changed, why, and how you tested it. Add an entry to [CHANGELOG.md](CHANGELOG.md) when users will notice the change.

## What reviewers check

- Every change to Azure DevOps goes through an approval card.
- Data from Azure DevOps, the model, or extension data is validated before use, and links use `safeHref`.
- New user-visible text is translated in every language.
- New tools belong to the core or to one skill in `src/assistant/skills.ts`, and their descriptions are short, because every description is sent to the model.
- No secrets, keys, or personal data in code, tests, screenshots, or commit history.

## Commit messages

Write the subject in the imperative, under 72 characters, for example `Add burnup forecast range`. Explain why in the body when it isn't obvious.
