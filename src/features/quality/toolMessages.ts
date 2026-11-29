import type en from "./tools.en";
export function qualityToolMessages(source: Record<keyof typeof en, string>): Record<keyof typeof en, string> {
  const { toolPool, toolReview, toolSignOff, toolInsights, toolBugs, toolRegression, toolCharter, toolDigest } = source;
  return { toolPool, toolReview, toolSignOff, toolInsights, toolBugs, toolRegression, toolCharter, toolDigest };
}
