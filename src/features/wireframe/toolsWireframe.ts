import { addWorkItemComment, addWorkItemRelation, uploadAttachment, workItemUrl } from "../../platform/ado";
import { requireId, ToolModule } from "../../assistant/toolkit";
import { cleanWireframe, layoutScreen, toSvg } from "./wireframe";
import { ATTACH_WIREFRAME, DRAFT_WIREFRAME, TOOLS, wireframeToolLabel } from "./definitions";

export { ATTACH_WIREFRAME, DRAFT_WIREFRAME };

export const wireframeTools: ToolModule = {
  tools: TOOLS,
  writeTools: { [ATTACH_WIREFRAME]: "workItemsUpdated" },
  label: wireframeToolLabel,
  async run(ctx, name, args) {
    if (name === DRAFT_WIREFRAME) {
      const { wireframe, issues } = cleanWireframe(args);
      if (!wireframe) return { error: issues.join(" ") };
      const ids = (Array.isArray(args.workItemIds) ? args.workItemIds : [])
        .map(Number)
        .filter((id) => Number.isSafeInteger(id) && id > 0)
        .slice(0, 20);
      return {
        title: wireframe.title,
        screens: wireframe.screens.map((screen) => {
          const drawing = layoutScreen(screen);
          return { ...screen, width: drawing.width, height: drawing.height, notes: drawing.notes, svg: toSvg(screen, drawing) };
        }),
        issues,
        workItems: ids.map((id) => ({ id, url: workItemUrl(ctx.project, id) })),
        next: "The screens are drawn on a card with download and attach buttons. In text, say what you assumed and offer changes; don't list the elements.",
      };
    }
    if (name === ATTACH_WIREFRAME) {
      const id = requireId(args.workItemId);
      const svg = String(args.svg || "");
      if (!/^\s*<svg[\s>]/.test(svg) || /<script|javascript:|on\w+=/i.test(svg)) throw new Error("The file is not a plain SVG drawing.");
      const base =
        String(args.name || "wireframe")
          .replace(/[\\/:*?"<>|]/g, "-")
          .slice(0, 80) || "wireframe";
      const upload = await uploadAttachment(ctx.project, `${base}.svg`, new Blob([svg], { type: "image/svg+xml" }));
      await addWorkItemRelation(ctx.project, id, "AttachedFile", upload.url, { comment: "Wireframe drawn with StrideAI" });
      const comment = String(args.comment || "").trim();
      if (comment) await addWorkItemComment(ctx.project, id, `${comment}\n\nWireframe: [${base}.svg](${upload.url})`);
      return { workItemId: id, url: workItemUrl(ctx.project, id), attached: `${base}.svg`, commentPosted: !!comment };
    }
    return undefined;
  },
};
