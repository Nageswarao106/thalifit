import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from "@angular/core";
import { api, errorMessage } from "../core/api";
import { Data, qk } from "../core/data";
import { addDays, fmt, prettyDate, todayLocal } from "../core/format";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import { EmptyState, Spinner } from "../ui/basics";
import { WeightChart } from "../ui/weight-chart";

const signed = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${n > 0 ? "+" : ""}${n} kg`);

@Component({
  selector: "tf-progress",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyState, Spinner, WeightChart],
  template: `
    <h1 class="mb-5 text-3xl font-black tracking-tight text-white">{{ i18n.t("pr.title") }}</h1>

    @if (summary.isLoading()) {
      <div class="skeleton h-24"></div>
    } @else {
      <div class="grid grid-cols-2 gap-3 md:grid-cols-5">
        @for (s of stats(); track s.label) {
          <div class="panel p-3.5">
            <p class="text-xs font-bold text-slate-400">{{ s.label }}</p>
            <p class="mt-1 text-xl font-black" [class]="s.tone">{{ s.value }}</p>
          </div>
        }
      </div>
    }

    <div class="mt-6 grid items-start gap-6 lg:grid-cols-12">
      <section class="card p-4 sm:p-5 lg:col-span-8">
        <h2 class="mb-2 font-extrabold text-white">{{ i18n.t("pr.weight") }} <span class="text-xs font-bold text-gold-300">— {{ i18n.t("pr.trend") }}</span></h2>
        @if (raw().length >= 2 && summary.data()) {
          <tf-weight-chart [raw]="raw()" [trend]="summary.data()!.trend" [target]="summary.data()!.targetWeightKg" [label]="i18n.t('pr.weight')" />
        } @else {
          <tf-empty icon="⚖️" [text]="i18n.t('pr.noData')" />
        }
      </section>

      <section class="card p-4 sm:p-5 lg:col-span-4">
        <h2 class="mb-3 font-extrabold text-white">{{ i18n.t("pr.logMeasurements") }}</h2>
        <form class="space-y-3" (submit)="$event.preventDefault(); save()">
          <div>
            <label class="label" for="m-date">Date</label>
            <input id="m-date" class="input" type="date" [max]="today()" [value]="form().date" (change)="setForm('date', $any($event.target).value)" />
          </div>
          @for (f of fields(); track f.k) {
            <div>
              <label class="label" [for]="'m-' + f.k">{{ f.label }}</label>
              <input [id]="'m-' + f.k" class="input" inputmode="decimal" [value]="form()[f.k]" (input)="setForm(f.k, decimal($any($event.target).value))" />
            </div>
          }
          <button type="submit" class="btn btn-gold w-full" [disabled]="busy() || !hasAny()">
            @if (busy()) {
              <tf-spinner size="h-4 w-4" />
            }
            {{ i18n.t("common.save") }}
          </button>
        </form>
      </section>
    </div>

    <section class="card mt-6 overflow-hidden">
      <h2 class="border-b border-white/[0.06] px-4 py-3 font-extrabold text-white">{{ i18n.t("pr.history") }}</h2>
      <div class="overflow-x-auto">
        <table class="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>{{ i18n.t("common.water") }}</th>
              <th>{{ i18n.t("common.steps") }}</th>
              <th>{{ i18n.t("pr.weight") }}</th>
              <th>{{ i18n.t("pr.waist") }}</th>
            </tr>
          </thead>
          <tbody>
            @for (r of history(); track r.date) {
              <tr>
                <td class="font-semibold whitespace-nowrap text-slate-300">{{ prettyDate(r.date, i18n.locale()) }}</td>
                <td class="text-sky-300">{{ r.water }}</td>
                <td>{{ r.steps }}</td>
                <td class="font-bold text-white">{{ r.weight }}</td>
                <td>{{ r.waist }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class ProgressPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly prettyDate = prettyDate;
  protected readonly decimal = (s: string) => s.replace(/[^\d.]/g, "");
  private readonly profile = this.data.profile();
  protected readonly today = computed(() => todayLocal(this.profile.data()?.profile?.timezone));
  protected readonly summary = this.data.summary(this.today);
  private readonly metrics = this.data.metrics(() => [addDays(this.today(), -120), this.today()]);
  private readonly checkins = this.data.checkins(() => [addDays(this.today(), -13), this.today()]);
  protected readonly busy = signal(false);
  protected readonly form = linkedSignal(() => ({ date: this.today(), weightKg: "", waistCm: "", hipCm: "", chestCm: "" }));
  protected readonly hasAny = computed(() => {
    const f = this.form();
    return !!(f.weightKg || f.waistCm || f.hipCm || f.chestCm);
  });

  protected readonly fields = computed(() => [
    { k: "weightKg" as const, label: this.i18n.t("f.weight") },
    { k: "waistCm" as const, label: this.i18n.t("pr.waist") },
    { k: "hipCm" as const, label: this.i18n.t("pr.hip") },
    { k: "chestCm" as const, label: this.i18n.t("pr.chest") },
  ]);

  protected readonly raw = computed(() =>
    (this.metrics.data() ?? []).filter((m) => m.weightKg !== null).map((m) => ({ date: m.date, weightKg: m.weightKg! })),
  );

  protected readonly stats = computed(() => {
    const s = this.summary.data();
    const toGo = s?.latest && s.targetWeightKg ? Math.round((s.latest.weightKg - s.targetWeightKg) * 10) / 10 : null;
    const tone = (n: number | null | undefined) => ((n ?? 0) <= 0 ? "text-emerald-300" : "text-gold-300");
    return [
      { label: this.i18n.t("pr.weight"), value: s?.latest ? `${s.latest.weightKg} kg` : "–", tone: "text-white" },
      { label: this.i18n.t("pr.change7"), value: signed(s?.change7dKg), tone: tone(s?.change7dKg) },
      { label: this.i18n.t("pr.change30"), value: signed(s?.change30dKg), tone: tone(s?.change30dKg) },
      { label: this.i18n.t("pr.total"), value: signed(s?.totalChangeKg), tone: "text-white" },
      { label: toGo !== null ? this.i18n.t("pr.toGo") : "BMI", value: toGo !== null ? `${Math.abs(toGo)} kg` : s?.bmi ? String(s.bmi) : "–", tone: "text-sky-300" },
    ];
  });

  protected readonly history = computed(() =>
    Array.from({ length: 14 }, (_, i) => addDays(this.today(), -i)).map((d) => {
      const c = this.checkins.data()?.find((x) => x.date === d);
      const m = this.metrics.data()?.find((x) => x.date === d);
      return {
        date: d,
        water: c?.waterMl ? `${(c.waterMl / 1000).toFixed(2)} L` : "–",
        steps: c?.steps ? fmt(c.steps) : "–",
        weight: m?.weightKg ? `${m.weightKg} kg` : "–",
        waist: m?.waistCm ? `${m.waistCm} cm` : "–",
      };
    }),
  );

  protected setForm(k: string, v: string) {
    this.form.update((f) => ({ ...f, [k]: v }));
  }

  protected async save() {
    const f = this.form();
    const body = Object.fromEntries(
      Object.entries({ weightKg: f.weightKg, waistCm: f.waistCm, hipCm: f.hipCm, chestCm: f.chestCm })
        .filter(([, v]) => v !== "")
        .map(([k, v]) => [k, Number(v)]),
    );
    this.busy.set(true);
    try {
      await api(`/v1/progress/metrics/${f.date}`, { method: "PUT", body });
      this.form.set({ ...f, weightKg: "", waistCm: "", hipCm: "", chestCm: "" });
      this.toasts.show(this.i18n.t("common.saved"));
      void this.data.qc.invalidate(["metrics"]);
      void this.data.qc.invalidate(["progress-summary"]);
      void this.data.qc.invalidate(qk.profile);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
