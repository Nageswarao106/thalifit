import type { Migration } from "@thalifit/shared";

export const PLANNER_SCHEMA = "planner";

export const migrations: Migration[] = [
  {
    id: "001_init",
    sql: `
      CREATE TABLE planner.meal_plans (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        week_start date NOT NULL,
        targets jsonb NOT NULL,
        fasting_days int[] NOT NULL DEFAULT '{}',
        meal_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
        warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
        generated_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (user_id, week_start)
      );

      CREATE TABLE planner.plan_items (
        id uuid PRIMARY KEY,
        plan_id uuid NOT NULL REFERENCES planner.meal_plans(id) ON DELETE CASCADE,
        user_id uuid NOT NULL,
        day_index smallint NOT NULL CHECK (day_index BETWEEN 0 AND 6),
        slot text NOT NULL CHECK (slot IN ('breakfast','lunch','snack','dinner')),
        position smallint NOT NULL DEFAULT 0,
        food_id uuid,
        slug text NOT NULL,
        name text NOT NULL,
        name_hi text,
        basis text NOT NULL CHECK (basis IN ('100g','100ml','piece')),
        piece_name text,
        grams_per_piece numeric(6,1),
        step numeric(6,2) NOT NULL DEFAULT 10,
        qty numeric(7,2) NOT NULL CHECK (qty >= 0 AND qty <= 5000),
        kcal numeric(7,1) NOT NULL,
        protein numeric(6,1) NOT NULL,
        carbs numeric(6,1) NOT NULL,
        fat numeric(6,1) NOT NULL,
        fiber numeric(6,1) NOT NULL,
        booster boolean NOT NULL DEFAULT false
      );
      CREATE INDEX plan_items_plan_idx ON planner.plan_items(plan_id, day_index, slot, position);

      CREATE TABLE planner.diary_entries (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        entry_date date NOT NULL,
        slot text NOT NULL CHECK (slot IN ('breakfast','lunch','snack','dinner')),
        food_id uuid,
        slug text,
        name text NOT NULL,
        basis text NOT NULL CHECK (basis IN ('100g','100ml','piece')),
        piece_name text,
        qty numeric(7,2) NOT NULL CHECK (qty > 0 AND qty <= 5000),
        kcal numeric(7,1) NOT NULL,
        protein numeric(6,1) NOT NULL,
        carbs numeric(6,1) NOT NULL,
        fat numeric(6,1) NOT NULL,
        fiber numeric(6,1) NOT NULL,
        plan_item_id uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX diary_user_date_idx ON planner.diary_entries(user_id, entry_date);
      CREATE UNIQUE INDEX diary_plan_item_once ON planner.diary_entries(user_id, entry_date, plan_item_id) WHERE plan_item_id IS NOT NULL;

      CREATE TABLE planner.workout_plans (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL UNIQUE,
        setting text NOT NULL,
        experience text NOT NULL,
        days jsonb NOT NULL,
        generated_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE planner.workout_exercises (
        id uuid PRIMARY KEY,
        plan_id uuid NOT NULL REFERENCES planner.workout_plans(id) ON DELETE CASCADE,
        user_id uuid NOT NULL,
        day_index smallint NOT NULL CHECK (day_index BETWEEN 0 AND 6),
        position smallint NOT NULL DEFAULT 0,
        slug text,
        name text NOT NULL,
        name_hi text,
        icon text NOT NULL DEFAULT 'press',
        sets smallint NOT NULL CHECK (sets BETWEEN 1 AND 20),
        reps text NOT NULL,
        load text NOT NULL,
        note text NOT NULL DEFAULT ''
      );
      CREATE INDEX workout_ex_plan_idx ON planner.workout_exercises(plan_id, day_index, position);

      CREATE TABLE planner.workout_logs (
        user_id uuid NOT NULL,
        log_date date NOT NULL,
        exercise_id uuid NOT NULL REFERENCES planner.workout_exercises(id) ON DELETE CASCADE,
        completed_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, log_date, exercise_id)
      );
    `,
  },
];
