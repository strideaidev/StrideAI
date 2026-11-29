import { QUALITY_MESSAGES as messages, qualityMessage as getQualityMessage } from "./messagesData";

export const QUALITY_MESSAGES = messages;
export type QualityLanguage = keyof typeof QUALITY_MESSAGES;
export type QualityMessageKey = keyof typeof QUALITY_MESSAGES.en;

export const qualityMessage: (key: QualityMessageKey, language?: QualityLanguage, values?: Record<string, string | number>) => string =
  getQualityMessage;
