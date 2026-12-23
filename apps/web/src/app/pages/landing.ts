import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DIET_TYPES } from "@thalifit/core";
import { I18n } from "../core/i18n";
import { LanguageToggle, Logo } from "../ui/basics";

@Component({
  selector: "tf-landing",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Logo, LanguageToggle],
  template: `
    <header class="sticky top-0 z-30 border-b border-gold-500/20 bg-navy-950/80 backdrop-blur-md">
      <div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <tf-logo />
        <nav class="flex items-center gap-2">
          <a href="#how" class="hidden rounded-full px-3 py-2 text-sm font-bold text-slate-300 hover:text-white md:inline-flex">{{ i18n.t("landing.how") }}</a>
          <tf-lang class="hidden sm:inline-flex" />
          <a routerLink="/login" class="btn btn-dark btn-sm">{{ i18n.t("landing.login") }}</a>
          <a routerLink="/signup" class="btn btn-gold btn-sm">{{ i18n.t("ui.startFree") }}</a>
        </nav>
      </div>
    </header>

    <main>
      <section class="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-16 sm:px-6 lg:grid-cols-2 lg:pt-20">
        <div>
          <p class="badge badge-gold mb-5 px-3 py-1 text-xs">✦ {{ i18n.t("brand.tagline") }}</p>
          <h1 class="text-4xl leading-[1.08] font-black tracking-tight text-white sm:text-5xl lg:text-6xl">
            <span class="bg-gradient-to-r from-gold-200 via-gold-300 to-gold-600 bg-clip-text text-transparent">{{ i18n.t("landing.hero") }}</span>
          </h1>
          <p class="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">{{ i18n.t("landing.sub") }}</p>
          <div class="mt-8 flex flex-wrap items-center gap-3">
            <a routerLink="/signup" class="btn btn-gold btn-lg">{{ i18n.t("landing.cta") }} →</a>
            <span class="text-sm text-slate-400">{{ i18n.t("landing.free") }}</span>
          </div>
          <tf-lang class="mt-6 sm:hidden" />
          <dl class="mt-10 grid max-w-lg grid-cols-4 gap-3">
            @for (s of stats; track s.label) {
              <div class="panel px-3 py-3 text-center">
                <dt class="sr-only">{{ i18n.t(s.label) }}</dt>
                <dd class="text-xl font-black text-gold-300">{{ s.value }}</dd>
                <dd class="mt-0.5 text-[11px] font-semibold text-slate-400">{{ i18n.t(s.label) }}</dd>
              </div>
            }
          </dl>
        </div>

        <!-- Product preview (static sample data) -->
        <div class="relative" aria-hidden="true">
          <div class="absolute -inset-6 -z-10 rounded-[2.5rem] bg-[radial-gradient(circle_at_70%_20%,rgba(221,182,92,.22),transparent_60%),radial-gradient(circle_at_20%_80%,rgba(56,189,248,.15),transparent_55%)]"></div>
          <div class="card p-5">
            <p class="eyebrow">{{ i18n.t("ui.caloriesLeft") }}</p>
            <div class="mt-1 flex items-end justify-between">
              <p class="text-4xl font-black text-white">1,184 <span class="text-sm font-bold text-gold-300">kcal</span></p>
              <span class="badge badge-gold">666 / 1,850 kcal</span>
            </div>
            <div class="track mt-4"><span class="w-[36%] bg-gradient-to-r from-gold-300 to-gold-600"></span></div>
            <div class="mt-4 grid grid-cols-3 gap-2">
              <div class="panel p-2.5"><p class="text-[11px] font-bold text-sky-300">{{ i18n.t("common.protein") }}</p><p class="text-sm font-extrabold text-white">43g <span class="text-slate-500">/ 110g</span></p></div>
              <div class="panel p-2.5"><p class="text-[11px] font-bold text-gold-300">{{ i18n.t("common.carbs") }}</p><p class="text-sm font-extrabold text-white">82g <span class="text-slate-500">/ 210g</span></p></div>
              <div class="panel p-2.5"><p class="text-[11px] font-bold text-emerald-300">{{ i18n.t("common.fat") }}</p><p class="text-sm font-extrabold text-white">19g <span class="text-slate-500">/ 55g</span></p></div>
            </div>
            <div class="mt-4 space-y-3">
              @for (m of sample; track m.slot) {
                <div class="panel p-3.5">
                  <div class="flex items-center gap-2">
                    <span class="badge badge-slate">🕗 {{ m.time }}</span>
                    <span class="eyebrow">{{ i18n.t(m.slot) }}</span>
                    <span class="badge" [class]="m.vegClass">{{ m.diet }}</span>
                  </div>
                  <p class="mt-1.5 font-bold text-white">{{ m.name }}</p>
                  <div class="mt-2 flex flex-wrap gap-3">
                    <span class="macro-chip text-gold-300">🔥 {{ m.kcal }} kcal</span>
                    <span class="macro-chip text-sky-300">◎ {{ m.p }}g P</span>
                    <span class="macro-chip text-gold-200">{{ m.c }}g C</span>
                    <span class="macro-chip text-emerald-300">{{ m.f }}g F</span>
                  </div>
                  <div class="mt-3 grid grid-cols-2 gap-2">
                    <span class="btn btn-sm" [class]="m.done ? 'btn-done' : 'btn-gold'">{{ m.done ? i18n.t("ui.completed") : i18n.t("ui.notCompleted") }}</span>
                    <span class="btn btn-dark btn-sm">⇄ {{ i18n.t("plan.swap") }}</span>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      </section>

      <section class="border-y border-gold-500/15 bg-navy-900/50">
        <div class="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <p class="text-center text-sm font-semibold text-slate-400">{{ i18n.t("ui.trusted") }}</p>
          <div class="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            @for (f of features; track f.t) {
              <div class="card p-5 transition hover:-translate-y-0.5 hover:shadow-glow">
                <div class="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-gold-400/30 bg-gold-400/10 text-2xl">{{ f.icon }}</div>
                <h2 class="font-extrabold text-white">{{ i18n.t(f.t) }}</h2>
                <p class="mt-2 text-sm leading-relaxed text-slate-400">{{ i18n.t(f.d) }}</p>
              </div>
            }
          </div>
        </div>
      </section>

      <section id="how" class="mx-auto max-w-5xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 class="text-center text-3xl font-black text-white">{{ i18n.t("landing.how") }}</h2>
        <ol class="mt-10 grid gap-5 sm:grid-cols-3">
          @for (k of steps; track k; let i = $index) {
            <li class="card-blue p-6">
              <span class="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-gold-300 to-gold-600 text-sm font-black text-navy-950">{{ i + 1 }}</span>
              <p class="mt-4 text-sm leading-relaxed text-slate-300">{{ i18n.t(k) }}</p>
            </li>
          }
        </ol>
        <div class="card mt-14 flex flex-col items-center gap-4 p-8 text-center sm:p-10">
          <h3 class="text-2xl font-black text-white">{{ i18n.t("brand.tagline") }}</h3>
          <p class="text-sm text-slate-400">{{ i18n.t("landing.free") }}</p>
          <a routerLink="/signup" class="btn btn-gold btn-lg">{{ i18n.t("ui.startFree") }}</a>
        </div>
      </section>
    </main>

    <footer class="border-t border-gold-500/15 bg-navy-950">
      <div class="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p class="max-w-2xl text-xs leading-relaxed">{{ i18n.t("common.disclaimer") }}</p>
        <div class="flex gap-4">
          <a routerLink="/privacy" class="hover:text-white">{{ i18n.t("auth.privacy") }}</a>
          <a routerLink="/terms" class="hover:text-white">{{ i18n.t("auth.terms") }}</a>
        </div>
      </div>
    </footer>
  `,
})
export class LandingPage {
  protected readonly i18n = inject(I18n);
  protected readonly stats = [
    { value: "370+", label: "ui.dishes" },
    { value: String(DIET_TYPES.length), label: "ui.diets" },
    { value: "80", label: "ui.exercises" },
    { value: "2", label: "ui.languages" },
  ];
  protected readonly features = [
    { icon: "🍛", t: "landing.f1.t", d: "landing.f1.d" },
    { icon: "🪔", t: "landing.f2.t", d: "landing.f2.d" },
    { icon: "📊", t: "landing.f3.t", d: "landing.f3.d" },
    { icon: "🏋️", t: "landing.f4.t", d: "landing.f4.d" },
  ];
  protected readonly steps = ["landing.s1", "landing.s2", "landing.s3"];
  protected readonly sample = [
    { slot: "slot.breakfast", time: "08:15", name: "Moong dal chilla + curd", kcal: 386, p: 21, c: 44, f: 12, diet: "Veg", vegClass: "badge-green", done: true },
    { slot: "slot.lunch", time: "13:30", name: "Rajma chawal + kachumber", kcal: 612, p: 22, c: 96, f: 13, diet: "Veg", vegClass: "badge-green", done: false },
  ];
}
