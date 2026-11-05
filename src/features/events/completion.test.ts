import { describe, expect, it } from "vitest";
import { evaluateCompletionPreflight } from "./completion-preflight";

describe("event completion preflight", () => {
  const completeEvent = {
    eventStatus: "RUNNING",
    activeSlotCount: 4,
    finalizedSlotCount: 4,
    unresolvedDrawCount: 0,
    openSessionCount: 1,
  };

  it("allows completion when all active slots are finalized", () => {
    const result = evaluateCompletionPreflight(completeEvent);

    expect(result.isReady).toBe(true);
    expect(result.checks.every((check) => check.ready)).toBe(true);
  });

  it.each([
    ["event status", { eventStatus: "LOCKED" }],
    ["remaining prize slot", { finalizedSlotCount: 3 }],
    ["unresolved draw", { unresolvedDrawCount: 1 }],
    ["no active prize slots", { activeSlotCount: 0, finalizedSlotCount: 0 }],
  ])("blocks completion for an incomplete %s", (_condition, override) => {
    const result = evaluateCompletionPreflight({
      ...completeEvent,
      ...override,
    });

    expect(result.isReady).toBe(false);
    expect(result.checks.some((check) => !check.ready)).toBe(true);
  });
});
