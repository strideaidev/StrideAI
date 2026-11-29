# Publish StrideAI privately for your organization

There are two ways to run StrideAI:

1. **Install it from the Marketplace.** Open [StrideAI on the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=strideai.strideai) and install it into your organization. Updates arrive automatically. This is the simplest option.
2. **Publish your own private copy.** Build StrideAI from this repository and publish it under your own Marketplace publisher, as a private extension shared only with your organization. Choose this when your policies only allow extensions your team has reviewed and built, when you want to decide when updates roll out, or when you want to change the code.

This guide covers option 2. StrideAI is MIT licensed, so you may build, change, and publish your own copy.

> [!IMPORTANT]
> An organization should install **either** the Marketplace listing **or** your own copy, not both. Both add pipeline tasks with the same names (`StrideAIReview`, `StrideAIChecks`, ...), so pipelines could not tell them apart. Settings, keys, and chats belong to the extension that saved them, so they do not move between the two: when you switch, uninstall one, install the other, and set up the model connections again in **Project settings > StrideAI**.

## 1. Get your own copy of the code

- **Public fork:** select **Fork** on GitHub. A fork of a public repository is always public.
- **Private copy:** create an empty private repository in your account or organization (for example on GitHub or in Azure Repos), then:

  ```sh
  git clone https://github.com/strideaidev/StrideAI.git
  cd StrideAI
  git remote rename origin upstream
  git remote add origin https://github.com/<your-org>/strideai.git
  git push -u origin main
  ```

Keep the `upstream` remote: you need it to take updates later (step 7).

## 2. Create a Marketplace publisher

Skip this step if you only use Azure DevOps Server (see step 6); a server does not need a Marketplace publisher.

1. Sign in to the [Visual Studio Marketplace publishing portal](https://marketplace.visualstudio.com/manage/createpublisher) with the Microsoft or work account that should own the extension.
2. Choose a **publisher ID**, for example `contoso-devtools`. The ID cannot be changed later. Add teammates as members of the publisher so more than one person can publish.

## 3. Move the extension to your publisher

Run one command with your publisher ID. The extension ID and display name are optional:

```sh
npm ci
npm run own-publisher -- --publisher contoso-devtools --id strideai --name "StrideAI (Contoso)"
```

The script makes small text edits and prints each one:

| File | What changes |
| --- | --- |
| `vss-extension.json` | `publisher`, `id`, `name`, every contribution ID (they must start with the extension ID), and `"public": false` |
| `vss-extension-dev.json` | The same publisher, with the ID `<id>-dev`, for a test listing |
| `tasks/*/task.json` | A new ID for each pipeline task |

Every pipeline task needs its own ID, so that your tasks never collide with the tasks of the Marketplace listing. The script derives each ID from your publisher, extension ID, and task name, so running it again with the same values changes nothing, and a new task added upstream gets its own ID the next time you run it.

You may also change the `links`, `description`, and icons in `vss-extension.json`. Commit the result:

```sh
git commit -am "Publish StrideAI under contoso-devtools"
```

## 4. Build the package

You need Node.js 24 and npm 11.

```sh
npm run check     # typecheck, lint, formatting, tests, and build
npm run package   # builds and writes out/<publisher>.<id>-<version>.vsix
```

`npm run package` also raises the patch number of `version` in `vss-extension.json` (0.80.0 becomes 0.80.1), because the Marketplace only accepts an upload with a higher version than the last one. Commit that change.

## 5. Publish privately and share with your organization

`"public": false` keeps the listing private: only the organizations you share it with can see and install it. Pick one way to publish.

**By hand**

1. Open your publisher on the [publishing portal](https://marketplace.visualstudio.com/manage), select **New extension > Azure DevOps**, and upload the `.vsix`. For later versions, select the extension's **...** menu and then **Update**.
2. In the same **...** menu, select **Share/Unshare**, and add your Azure DevOps organization name (the `<org>` in `https://dev.azure.com/<org>`). Sharing stays in place for later versions.

**From the command line**

1. Create a personal access token in Azure DevOps (**User settings > Personal access tokens**) with **Organization: All accessible organizations** and the **Marketplace (Manage)** scope. Treat it like a password.
2. Publish and share in one step:

   ```sh
   npx tfx extension publish --vsix out/contoso-devtools.strideai-0.80.1.vsix --token <token> --share-with <org>
   ```

**From GitHub Actions**

The repository's `.github/workflows/publish.yml` builds, checks, and publishes the version in `vss-extension.json`. Start it under **Actions > Publish to Marketplace > Run workflow**. It signs in one of two ways:

- **Trusted Publishing, no secret:** on your publisher's page, open **Trusted Publishing** (`https://marketplace.visualstudio.com/manage/publishers/<publisher>/trustedpublishing`) and add a policy for your repository and the workflow `publish.yml`. This sign-in can upload and update but cannot share, so share the listing once by hand as above.
- **A token:** save the token from the command line steps as the repository secret `MARKETPLACE_TOKEN`, and the organizations to share with, separated by commas, as the repository variable `MARKETPLACE_SHARE_WITH`.

Then install it: in Azure DevOps, open **Organization settings > Extensions > Shared**, select your StrideAI, and **Install**. Continue with [Connect a model](https://aistride.dev/docs/get-started/connect-a-model/).

## 6. Azure DevOps Server

StrideAI runs on Azure DevOps Server 2020.1 and later, including 2022 and the current version. Azure DevOps Server 2019 is not supported. Pipeline tasks need agent 2.206.1 or later; on Azure DevOps Server 2020 that means Patch 9 or a newer agent.

A server installs a `.vsix` directly, without the Marketplace. To run StrideAI as it is, download the `.vsix` and its checksum from [Releases](https://github.com/strideaidev/StrideAI/releases/latest) and skip step 1 below. To run your own copy:

1. Build the package as in step 4 (step 3 still matters: it gives your tasks their own IDs).
2. As a Project Collection Administrator, open `https://<server>/<virtual-directory>/_gallery/manage`, for example `https://devops.contoso.com/tfs/_gallery/manage`.
3. Select **Upload extension**, choose the `.vsix`, then select the extension, **Install**, and pick the collections.

To update, upload the newer `.vsix` on the same page. Settings, keys, and chats are kept.

## 7. Keep your copy up to date

```sh
git fetch upstream
git merge upstream/main
npm run own-publisher -- --publisher contoso-devtools --id strideai --name "StrideAI (Contoso)"
npm run check
npm run package
```

- If the merge stops on the `version` line of `vss-extension.json`, keep the upstream version; it is the newer one.
- Running `own-publisher` again after each merge is safe: it changes only what an update added, such as a new pipeline task or contribution.
- Read [CHANGELOG.md](../CHANGELOG.md) for what changed, then publish as in step 5 or 6.
- On a public GitHub fork, **Sync fork** on the repository page does the fetch and merge for you.
