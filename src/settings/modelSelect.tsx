import * as React from "react";
import { t } from "../i18n";
import { AUTO_MODEL, Connection, ModelOption } from "./settingsStore";

export function optionLabel(option: ModelOption): string {
  const tier = t(option.tier === "fast" ? "tierFast" : "tierSmart");
  return `${option.label} · ${tier}${option.ready ? "" : ` · ${t("keyNeeded")}`}`;
}

/** The short name of a model choice: Auto or the model's label. */
export function choiceLabel(choice: string, options: ModelOption[]): string {
  return options.find((option) => option.ref === choice)?.label || t("modelAuto");
}

interface ModelSelectProps {
  id?: string;
  className?: string;
  options: ModelOption[];
  value: string;
  onChange: (value: string) => void;
  /** Adds an empty choice with this label that means "use the project default". */
  defaultLabel?: string;
  autoLabel?: string;
  /** Model names only, for the narrow chat header. */
  compact?: boolean;
}

/** Auto plus the approved models, grouped by connection. */
export function ModelSelect({
  id,
  className,
  options,
  value,
  onChange,
  defaultLabel,
  autoLabel,
  compact,
}: ModelSelectProps): React.JSX.Element {
  const groups: { connection: Connection; items: ModelOption[] }[] = [];
  for (const option of options) {
    const group = groups.find((item) => item.connection.id === option.connection.id);
    if (group) group.items.push(option);
    else groups.push({ connection: option.connection, items: [option] });
  }
  return (
    <select
      id={id}
      className={className || "input"}
      value={value}
      aria-label={id ? undefined : t("modelPicker")}
      onChange={(event) => onChange(event.target.value)}
    >
      {defaultLabel !== undefined && <option value="">{defaultLabel}</option>}
      <option value={AUTO_MODEL}>{autoLabel || t("autoOption")}</option>
      {groups.map(({ connection, items }) => (
        <optgroup key={connection.id} label={connection.name}>
          {items.map((option) => (
            <option key={option.ref} value={option.ref}>
              {compact ? option.label : optionLabel(option)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
