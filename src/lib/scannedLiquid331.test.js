import { describe, it, expect, vi, afterEach } from "vitest";
import { isLiquidFood, unitsFor, FOOD_DATABASE } from "./foodDatabase";
import { lookupBarcode } from "./barcodeLookup";

// #331 — a client scanned "Pura Light Start" milk and it opened in grams.
const ids = (food) => unitsFor(food).map((u) => u.id);

function mockOff(product) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ status: 1, product }) }))
  );
}

const panel = { "energy-kcal_100g": 47, proteins_100g: 3.8, carbohydrates_100g: 5.2, fat_100g: 1.3 };

afterEach(() => vi.unstubAllGlobals());

describe("scanned drinks open in ml (#331)", () => {
  it("Pura Light Start with its pack entered in grams opens in ml", async () => {
    mockOff({ product_name: "Light Start", brands: "Pura", quantity: "2000 g", nutriments: panel });
    const food = await lookupBarcode("9310036007054");
    expect(isLiquidFood(food)).toBe(true);
    expect(ids(food)[0]).toBe("ml");
  });

  it("a milk with no pack size but a 'per 100 ml' panel or ml serving is liquid", async () => {
    mockOff({ product_name: "Light Start", brands: "Pura", nutrition_data_per: "100ml", nutriments: panel });
    expect(ids(await lookupBarcode("9310036007054"))[0]).toBe("ml");
    mockOff({ product_name: "Lite", brands: "Brand X", serving_size: "250 mL", nutriments: panel });
    expect(ids(await lookupBarcode("9310036007054"))[0]).toBe("ml");
  });

  it("a drinks category marks it liquid; a milk powder stays grams", async () => {
    mockOff({ product_name: "Original", brands: "Brand X", categories_tags: ["en:beverages", "en:plant-based-milks"], nutriments: panel });
    expect(ids(await lookupBarcode("9310036007054"))[0]).toBe("ml");
    mockOff({ product_name: "Full Cream Milk Powder", brands: "Devondale", quantity: "1 kg", categories_tags: ["en:milk-powders"], nutriments: { ...panel, "energy-kcal_100g": 497, proteins_100g: 26, carbohydrates_100g: 38, fat_100g: 27 } });
    expect(ids(await lookupBarcode("9310036007054"))[0]).toBe("g");
  });

  it("a scanned milk already saved as a solid (before this fix) opens in ml", () => {
    expect(ids({ name: "Pura Light Start", liquid: false, barcode: "9310036007054", per: 100 })[0]).toBe("ml");
    expect(ids({ name: "Dairy Farmers Lite White", fromBarcode: true, per: 100 })[0]).toBe("ml");
  });

  it("every scanned solid still offers ml as an option", () => {
    const bar = { name: "Uncle Tobys Muesli Bar", liquid: false, barcode: "9300000000001", per: 100 };
    expect(ids(bar)[0]).toBe("g");
    expect(ids(bar)).toContain("ml");
    expect(isLiquidFood({ name: "Devondale Butter", liquid: false, barcode: "1", per: 100 })).toBe(false);
    expect(isLiquidFood({ name: "Pauls Vanilla Custard", liquid: false, barcode: "1", per: 100 })).toBe(false);
  });

  it("the built-in library is unchanged: no static food gains ml", () => {
    const chicken = FOOD_DATABASE.find((f) => f.id === "m01");
    expect(ids(chicken)).not.toContain("ml");
  });
});
