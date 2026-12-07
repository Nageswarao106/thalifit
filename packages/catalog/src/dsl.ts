import type { Allergen, CatalogFood, DietClass, FoodCategory, FoodTag, Serving, Zone } from "@thalifit/core";

/**
 * Compact authoring DSL for the food catalog. Each entry is one line so that
 * nutrition reviewers can scan hundreds of foods quickly.
 *
 * Values are per 100 g / 100 ml / 1 piece and represent typical home-style
 * preparation with moderate oil. Sources: IFCT 2017 (NIN, ICMR), USDA
 * FoodData Central and standard recipe calculations. They are estimates —
 * see docs/NUTRITION_DATA.md.
 */

const ZONE: Record<string, Zone> = {
  N: "north",
  S: "south",
  E: "east",
  W: "west",
  NE: "northeast",
  C: "central",
  P: "pan_indian",
  G: "global",
};
const DIET: Record<string, DietClass> = { vg: "vegan", v: "veg", e: "egg", nv: "nonveg" };
const ALLERGEN: Record<string, Allergen> = {
  d: "dairy",
  gl: "gluten",
  pn: "peanut",
  tn: "tree_nut",
  so: "soy",
  eg: "egg",
  fi: "fish",
  sh: "shellfish",
  se: "sesame",
  mu: "mustard",
};
const TAG: Record<string, FoodTag> = {
  og: "onion_garlic",
  rv: "root_veg",
  bf: "beef",
  pk: "pork",
  fs: "fish",
  sf: "seafood",
  po: "poultry",
  rm: "red_meat",
  fr: "fried",
  sw: "sweet",
  hp: "high_protein",
  fe: "fermented",
  mi: "millet",
  wg: "whole_grain",
  pr: "processed",
  ca: "caffeine",
  ho: "honey",
  st: "street_food",
};

export interface Opts {
  /** Hindi (Devanagari) name */
  hi?: string;
  /** Other names people search for (regional names, transliterations) */
  aka?: string[];
  /** Specific cuisines (punjabi, tamil, bengali, ...) */
  cu?: string[];
  /** allergen codes: "d,gl" */
  a?: string;
  /** tag codes: "og,fr" */
  t?: string;
  /** commonly eaten on vrat/upvas days */
  fast?: boolean;
  /** override derived Jain suitability */
  jain?: boolean;
  /** piece name and grams per piece */
  pc?: [string, number];
  /** servings: [label, qty in basis units, Hindi label?] */
  sv?: [string, number, string?][];
}

const codes = <T>(s: string | undefined, map: Record<string, T>, what: string): T[] =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((c) => {
      const v = map[c];
      if (!v) throw new Error(`Unknown ${what} code "${c}"`);
      return v;
    });

function defaultServings(cat: FoodCategory, basis: CatalogFood["basis"], pieceName?: string): Serving[] {
  if (basis === "piece") {
    const n = pieceName ?? "piece";
    return [
      { label: `1 ${n}`, qty: 1 },
      { label: `2 ${n}s`, qty: 2 },
    ];
  }
  if (basis === "100ml") {
    if (cat === "oil_fat") return [{ label: "1 tsp (5 ml)", labelHi: "1 छोटा चम्मच", qty: 5 }, { label: "1 tbsp (15 ml)", labelHi: "1 बड़ा चम्मच", qty: 15 }];
    return [{ label: "1 glass (250 ml)", labelHi: "1 गिलास", qty: 250 }, { label: "1 cup (150 ml)", labelHi: "1 कप", qty: 150 }];
  }
  switch (cat) {
    case "oil_fat":
      return [{ label: "1 tsp (5 g)", labelHi: "1 छोटा चम्मच", qty: 5 }];
    case "condiment":
      return [{ label: "1 tbsp (15 g)", labelHi: "1 बड़ा चम्मच", qty: 15 }, { label: "2 tbsp (30 g)", qty: 30 }];
    case "nut_seed":
      return [{ label: "1 handful (30 g)", labelHi: "1 मुट्ठी", qty: 30 }, { label: "1 tbsp (10 g)", qty: 10 }];
    case "fruit":
      return [{ label: "1 medium (~120 g)", labelHi: "1 मध्यम", qty: 120 }, { label: "1 bowl (150 g)", labelHi: "1 कटोरी", qty: 150 }];
    case "grain":
    case "rice_dish":
      return [{ label: "1 katori (150 g)", labelHi: "1 कटोरी", qty: 150 }, { label: "1 plate (250 g)", labelHi: "1 प्लेट", qty: 250 }];
    case "snack":
    case "global":
      return [{ label: "1 plate (100 g)", labelHi: "1 प्लेट", qty: 100 }, { label: "1 small bowl (50 g)", qty: 50 }];
    case "sweet":
      return [{ label: "1 small bowl (100 g)", labelHi: "1 कटोरी", qty: 100 }];
    case "vegetable":
      return [{ label: "1 bowl (100 g)", labelHi: "1 कटोरी", qty: 100 }];
    default:
      return [{ label: "1 katori (150 g)", labelHi: "1 कटोरी", qty: 150 }, { label: "½ katori (75 g)", qty: 75 }];
  }
}

export function f(
  slug: string,
  name: string,
  category: FoodCategory,
  zones: string,
  diet: "vg" | "v" | "e" | "nv",
  basis: "g" | "ml" | "pc",
  m: [kcal: number, protein: number, carbs: number, fat: number, fiber: number],
  o: Opts = {},
): CatalogFood {
  const tags = codes(o.t, TAG, "tag");
  const dietClass = DIET[diet]!;
  const b: CatalogFood["basis"] = basis === "g" ? "100g" : basis === "ml" ? "100ml" : "piece";
  if (b === "piece" && !o.pc) throw new Error(`${slug}: piece foods need pc: [name, grams]`);
  const derivedJain =
    (dietClass === "vegan" || dietClass === "veg") &&
    !tags.includes("onion_garlic") &&
    !tags.includes("root_veg") &&
    !tags.includes("honey");
  return {
    slug,
    name,
    nameHi: o.hi,
    aliases: o.aka ?? [],
    category,
    zones: codes(zones, ZONE, "zone"),
    cuisines: o.cu ?? [],
    diet: dietClass,
    jainOk: o.jain ?? derivedJain,
    fastingOk: o.fast ?? false,
    allergens: codes(o.a, ALLERGEN, "allergen"),
    tags,
    basis: b,
    pieceName: o.pc?.[0],
    gramsPerPiece: o.pc?.[1],
    kcal: m[0],
    protein: m[1],
    carbs: m[2],
    fat: m[3],
    fiber: m[4],
    servings: o.sv ? o.sv.map(([label, qty, labelHi]) => ({ label, qty, labelHi })) : defaultServings(category, b, o.pc?.[0]),
  };
}
