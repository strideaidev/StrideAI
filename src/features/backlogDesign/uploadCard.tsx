// The door to Backlog design that needs no typing: pick or drop a document and the design starts. It also says how to
// get a file here from SharePoint, OneDrive or Teams, because StrideAI has no connection to them.
import * as React from "react";
import { IconUpload } from "../../chat/icons";
import { t } from "../../i18n";
import { DOCUMENT_TYPES, MAX_DOCUMENTS, MAX_FILE_BYTES } from "../intake/documents";
import { tb, UiKey, useBacklogTexts } from "./texts";

const HELP: UiKey[] = [
  "uploadHelpTeams",
  "uploadHelpSharePoint",
  "uploadHelpOffice",
  "uploadHelpRecordings",
  "uploadHelpWiki",
  "uploadHelpPrivacy",
];

export interface UploadCardProps {
  /** The Epic or Feature the new items go under; the backlog starts from the top when left out. */
  underId?: number;
  /** Why the item a link named cannot be the parent; the card then adds at the top level as usual. */
  note?: string;
  disabled?: boolean;
  /** Starts with the help open, for people sent here with a file that is somewhere else. */
  helpOpen?: boolean;
  onFiles: (files: File[]) => void;
}

export function UploadCard({ underId, note, disabled, helpOpen = false, onFiles }: UploadCardProps): React.JSX.Element {
  useBacklogTexts();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [help, setHelp] = React.useState(helpOpen);
  const [over, setOver] = React.useState(false);
  const helpId = React.useId();
  return (
    <section
      className={`upload-card ${over ? "over" : ""}`}
      aria-label={t("capBacklogDocTitle")}
      onDragOver={(event) => {
        if (disabled || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        if (disabled) return;
        event.preventDefault();
        setOver(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <span className="upload-icon" aria-hidden="true">
        <IconUpload size={18} />
      </span>
      <div className="upload-text">
        <strong>{t("capBacklogDocTitle")}</strong>
        <p>{tb("uploadBody")}</p>
        {underId ? <p className="upload-under">{tb("uploadUnder", { id: underId })}</p> : null}
        {note ? (
          <p className="upload-under" role="alert">
            {note}
          </p>
        ) : null}
        <div className="upload-actions">
          <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => fileRef.current?.click()}>
            <IconUpload size={14} />
            {t("chooseFile")}
          </button>
          <span className="hint">{tb("uploadDrop")}</span>
        </div>
        <p className="upload-types">{tb("uploadTypes", { count: MAX_DOCUMENTS, size: MAX_FILE_BYTES / 1024 / 1024 })}</p>
        <button type="button" className="link-button" aria-expanded={help} aria-controls={helpId} onClick={() => setHelp(!help)}>
          {tb("uploadHelpLink")}
        </button>
        {help && (
          <div className="upload-help" id={helpId}>
            <strong>{tb("uploadHelpTitle")}</strong>
            <ul>
              {HELP.map((key) => (
                <li key={key}>{tb(key)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={DOCUMENT_TYPES.join(",")}
        multiple
        hidden
        onChange={(event) => {
          onFiles(Array.from(event.target.files || []));
          event.target.value = "";
        }}
      />
    </section>
  );
}
