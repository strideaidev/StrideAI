// Licence usage in Organization settings: paid access levels, last sign-in, and what unused ones cost. Read only. It
// never changes or removes an access level; it prepares a note that a person sends to the organization owner.
import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import { detectLanguage, getLanguage, loadLanguage, setLanguage } from "../../i18n";
import { saveFile, toCsv } from "../../lib/files";
import { errorText } from "../../lib/errors";
import { failedStatus, initializeOrganization } from "../../platform/ado/core";
import { DEFAULT_PRICES, formatMoney, IDLE_CHOICES, licenceCsv, Member, MemberRow, Prices, summarize, Usage } from "./licences";
import { loadMembers } from "./loadLicences";
import { ownerMailto, ownerMessage } from "./message";
import { lt } from "./text";

interface Saved {
  idleDays: number;
  prices: Prices;
}

const storageKey = (organization: string) => `strideai:licences:${organization}`;

export function readSaved(text: string | null): Saved {
  try {
    const value = JSON.parse(text || "null") as Partial<Saved> | null;
    const idleDays = IDLE_CHOICES.find((days) => days === value?.idleDays) || IDLE_CHOICES[0];
    const price = (input: unknown, fallback: number) =>
      typeof input === "number" && Number.isFinite(input) && input >= 0 && input < 100_000 ? input : fallback;
    const currency =
      typeof value?.prices?.currency === "string" && /^[A-Z]{3}$/.test(value.prices.currency)
        ? value.prices.currency
        : DEFAULT_PRICES.currency;
    return {
      idleDays,
      prices: {
        basic: price(value?.prices?.basic, DEFAULT_PRICES.basic),
        basicTest: price(value?.prices?.basicTest, DEFAULT_PRICES.basicTest),
        currency,
      },
    };
  } catch {
    return { idleDays: IDLE_CHOICES[0], prices: DEFAULT_PRICES };
  }
}

function Tile({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "good" | "warning";
}): React.JSX.Element {
  return (
    <div className={`tile ${tone || ""}`}>
      <span className="tile-label">{label}</span>
      <strong className="tile-value">{value}</strong>
      {detail && <span className="tile-detail">{detail}</span>}
    </div>
  );
}

const USAGE_LABEL: Record<Usage, Parameters<typeof lt>[0]> = {
  active: "active",
  idle: "unusedUsage",
  never: "neverUsage",
  new: "newUsage",
};

function Row({ row, currency }: { row: MemberRow; currency: string }): React.JSX.Element {
  const language = getLanguage();
  return (
    <tr className={row.saving > 0 ? "lic-unused" : undefined}>
      <td>
        <strong>{row.name}</strong>
        {row.email && row.email !== row.name && <small className="tex-muted"> · {row.email}</small>}
      </td>
      <td>
        {row.levelLabel}
        {row.groupRule && <small className="tex-muted"> · {lt("groupRule")}</small>}
      </td>
      <td>
        {row.lastAccess ? new Date(row.lastAccess).toLocaleDateString(language) : lt("neverShort")}
        {row.pending && <small className="tex-muted"> · {lt("pending")}</small>}
      </td>
      <td>{row.daysIdle !== undefined ? lt("daysShort", { n: row.daysIdle }) : ""}</td>
      <td>{lt(USAGE_LABEL[row.usage])}</td>
      <td>{row.saving > 0 ? <strong>{formatMoney(row.saving, currency, language)}</strong> : ""}</td>
    </tr>
  );
}

export function LicencesApp(): React.JSX.Element {
  const [organization, setOrganization] = React.useState<{ collectionUri: string; hosted: boolean; name: string }>();
  const [members, setMembers] = React.useState<Member[]>();
  const [capped, setCapped] = React.useState(false);
  const [loadedAt, setLoadedAt] = React.useState(0);
  const [saved, setSaved] = React.useState<Saved>({ idleDays: IDLE_CHOICES[0], prices: DEFAULT_PRICES });
  const [onlyUnused, setOnlyUnused] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async (collectionUri: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await loadMembers(collectionUri);
      setMembers(result.members);
      setCapped(result.capped);
      setLoadedAt(Date.now());
    } catch (reason) {
      const status = failedStatus(reason);
      setError(status === 401 || status === 403 ? lt("noAccess") : errorText(reason));
    } finally {
      setBusy(false);
    }
  }, []);

  React.useEffect(() => {
    void (async () => {
      try {
        const language = detectLanguage();
        await loadLanguage(language).catch(() => undefined);
        setLanguage(language);
        const org = await initializeOrganization();
        setOrganization(org);
        try {
          setSaved(readSaved(localStorage.getItem(storageKey(org.name))));
        } catch {
          // Storage may be blocked; the defaults apply.
        }
        if (org.hosted) await load(org.collectionUri);
      } catch (reason) {
        setError(errorText(reason));
      }
    })();
  }, [load]);

  const update = (next: Saved) => {
    setSaved(next);
    try {
      if (organization) localStorage.setItem(storageKey(organization.name), JSON.stringify(next));
    } catch {
      // The page still works; it forgets the choice.
    }
  };

  const summary = React.useMemo(
    () => (members ? summarize(members, { idleDays: saved.idleDays, prices: saved.prices, now: loadedAt }) : undefined),
    [members, saved, loadedAt],
  );
  const language = getLanguage();
  const money = (value: number) => formatMoney(value, saved.prices.currency, language);
  const rows = summary ? (onlyUnused ? summary.rows.filter((row) => row.saving > 0) : summary.rows) : [];

  const copy = async () => {
    if (!summary || !organization) return;
    try {
      await navigator.clipboard.writeText(ownerMessage(summary, organization.name, saved.prices.currency, language));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (reason) {
      setError(errorText(reason));
    }
  };

  return (
    <div className="capacity-page lic-page">
      <div className="boards-head">
        <div className="grow">
          <h1>{lt("title")}</h1>
          <p className="hint">{lt("hint")}</p>
        </div>
      </div>
      {organization && !organization.hosted && <p className="hint">{lt("server")}</p>}
      {error && <ErrorNote error={error} />}
      {organization?.hosted && (
        <section className="card">
          <div className="boards-bar capacity-bar-controls">
            <label className="field-label" htmlFor="lic-idle">
              {lt("unusedFor")}
            </label>
            <select
              id="lic-idle"
              className="input capacity-select"
              value={saved.idleDays}
              onChange={(event) => update({ ...saved, idleDays: Number(event.target.value) })}
            >
              {IDLE_CHOICES.map((days) => (
                <option key={days} value={days}>
                  {lt("days", { n: days })}
                </option>
              ))}
            </select>
            <span className="field-label">{lt("prices")}</span>
            <label className="lic-price">
              {lt("basic")}
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                value={saved.prices.basic}
                onChange={(event) => update({ ...saved, prices: { ...saved.prices, basic: Math.max(0, Number(event.target.value) || 0) } })}
              />
            </label>
            <label className="lic-price">
              {lt("basicTest")}
              <input
                className="input"
                type="number"
                min={0}
                step="0.01"
                value={saved.prices.basicTest}
                onChange={(event) =>
                  update({ ...saved, prices: { ...saved.prices, basicTest: Math.max(0, Number(event.target.value) || 0) } })
                }
              />
            </label>
            <label className="lic-price">
              {lt("currency")}
              <input
                className="input"
                maxLength={3}
                value={saved.prices.currency}
                onChange={(event) => {
                  const currency = event.target.value.toUpperCase();
                  if (/^[A-Z]{0,3}$/.test(currency))
                    update({ ...saved, prices: { ...saved.prices, currency: currency.length === 3 ? currency : saved.prices.currency } });
                }}
              />
            </label>
            <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => void load(organization.collectionUri)}>
              {busy ? "…" : lt("refresh")}
            </button>
          </div>
          {!summary ? (
            busy && <p className="hint">…</p>
          ) : (
            <>
              <div className="tiles compact">
                <Tile label={lt("paid")} value={String(summary.paid)} detail={money(summary.monthlyCost)} />
                <Tile
                  label={lt("unused", { days: summary.idleDays })}
                  value={String(summary.idle)}
                  tone={summary.idle ? "warning" : undefined}
                />
                <Tile label={lt("never")} value={String(summary.never)} tone={summary.never ? "warning" : undefined} />
                <Tile
                  label={lt("saving")}
                  value={money(summary.monthlySaving)}
                  detail={lt("perYear", { value: money(summary.yearlySaving) })}
                  tone={summary.monthlySaving ? "good" : undefined}
                />
              </div>
              {!summary.monthlySaving && <p>{lt("nothing", { days: summary.idleDays })}</p>}
              {!!summary.groupRuled && <p className="hint">{lt("groupRuleHint", { n: summary.groupRuled })}</p>}
              {capped && <p className="hint">{lt("capped")}</p>}
              <div className="boards-bar">
                <button type="button" className="btn btn-small" disabled={!summary.monthlySaving} onClick={() => void copy()}>
                  {copied ? lt("copied") : lt("copy")}
                </button>
                <a
                  className={`btn btn-small btn-ghost${summary.monthlySaving ? "" : " disabled"}`}
                  href={
                    summary.monthlySaving && organization
                      ? ownerMailto(summary, organization.name, saved.prices.currency, language)
                      : undefined
                  }
                >
                  {lt("email")}
                </a>
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() =>
                    saveFile(
                      new Blob([toCsv(licenceCsv(summary))], { type: "text/csv;charset=utf-8" }),
                      `licence-usage-${organization?.name || "organization"}.csv`,
                    )
                  }
                >
                  {lt("csv")}
                </button>
                <label className="check inline">
                  <input type="checkbox" checked={onlyUnused} onChange={(event) => setOnlyUnused(event.target.checked)} />
                  <span>{lt("onlyUnused")}</span>
                </label>
              </div>
              <h2>{lt("byLevel")}</h2>
              <table className="tex-table">
                <thead>
                  <tr>
                    <th>{lt("level")}</th>
                    <th>{lt("people")}</th>
                    <th>{lt("unusedPeople")}</th>
                    <th>{lt("cost")}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byLevel.map((entry) => (
                    <tr key={entry.level}>
                      <td>{entry.label}</td>
                      <td>{entry.people}</td>
                      <td>{entry.idle}</td>
                      <td>{entry.monthlyCost ? money(entry.monthlyCost) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="tex-table lic-table">
                <thead>
                  <tr>
                    <th>{lt("name")}</th>
                    <th>{lt("level")}</th>
                    <th>{lt("lastSignIn")}</th>
                    <th>{lt("idle")}</th>
                    <th />
                    <th>{lt("saving")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Row key={row.id} row={row} currency={saved.prices.currency} />
                  ))}
                </tbody>
              </table>
              <p className="hint">{lt("footnote")}</p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
