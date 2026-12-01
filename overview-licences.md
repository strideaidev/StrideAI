# License Manager for Azure DevOps AI: find paid access levels nobody uses

**See where your Azure DevOps organization pays for access nobody uses.** License Manager for Azure DevOps AI adds a **License Manager** page to **Organization settings**. It lists everyone with a paid access level (Basic, or Basic + Test Plans), when they last signed in, and what the unused ones cost each month and each year.

## Read only, by design

- **It never changes or removes an access level.** The extension asks Azure DevOps for one permission only: to read member entitlements (`vso.memberentitlementmanagement`). It has no code that writes, changes or deletes anything.
- **A person decides.** The page prepares a note for the organization owner. You copy it, open it in your email app, or download the list as CSV. StrideAI never sends anything itself.
- **No servers, no telemetry.** The page runs in your browser and talks only to your Azure DevOps organization. Nothing goes to the publisher or any third party.

## What you see

- **Unused for 30, 60 or 90 days.** Pick the period. Paid access levels whose holder has not signed in for that long are highlighted, the most expensive and longest unused at the top.
- **Never signed in.** People who were given a paid access level but never used it, once they have had the same grace period as everyone else.
- **What it costs.** Monthly and yearly cost per access level, and what moving the unused ones to Stakeholder would save. The prices start at Microsoft's public list prices in US dollars; change them, and the currency, to what your organization actually pays. The page remembers them in your browser.
- **Things to know.** Access levels assigned by a group rule are marked, because the rule has to change rather than the person. Stakeholder, Visual Studio subscriptions and GitHub Enterprise access never count as savings.

## Who can use it

Install it from the Marketplace into your organization, then open **Organization settings > License Manager**. Reading member entitlements needs the same rights as the **Users** page: Project Collection Administrators, or people with access to user management. Others see a short note instead of the list.

Azure DevOps Services only. Azure DevOps Server manages access levels in its own administration console.

## Open source

License Manager for Azure DevOps AI is part of [StrideAI](https://github.com/strideaidev/StrideAI), free and open source under the MIT licence. Questions and ideas are welcome in [GitHub Discussions](https://github.com/strideaidev/StrideAI/discussions).
