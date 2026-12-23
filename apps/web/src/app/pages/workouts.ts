import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from "@angular/core";
import { api, errorMessage } from "../core/api";
import { Data, qk } from "../core/data";
import { addDays, dayIndexOf, mondayOf, prettyDate, todayLocal } from "../core/format";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import type { Exercise, WorkoutDay, WorkoutPlan } from "../core/types";
import { EmptyState, Modal, Spinner } from "../ui/basics";

export const ICONS: Record<string, string> = { press: "🏋️", pull: "🚣", shoulder: "🤸", arms: "💪", squat: "🦵", deadlift: "🍑", core: "🧘‍♂️", cardio: "🚶", yoga: "🧘" };

@Component({
  selector: "tf-exercise-row",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Spinner],
  template: `@let ex = exercise();
    <li class="flex items-start gap-3 rounded-2xl border p-3.5 transition" [class]="done() ? 'border-emerald-400/30 bg-emerald-500/[0.07]' : 'border-white/[0.07] bg-navy-900/60'">
      <input type="checkbox" class="check mt-2.5" [attr.aria-label]="ex.name + ' ' + date()" [checked]="done()" (change)="toggled.emit($any($event.target).checked)" />
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold-400/25 bg-gold-400/10 text-lg" aria-hidden="true">{{ icons[ex.icon] ?? "🏋️" }}</span>
      <div class="min-w-0 flex-1">
        <p class="text-sm font-extrabold" [class]="done() ? 'text-slate-500 line-through' : 'text-white'">{{ i18n.pick(ex.name, ex.nameHi) }}</p>
        @if (ex.note) {
          <p class="text-xs text-slate-400">{{ ex.note }}</p>
        }
        @if (editing()) {
          <div class="mt-2 grid grid-cols-3 gap-2">
            <input class="input" [attr.aria-label]="i18n.t('wo.sets')" inputmode="numeric" [value]="form().sets" (input)="setForm('sets', +digits($any($event.target).value) || 1)" />
            <input class="input" [attr.aria-label]="i18n.t('wo.reps')" maxlength="20" [value]="form().reps" (input)="setForm('reps', $any($event.target).value)" />
            <input class="input" [attr.aria-label]="i18n.t('wo.load')" maxlength="60" [value]="form().load" (input)="setForm('load', $any($event.target).value)" />
            <div class="col-span-3 flex justify-end gap-2">
              <button type="button" class="btn btn-ghost btn-sm" (click)="editing.set(false)">{{ i18n.t("common.cancel") }}</button>
              <button type="button" class="btn btn-gold btn-sm" [disabled]="busy()" (click)="save()">
                @if (busy()) {
                  <tf-spinner size="h-3.5 w-3.5" />
                }
                {{ i18n.t("common.save") }}
              </button>
            </div>
          </div>
        } @else {
          <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span class="badge badge-sky">{{ ex.sets }} × {{ ex.reps }}</span>
            <span class="badge badge-violet">{{ ex.load }}</span>
            <button type="button" class="font-bold text-slate-400 hover:text-white" (click)="editing.set(true)">{{ i18n.t("common.edit") }}</button>
            <button type="button" class="font-bold text-slate-500 hover:text-rose-300" (click)="remove()">{{ i18n.t("common.delete") }}</button>
          </div>
        }
      </div>
    </li>`,
})
export class ExerciseRow {
  readonly exercise = input.required<Exercise>();
  readonly date = input.required<string>();
  readonly done = input(false);
  readonly toggled = output<boolean>();
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly icons = ICONS;
  protected readonly digits = (s: string) => s.replace(/\D/g, "");
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly form = linkedSignal(() => {
    const e = this.exercise();
    return { sets: e.sets, reps: e.reps, load: e.load };
  });

  protected setForm(k: "sets" | "reps" | "load", v: string | number) {
    this.form.update((f) => ({ ...f, [k]: v }));
  }

  private apply(p: WorkoutPlan) {
    this.data.qc.setData(qk.workouts, p);
    void this.data.qc.invalidate(["today"]);
    void this.data.qc.invalidate(["workout-log"]);
  }

  protected async save() {
    this.busy.set(true);
    try {
      this.apply((await api<{ plan: WorkoutPlan }>(`/v1/workouts/exercises/${this.exercise().id}`, { method: "PATCH", body: this.form() })).plan);
      this.editing.set(false);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove() {
    try {
      this.apply((await api<{ plan: WorkoutPlan }>(`/v1/workouts/exercises/${this.exercise().id}`, { method: "DELETE" })).plan);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    }
  }
}

@Component({
  selector: "tf-workouts",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExerciseRow, EmptyState, Modal, Spinner],
  template: `
    <div class="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-white">{{ i18n.t("wo.title") }}</h1>
        @if (plan(); as p) {
          <p class="mt-1 text-sm text-slate-400">{{ i18n.t("ws." + p.setting) }} · {{ i18n.t("exp." + p.experience) }}</p>
        }
      </div>
      <button type="button" class="btn btn-gold btn-sm" [disabled]="regenerating()" (click)="regenerate()">
        @if (regenerating()) {
          <tf-spinner size="h-4 w-4" />
        } @else {
          ↻
        }
        {{ i18n.t("wo.regenerate") }}
      </button>
    </div>

    @if (workouts.isLoading()) {
      <div class="skeleton h-64"></div>
    } @else if (!plan()) {
      <div class="card">
        <tf-empty icon="🏋️" [text]="i18n.t('wo.empty')">
          <button type="button" class="btn btn-gold" [disabled]="regenerating()" (click)="regenerate()">{{ i18n.t("wo.regenerate") }}</button>
        </tf-empty>
      </div>
    } @else {
      <nav class="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Days">
        @for (d of plan()!.days; track d.dayIndex) {
          <button type="button" class="day min-w-[92px]" (click)="day.set(d.dayIndex)" [attr.aria-current]="d.dayIndex === day() ? 'date' : null">
            <span class="text-sm font-extrabold text-white">{{ i18n.days()[d.dayIndex] }}</span>
            <span class="text-[11px] font-semibold" [class]="d.kind === 'rest' ? 'text-slate-500' : 'text-sky-300'">{{ i18n.t("kind." + d.kind) }}</span>
          </button>
        }
      </nav>
      @if (current(); as wd) {
        <section class="card-blue p-4 sm:p-5">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-lg font-extrabold text-white">{{ i18n.t("focus." + wd.focus) }}</h2>
              <p class="text-xs text-slate-400">{{ i18n.t("wo.markFor") }} {{ prettyDate(date(), i18n.locale()) }}</p>
            </div>
            <div class="flex items-center gap-2">
              @if (wd.exercises.length) {
                <span class="badge badge-sky">{{ doneCount() }}/{{ wd.exercises.length }}</span>
              }
              <button type="button" class="btn btn-sky btn-sm" (click)="adding.set(true)">+ {{ i18n.t("wo.addExercise") }}</button>
            </div>
          </div>
          @if (!wd.exercises.length) {
            <p class="py-6 text-center text-sm text-slate-400">{{ i18n.t("dash.restDay") }}</p>
          } @else {
            <ul class="space-y-2.5">
              @for (ex of wd.exercises; track ex.id) {
                <tf-exercise-row [exercise]="ex" [date]="date()" [done]="isDone(ex.id)" (toggled)="toggle(ex.id, $event)" />
              }
            </ul>
          }
        </section>
      }
    }

    <tf-modal [open]="adding()" [title]="i18n.t('wo.addExercise')" (closed)="adding.set(false)">
      <form class="space-y-3" (submit)="$event.preventDefault(); add()">
        <div>
          <label class="label" for="ex-name">{{ i18n.t("food.name") }}</label>
          <input id="ex-name" class="input" required maxlength="80" placeholder="Push-ups" [value]="newEx().name" (input)="setNew('name', $any($event.target).value)" />
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="label" for="ex-sets">{{ i18n.t("wo.sets") }}</label><input id="ex-sets" class="input" inputmode="numeric" [value]="newEx().sets" (input)="setNew('sets', +digits($any($event.target).value) || 1)" /></div>
          <div><label class="label" for="ex-reps">{{ i18n.t("wo.reps") }}</label><input id="ex-reps" class="input" maxlength="20" [value]="newEx().reps" (input)="setNew('reps', $any($event.target).value)" /></div>
          <div><label class="label" for="ex-load">{{ i18n.t("wo.load") }}</label><input id="ex-load" class="input" maxlength="60" [value]="newEx().load" (input)="setNew('load', $any($event.target).value)" /></div>
        </div>
        <select class="input" aria-label="icon" (change)="setNew('icon', $any($event.target).value)">
          @for (k of iconKeys; track k) {
            <option [value]="k" [selected]="k === newEx().icon">{{ icons[k] }} {{ k }}</option>
          }
        </select>
        <button type="submit" class="btn btn-gold w-full" [disabled]="busy() || !newEx().name.trim()">
          @if (busy()) {
            <tf-spinner size="h-4 w-4" />
          }
          {{ i18n.t("common.add") }}
        </button>
      </form>
    </tf-modal>
  `,
})
export class WorkoutsPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly prettyDate = prettyDate;
  protected readonly icons = ICONS;
  protected readonly iconKeys = Object.keys(ICONS);
  protected readonly digits = (s: string) => s.replace(/\D/g, "");
  private readonly profile = this.data.profile();
  private readonly today = computed(() => todayLocal(this.profile.data()?.profile?.timezone));
  protected readonly day = linkedSignal(() => dayIndexOf(this.today()));
  protected readonly date = computed(() => addDays(mondayOf(this.today()), this.day()));
  protected readonly workouts = this.data.workouts();
  private readonly log = this.data.workoutLog(this.date);
  protected readonly plan = computed(() => this.workouts.data() ?? null);
  protected readonly current = computed(() => this.plan()?.days.find((d) => d.dayIndex === this.day()) ?? null);
  private readonly pending = signal<Record<string, boolean>>({});
  private readonly doneIds = computed(() => new Set(this.log.data()?.exercises.filter((e) => e.done).map((e) => e.id)));
  protected readonly doneCount = computed(() => this.current()?.exercises.filter((e) => this.isDone(e.id)).length ?? 0);
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly regenerating = signal(false);
  protected readonly newEx = signal({ name: "", sets: 3, reps: "10-12", load: "Bodyweight", icon: "press" });

  protected isDone(id: string) {
    return this.pending()[id] ?? this.doneIds().has(id);
  }

  protected setNew(k: string, v: string | number) {
    this.newEx.update((x) => ({ ...x, [k]: v }));
  }

  /** Optimistic tick with rollback on failure. */
  protected async toggle(id: string, completed: boolean) {
    const date = this.date();
    const key = qk.workoutLog(date);
    this.pending.update((p) => ({ ...p, [id]: completed }));
    const prev = this.data.qc.getData<WorkoutDay | null>(key);
    if (prev) this.data.qc.setData<WorkoutDay>(key, { ...prev, exercises: prev.exercises.map((e) => (e.id === id ? { ...e, done: completed } : e)) });
    try {
      await api("/v1/workouts/log", { method: "PUT", body: { date, exerciseId: id, completed } });
    } catch (e) {
      if (prev) this.data.qc.setData(key, prev);
      this.toasts.error(errorMessage(e));
    } finally {
      this.pending.update(({ [id]: _drop, ...rest }) => rest);
      void this.data.qc.invalidate(["today"]);
    }
  }

  protected async regenerate() {
    this.regenerating.set(true);
    try {
      this.data.qc.setData(qk.workouts, (await api<{ plan: WorkoutPlan }>("/v1/workouts/generate", { method: "POST" })).plan);
      void this.data.qc.invalidate(["workout-log"]);
      void this.data.qc.invalidate(["today"]);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.regenerating.set(false);
    }
  }

  protected async add() {
    this.busy.set(true);
    try {
      const r = await api<{ plan: WorkoutPlan }>("/v1/workouts/exercises", { method: "POST", body: { ...this.newEx(), dayIndex: this.day() } });
      this.data.qc.setData(qk.workouts, r.plan);
      this.adding.set(false);
      this.newEx.update((x) => ({ ...x, name: "" }));
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
