"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FOOD_CATEGORIES, ZONES, macrosForQty } from "@thalifit/core";
import { useMemo, useState, type FormEvent } from "react";
import { DietMark, FoodResult, useDebounced } from "@/components/FoodSearch";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Spinner, useToast } from "@/components/ui";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { fmt } from "@/lib/format";
import { useFoodSearch, useProfile } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Food } from "@/lib/types";

const PAGE = 30;

function FoodDetail({ food, onClose }: { food: Food; onClose: () => void }) {
  const { t, pick } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const del = useMutation({
    mutationFn: () => api(`/v1/foods/${food.id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["foods"] });
      onClose();
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  const per = food.basis === "piece" ? `1 ${food.pieceName ?? "pc"}${food.gramsPerPiece ? ` (~${food.gramsPerPiece} g)` : ""}` : food.basis.replace("100", "100 ");
  return (
    <Modal open onClose={onClose} title={pick(food.name, food.nameHi)} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <DietMark diet={food.diet} />
          <Badge>{food.category.replace(/_/g, " ")}</Badge>
          {food.jainOk && <Badge tone="green">{t("food.jainOk")}</Badge>}
          {food.fastingOk && <Badge tone="amber">{t("food.fastingOk")}</Badge>}
          {food.allergens.map((a) => (
            <Badge key={a} tone="rose">
              {t(`al.${a}` as DictKey)}
            </Badge>
          ))}
        </div>
        {food.aliases.length > 0 && <p className="text-xs text-slate-500">{food.aliases.join(" · ")}</p>}
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">{t("food.serving")}</th>
                <th className="px-3 py-2 text-right">kcal</th>
                <th className="px-3 py-2 text-right">{t("common.protein")}</th>
                <th className="px-3 py-2 text-right">{t("common.carbs")}</th>
                <th className="px-3 py-2 text-right">{t("common.fat")}</th>
                <th className="px-3 py-2 text-right">{t("common.fiber")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[{ label: per, qty: food.basis === "piece" ? 1 : 100 }, ...food.servings.map((s) => ({ label: pick(s.label, s.labelHi), qty: s.qty }))].map((s) => {
                const m = macrosForQty(food, food.basis, s.qty);
                return (
                  <tr key={s.label}>
                    <td className="px-3 py-2 font-medium">{s.label}</td>
                    <td className="px-3 py-2 text-right font-bold">{fmt(m.kcal)}</td>
                    <td className="px-3 py-2 text-right text-sky-700">{fmt(m.protein, 1)} g</td>
                    <td className="px-3 py-2 text-right">{fmt(m.carbs, 1)} g</td>
                    <td className="px-3 py-2 text-right">{fmt(m.fat, 1)} g</td>
                    <td className="px-3 py-2 text-right text-lime-700">{fmt(m.fiber, 1)} g</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {food.custom && (
          <div className="flex justify-end">
            <Button variant="danger" size="sm" loading={del.isPending} onClick={() => del.mutate()}>
              {t("common.delete")}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function CustomFoodModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", diet: "veg", basis: "100g", pieceName: "", kcal: "", protein: "", carbs: "", fat: "", fiber: "", jainOk: false, fastingOk: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      api("/v1/foods", {
        method: "POST",
        body: {
          name: f.name,
          diet: f.diet,
          basis: f.basis,
          pieceName: f.basis === "piece" ? f.pieceName : undefined,
          kcal: Number(f.kcal),
          protein: Number(f.protein),
          carbs: Number(f.carbs),
          fat: Number(f.fat),
          fiber: Number(f.fiber || 0),
          jainOk: f.jainOk,
          fastingOk: f.fastingOk,
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["foods"] });
      onClose();
    },
    onError: (e) => {
      setErrors(fieldErrors(e));
      setError(errorMessage(e));
    },
  });
  const n = (k: keyof typeof f) => ({ value: String(f[k]), inputMode: "decimal" as const, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, "") }) });
  return (
    <Modal open={open} onClose={onClose} title={t("food.custom")} wide>
      <form
        className="space-y-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t("food.name")} htmlFor="cf-name" error={errors.name}>
          <Input id="cf-name" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Maa ki dal" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("f.diet")}>
            <Select value={f.diet} onChange={(e) => setF({ ...f, diet: e.target.value })}>
              <option value="vegan">Vegan</option>
              <option value="veg">Veg</option>
              <option value="egg">Egg</option>
              <option value="nonveg">Non-veg</option>
            </Select>
          </Field>
          <Field label={t("food.basis")}>
            <Select value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value })}>
              <option value="100g">100 g</option>
              <option value="100ml">100 ml</option>
              <option value="piece">1 piece</option>
            </Select>
          </Field>
          {f.basis === "piece" && (
            <Field label={t("food.pieceName")}>
              <Input maxLength={20} value={f.pieceName} onChange={(e) => setF({ ...f, pieceName: e.target.value })} />
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Field label="kcal"><Input required {...n("kcal")} /></Field>
          <Field label={`${t("common.protein")} g`}><Input required {...n("protein")} /></Field>
          <Field label={`${t("common.carbs")} g`}><Input required {...n("carbs")} /></Field>
          <Field label={`${t("common.fat")} g`}><Input required {...n("fat")} /></Field>
          <Field label={`${t("common.fiber")} g`}><Input {...n("fiber")} /></Field>
        </div>
        <div className="flex flex-wrap gap-4">
          <Checkbox checked={f.jainOk} onChange={(v) => setF({ ...f, jainOk: v })}>{t("food.jainOk")}</Checkbox>
          <Checkbox checked={f.fastingOk} onChange={(v) => setF({ ...f, fastingOk: v })}>{t("food.fastingOk")}</Checkbox>
        </div>
        <Button type="submit" className="w-full" loading={create.isPending} disabled={!f.name || !f.kcal}>
          {t("common.save")}
        </Button>
      </form>
    </Modal>
  );
}

export default function FoodsPage() {
  const { t } = useI18n();
  const profile = useProfile();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [zone, setZone] = useState("");
  const [vrat, setVrat] = useState(false);
  const [mine, setMine] = useState(false);
  const [matchDiet, setMatchDiet] = useState(false);
  const [offset, setOffset] = useState(0);
  const [detail, setDetail] = useState<Food | null>(null);
  const [creating, setCreating] = useState(false);
  const dq = useDebounced(q);
  const qs = useMemo(() => {
    const p = new URLSearchParams({ q: dq, limit: String(PAGE), offset: String(offset) });
    if (category) p.set("category", category);
    if (zone) p.set("zone", zone);
    if (vrat) p.set("fasting", "true");
    if (mine) p.set("mine", "true");
    if (matchDiet && profile.data?.profile) p.set("dietType", profile.data.profile.preferences.dietType);
    return p.toString();
  }, [dq, category, zone, vrat, mine, matchDiet, offset, profile.data]);
  const res = useFoodSearch(qs);
  const total = res.data?.total ?? 0;

  return (
    <div>
      <PageHeader title={t("nav.foods")} subtitle={res.data ? `${total} ${t("nav.foods").toLowerCase()}` : undefined} actions={<Button onClick={() => setCreating(true)}>+ {t("food.custom")}</Button>} />
      <Card className="mb-4 space-y-3 p-4">
        <Input type="search" placeholder={t("food.searchPlaceholder")} value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} aria-label={t("common.search")} />
        <div className="flex flex-wrap items-center gap-3">
          <Select className="w-auto" value={category} onChange={(e) => { setCategory(e.target.value); setOffset(0); }} aria-label="category">
            <option value="">{t("food.allCategories")}</option>
            {FOOD_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
          <Select className="w-auto" value={zone} onChange={(e) => { setZone(e.target.value); setOffset(0); }} aria-label="region">
            <option value="">{t("food.allRegions")}</option>
            {ZONES.map((z) => (
              <option key={z} value={z}>
                {t(`zone.${z}` as DictKey)}
              </option>
            ))}
          </Select>
          <Checkbox checked={vrat} onChange={(v) => { setVrat(v); setOffset(0); }}>{t("food.vratOnly")}</Checkbox>
          <Checkbox checked={matchDiet} onChange={(v) => { setMatchDiet(v); setOffset(0); }}>{t("food.matchMyDiet")}</Checkbox>
          <Checkbox checked={mine} onChange={(v) => { setMine(v); setOffset(0); }}>{t("food.mine")}</Checkbox>
        </div>
      </Card>
      <Card className="p-2">
        {res.isLoading ? (
          <div className="flex justify-center py-12 text-brand-600"><Spinner /></div>
        ) : res.data?.items.length ? (
          <div className="grid gap-0.5 md:grid-cols-2">
            {res.data.items.map((f) => (
              <FoodResult key={f.id} food={f} onClick={() => setDetail(f)} />
            ))}
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-slate-500">{t("food.noResults")}</p>
        )}
      </Card>
      {total > PAGE && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>←</Button>
          <span className="text-slate-600">{offset + 1}–{Math.min(total, offset + PAGE)} {t("common.of")} {total}</span>
          <Button size="sm" variant="secondary" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>→</Button>
        </div>
      )}
      {detail && <FoodDetail food={detail} onClose={() => setDetail(null)} />}
      <CustomFoodModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
