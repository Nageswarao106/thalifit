import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { runMigrations, type DbPool } from "@thalifit/shared";
import { FOODS, MEAL_TEMPLATES } from "@thalifit/catalog";
import { buildFoodApp } from "../../src/app.js";
import { FOOD_SCHEMA, migrations } from "../../src/migrations.js";
import { seedCatalog } from "../../src/seed.js";
import { freshSchema, signTestToken, testKeys } from "../../../../test-utils/index.js";

let app: FastifyInstance;
let pool: DbPool;
const keys = testKeys();
let alice: Record<string, string>;
let bob: Record<string, string>;

beforeAll(async () => {
  pool = await freshSchema(FOOD_SCHEMA);
  await runMigrations(pool, FOOD_SCHEMA, migrations);
  expect(await seedCatalog(pool)).toBe(true);
  expect(await seedCatalog(pool)).toBe(false); // idempotent
  app = await buildFoodApp({
    config: { LOG_LEVEL: "silent", JWT_PUBLIC_KEY: keys.publicKeyPem, JWT_ISSUER: "thalifit-auth", JWT_AUDIENCE: "thalifit-api" },
    pool,
  });
  alice = { authorization: `Bearer ${await signTestToken(keys.privateKeyPem)}` };
  bob = { authorization: `Bearer ${await signTestToken(keys.privateKeyPem)}` };
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

const search = async (qs: string, headers = alice) => (await app.inject({ method: "GET", url: `/v1/foods/search?${qs}`, headers })).json();

describe("food search", () => {
  it("requires authentication", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/foods/search?q=dal" })).statusCode).toBe(401);
  });

  it("seeds the whole catalog", async () => {
    const meta = (await app.inject({ method: "GET", url: "/v1/foods/meta", headers: alice })).json();
    expect(meta.total).toBe(FOODS.length);
  });

  it.each([
    ["dahi", "curd"],
    ["दही", "curd"],
    ["chapati", "phulka_roti"],
    ["panner", "paneer_full_fat"],
    ["golgappa", "pani_puri"],
    ["thayir", "curd"],
    ["nutrela", "soya_chunks_dry"],
    ["idli", "idli"],
  ])("'%s' finds %s", async (q, slug) => {
    const res = await search(`q=${encodeURIComponent(q)}&limit=10`);
    expect(res.items.map((i: { slug: string }) => i.slug)).toContain(slug);
  });

  it("ranks prefix matches first", async () => {
    const res = await search("q=rajma");
    expect(res.items[0].slug).toBe("rajma_masala");
  });

  it("filters by diet, Jain, fasting and allergens", async () => {
    const veg = await search("q=egg&dietType=vegetarian&limit=50");
    expect(veg.items.every((i: { diet: string }) => i.diet === "veg" || i.diet === "vegan")).toBe(true);
    const jain = await search("category=sabzi&dietType=jain&limit=50");
    expect(jain.items.length).toBeGreaterThan(3);
    expect(jain.items.every((i: { jainOk: boolean }) => i.jainOk)).toBe(true);
    const vrat = await search("fasting=true&limit=50");
    expect(vrat.items.every((i: { fastingOk: boolean }) => i.fastingOk)).toBe(true);
    const nuts = await search("category=nut_seed&excludeAllergens=tree_nut,peanut&limit=50");
    expect(nuts.items.some((i: { slug: string }) => i.slug === "almonds")).toBe(false);
  });

  it("rejects bad query params and treats SQL metacharacters as text", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/foods/search?dietType=carnivore", headers: alice })).statusCode).toBe(400);
    const inj = await app.inject({ method: "GET", url: `/v1/foods/search?q=${encodeURIComponent("'; DROP TABLE food.foods; --")}`, headers: alice });
    expect(inj.statusCode).toBe(200);
    expect((await pool.query("SELECT count(*)::int AS n FROM food.foods")).rows[0].n).toBe(FOODS.length);
    expect((await search("q=_")).items).toEqual([]); // LIKE wildcards are escaped
  });
});

describe("custom foods", () => {
  it("are private to their owner", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/v1/foods",
      headers: alice,
      payload: { name: "Maa ka Besan Ladoo", diet: "veg", basis: "piece", pieceName: "ladoo", gramsPerPiece: 35, kcal: 170, protein: 3.5, carbs: 17, fat: 10, fiber: 1.2, category: "sweet" },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().item.id;
    expect((await search("q=maa ka besan")).items[0].id).toBe(id);
    expect((await search("q=maa ka besan", bob)).items.find((i: { id: string }) => i.id === id)).toBeUndefined();
    expect((await app.inject({ method: "GET", url: `/v1/foods/${id}`, headers: bob })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/foods/${id}`, headers: bob })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/foods/${id}`, headers: alice })).statusCode).toBe(204);
  });

  it("validates nutrition values", async () => {
    const bad = await app.inject({ method: "POST", url: "/v1/foods", headers: alice, payload: { name: "Impossible", diet: "veg", basis: "100g", kcal: 100, protein: 60, carbs: 60, fat: 10 } });
    expect(bad.statusCode).toBe(400);
  });

  it("are exported and erased with the account", async () => {
    await app.inject({ method: "POST", url: "/v1/foods", headers: bob, payload: { name: "Bob Chutney", diet: "vegan", basis: "100g", kcal: 80, protein: 2, carbs: 10, fat: 3 } });
    expect((await app.inject({ method: "GET", url: "/v1/account/data", headers: bob })).json().customFoods).toHaveLength(1);
    expect((await app.inject({ method: "DELETE", url: "/v1/account/data", headers: bob })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: "/v1/account/data", headers: bob })).json().customFoods).toHaveLength(0);
  });
});

describe("planning catalog", () => {
  it("returns templates with every referenced food", async () => {
    const res = (await app.inject({ method: "GET", url: "/v1/catalog/planning", headers: alice })).json();
    expect(res.templates).toHaveLength(MEAL_TEMPLATES.length);
    const slugs = new Set(res.foods.map((f: { slug: string }) => f.slug));
    for (const t of res.templates) for (const it of t.items) expect(slugs.has(it.slug)).toBe(true);
  });
});
