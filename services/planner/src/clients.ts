import type {
  Allergen,
  CatalogFood,
  DietType,
  Experience,
  Goal,
  Limitation,
  MealTemplate,
  ReligiousPref,
  Targets,
  WorkoutSetting,
  Zone,
} from "@thalifit/core";
import { createServiceClient } from "@thalifit/shared";

export type RemoteFood = CatalogFood & { id: string; custom: boolean };

export interface UserPreferences {
  dietType: DietType;
  religious?: ReligiousPref[];
  allergies?: Allergen[];
  excludeFoods?: string[];
  zones?: Zone[];
  cuisines?: string[];
  mealsPerDay?: 3 | 4;
  fastingDays?: number[];
  workoutSetting?: WorkoutSetting;
  experience?: Experience;
  workoutDays?: number;
  limitations?: Limitation[];
}

export interface UserPlanningContext {
  targets: Targets & { overridden: string[]; age: number };
  preferences: UserPreferences;
  timezone: string;
  goal: Goal;
}

export interface PlanningCatalog {
  templates: MealTemplate[];
  foods: RemoteFood[];
  proteinBoosters: string[];
}

/** Synchronous dependencies on other services (user token is forwarded for authorisation). */
export interface Upstreams {
  getPlanningContext(token: string, requestId: string): Promise<UserPlanningContext>;
  getPlanningCatalog(token: string, requestId: string): Promise<PlanningCatalog>;
  lookupFoods(token: string, requestId: string, ids: string[]): Promise<RemoteFood[]>;
}

export function createUpstreams(authUrl: string, foodUrl: string): Upstreams {
  const auth = createServiceClient(authUrl, "profile service");
  const food = createServiceClient(foodUrl, "food service");
  return {
    getPlanningContext: (token, requestId) => auth<UserPlanningContext>("/v1/profile/targets", { token, requestId }),
    getPlanningCatalog: (token, requestId) => food<PlanningCatalog>("/v1/catalog/planning", { token, requestId, timeoutMs: 15_000 }),
    lookupFoods: async (token, requestId, ids) =>
      (await food<{ items: RemoteFood[] }>("/v1/foods/lookup", { method: "POST", body: { ids }, token, requestId })).items,
  };
}
