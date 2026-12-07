import type { Migration } from "@thalifit/shared";

export const FOOD_SCHEMA = "food";

export const migrations: Migration[] = [
  {
    id: "001_init",
    sql: `
      CREATE EXTENSION IF NOT EXISTS pg_trgm;

      CREATE TABLE food.foods (
        id uuid PRIMARY KEY,
        slug text UNIQUE,
        owner_id uuid,
        name text NOT NULL,
        name_hi text,
        aliases text[] NOT NULL DEFAULT '{}',
        search_text text NOT NULL,
        category text NOT NULL,
        zones text[] NOT NULL DEFAULT '{}',
        cuisines text[] NOT NULL DEFAULT '{}',
        diet text NOT NULL CHECK (diet IN ('vegan','veg','egg','nonveg')),
        jain_ok boolean NOT NULL DEFAULT false,
        fasting_ok boolean NOT NULL DEFAULT false,
        allergens text[] NOT NULL DEFAULT '{}',
        tags text[] NOT NULL DEFAULT '{}',
        basis text NOT NULL CHECK (basis IN ('100g','100ml','piece')),
        piece_name text,
        grams_per_piece numeric(6,1),
        kcal numeric(7,1) NOT NULL CHECK (kcal >= 0),
        protein numeric(6,1) NOT NULL CHECK (protein >= 0),
        carbs numeric(6,1) NOT NULL CHECK (carbs >= 0),
        fat numeric(6,1) NOT NULL CHECK (fat >= 0),
        fiber numeric(6,1) NOT NULL CHECK (fiber >= 0),
        servings jsonb NOT NULL DEFAULT '[]'::jsonb,
        source text NOT NULL DEFAULT 'catalog',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT custom_or_system CHECK ((slug IS NULL) <> (owner_id IS NULL))
      );
      CREATE INDEX foods_search_trgm ON food.foods USING gin (search_text gin_trgm_ops);
      CREATE INDEX foods_owner_idx ON food.foods(owner_id) WHERE owner_id IS NOT NULL;

      CREATE TABLE food.meal_templates (
        slug text PRIMARY KEY,
        slot text NOT NULL,
        name text NOT NULL,
        name_hi text,
        zones text[] NOT NULL,
        cuisines text[] NOT NULL DEFAULT '{}',
        tags text[] NOT NULL DEFAULT '{}',
        items jsonb NOT NULL
      );

      CREATE TABLE food.catalog_meta (
        id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        content_hash text NOT NULL,
        seeded_at timestamptz NOT NULL DEFAULT now()
      );
    `,
  },
];
