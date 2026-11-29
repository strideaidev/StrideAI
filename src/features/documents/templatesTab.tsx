import * as React from "react";
import * as SDK from "azure-devops-extension-sdk";
import { AdoProject } from "../../platform/ado";
import { IconTrash } from "../../chat/icons";
import { getLanguage, t } from "../../i18n";
import { deleteTemplate, listTemplates, MAX_TEMPLATE_BYTES, uploadTemplate, WordTemplate } from "./templatesStore";

const PLACEHOLDERS: [string, string][] = [
  ["{{title}}", "templatesHelpTitle"],
  ["{{subtitle}}", "templatesHelpSubtitle"],
  ["{{date}}", "templatesHelpDate"],
  ["{{project}}", "templatesHelpProject"],
  ["{{author}}", "templatesHelpAuthor"],
  ["{{content}}", "templatesHelpContent"],
  ["{{section:Risks}}", "templatesHelpSection"],
  ["{{kpi:Done}}", "templatesHelpKpi"],
  ["{{#if section:Risks}} … {{/if}}", "templatesHelpIf"],
];

/** Administrators upload Word templates with placeholders; everyone can then download documents in them. */
export function TemplatesTab({ project }: { project: AdoProject }): React.JSX.Element {
  const [templates, setTemplates] = React.useState<WordTemplate[]>();
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{ text: string; error?: boolean }>();
  const input = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(
    () =>
      listTemplates(project.id)
        .then(setTemplates)
        .catch((error: unknown) => {
          setTemplates([]);
          setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
        }),
    [project.id],
  );
  React.useEffect(() => {
    void load();
  }, [load]);

  const upload = async (file: File) => {
    setBusy(true);
    setMessage(undefined);
    try {
      const user = SDK.getUser();
      const saved = await uploadTemplate(
        project.id,
        file.name,
        new Uint8Array(await file.arrayBuffer()),
        user.displayName || user.name || "",
      );
      setMessage({ text: t("templatesUploaded", { name: saved.name }) });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const remove = async (template: WordTemplate) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await deleteTemplate(project.id, template.id);
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
    }
  };
  const date = (iso: string) =>
    iso ? new Date(iso).toLocaleDateString(getLanguage(), { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <>
      <section className="card">
        <h2>{t("templatesTitle")}</h2>
        <p className="hint">{t("templatesHint", { size: Math.round(MAX_TEMPLATE_BYTES / 1024) })}</p>
        {templates === undefined ? (
          <p className="hint">{t("loading")}</p>
        ) : templates.length === 0 ? (
          <p className="hint">{t("templatesNone")}</p>
        ) : (
          <ul className="template-list">
            {templates.map((template) => (
              <li key={template.id}>
                <div className="grow">
                  <strong>{template.name}</strong>
                  <span className="hint">
                    {t("templatesMeta", {
                      size: Math.max(1, Math.round(template.size / 1024)),
                      name: template.uploadedBy || "–",
                      date: date(template.uploadedAt),
                    })}
                  </span>
                  <span className="template-placeholders">
                    {template.placeholders.length
                      ? template.placeholders.map((item) => `{{${item}}}`).join("  ")
                      : t("templatesNoPlaceholders")}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  disabled={busy}
                  aria-label={t("templatesDelete", { name: template.name })}
                  title={t("templatesDelete", { name: template.name })}
                  onClick={() => void remove(template)}
                >
                  <IconTrash size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="report-row">
          <input
            ref={input}
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="visually-hidden"
            id="template-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? t("docPreparing") : t("templatesUpload")}
          </button>
          {message && (
            <span className={message.error ? "error-text" : "hint"} role={message.error ? "alert" : "status"}>
              {message.text}
            </span>
          )}
        </div>
      </section>
      <section className="card">
        <h2>{t("templatesHelpTitleHeading")}</h2>
        <p className="hint">{t("templatesHelpIntro")}</p>
        <table className="doc-table template-help">
          <tbody>
            {PLACEHOLDERS.map(([code, key]) => (
              <tr key={code}>
                <td>
                  <code>{code}</code>
                </td>
                <td>{t(key as Parameters<typeof t>[0])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
