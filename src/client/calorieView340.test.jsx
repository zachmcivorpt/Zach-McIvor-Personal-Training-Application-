// @vitest-environment jsdom
// #340 (owner): Home showed calories CONSUMED while the Nutrition tab showed
// calories REMAINING. Both now show consumed by default, and each client can
// switch both to remaining in Profile > Calories (saved on the phone).
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../lib/AppContext", async (orig) => ({
  ...(await orig()),
  useApp: () => ({
    db: { users: [], messages: {}, customFoods: [], mealPlans: {}, masterMeals: [] },
    currentUser: { id: "client-a" },
    viewingAsClient: false,
    deleteMyAccount: vi.fn(),
    swapMealPlanMeal: vi.fn(),
    createFood: vi.fn(),
  }),
}));
import { NutritionSummaryCard, NutritionScreen, ProfileScreen, CalorieViewContext, ClientThemeContext, calorieHeadline, readCalorieView } from "./ClientApp";
import { OVER_RED } from "../theme";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const MEALS = { Breakfast: [], Lunch: [], Dinner: [], Snacks: [], "Pre-workout": [], "Post-workout": [] };
const TARGETS = { calories: 2250, protein: 174, carbs: 292, fat: 43, water: 3 };

function Harness({ day, start = "consumed" }) {
  const [view, setView] = useState(start);
  const nutrition = { protein: 120, carbs: 200, fat: 40, water: 0.5, meals: MEALS, ...day };
  return (
    <MemoryRouter>
      <ClientThemeContext.Provider value={false}>
        <CalorieViewContext.Provider value={{ view, setView }}>
          <NutritionSummaryCard nutrition={nutrition} targets={TARGETS} onLogFood={() => {}} onLogWater={() => {}} />
          <NutritionScreen
            nutritionByDateKey={{ [todayKey()]: nutrition }}
            targets={TARGETS}
            onAddFood={vi.fn(() => Promise.resolve())}
            onRemoveFood={vi.fn()}
            onAddWater={vi.fn()}
            savedMeals={[]}
            onCreateSavedMeal={vi.fn()}
            onDeleteSavedMeal={vi.fn()}
            recentFoods={[]}
            showToast={vi.fn()}
          />
          <ProfileScreen
            user={{ id: "client-a", name: "Sam Client", username: "s@example.invalid" }}
            logsForClient={[]}
            unreadCount={0}
            notifCount={0}
            dueCheckInsCount={0}
            setMessagesOpen={() => {}}
            setCoachOpen={() => {}}
            onOpenCheckIns={() => {}}
            onOpenNotifications={() => {}}
            onLogout={() => {}}
            showToast={() => {}}
            onToggleTheme={() => {}}
          />
        </CalorieViewContext.Provider>
      </ClientThemeContext.Provider>
    </MemoryRouter>
  );
}

const text = (id) => screen.getByTestId(id).textContent;

describe("calories consumed / remaining (#340)", () => {
  it("Home and Nutrition both show calories consumed by default", () => {
    render(<Harness day={{ calories: 1852.4 }} />);
    expect(text("home-calories-figure")).toMatch(/^1,852/);
    expect(text("nutrition-calories-figure")).toBe("1,852");
    expect(screen.getByText("CALORIES CONSUMED")).toBeTruthy();
    expect(screen.queryByText("CALORIES REMAINING")).toBeNull();
    expect(text("home-calories-side")).toBe("398 left");
    expect(text("nutrition-calories-side")).toBe("398 left");
  });

  it("Profile > Calories switches both cards to remaining", () => {
    render(<Harness day={{ calories: 1852.4 }} />);
    const group = screen.getByRole("group", { name: "Calories" });
    const [consumed, remaining] = group.querySelectorAll("button");
    expect(consumed.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(remaining);
    expect(remaining.getAttribute("aria-pressed")).toBe("true");
    expect(text("home-calories-figure")).toMatch(/^398 left · 2,250/);
    expect(text("nutrition-calories-figure")).toBe("398");
    expect(screen.getByText("CALORIES REMAINING")).toBeTruthy();
    expect(text("nutrition-calories-side")).toBe("1,852 eaten");
  });

  it("over target is red 'over' in both views, never '0 left'", () => {
    render(<Harness day={{ calories: 2400 }} />);
    expect(text("nutrition-calories-figure")).toBe("2,400");
    expect(text("nutrition-calories-side")).toBe("150 over");
    expect(screen.getByTestId("nutrition-calories-side").style.color).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b0 left/);
    cleanup();
    render(<Harness day={{ calories: 2400 }} start="remaining" />);
    expect(screen.getByText("CALORIES OVER")).toBeTruthy();
    expect(text("nutrition-calories-figure")).toBe("150");
    expect(text("home-calories-figure")).toMatch(/^150 over · 2,250/);
  });

  it("headline maths and the saved choice", () => {
    expect(calorieHeadline("consumed", 1852.4, 2250)).toMatchObject({ figure: 1852, label: "CALORIES CONSUMED", side: { amount: 398, word: "left", red: false } });
    expect(calorieHeadline("remaining", 2400, 2250)).toMatchObject({ figure: 150, over: true, color: OVER_RED, label: "CALORIES OVER" });
    expect(readCalorieView("clientCalorieView_x")).toBe("consumed");
    localStorage.setItem("clientCalorieView_x", "remaining");
    expect(readCalorieView("clientCalorieView_x")).toBe("remaining");
    localStorage.setItem("clientCalorieView_x", "junk");
    expect(readCalorieView("clientCalorieView_x")).toBe("consumed");
  });
});
