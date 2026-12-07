import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { minorLiveSafetyReady, providerAllowedForCurrentWorkspace, providerSafetyNote } from "./minor-safety";

describe("minor workspace live-provider safety gate", () => {
  it("fails closed until disclosure and AI reporting are ready", () => {
    expect(minorLiveSafetyReady).toBe(false);
    expect(providerAllowedForCurrentWorkspace("openai")).toBe(false);
    expect(providerAllowedForCurrentWorkspace("anthropic")).toBe(false);
    expect(providerAllowedForCurrentWorkspace("xai")).toBe(false);
  });

  it("keeps provider-specific blockers visible without exposing credentials", () => {
    expect(providerSafetyNote("openai")).toContain("AI-specific reporting");
    expect(providerSafetyNote("anthropic")).toContain("under 18");
    expect(providerSafetyNote("xai")).toContain("adult API account holder");
  });
});
