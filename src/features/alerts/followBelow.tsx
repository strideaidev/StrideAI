// "Follow this and everything below" in the StrideAI box: one click follows the item and its children, as if the person
// pressed Follow on each. It loads only in projects with Notify me on.
import * as React from "react";
import { AdoProject } from "../../platform/ado";
import { MAX_FOLLOWS } from "../../platform/ado/notifications";
import { errorText } from "../../lib/errors";
import { followBelow } from "./alerts";
import { at } from "./text";

export function FollowBelow({ project, id }: { project: AdoProject; id: number }): React.JSX.Element {
  const [state, setState] = React.useState<"idle" | "busy" | { followed: number; more: number } | { error: string }>("idle");
  const follow = async () => {
    setState("busy");
    try {
      setState(await followBelow(project, id));
    } catch (error) {
      setState({ error: errorText(error) });
    }
  };
  if (typeof state === "object" && "followed" in state) {
    return (
      <p className="box-note" role="status">
        {at("followDone", { count: state.followed })}
        {state.more > 0 ? ` ${at("followMore", { count: state.more })}` : ""}
      </p>
    );
  }
  return (
    <>
      <button
        type="button"
        className="box-link"
        title={at("followBelowHint", { count: MAX_FOLLOWS })}
        disabled={state === "busy"}
        onClick={() => void follow()}
      >
        {state === "busy" ? at("following") : at("followBelow")}
      </button>
      {typeof state === "object" && "error" in state && (
        <p className="box-note pin-error" role="alert">
          {at("failed", { error: state.error })}
        </p>
      )}
    </>
  );
}

export default FollowBelow;
