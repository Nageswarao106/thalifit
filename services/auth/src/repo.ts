import type { DbPool, DbClient } from "@thalifit/shared";

export interface UserRow {
  id: string;
  email: string | null;
  email_verified_at: Date | null;
  phone: string | null;
  phone_verified_at: Date | null;
  password_hash: string | null;
  google_sub: string | null;
  name: string;
  locale: string;
  status: "active" | "disabled";
  failed_login_count: number;
  locked_until: Date | null;
  created_at: Date;
  last_login_at: Date | null;
}

export interface ProfileRow {
  user_id: string;
  sex: string;
  date_of_birth: string;
  height_cm: number;
  weight_kg: number;
  target_weight_kg: number | null;
  activity: string;
  goal: string;
  pace: string;
  preferences: Record<string, unknown>;
  target_overrides: Record<string, number>;
  timezone: string;
  health_consent_at: Date | null;
  onboarded_at: Date;
  updated_at: Date;
}

type Q = DbPool | DbClient;

export const repo = {
  async userById(db: Q, id: string) {
    const { rows } = await db.query<UserRow>("SELECT * FROM auth.users WHERE id = $1", [id]);
    return rows[0];
  },
  async userByEmail(db: Q, email: string) {
    const { rows } = await db.query<UserRow>("SELECT * FROM auth.users WHERE email = $1", [email]);
    return rows[0];
  },
  async userByPhone(db: Q, phone: string) {
    const { rows } = await db.query<UserRow>("SELECT * FROM auth.users WHERE phone = $1", [phone]);
    return rows[0];
  },
  async userByGoogleSub(db: Q, sub: string) {
    const { rows } = await db.query<UserRow>("SELECT * FROM auth.users WHERE google_sub = $1", [sub]);
    return rows[0];
  },
  async profile(db: Q, userId: string) {
    const { rows } = await db.query<ProfileRow>("SELECT * FROM auth.profiles WHERE user_id = $1", [userId]);
    return rows[0];
  },
  async audit(db: Q, userId: string | null, event: string, ctx: { ip?: string; ua?: string }, meta: Record<string, unknown> = {}) {
    await db.query("INSERT INTO auth.audit_log (user_id, event, ip, user_agent, meta) VALUES ($1, $2, $3, $4, $5)", [
      userId,
      event,
      ctx.ip ?? null,
      ctx.ua?.slice(0, 300) ?? null,
      meta,
    ]);
  },
};
