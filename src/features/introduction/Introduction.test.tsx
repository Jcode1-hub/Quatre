// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ImgHTMLAttributes } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Introduction } from "./Introduction";

vi.mock("next/image", () => ({ default: (props: ImgHTMLAttributes<HTMLImageElement>) => <img {...props}/> }));

afterEach(() => cleanup());

describe("Quatre introduction", () => {
  it("tells both context-loss stories, reveals the core message, then enters Quatre", () => {
    const onComplete = vi.fn();
    render(<Introduction onComplete={onComplete}/>);
    expect(screen.getByRole("heading", { name: /Welcome to Quatre/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "MRS. JUAN" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "JOHN" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: /Stop starting over with AI/i })).toBeTruthy();
    expect(screen.getByText("Your context. Across AI models.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Enter Quatre/i }));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("can skip the introduction", () => {
    const onComplete = vi.fn();
    render(<Introduction onComplete={onComplete}/>);
    fireEvent.click(screen.getByRole("button", { name: "Skip introduction" }));
    expect(onComplete).toHaveBeenCalledOnce();
  });
});
