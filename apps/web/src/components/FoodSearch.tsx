"use client";

import { SLOTS, macrosForQty, type Slot } from "@thalifit/core";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Checkbox, Field, Input, Modal, Select, Spinner } from "./ui";
import { fmt, unitShort } from "@/lib/format";
import { useFoodSearch } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Food } from "@/lib/types";

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export const DIET_DOT: Record<Food["diet"], string> = { vegan: "bg-lime-500", veg: "bg-green-600", egg: "bg-amber-500", nonveg: "bg-red-600" };

/** FSSAI-style veg / non-veg marker. */
export function DietMark({ diet }: { diet: Food["diet"] }) {
  const border = diet === "nonveg" ? "border-red-600" : diet === "egg" ? "border-amber-500" : "border-green-600";
  return (
    <span className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border-2 ${border}`} title={diet}>
      <span className={`h-1.5 w-1.5 rounded-full ${DIET_DOT[diet]}`} />
    </span>
  );
}

export function FoodResult({ food, onClick }: { food: Food; onClick?: () => void }) {
  const { pick, t } = useI18n();
  const s = food.servings[0];
  const m = s ? macrosForQty(food, food.basis, s.qty) : food;
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-50 focus:bg-slate-50 focus:outline-none">
      <DietMark diet={food.diet} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{pick(food.name, food.nameHi)}</p>
        <p className="truncate text-xs text-slate-500">
          {pick(s?.label ?? "", s?.labelHi)} · {fmt(m.kcal)} kcal · {fmt(m.protein, 1)} g P · {fmt(m.fiber, 1)} g fib
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        {food.custom && <Badge tone="violet">{t("food.mine")}</Badge>}
        {food.fastingOk && <Badge tone="amber">{t("food.fastingOk")}</Badge>}
      </div>
    </button>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  onPick: (food: Food, qty: number, slot: Slot) => Promise<void> | void;
  defaultSlot?: Slot;
  showSlot?: boolean;
  dietType?: string;
  allergies?: string[];
  title?: string;
}

export function FoodSearchModal({ open, onClose, onPick, defaultSlot = "breakfast", showSlot = true, dietType, allergies = [], title }: Props) {
  const { t, pick } = useI18n();
  const [q, setQ] = useState("");
  const [matchDiet, setMatchDiet] = useState(true);
  const [selected, setSelected] = useState<Food | null>(null);
  const [qty, setQty] = useState(100);
  const [slot, setSlot] = useState<Slot>(defaultSlot);
  const [busy, setBusy] = useState(false);
  const dq = useDebounced(q);

  useEffect(() => {
    if (open) {
      setSelected(null);
      setQ("");
      setSlot(defaultSlot);
    }
  }, [open, defaultSlot]);

  const qs = useMemo(() => {
    const p = new URLSearchParams({ q: dq, limit: "25" });
    if (matchDiet && dietType) p.set("dietType", dietType);
    if (matchDiet && allergies.length) p.set("excludeAllergens", allergies.join(","));
    return p.toString();
  }, [dq, matchDiet, dietType, allergies]);
  const res = useFoodSearch(qs, open && !selected);

  const choose = (f: Food) => {
    setSelected(f);
    setQty(f.servings[0]?.qty ?? (f.basis === "piece" ? 1 : 100));
  };
  const m = selected ? macrosForQty(selected, selected.basis, qty) : null;

  return (
    <Modal open={open} onClose={onClose} title={title ?? t("plan.addFood")} wide>
      {!selected ? (
        <div className="space-y-3">
          <Input autoFocus type="search" placeholder={t("food.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("common.search")} />
          {dietType && (
            <Checkbox checked={matchDiet} onChange={setMatchDiet}>
              {t("food.matchMyDiet")}
            </Checkbox>
          )}
          <div className="max-h-[50vh] min-h-[200px] overflow-y-auto rounded-xl border border-slate-100">
            {res.isLoading ? (
              <div className="flex justify-center py-10 text-brand-600">
                <Spinner />
              </div>
            ) : res.data?.items.length ? (
              res.data.items.map((f) => <FoodResult key={f.id} food={f} onClick={() => choose(f)} />)
            ) : (
              <p className="px-4 py-10 text-center text-sm text-slate-500">{t("food.noResults")}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <button type="button" className="text-xs font-semibold text-brand-700" onClick={() => setSelected(null)}>
            ← {t("common.back")}
          </button>
          <div className="flex items-center gap-2">
            <DietMark diet={selected.diet} />
            <h3 className="text-lg font-bold text-slate-900">{pick(selected.name, selected.nameHi)}</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected.servings.map((s) => (
              <button key={s.label} type="button" onClick={() => setQty(s.qty)} className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${qty === s.qty ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-300 text-slate-700"}`}>
                {pick(s.label, s.labelHi)}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${t("food.quantity")} (${unitShort(selected.basis, selected.pieceName)})`} htmlFor="fs-qty">
              <Input id="fs-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(Number(e.target.value.replace(/[^\d.]/g, "")) || 0)} />
            </Field>
            {showSlot && (
              <Field label={t("food.serving")} htmlFor="fs-slot">
                <Select id="fs-slot" value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
                  {SLOTS.map((s) => (
                    <option key={s} value={s}>
                      {t(`slot.${s}` as DictKey)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          {m && (
            <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
              <div><p className="text-slate-500">{t("common.kcal")}</p><p className="text-base font-extrabold">{fmt(m.kcal)}</p></div>
              <div><p className="text-slate-500">{t("common.protein")}</p><p className="text-base font-extrabold text-sky-700">{fmt(m.protein, 1)}g</p></div>
              <div><p className="text-slate-500">{t("common.carbs")}</p><p className="text-base font-extrabold text-amber-700">{fmt(m.carbs, 1)}g</p></div>
              <div><p className="text-slate-500">{t("common.fiber")}</p><p className="text-base font-extrabold text-lime-700">{fmt(m.fiber, 1)}g</p></div>
            </div>
          )}
          <Button
            className="w-full"
            loading={busy}
            disabled={!(qty > 0)}
            onClick={async () => {
              setBusy(true);
              try {
                await onPick(selected, qty, slot);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("common.add")}
          </Button>
        </div>
      )}
    </Modal>
  );
}
