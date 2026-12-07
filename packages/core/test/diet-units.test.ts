import { describe, expect, it } from "vitest";
import { isFoodAllowed, macrosForQty, rejectReason, roundQty, type FoodLike } from "../src/index.js";

const food = (o: Partial<FoodLike>): FoodLike => ({
  slug: "x",
  diet: "veg",
  jainOk: true,
  fastingOk: false,
  allergens: [],
  tags: [],
  ...o,
});

describe("diet rules", () => {
  it("vegetarians cannot have egg or meat", () => {
    expect(isFoodAllowed(food({ diet: "egg" }), { dietType: "vegetarian" })).toBe(false);
    expect(isFoodAllowed(food({ diet: "nonveg" }), { dietType: "vegetarian" })).toBe(false);
    expect(isFoodAllowed(food({ diet: "vegan" }), { dietType: "vegetarian" })).toBe(true);
  });
  it("eggetarians may have eggs but not meat", () => {
    expect(isFoodAllowed(food({ diet: "egg" }), { dietType: "eggetarian" })).toBe(true);
    expect(isFoodAllowed(food({ diet: "nonveg" }), { dietType: "eggetarian" })).toBe(false);
  });
  it("vegans exclude dairy foods", () => {
    expect(isFoodAllowed(food({ diet: "veg" }), { dietType: "vegan" })).toBe(false);
  });
  it("Jain excludes non-Jain foods such as onion/garlic/root veg", () => {
    expect(rejectReason(food({ jainOk: false }), { dietType: "jain" })).toBe("jain");
  });
  it("pescatarians only get fish/seafood from the non-veg group", () => {
    expect(isFoodAllowed(food({ diet: "nonveg", tags: ["poultry"] }), { dietType: "pescatarian" })).toBe(false);
    expect(isFoodAllowed(food({ diet: "nonveg", tags: ["fish"] }), { dietType: "pescatarian" })).toBe(true);
  });
  it("religious preferences", () => {
    const beef = food({ diet: "nonveg", tags: ["beef"] });
    const pork = food({ diet: "nonveg", tags: ["pork"] });
    expect(isFoodAllowed(beef, { dietType: "non_vegetarian", religious: ["no_beef"] })).toBe(false);
    expect(isFoodAllowed(pork, { dietType: "non_vegetarian", religious: ["halal"] })).toBe(false);
    expect(isFoodAllowed(food({ tags: ["onion_garlic"] }), { dietType: "vegetarian", religious: ["sattvic"] })).toBe(false);
  });
  it("allergies and dislikes", () => {
    expect(rejectReason(food({ allergens: ["peanut"] }), { dietType: "vegetarian", allergies: ["peanut"] })).toBe("allergen");
    expect(rejectReason(food({ slug: "karela" }), { dietType: "vegetarian", excludeSlugs: ["karela"] })).toBe("excluded");
  });
  it("vrat mode only allows fasting foods", () => {
    expect(isFoodAllowed(food({}), { dietType: "vegetarian" }, { fasting: true })).toBe(false);
    expect(isFoodAllowed(food({ fastingOk: true }), { dietType: "vegetarian" }, { fasting: true })).toBe(true);
  });
});

describe("units", () => {
  const per = { kcal: 120, protein: 4, carbs: 20, fat: 2, fiber: 3 };
  it("per-100g basis", () => {
    expect(macrosForQty(per, "100g", 150).kcal).toBe(180);
  });
  it("per-piece basis", () => {
    expect(macrosForQty(per, "piece", 2).protein).toBe(8);
  });
  it("ignores negative or NaN quantities", () => {
    expect(macrosForQty(per, "100g", -5).kcal).toBe(0);
    expect(macrosForQty(per, "100g", Number.NaN).kcal).toBe(0);
  });
  it("rounds quantities to steps", () => {
    expect(roundQty(137, "100g")).toBe(140);
    expect(roundQty(1.4, "piece")).toBe(1);
    expect(roundQty(0.3, "piece")).toBe(0.5);
    expect(roundQty(0, "piece")).toBe(0);
  });
});
