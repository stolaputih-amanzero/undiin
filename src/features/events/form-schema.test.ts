import { describe, expect, it } from "vitest";
import { readEventForm } from "./form-schema";

function createFormData(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  const values = {
    title: "  Gebyar Hadiah  ",
    description: "",
    eventAt: "2026-11-05T07:30",
    allowRepeatWinner: "false",
    ...overrides,
  };

  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }

  return formData;
}

describe("event form validation", () => {
  it("normalizes input and stores the selected WIB time as UTC", () => {
    const result = readEventForm(createFormData());

    expect(result.success).toBe(true);

    if (!result.success) {
      return;
    }

    expect(result.data.title).toBe("Gebyar Hadiah");
    expect(result.data.eventAt?.toISOString()).toBe("2026-11-05T00:30:00.000Z");
    expect(result.data.allowRepeatWinner).toBe(false);
  });

  it("supports an event without a scheduled date", () => {
    const result = readEventForm(createFormData({ eventAt: "" }));

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.eventAt).toBeNull();
    }
  });

  it("uses the default winner policy when creating an event", () => {
    const formData = createFormData();
    formData.delete("allowRepeatWinner");

    const result = readEventForm(formData);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.allowRepeatWinner).toBe(false);
    }
  });

  it("rejects invalid titles and malformed local date-times", () => {
    expect(readEventForm(createFormData({ title: "x" })).success).toBe(false);
    expect(
      readEventForm(createFormData({ eventAt: "not-a-date" })).success,
    ).toBe(false);
  });
});
