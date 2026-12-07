import type { Basis, Macros } from "./types.js";

export const ZERO_MACROS: Macros = Object.freeze({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });

/** Multiplier from a quantity in basis units to "number of basis portions". */
export function basisFactor(basis: Basis, qty: number): number {
  const q = Number.isFinite(qty) && qty > 0 ? qty : 0;
  return basis === "piece" ? q : q / 100;
}

/** Macros for `qty` of a food whose nutrients are expressed per basis. */
export function macrosForQty(per: Macros, basis: Basis, qty: number): Macros {
  const k = basisFactor(basis, qty);
  return {
    kcal: per.kcal * k,
    protein: per.protein * k,
    carbs: per.carbs * k,
    fat: per.fat * k,
    fiber: per.fiber * k,
  };
}

export function addMacros(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
    fiber: a.fiber + b.fiber,
  };
}

export function sumMacros(list: Macros[]): Macros {
  return list.reduce(addMacros, { ...ZERO_MACROS });
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Display rounding: kcal to integer, grams to one decimal. */
export function roundMacros(m: Macros): Macros {
  return { kcal: Math.round(m.kcal), protein: r1(m.protein), carbs: r1(m.carbs), fat: r1(m.fat), fiber: r1(m.fiber) };
}

/** Sensible increment for steppers and generator rounding. */
export function defaultStep(basis: Basis): number {
  return basis === "piece" ? 1 : 10;
}

/** Round a quantity to its step, never below one step for non-zero inputs. */
export function roundQty(qty: number, basis: Basis, step = defaultStep(basis)): number {
  if (!(qty > 0)) return 0;
  const s = basis === "piece" && qty < 1 ? 0.5 : step;
  const rounded = Math.round(qty / s) * s;
  return Math.max(s, Number(rounded.toFixed(2)));
}

/** "Atwater" energy estimate. Used by data-quality tests to catch bad entries. */
export function atwaterKcal(m: Pick<Macros, "protein" | "carbs" | "fat">): number {
  return 4 * m.protein + 4 * m.carbs + 9 * m.fat;
}

export function unitLabel(basis: Basis, pieceName?: string): string {
  if (basis === "100g") return "g";
  if (basis === "100ml") return "ml";
  return pieceName ?? "pc";
}
