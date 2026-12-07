// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Walkthrough } from "./Walkthrough";

function targets() {
  return <><div data-tour="new-conversation"/><div data-tour="workspace"/><div data-tour="conversation-history"/><div data-tour="mode"/><div data-tour="model-selection"/><div data-tour="context-sharing"/><div data-tour="community"/></>;
}

afterEach(() => cleanup());

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

describe("Quatre walkthrough", () => {
  it("points to real controls and supports Next, Back, Skip, and completion", () => {
    const onClose = vi.fn();
    render(<>{targets()}<Walkthrough open hasModels onClose={onClose}/></>);
    expect(screen.getByRole("heading", { name: "Start with a fresh thread" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Your personal workspace" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByRole("heading", { name: "Start with a fresh thread" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("omits model selection when there is no selectable model", () => {
    const onClose = vi.fn();
    render(<>{targets()}<Walkthrough open hasModels={false} onClose={onClose}/></>);
    for (let i = 0; i < 3; i++) fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Choose how Quatre works" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "You control shared context" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Choose a model" })).toBeNull();
  });
});
