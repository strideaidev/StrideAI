import type en from "../messages.en";

// Traditional Chinese (zh-TW).
const zh: typeof en = {
  toolDesignBacklog: "正在從 {source} 設計待辦項目",
  toolCreateBacklog: "正在建立 {source} 的待辦項目",
  toolRecycleBacklog: "正在將 {count} 個工作項目移至資源回收筒",

  backlogDraftMissing: "這份草稿不在這個瀏覽器中。待辦項目設計在建立前，會保留在設計它的瀏覽器中。",
  backlogNothingToCreate: "沒有選取要建立的項目。",
  backlogFooter: "由 StrideAI 根據 {name} 設計。",
  backlogPrecheckFailed: "Azure DevOps 會拒絕 {count} 個項目，所以沒有建立任何項目。請開啟設計工具修正。",
  backlogCreateStopped: "已建立 {total} 個中的 {done} 個，接著在「{title}」停止：{reason}",
  backlogCreatedBrief: "已建立 {count} 個工作項目，並更新 {updated} 個。",
  backlogRecycleFailed: "有 {count} 個項目無法移至資源回收筒。",
  backlogRecycledBrief: "已將 {count} 個工作項目移至資源回收筒。",

  backlogApproveTitle: "從 {source} 建立待辦項目",
  backlogApproveVerb: "建立 {count} 個",
  backlogApproveUpdates: "更新先前從這份文件建立的 {count} 個項目",
  backlogApproveSprints: "故事會放入建議的衝刺。",
  backlogApproveNoSprints: "衝刺維持為團隊的待辦項目。",
  backlogApprovePrecheck: "Azure DevOps 會先檢查每個項目；只要有一個會被拒絕，就不會建立任何項目。",
  backlogRecycleApproveTitle: "復原：將 {count} 個工作項目移至資源回收筒",
  backlogRecycleApproveVerb: "移動 {count} 個",
  backlogRecycleApproveHint: "可以從資源回收筒還原：",
  riskRecyclesItems: "將 {count} 個工作項目移至資源回收筒。",

  backlogAttachmentComment: "設計這份待辦項目所依據的文件（僅文字）。",
};

export default zh;
