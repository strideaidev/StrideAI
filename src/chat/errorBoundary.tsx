import * as React from "react";
import { t } from "../i18n";

interface Props {
  /** What the boundary protects, for the message: "card", "panel", or a title. */
  label?: string;
  children: React.ReactNode;
}

interface State {
  error?: string;
}

/** Keeps one broken card or panel from taking the whole page down: it shows a short note with the error instead. */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  render(): React.ReactNode {
    if (this.state.error === undefined) return this.props.children;
    return (
      <div className="card render-error" role="alert">
        <strong>{t("renderFailed", { what: this.props.label || t("renderFailedPart") })}</strong>
        <small>{this.state.error}</small>
        <button type="button" className="link-button" onClick={() => this.setState({ error: undefined })}>
          {t("retry")}
        </button>
      </div>
    );
  }
}
