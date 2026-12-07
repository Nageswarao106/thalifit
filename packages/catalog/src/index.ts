import type { CatalogFood } from "@thalifit/core";
import { STAPLE_FOODS } from "./foods-staples.js";
import { MORE_FOODS } from "./foods-more.js";

export { MEAL_TEMPLATES, PROTEIN_BOOSTERS } from "./meal-templates.js";
export { EXERCISES } from "./exercises.js";

export const FOODS: CatalogFood[] = [...STAPLE_FOODS, ...MORE_FOODS];

/** Bump when catalog content changes so services re-seed. */
export const CATALOG_VERSION = "2026.12.1";

export function foodsBySlug(): Map<string, CatalogFood> {
  return new Map(FOODS.map((f) => [f.slug, f]));
}
