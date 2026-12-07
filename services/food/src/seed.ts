import { createHash } from "node:crypto";
import { FOODS, MEAL_TEMPLATES } from "@thalifit/catalog";
import { withTransaction, type DbPool } from "@thalifit/shared";
import { randomUUID } from "node:crypto";

export const catalogHash = () =>
  createHash("sha256").update(JSON.stringify({ FOODS, MEAL_TEMPLATES })).digest("hex").slice(0, 16);

export function searchText(name: string, nameHi: string | undefined | null, aliases: string[]): string {
  return [name, nameHi ?? "", ...aliases].join(" ").replace(/_/g, " ").toLowerCase();
}

/**
 * Idempotently upserts the curated catalog. Skips work when the content hash is
 * unchanged, so many replicas booting at once stay cheap. System foods keep their
 * ids across re-seeds (upsert by slug), so plans referencing them stay valid.
 */
export async function seedCatalog(pool: DbPool, log?: { info: (o: object, m: string) => void }): Promise<boolean> {
  const hash = catalogHash();
  const { rows } = await pool.query<{ content_hash: string }>("SELECT content_hash FROM food.catalog_meta WHERE id = 1");
  if (rows[0]?.content_hash === hash) return false;

  await withTransaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('food-seed'))");
    for (const f of FOODS) {
      await db.query(
        `INSERT INTO food.foods (id, slug, name, name_hi, aliases, search_text, category, zones, cuisines, diet, jain_ok, fasting_ok,
            allergens, tags, basis, piece_name, grams_per_piece, kcal, protein, carbs, fat, fiber, servings, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,'catalog')
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, name_hi = EXCLUDED.name_hi, aliases = EXCLUDED.aliases,
           search_text = EXCLUDED.search_text, category = EXCLUDED.category, zones = EXCLUDED.zones, cuisines = EXCLUDED.cuisines,
           diet = EXCLUDED.diet, jain_ok = EXCLUDED.jain_ok, fasting_ok = EXCLUDED.fasting_ok, allergens = EXCLUDED.allergens,
           tags = EXCLUDED.tags, basis = EXCLUDED.basis, piece_name = EXCLUDED.piece_name, grams_per_piece = EXCLUDED.grams_per_piece,
           kcal = EXCLUDED.kcal, protein = EXCLUDED.protein, carbs = EXCLUDED.carbs, fat = EXCLUDED.fat, fiber = EXCLUDED.fiber,
           servings = EXCLUDED.servings, updated_at = now()`,
        [
          randomUUID(),
          f.slug,
          f.name,
          f.nameHi ?? null,
          f.aliases,
          searchText(f.name, f.nameHi, [...f.aliases, ...f.cuisines]),
          f.category,
          f.zones,
          f.cuisines,
          f.diet,
          f.jainOk,
          f.fastingOk,
          f.allergens,
          f.tags,
          f.basis,
          f.pieceName ?? null,
          f.gramsPerPiece ?? null,
          f.kcal,
          f.protein,
          f.carbs,
          f.fat,
          f.fiber,
          JSON.stringify(f.servings),
        ],
      );
    }
    await db.query("DELETE FROM food.meal_templates");
    for (const t of MEAL_TEMPLATES) {
      await db.query(
        "INSERT INTO food.meal_templates (slug, slot, name, name_hi, zones, cuisines, tags, items) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [t.slug, t.slot, t.name, t.nameHi ?? null, t.zones, t.cuisines ?? [], t.tags ?? [], JSON.stringify(t.items)],
      );
    }
    await db.query(
      "INSERT INTO food.catalog_meta (id, content_hash) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET content_hash = EXCLUDED.content_hash, seeded_at = now()",
      [hash],
    );
  });
  log?.info({ foods: FOODS.length, templates: MEAL_TEMPLATES.length, hash }, "catalog seeded");
  return true;
}
