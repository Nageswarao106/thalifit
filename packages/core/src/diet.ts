import type { Allergen, DietClass, DietType, FoodLike, ReligiousPref } from "./types.js";

export interface DietPrefs {
  dietType: DietType;
  religious?: ReligiousPref[];
  allergies?: Allergen[];
  /** Slugs the user never wants to see (dislikes). */
  excludeSlugs?: string[];
}

const ALLOWED_CLASSES: Record<DietType, DietClass[]> = {
  vegan: ["vegan"],
  vegetarian: ["vegan", "veg"],
  jain: ["vegan", "veg"],
  eggetarian: ["vegan", "veg", "egg"],
  pescatarian: ["vegan", "veg", "egg", "nonveg"],
  non_vegetarian: ["vegan", "veg", "egg", "nonveg"],
};

export function allowedDietClasses(dietType: DietType): DietClass[] {
  return ALLOWED_CLASSES[dietType];
}

export type RejectReason =
  | "diet"
  | "jain"
  | "pescatarian"
  | "onion_garlic"
  | "beef"
  | "pork"
  | "sattvic"
  | "allergen"
  | "excluded"
  | "not_fasting";

/**
 * Explains why a food is not allowed, or returns null if it is.
 * Rules reflect common Indian dietary practice:
 * - Jain: vegetarian, no root vegetables, no onion/garlic, no honey.
 * - Sattvic: vegetarian, no onion/garlic, no caffeine-heavy or fermented foods.
 * - Pescatarian: non-veg limited to fish/seafood.
 * - Vrat (fasting) mode: only foods traditionally eaten on upvas days.
 */
export function rejectReason(food: FoodLike, prefs: DietPrefs, opts: { fasting?: boolean } = {}): RejectReason | null {
  if (!ALLOWED_CLASSES[prefs.dietType].includes(food.diet)) return "diet";
  if (prefs.dietType === "pescatarian" && food.diet === "nonveg" && !food.tags.some((t) => t === "fish" || t === "seafood")) {
    return "pescatarian";
  }
  if (prefs.dietType === "jain" && !food.jainOk) return "jain";
  const religious = prefs.religious ?? [];
  if ((religious.includes("no_onion_garlic") || religious.includes("sattvic")) && food.tags.includes("onion_garlic")) {
    return "onion_garlic";
  }
  if (religious.includes("sattvic") && (food.diet === "egg" || food.diet === "nonveg" || food.tags.includes("caffeine"))) {
    return "sattvic";
  }
  if (religious.includes("no_beef") && food.tags.includes("beef")) return "beef";
  if ((religious.includes("no_pork") || religious.includes("halal")) && food.tags.includes("pork")) return "pork";
  if (prefs.allergies?.some((a) => food.allergens.includes(a))) return "allergen";
  if (prefs.excludeSlugs?.includes(food.slug)) return "excluded";
  if (opts.fasting && !food.fastingOk) return "not_fasting";
  return null;
}

export function isFoodAllowed(food: FoodLike, prefs: DietPrefs, opts: { fasting?: boolean } = {}): boolean {
  return rejectReason(food, prefs, opts) === null;
}
