# License Manager for Azure DevOps AI: find paid access levels nobody uses

**Stop paying for Azure DevOps licences nobody uses.** License Manager for Azure DevOps AI adds a **License Manager** page to **Organization settings**. It lists everyone with a paid access level (Basic, or Basic + Test Plans), when they last signed in, and what the unused ones cost each month and each year.

**How it works, in three steps:**

1. Open **Organization settings > License Manager** and pick a period: 30, 60 or 90 days.
2. The page highlights every paid licence nobody has used for that long, and shows how much moving them to the free Stakeholder level would save.
3. Copy a ready-made note for the organization owner, or download the list as CSV. The owner decides; the extension never changes anything.

![License Manager page: 17 paid licences costing $286 a month, 6 unused for 30+ days, 2 never signed in, $140 a month ($1,680 a year) that could be saved, a table by access level, and the unused people highlighted with their last sign-in and what each would save](images/licences/unused.png)

## Read only, by design

- **It never changes or removes an access level.** The extension asks Azure DevOps for one permission only: to read member entitlements (`vso.memberentitlementmanagement`). It has no code that writes, changes or deletes anything.
- **A person decides.** The page prepares a note for the organization owner. You copy it, open it in your email app, or download the list as CSV. StrideAI never sends anything itself.
- **No servers, no telemetry.** The page runs in your browser and talks only to your Azure DevOps organization. Nothing goes to the publisher or any third party.

## What you see

- **Unused for 30, 60 or 90 days.** Pick the period. Paid access levels whose holder has not signed in for that long are highlighted, the most expensive and longest unused at the top.
- **Never signed in.** People who were given a paid access level but never used it, once they have had the same grace period as everyone else.
- **What it costs.** Monthly and yearly cost per access level, and what moving the unused ones to Stakeholder would save. The prices start at Microsoft's public list prices in US dollars; change them, and the currency, to what your organization actually pays. The page remembers them in your browser.
- **Things to know.** Access levels assigned by a group rule are marked, because the rule has to change rather than the person. Stakeholder, Visual Studio subscriptions and GitHub Enterprise access never count as savings.

![Everyone in the organization over 90 days: the unused paid licences at the top, then Stakeholder and Visual Studio subscribers, who never count as savings, people invited recently, and active users](images/licences/everyone.png)

_Pictures show a made-up organization._

## Who can use it

Install it from the Marketplace into your organization, then open **Organization settings > License Manager**. Reading member entitlements needs the same rights as the **Users** page: Project Collection Administrators, or people with access to user management. Others see a short note instead of the list.

Azure DevOps Services only. Azure DevOps Server manages access levels in its own administration console.

## Open source

License Manager for Azure DevOps AI is part of [StrideAI](https://github.com/strideaidev/StrideAI), free and open source under the MIT licence. Questions and ideas are welcome in [GitHub Discussions](https://github.com/strideaidev/StrideAI/discussions).
