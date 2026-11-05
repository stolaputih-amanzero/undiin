import { describe, expect, it } from "vitest";
import { buildEventStatusCounts, eventStatuses } from "./dashboard-data";

describe("dashboard event status counts", () => {
  it("includes zero counts for statuses missing from aggregate results", () => {
    const counts = buildEventStatusCounts([
      { status: "DRAFT", total: 2 },
      { status: "ARCHIVED", total: 4 },
    ]);

    expect(counts).toEqual({
      DRAFT: 2,
      READY: 0,
      LOCKED: 0,
      RUNNING: 0,
      COMPLETED: 0,
      ARCHIVED: 4,
    });
    expect(Object.keys(counts)).toEqual(eventStatuses);
  });
});
