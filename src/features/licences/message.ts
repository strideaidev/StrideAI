// The note for the organization owner: what could be saved and who it concerns. People send it themselves; StrideAI
// never sends anything and never changes an access level.
import { formatMoney, LicenceSummary } from "./licences";
import { lt } from "./text";

/** At most this many people are named in the note; the CSV has everyone. */
export const MESSAGE_NAMES = 40;

export function ownerMessage(summary: LicenceSummary, organization: string, currency: string, language: string): string {
  const unused = summary.rows.filter((row) => row.saving > 0);
  const lines = unused
    .slice(0, MESSAGE_NAMES)
    .map((row) =>
      lt(
        "listLine",
        { name: row.name, level: row.levelLabel, last: row.lastAccess?.slice(0, 10) || lt("neverShort", undefined, language) },
        language,
      ),
    );
  if (unused.length > MESSAGE_NAMES) lines.push(lt("more", { n: unused.length - MESSAGE_NAMES }, language));
  return lt(
    "message",
    {
      org: organization,
      count: unused.length,
      days: summary.idleDays,
      never: summary.never,
      month: formatMoney(summary.monthlySaving, currency, language),
      year: formatMoney(summary.yearlySaving, currency, language),
      list: lines.join("\n"),
    },
    language,
  );
}

/** A mailto link with counts only: names stay out of the link, the person pastes the full note if they want. */
export function ownerMailto(summary: LicenceSummary, organization: string, currency: string, language: string): string {
  const unused = summary.rows.filter((row) => row.saving > 0).length;
  const body = lt(
    "emailBody",
    { org: organization, count: unused, days: summary.idleDays, month: formatMoney(summary.monthlySaving, currency, language) },
    language,
  );
  return `mailto:?subject=${encodeURIComponent(lt("subject", undefined, language))}&body=${encodeURIComponent(body)}`;
}
