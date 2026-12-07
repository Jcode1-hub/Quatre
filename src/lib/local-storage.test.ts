import { describe, expect, it } from "vitest";
import { scopedLocalStorageKey } from "./local-storage";

describe("scopedLocalStorageKey", () => {
  it("keeps guest storage on the existing key", () => {
    expect(scopedLocalStorageKey("quatre-conversations", null)).toBe("quatre-conversations");
  });

  it("keeps each signed-in account's local data separate", () => {
    expect(scopedLocalStorageKey("quatre-conversations", "user-a")).not.toBe(scopedLocalStorageKey("quatre-conversations", "user-b"));
    expect(scopedLocalStorageKey("quatre-profile", "user-a")).not.toBe(scopedLocalStorageKey("quatre-profile", "user-b"));
  });

  it("encodes user identifiers in storage keys", () => {
    expect(scopedLocalStorageKey("quatre-profile", "user/a")).toBe("quatre-profile:user:user%2Fa");
  });
});
