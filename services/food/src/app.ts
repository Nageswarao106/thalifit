import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { PROTEIN_BOOSTERS } from "@thalifit/catalog";
import { ALLERGENS, DIET_TYPES, FOOD_CATEGORIES, ZONES, SLOTS, allowedDietClasses, type DietType } from "@thalifit/core";
import {
  createServer,
  createTokenVerifier,
  conflict,
  currentUser,
  idParams,
  notFound,
  registerAuth,
  registerRateLimit,
  safeText,
  uuid,
  type DbPool,
} from "@thalifit/shared";
import { randomUUID } from "node:crypto";
import { searchText } from "./seed.js";

export interface FoodConfig {
  LOG_LEVEL: string;
  REDIS_URL?: string;
  JWT_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
}

interface FoodRow {
  id: string;
  slug: string | null;
  owner_id: string | null;
  name: string;
  name_hi: string | null;
  aliases: string[];
  category: string;
  zones: string[];
  cuisines: string[];
  diet: string;
  jain_ok: boolean;
  fasting_ok: boolean;
  allergens: string[];
  tags: string[];
  basis: string;
  piece_name: string | null;
  grams_per_piece: number | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  servings: { label: string; labelHi?: string; qty: number }[];
}

export function foodDto(r: FoodRow) {
  return {
    id: r.id,
    slug: r.slug ?? `custom_${r.id.slice(0, 8)}`,
    custom: r.owner_id !== null,
    name: r.name,
    nameHi: r.name_hi ?? undefined,
    aliases: r.aliases,
    category: r.category,
    zones: r.zones,
    cuisines: r.cuisines,
    diet: r.diet,
    jainOk: r.jain_ok,
    fastingOk: r.fasting_ok,
    allergens: r.allergens,
    tags: r.tags,
    basis: r.basis,
    pieceName: r.piece_name ?? undefined,
    gramsPerPiece: r.grams_per_piece ?? undefined,
    kcal: Number(r.kcal),
    protein: Number(r.protein),
    carbs: Number(r.carbs),
    fat: Number(r.fat),
    fiber: Number(r.fiber),
    servings: r.servings,
  };
}
export type FoodDto = ReturnType<typeof foodDto>;

const csvEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .optional()
    .transform((s) => (s ? s.split(",").filter(Boolean) : []))
    .pipe(z.array(z.enum(values)));

const searchQuery = z.object({
  q: z.string().trim().max(60).optional().default(""),
  dietType: z.enum(DIET_TYPES).optional(),
  category: z.enum(FOOD_CATEGORIES).optional(),
  zone: z.enum(ZONES).optional(),
  fasting: z.enum(["true", "false"]).optional(),
  excludeAllergens: csvEnum(ALLERGENS),
  mine: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
});

const customFoodBody = z
  .object({
    name: safeText(80),
    nameHi: safeText(80).optional(),
    category: z.enum(FOOD_CATEGORIES).default("global"),
    diet: z.enum(["vegan", "veg", "egg", "nonveg"]),
    basis: z.enum(["100g", "100ml", "piece"]),
    pieceName: safeText(20).optional(),
    gramsPerPiece: z.number().positive().max(2000).optional(),
    kcal: z.number().min(0).max(950),
    protein: z.number().min(0).max(100),
    carbs: z.number().min(0).max(100),
    fat: z.number().min(0).max(100),
    fiber: z.number().min(0).max(100).default(0),
    allergens: z.array(z.enum(ALLERGENS)).max(10).default([]),
    jainOk: z.boolean().default(false),
    fastingOk: z.boolean().default(false),
  })
  .refine((f) => f.basis === "piece" || f.protein + f.carbs + f.fat <= 101, "Protein + carbs + fat cannot exceed 100 g per 100 g")
  .refine((f) => f.fiber <= f.carbs, "Fibre cannot exceed total carbohydrate")
  .refine((f) => f.basis !== "piece" || !!f.pieceName, "Name the piece (e.g. roti, ladoo)");

const lookupBody = z
  .object({ ids: z.array(uuid).max(200).optional(), slugs: z.array(z.string().max(60)).max(200).optional() })
  .refine((b) => (b.ids?.length ?? 0) + (b.slugs?.length ?? 0) > 0, "Provide ids or slugs");

export async function buildFoodApp(deps: { config: FoodConfig; pool: DbPool }): Promise<FastifyInstance> {
  const { config, pool } = deps;
  const app = createServer({ service: "food", logLevel: config.LOG_LEVEL, readinessCheck: async () => void (await pool.query("SELECT 1")) });
  await registerRateLimit(app, { redisUrl: config.REDIS_URL, max: 300, timeWindow: "1 minute", keyPrefix: "rl:food" });
  registerAuth(app, await createTokenVerifier({ publicKeyPem: config.JWT_PUBLIC_KEY, issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE }));

  await app.register(
    async (r) => {
      r.addHook("preHandler", r.authenticate);

      r.get("/foods/meta", async (req) => {
        const u = currentUser(req);
        const { rows } = await pool.query<{ n: string }>("SELECT count(*) AS n FROM food.foods WHERE owner_id IS NULL OR owner_id = $1", [u.id]);
        return { total: Number(rows[0]?.n ?? 0), categories: FOOD_CATEGORIES, zones: ZONES };
      });

      r.get("/foods/search", async (req) => {
        const u = currentUser(req);
        const q = searchQuery.parse(req.query);
        const where: string[] = ["(owner_id IS NULL OR owner_id = $1)"];
        const params: unknown[] = [u.id];
        const p = (v: unknown) => {
          params.push(v);
          return `$${params.length}`;
        };
        let rank: string | null = null;
        if (q.q) {
          const term = q.q.toLowerCase();
          const like = p(`%${term.replace(/[%_\\]/g, "\\$&")}%`);
          const raw = p(term);
          where.push(
            term.length >= 3
              ? `(search_text ILIKE ${like} OR word_similarity(${raw}, search_text) > 0.35)`
              : `search_text ILIKE ${like}`,
          );
          rank = `(CASE WHEN lower(name) LIKE ${p(`${term}%`)} THEN 2 WHEN search_text ILIKE ${like} THEN 1 ELSE 0 END) + word_similarity(${raw}, search_text)`;
        }
        if (q.dietType) {
          where.push(`diet = ANY(${p(allowedDietClasses(q.dietType as DietType))})`);
          if (q.dietType === "jain") where.push("jain_ok");
          if (q.dietType === "pescatarian") where.push(`(diet <> 'nonveg' OR tags && ARRAY['fish','seafood'])`);
        }
        if (q.category) where.push(`category = ${p(q.category)}`);
        if (q.zone) where.push(`zones && ${p([q.zone])}`);
        if (q.fasting === "true") where.push("fasting_ok");
        if (q.excludeAllergens.length) where.push(`NOT (allergens && ${p(q.excludeAllergens)})`);
        if (q.mine === "true") where.push("owner_id IS NOT NULL");
        const sql = `SELECT *, count(*) OVER() AS total FROM food.foods WHERE ${where.join(" AND ")}
                     ORDER BY ${rank ? `${rank} DESC, ` : ""}(owner_id IS NOT NULL) DESC, name ASC LIMIT ${p(q.limit)} OFFSET ${p(q.offset)}`;
        const { rows } = await pool.query<FoodRow & { total: string }>(sql, params);
        return { items: rows.map(foodDto), total: Number(rows[0]?.total ?? 0), limit: q.limit, offset: q.offset };
      });

      r.post("/foods/lookup", async (req) => {
        const u = currentUser(req);
        const b = lookupBody.parse(req.body);
        const { rows } = await pool.query<FoodRow>(
          "SELECT * FROM food.foods WHERE (owner_id IS NULL OR owner_id = $1) AND (id = ANY($2::uuid[]) OR slug = ANY($3::text[]))",
          [u.id, b.ids ?? [], b.slugs ?? []],
        );
        return { items: rows.map(foodDto) };
      });

      r.get("/foods/:id", async (req) => {
        const u = currentUser(req);
        const { id } = idParams.parse(req.params);
        const { rows } = await pool.query<FoodRow>("SELECT * FROM food.foods WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2)", [id, u.id]);
        if (!rows[0]) throw notFound("Food not found");
        return { item: foodDto(rows[0]) };
      });

      r.post("/foods", async (req, reply) => {
        const u = currentUser(req);
        const b = customFoodBody.parse(req.body);
        const { rows: cnt } = await pool.query<{ n: string }>("SELECT count(*) AS n FROM food.foods WHERE owner_id = $1", [u.id]);
        if (Number(cnt[0]?.n) >= 500) throw conflict("Custom food limit reached (500). Delete some to add more.");
        const servings =
          b.basis === "piece"
            ? [{ label: `1 ${b.pieceName}`, qty: 1 }]
            : [{ label: b.basis === "100ml" ? "1 glass (250 ml)" : "1 katori (150 g)", qty: b.basis === "100ml" ? 250 : 150 }];
        const { rows } = await pool.query<FoodRow>(
          `INSERT INTO food.foods (id, owner_id, name, name_hi, search_text, category, zones, diet, jain_ok, fasting_ok, allergens,
             basis, piece_name, grams_per_piece, kcal, protein, carbs, fat, fiber, servings, source)
           VALUES ($1,$2,$3,$4,$5,$6,'{pan_indian}',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'user') RETURNING *`,
          [
            randomUUID(),
            u.id,
            b.name,
            b.nameHi ?? null,
            searchText(b.name, b.nameHi, []),
            b.category,
            b.diet,
            b.jainOk && (b.diet === "veg" || b.diet === "vegan"),
            b.fastingOk && (b.diet === "veg" || b.diet === "vegan"),
            b.allergens,
            b.basis,
            b.pieceName ?? null,
            b.gramsPerPiece ?? null,
            b.kcal,
            b.protein,
            b.carbs,
            b.fat,
            b.fiber,
            JSON.stringify(servings),
          ],
        );
        return reply.status(201).send({ item: foodDto(rows[0]!) });
      });

      r.delete("/foods/:id", async (req, reply) => {
        const u = currentUser(req);
        const { id } = idParams.parse(req.params);
        const { rowCount } = await pool.query("DELETE FROM food.foods WHERE id = $1 AND owner_id = $2", [id, u.id]);
        if (!rowCount) throw notFound("Custom food not found");
        return reply.status(204).send();
      });

      /** Everything the planner needs to generate a week: templates + their foods + protein boosters. */
      r.get("/catalog/planning", async () => {
        const { rows: templates } = await pool.query("SELECT * FROM food.meal_templates ORDER BY slug");
        const slugs = new Set<string>(PROTEIN_BOOSTERS);
        for (const t of templates) for (const it of t.items as { slug: string }[]) slugs.add(it.slug);
        const { rows: foods } = await pool.query<FoodRow>("SELECT * FROM food.foods WHERE slug = ANY($1::text[])", [[...slugs]]);
        return {
          templates: templates.map((t) => ({
            slug: t.slug,
            slot: t.slot,
            name: t.name,
            nameHi: t.name_hi ?? undefined,
            zones: t.zones,
            cuisines: t.cuisines,
            tags: t.tags,
            items: t.items,
          })),
          foods: foods.map(foodDto),
          proteinBoosters: PROTEIN_BOOSTERS,
        };
      });

      r.get("/meal-templates", async (req) => {
        const { slot } = z.object({ slot: z.enum(SLOTS).optional() }).parse(req.query);
        const { rows } = await pool.query(
          "SELECT slug, slot, name, name_hi AS \"nameHi\", zones, tags FROM food.meal_templates WHERE ($1::text IS NULL OR slot = $1) ORDER BY name",
          [slot ?? null],
        );
        return { items: rows };
      });

      r.get("/account/data", async (req) => {
        const u = currentUser(req);
        const { rows } = await pool.query<FoodRow>("SELECT * FROM food.foods WHERE owner_id = $1", [u.id]);
        return { customFoods: rows.map(foodDto) };
      });

      r.delete("/account/data", async (req, reply) => {
        const u = currentUser(req);
        await pool.query("DELETE FROM food.foods WHERE owner_id = $1", [u.id]);
        return reply.status(204).send();
      });
    },
    { prefix: "/v1" },
  );

  return app;
}
