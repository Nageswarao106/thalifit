/** Shared domain vocabulary used by catalog, services and web. */

export const DIET_TYPES = ["vegetarian", "eggetarian", "non_vegetarian", "pescatarian", "vegan", "jain"] as const;
export type DietType = (typeof DIET_TYPES)[number];

/** The most restrictive diet group a single food belongs to. */
export const DIET_CLASSES = ["vegan", "veg", "egg", "nonveg"] as const;
export type DietClass = (typeof DIET_CLASSES)[number];

export const RELIGIOUS_PREFS = ["no_onion_garlic", "no_beef", "no_pork", "halal", "sattvic"] as const;
export type ReligiousPref = (typeof RELIGIOUS_PREFS)[number];

export const ALLERGENS = [
  "dairy",
  "gluten",
  "peanut",
  "tree_nut",
  "soy",
  "egg",
  "fish",
  "shellfish",
  "sesame",
  "mustard",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const FOOD_TAGS = [
  "onion_garlic",
  "root_veg",
  "beef",
  "pork",
  "fish",
  "seafood",
  "poultry",
  "red_meat",
  "fried",
  "sweet",
  "high_protein",
  "fermented",
  "millet",
  "whole_grain",
  "processed",
  "caffeine",
  "honey",
  "street_food",
] as const;
export type FoodTag = (typeof FOOD_TAGS)[number];

export const ZONES = ["north", "south", "east", "west", "northeast", "central", "pan_indian", "global"] as const;
export type Zone = (typeof ZONES)[number];

export const FOOD_CATEGORIES = [
  "grain",
  "bread",
  "rice_dish",
  "dal_legume",
  "curry",
  "sabzi",
  "breakfast",
  "snack",
  "sweet",
  "dairy",
  "egg",
  "meat",
  "fish",
  "fruit",
  "vegetable",
  "nut_seed",
  "beverage",
  "oil_fat",
  "condiment",
  "soy_protein",
  "global",
] as const;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const BASES = ["100g", "100ml", "piece"] as const;
export type Basis = (typeof BASES)[number];

export const SLOTS = ["breakfast", "lunch", "snack", "dinner"] as const;
export type Slot = (typeof SLOTS)[number];

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface Serving {
  label: string;
  labelHi?: string;
  /** Amount in the food's basis unit: grams (100g), ml (100ml) or pieces (piece). */
  qty: number;
}

/** Minimum food shape the rules engine needs. */
export interface FoodLike {
  slug: string;
  diet: DietClass;
  jainOk: boolean;
  fastingOk: boolean;
  allergens: Allergen[];
  tags: FoodTag[];
}

export interface CatalogFood extends FoodLike, Macros {
  name: string;
  nameHi?: string;
  aliases: string[];
  category: FoodCategory;
  zones: Zone[];
  cuisines: string[];
  basis: Basis;
  /** For piece-based foods: what one piece is called (roti, idli, egg...) */
  pieceName?: string;
  /** For piece-based foods: approximate grams per piece (shown to users). */
  gramsPerPiece?: number;
  servings: Serving[];
}

export interface TemplateItem {
  slug: string;
  qty: number;
}

export interface MealTemplate {
  slug: string;
  name: string;
  nameHi?: string;
  slot: Slot;
  zones: Zone[];
  cuisines?: string[];
  /** fasting = vrat-compatible; vrat = only meant for vrat days */
  tags?: ("fasting" | "vrat" | "quick" | "high_protein" | "light")[];
  items: TemplateItem[];
}

export const ACTIVITY_LEVELS = ["sedentary", "light", "moderate", "active", "very_active"] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

export const GOALS = ["lose", "maintain", "gain", "recomp"] as const;
export type Goal = (typeof GOALS)[number];

export const PACES = ["slow", "moderate", "fast"] as const;
export type Pace = (typeof PACES)[number];

export const SEXES = ["male", "female", "other"] as const;
export type Sex = (typeof SEXES)[number];

export const CONDITIONS = [
  "diabetes",
  "prediabetes",
  "hypertension",
  "pcos",
  "thyroid",
  "kidney_disease",
  "heart_disease",
  "fatty_liver",
  "high_cholesterol",
] as const;
export type Condition = (typeof CONDITIONS)[number];

export const LIFE_STAGES = ["none", "pregnant", "lactating"] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];

export const WORKOUT_SETTINGS = ["gym", "home", "yoga_walk"] as const;
export type WorkoutSetting = (typeof WORKOUT_SETTINGS)[number];

export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Experience = (typeof EXPERIENCE_LEVELS)[number];

export const LIMITATIONS = ["knee", "lower_back", "shoulder"] as const;
export type Limitation = (typeof LIMITATIONS)[number];
