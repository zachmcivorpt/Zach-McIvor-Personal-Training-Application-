import { describe, it, expect } from "vitest";
import { FOOD_DATABASE, isLiquidFood, unitsFor } from "./foodDatabase";
import { AFCD_FOODS } from "./afcdFoods";
import { INGREDIENT_LIBRARY } from "./ingredientLibrary";
import { validateNutrition } from "./barcodeLookup";
import { rankFoods } from "./foodSearch";

// #330 — 1,000 common ingredients added to the food library.
const isIngredient = (f) => f.id.startsWith("ing_");
const prior = [...FOOD_DATABASE.filter((f) => !isIngredient(f)), ...AFCD_FOODS];

describe("INGREDIENT_LIBRARY (#330)", () => {
  it("adds exactly 1,000 ingredients, all of them in FOOD_DATABASE", () => {
    expect(INGREDIENT_LIBRARY).toHaveLength(1000);
    const inDb = FOOD_DATABASE.filter(isIngredient);
    expect(inDb).toHaveLength(1000);
    expect(new Set(inDb.map((f) => f.id))).toEqual(new Set(INGREDIENT_LIBRARY.map((f) => f.id)));
  });

  it("never doubles up: no id or name repeats, inside the set or against the existing library", () => {
    const ids = FOOD_DATABASE.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = INGREDIENT_LIBRARY.map((f) => f.name.toLowerCase().trim());
    expect(new Set(names).size).toBe(names.length);
    const priorNames = new Set(prior.map((f) => f.name.toLowerCase().trim()));
    expect(INGREDIENT_LIBRARY.filter((f) => priorNames.has(f.name.toLowerCase().trim())).map((f) => f.name)).toEqual([]);
  });

  it("every ingredient passes the same Atwater check a barcode scan gets", () => {
    const failures = INGREDIENT_LIBRARY.filter((f) => !validateNutrition(f).plausible);
    expect(failures.map((f) => f.name)).toEqual([]);
  });

  it("every ingredient carries its source key and the standard per-100 shape", () => {
    for (const f of INGREDIENT_LIBRARY) {
      expect(f.per).toBe(100);
      expect(f.defaultQty).toBeGreaterThan(0);
      for (const k of ["cals", "protein", "carbs", "fat", "fiber", "sugar", "satFat", "sodium"]) {
        expect(typeof f[k]).toBe("number");
        expect(f[k]).toBeGreaterThanOrEqual(0);
      }
      if (f.source === "AFCD") {
        expect(f.afcdKey).toMatch(/^F\d{6}$/);
        expect(f.id).toBe(`ing_${f.afcdKey}`);
      } else {
        expect(f.source).toBe("USDA");
        expect(f.fdcId).toMatch(/^\d{6}$/);
        expect(f.id).toBe(`ing_usda_${f.fdcId}`);
      }
    }
  });

  it("covers every type of milk and the lean / game proteins asked for", () => {
    const has = (re) => INGREDIENT_LIBRARY.some((f) => re.test(f.name));
    for (const re of [/^Goat Milk/, /^Sheep Milk/, /^Buffalo Milk/, /^Almond Milk/, /^Rice Milk/, /^Soy Milk/, /^Coconut Milk/, /^Lactose Free Milk/, /^Skim Milk Powder/, /^Evaporated/, /^Buttermilk/, /^Chocolate Milk/]) {
      expect(has(re)).toBe(true);
    }
    for (const re of [/^Kangaroo/, /^Emu/, /^Crocodile/, /^Venison/, /^Bison/, /^Elk/, /^Ostrich/, /^Rabbit/, /^Goat Meat/, /^Camel/, /^Water Buffalo/]) {
      expect(has(re)).toBe(true);
    }
  });

  it("a found ingredient logs correctly: Kangaroo Steak (raw) 150 g and a milk in ml", () => {
    const roo = rankFoods("kangaroo steak raw", FOOD_DATABASE).results[0];
    expect(roo.name).toBe("Kangaroo Steak (raw)");
    expect(roo.defaultQty).toBe(150);
    const goat = INGREDIENT_LIBRARY.find((f) => f.name === "Goat Milk");
    expect(isLiquidFood(goat)).toBe(true);
    expect(unitsFor(goat).map((u) => u.id)).toContain("ml");
  });
});
