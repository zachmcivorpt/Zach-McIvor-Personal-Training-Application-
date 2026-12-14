// @vitest-environment jsdom
//
// #377 button check: two buttons that looked right but did nothing.
// 1. The workout editor's exercise library: a mouse click on a card added
//    nothing (the card captures the pointer, so the click never reached its
//    button). A click adds the exercise exactly once now.
// 2. A "⋯" menu inside a glass card was painted under the next card, so the
//    lower items of a closed phase's menu couldn't be clicked. The menu is
//    drawn on <body> now, where no card can cover it.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("./AdminContext", () => ({ useAdmin: () => ({ createExercise: vi.fn(), updateExercise: vi.fn(), deleteExercise: vi.fn(), db: { exercises: [] } }) }));
afterEach(cleanup);

describe("workout editor library (#377)", () => {
  it("a mouse click on an exercise card adds it once, and Save keeps it", async () => {
    const { default: WorkoutEditor } = await import("./WorkoutEditor");
    const onSave = vi.fn(async () => {});
    const exercises = [{ id: "e1", name: "Back Squat", equipment: "Barbell" }];
    render(<WorkoutEditor open day={{ id: "d1", label: "Lower", exercises: [] }} exercises={exercises} onClose={() => {}} onSave={onSave} showToast={() => {}} />);
    const card = screen.getByRole("button", { name: /^Back Squat/ }).parentElement;
    card.setPointerCapture = () => {};
    fireEvent.pointerDown(card, { pointerType: "mouse", button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(card, { pointerType: "mouse", pointerId: 1 });
    // With the pointer captured, Chrome sends the click to the card, never
    // its button (jsdom doesn't do that redirect, so the test does).
    fireEvent.click(card);
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].exercises.map((e) => e.exerciseId)).toEqual(["e1"]);
    // And if a browser does still deliver the click to the button, no second copy.
    fireEvent.pointerDown(card, { pointerType: "mouse", button: 0, pointerId: 3, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(card, { pointerType: "mouse", pointerId: 3 });
    fireEvent.click(screen.getByRole("button", { name: /^Back Squat/ }));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0].exercises.map((e) => e.exerciseId)).toEqual(["e1", "e1"]);
  });

  it("a touch tap still adds through the card's own button", async () => {
    const { default: WorkoutEditor } = await import("./WorkoutEditor");
    const onSave = vi.fn(async () => {});
    render(<WorkoutEditor open day={{ id: "d1", label: "Lower", exercises: [] }} exercises={[{ id: "e1", name: "Back Squat" }]} onClose={() => {}} onSave={onSave} showToast={() => {}} />);
    const btn = screen.getByRole("button", { name: /^Back Squat/ });
    fireEvent.pointerDown(btn.parentElement, { pointerType: "touch", pointerId: 2, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(btn.parentElement, { pointerType: "touch", pointerId: 2 });
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].exercises).toHaveLength(1);
  });

  it("the editor's close button is named", async () => {
    const { default: WorkoutEditor } = await import("./WorkoutEditor");
    const onClose = vi.fn();
    render(<WorkoutEditor open day={{ id: "d1", label: "Lower", exercises: [] }} exercises={[]} onClose={onClose} onSave={() => {}} showToast={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("admin ⋯ menu (#377)", () => {
  it("opens on <body>, outside any card, and its items work", async () => {
    const { Menu } = await import("./AdminUI");
    const onMove = vi.fn();
    render(
      <div data-testid="card" style={{ backdropFilter: "blur(10px)" }}>
        <Menu label="Base actions" items={[{ label: "Move down", onClick: onMove }]} />
      </div>
    );
    fireEvent.click(screen.getByRole("button", { name: "Base actions" }));
    const menu = screen.getByRole("menu");
    expect(screen.getByTestId("card").contains(menu)).toBe(false);
    expect(menu.parentElement).toBe(document.body);
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(onMove).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes when tapping elsewhere, not when tapping inside it", async () => {
    const { Menu } = await import("./AdminUI");
    render(<Menu label="Actions" items={[{ label: "Duplicate", onClick: () => {} }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    fireEvent.pointerDown(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
