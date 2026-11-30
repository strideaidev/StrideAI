// Features switchboard: administrators turn whole areas of StrideAI off for a project. An area is a built-in skill, so
// turning one off removes its tools, guidance, Studio and Workbench tiles, Explore entries, and cards in one place.
import { BUILT_IN_SKILL_IDS, BuiltInSkillId } from "../../assistant/skills";

export interface FeatureSettings {
  /** Built-in skills that are off for this project. */
  off: BuiltInSkillId[];
  /** The one-click tiles on a work item. */
  studio: boolean;
  /** The sprint / query / IDs strip in the hub. */
  workbench: boolean;
  /** Teammate duties that run in the browser while StrideAI is open. */
  desk: boolean;
  /** The StrideAI box on the Details tab of a work item: rollup and a few one-click buttons. Read-only, so on unless turned off. */
  detailsBox: boolean;
  /** Test execution in the Details box, its side panel and the dashboard widget. Read-only, so on unless turned off. */
  testTracker: boolean;
  /** The capacity overview: the Capacity page, the Capacity widget and the chat tool. Read-only, so on unless turned off. */
  capacity: boolean;
  /** Real time: working hours per phase from state changes, pull requests and builds. Read-only, so on unless turned off. */
  realTime: boolean;
  /** The maturity score: the Maturity page and the chat tool. Read-only, so on unless turned off. */
  maturity: boolean;
  /** The delivery track in the StrideAI box and Catch me up. Read-only, so on unless turned off. */
  deliveryTrack: boolean;
}

export const DEFAULT_FEATURES: FeatureSettings = {
  off: [],
  studio: true,
  workbench: true,
  desk: true,
  detailsBox: true,
  testTracker: true,
  capacity: true,
  realTime: true,
  maturity: true,
  deliveryTrack: true,
};

export function normalizeFeatures(value: unknown): FeatureSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<FeatureSettings>;
  const off = (Array.isArray(source.off) ? source.off : []).filter((id): id is BuiltInSkillId =>
    (BUILT_IN_SKILL_IDS as readonly string[]).includes(String(id)),
  );
  return {
    off: [...new Set(off)],
    studio: source.studio !== false,
    workbench: source.workbench !== false,
    desk: source.desk !== false,
    detailsBox: source.detailsBox !== false,
    testTracker: source.testTracker !== false,
    capacity: source.capacity !== false,
    realTime: source.realTime !== false,
    maturity: source.maturity !== false,
    deliveryTrack: source.deliveryTrack !== false,
  };
}

export function featureOn(features: FeatureSettings | undefined, skill: BuiltInSkillId | undefined): boolean {
  return !skill || !features || !features.off.includes(skill);
}
