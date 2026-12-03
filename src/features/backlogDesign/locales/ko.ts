import type en from "../messages.en";

const ko: typeof en = {
  toolDesignBacklog: "{source}에서 백로그를 설계하는 중",
  toolCreateBacklog: "{source}의 백로그를 만드는 중",
  toolRecycleBacklog: "작업 항목 {count}개를 휴지통으로 옮기는 중",

  backlogDraftMissing: "이 초안은 이 브라우저에 없습니다. 백로그 설계는 만들어질 때까지 설계한 브라우저에 보관됩니다.",
  backlogNothingToCreate: "만들 항목이 선택되지 않았습니다.",
  backlogFooter: "StrideAI가 {name}에서 설계했습니다.",
  backlogPrecheckFailed: "Azure DevOps가 {count}개 항목을 거부하므로 아무것도 만들지 않았습니다. 디자이너를 열어 고치세요.",
  backlogCreateStopped: "{total}개 중 {done}개를 만든 뒤 “{title}”에서 멈췄습니다: {reason}",
  backlogCreatedBrief: "작업 항목 {count}개를 만들고 {updated}개를 업데이트했습니다.",
  backlogRecycleFailed: "{count}개 항목을 휴지통으로 옮기지 못했습니다.",
  backlogRecycledBrief: "작업 항목 {count}개를 휴지통으로 옮겼습니다.",

  backlogApproveTitle: "{source}에서 백로그 만들기",
  backlogApproveVerb: "{count}개 만들기",
  backlogApproveUpdates: "이 문서에서 이전에 만든 항목 업데이트 {count}개",
  backlogApproveSprints: "스토리는 제안된 스프린트에 들어갑니다.",
  backlogApproveNoSprints: "스프린트는 팀 백로그 그대로 둡니다.",
  backlogApprovePrecheck: "Azure DevOps가 먼저 모든 항목을 확인하며, 하나라도 거부되면 아무것도 만들지 않습니다.",
  backlogRecycleApproveTitle: "실행 취소: 작업 항목 {count}개를 휴지통으로 이동",
  backlogRecycleApproveVerb: "{count}개 이동",
  backlogRecycleApproveHint: "휴지통에서 복원할 수 있습니다:",
  riskRecyclesItems: "작업 항목 {count}개를 휴지통으로 옮깁니다.",

  backlogAttachmentComment: "이 백로그를 설계한 원본 문서(텍스트만).",
};

export default ko;
