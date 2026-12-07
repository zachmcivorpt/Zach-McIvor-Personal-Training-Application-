// @vitest-environment jsdom
// #341 (owner): over the calorie target, Home must say how many over. The
// real Home card (HomeNutritionCard in the ring) showed only "2,550 / 2,400
// kcal" — no "over" figure — and never followed Profile > Calories (#340).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../lib/AppContext", async (orig) => ({ ...(await orig()), useApp: () => ({ db: { users: [], workoutLogs: {}, messages: {} } }) }));
import { HomeScreen, CalorieViewContext } from "./ClientApp";
import { homeCalorieCentre } from "./ClientLook";

afterEach(cleanup);

function home(calories, view = "consumed") {
  window.HTMLElement.prototype.scrollIntoView = () => {};
  render(
    <MemoryRouter>
      <CalorieViewContext.Provider value={{ view, setView: () => {} }}>
        <HomeScreen
          user={{ id: "u1", name: "Sam Client" }} userId="u1" dayOffset={0} isToday
          habits={[]} completedHabitIds={[]} dayHabitCompletedIds={[]} onToggleHabit={vi.fn()}
          cardioLogs={[]} challenges={[]} groups={[]}
          targets={{ calories: 2400, protein: 180, carbs: 323, fat: 43, water: 3 }}
          dayNutrition={{ calories, protein: 120, carbs: 200, fat: 40, water: 0, foods: [{ name: "x" }] }}
          dbReady weekDot={() => null} streak={0}
          onSelectDay={vi.fn()} onStartWorkout={vi.fn()} onViewWorkout={vi.fn()} onLogFood={vi.fn()} onLogWater={vi.fn()} onOpenTab={vi.fn()} onLogNutrition={vi.fn()} onLogCardio={vi.fn()}
        />
      </CalorieViewContext.Provider>
    </MemoryRouter>
  );
}
const text = (id) => screen.getByTestId(id).textContent;

describe("Home calories over target (#341)", () => {
  it("consumed view: the figure, then how many over in red", () => {
    home(2550.4);
    expect(text("home-cal-figure")).toBe("2,550");
    expect(text("home-cal-over")).toBe("150 over");
    expect(screen.getByTestId("home-cal-over").style.color).toBeTruthy();
  });

  it("under target: no 'over' line", () => {
    home(1678);
    expect(text("home-cal-figure")).toBe("1,678");
    expect(screen.queryByTestId("home-cal-over")).toBeNull();
  });

  it("remaining view (Profile > Calories) on Home: left, or how many over", () => {
    home(1678, "remaining");
    expect(text("home-cal-figure")).toBe("722");
    expect(text("home-cal-line")).toBe("left of 2,400");
    cleanup();
    home(2550, "remaining");
    expect(text("home-cal-figure")).toBe("150");
    expect(text("home-cal-line")).toBe("kcal over");
  });

  it("centre maths", () => {
    expect(homeCalorieCentre("consumed", 2400, 2400)).toMatchObject({ over: false, figure: 2400, note: null });
    expect(homeCalorieCentre("consumed", 2401, 2400)).toMatchObject({ over: true, note: "1 over" });
    expect(homeCalorieCentre("remaining", 0, 0)).toMatchObject({ over: false, figure: 0 });
  });
});
