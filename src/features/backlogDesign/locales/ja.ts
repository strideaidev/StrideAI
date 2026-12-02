import type en from "../messages.en";

const ja: typeof en = {
  toolDesignBacklog: "{source} からバックログを設計しています",
  toolCreateBacklog: "{source} のバックログを作成しています",
  toolRecycleBacklog: "{count} 件の作業項目をごみ箱に移動しています",

  backlogDraftMissing: "この下書きはこのブラウザーにありません。バックログの設計は、作成されるまで作ったブラウザーに保存されます。",
  backlogNothingToCreate: "作成する項目が選ばれていません。",
  backlogFooter: "StrideAI が {name} から設計しました。",
  backlogPrecheckFailed: "Azure DevOps が {count} 件を拒否するため、何も作成していません。デザイナーを開いて修正してください。",
  backlogCreateStopped: "{total} 件中 {done} 件を作成し、「{title}」で止まりました: {reason}",
  backlogCreatedBrief: "{count} 件の作業項目を作成し、{updated} 件を更新しました。",
  backlogRecycleFailed: "{count} 件をごみ箱に移動できませんでした。",
  backlogRecycledBrief: "{count} 件の作業項目をごみ箱に移動しました。",

  backlogApproveTitle: "{source} からバックログを作成",
  backlogApproveVerb: "{count} 件を作成",
  backlogApproveUpdates: "このドキュメントから以前作成した項目への更新 {count} 件",
  backlogApproveSprints: "ストーリーは提案されたスプリントに入ります。",
  backlogApproveNoSprints: "スプリントはチームのバックログのままです。",
  backlogApprovePrecheck: "Azure DevOps が先にすべての項目を確認し、1 件でも拒否されるなら何も作成しません。",
  backlogRecycleApproveTitle: "元に戻す: {count} 件の作業項目をごみ箱に移動",
  backlogRecycleApproveVerb: "{count} 件を移動",
  backlogRecycleApproveHint: "ごみ箱から復元できます:",
  riskRecyclesItems: "{count} 件の作業項目をごみ箱に移動します。",

  backlogAttachmentComment: "このバックログの設計元のドキュメント (テキストのみ)。",
};

export default ja;
