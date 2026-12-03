import type en from "../messages.en";

const ru: typeof en = {
  toolDesignBacklog: "Проектирование бэклога из {source}",
  toolCreateBacklog: "Создание бэклога из {source}",
  toolRecycleBacklog: "Перемещение рабочих элементов в корзину: {count}",

  backlogDraftMissing: "Этого черновика нет в этом браузере. Проект бэклога хранится в браузере, где он сделан, пока его не создадут.",
  backlogNothingToCreate: "Ничего не выбрано для создания.",
  backlogFooter: "Спроектировано StrideAI по документу {name}.",
  backlogPrecheckFailed:
    "Azure DevOps отклонил бы элементов: {count}, поэтому ничего не создано. Откройте конструктор, чтобы исправить их.",
  backlogCreateStopped: "Создано {done} из {total} элементов, затем остановка на «{title}»: {reason}",
  backlogCreatedBrief: "Создано рабочих элементов: {count}, обновлено: {updated}.",
  backlogRecycleFailed: "Не удалось переместить в корзину элементов: {count}.",
  backlogRecycledBrief: "Перемещено в корзину рабочих элементов: {count}.",

  backlogApproveTitle: "Создать бэклог из {source}",
  backlogApproveVerb: "Создать: {count}",
  backlogApproveUpdates: "Обновлений элементов, созданных ранее из этого документа: {count}",
  backlogApproveSprints: "Истории попадут в предложенные спринты.",
  backlogApproveNoSprints: "Спринты остаются как в бэклоге команды.",
  backlogApprovePrecheck: "Azure DevOps сначала проверяет каждый элемент; если какой-то будет отклонён, ничего не создаётся.",
  backlogRecycleApproveTitle: "Отменить: переместить рабочие элементы в корзину ({count})",
  backlogRecycleApproveVerb: "Переместить: {count}",
  backlogRecycleApproveHint: "Их можно восстановить из корзины:",
  riskRecyclesItems: "Перемещает рабочие элементы в корзину: {count}.",

  backlogAttachmentComment: "Документ, по которому спроектирован этот бэклог (только текст).",
};

export default ru;
