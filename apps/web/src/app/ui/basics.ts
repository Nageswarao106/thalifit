import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  PLATFORM_ID,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import { RouterLink } from "@angular/router";
import { I18n } from "../core/i18n";
import type { Food } from "../core/types";

@Component({
  selector: "tf-spinner",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex" },
  template: `<svg [class]="'animate-spin ' + size()" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-opacity=".25" stroke-width="4" />
    <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" stroke-width="4" stroke-linecap="round" />
  </svg>`,
})
export class Spinner {
  readonly size = input("h-5 w-5");
}

/** Original mark: a thali (plate) with three katoris, in navy and gold. */
@Component({
  selector: "tf-logo",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `<a [routerLink]="href()" class="inline-flex items-center gap-2.5" aria-label="ThaliFit home">
    <svg viewBox="0 0 32 32" class="h-9 w-9 drop-shadow-[0_0_10px_rgba(221,182,92,.35)]" aria-hidden="true">
      <defs>
        <linearGradient id="tf-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#f5d076" />
          <stop offset="1" stop-color="#c99a3c" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill="#0d1626" stroke="url(#tf-g)" stroke-width="1.6" />
      <circle cx="16" cy="16" r="11" fill="none" stroke="#f5d076" stroke-opacity=".35" stroke-width="1" />
      <circle cx="11.2" cy="13" r="3.1" fill="#f5d076" />
      <circle cx="20.6" cy="12.2" r="3.1" fill="#38bdf8" />
      <circle cx="16" cy="20.6" r="3.5" fill="#34d399" />
    </svg>
    <span class="leading-none whitespace-nowrap">
      <span class="block text-lg font-black tracking-tight text-white">Thali<span class="text-gold-300">Fit</span></span>
      <span class="block text-[9px] font-bold tracking-[0.2em] text-gold-500/80 uppercase">Indian fitness</span>
    </span>
  </a>`,
})
export class Logo {
  readonly href = input("/");
}

@Component({
  selector: "tf-lang",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div role="group" aria-label="Language" class="inline-flex rounded-xl border border-white/10 bg-navy-900/80 p-0.5 text-xs font-bold">
    @for (l of langs; track l.id) {
      <button
        type="button"
        (click)="i18n.setLocale(l.id)"
        [attr.aria-pressed]="i18n.locale() === l.id"
        class="rounded-lg px-2.5 py-1 transition"
        [class]="i18n.locale() === l.id ? 'bg-gold-400 text-navy-950' : 'text-slate-300 hover:text-white'"
      >
        {{ l.label }}
      </button>
    }
  </div>`,
})
export class LanguageToggle {
  protected readonly i18n = inject(I18n);
  protected readonly langs = [
    { id: "en" as const, label: "English" },
    { id: "hi" as const, label: "हिन्दी" },
  ];
}

/** Accessible dialog: Escape closes, focus moves in and is restored on close. */
@Component({
  selector: "tf-modal",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (open()) {
    <div class="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" (mousedown)="backdrop($event)">
      <div
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="title()"
        class="card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-b-[20px]"
        [class]="wide() ? 'sm:max-w-2xl' : 'sm:max-w-md'"
      >
        <div class="mb-4 flex items-center justify-between gap-4">
          <h2 class="text-lg font-extrabold text-white">{{ title() }}</h2>
          <button type="button" (click)="closed.emit()" aria-label="Close" class="rounded-xl p-2 text-slate-400 hover:bg-white/5 hover:text-white">
            <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <ng-content />
      </div>
    </div>
  }`,
})
export class Modal {
  readonly open = input(false);
  readonly title = input("");
  readonly wide = input(false);
  readonly closed = output<void>();
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    effect((onCleanup) => {
      if (!this.open() || !this.browser) return;
      const prev = this.doc.activeElement as HTMLElement | null;
      const onKey = (e: KeyboardEvent) => e.key === "Escape" && this.closed.emit();
      setTimeout(() => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>("[autofocus], input, select, textarea, button:not([aria-label=Close])")?.focus());
      this.doc.addEventListener("keydown", onKey);
      this.doc.body.style.overflow = "hidden";
      onCleanup(() => {
        this.doc.removeEventListener("keydown", onKey);
        this.doc.body.style.overflow = "";
        prev?.focus?.();
      });
    });
  }

  protected backdrop(e: MouseEvent) {
    if (e.target === e.currentTarget) this.closed.emit();
  }
}

export interface ChipOption<T> {
  value: T;
  label: string;
}

/** Pill toggle buttons for single or multiple choice. */
@Component({
  selector: "tf-chips",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="flex flex-wrap gap-2" role="group" [attr.aria-label]="ariaLabel()">
    @for (o of options(); track o.value) {
      <button type="button" class="chip" [attr.aria-pressed]="isOn(o.value)" (click)="toggle(o.value)">{{ o.label }}</button>
    }
  </div>`,
})
export class Chips<T extends string | number> {
  readonly options = input.required<ChipOption<T>[]>();
  readonly value = model<T | T[] | "">("");
  readonly multiple = input(false);
  readonly max = input<number | undefined>(undefined);
  readonly ariaLabel = input<string | undefined>(undefined);

  protected isOn(v: T) {
    const cur = this.value();
    return Array.isArray(cur) ? cur.includes(v) : cur === v;
  }

  protected toggle(v: T) {
    if (!this.multiple()) return this.value.set(v);
    const arr = (this.value() as T[]) ?? [];
    if (arr.includes(v)) this.value.set(arr.filter((x) => x !== v));
    else if (!this.max() || arr.length < this.max()!) this.value.set([...arr, v]);
  }
}

/** − [qty unit] + editor that commits on blur/Enter. */
@Component({
  selector: "tf-qty",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="inline-flex items-center overflow-hidden rounded-xl border border-white/10 bg-navy-950/70">
    <button type="button" [attr.aria-label]="'Decrease ' + label()" (click)="commit(value() - step())" class="px-2.5 py-1.5 text-sm font-bold text-slate-300 hover:bg-white/5">−</button>
    <input
      [attr.aria-label]="label()"
      inputmode="decimal"
      [value]="draft()"
      (input)="draft.set(clean($any($event.target).value))"
      (blur)="commit(+draft() || 0)"
      (keydown.enter)="$any($event.target).blur()"
      class="w-14 bg-transparent py-1 text-center text-sm font-extrabold text-white focus:outline-none"
    />
    <span class="pr-2 text-xs font-bold text-slate-400 select-none">{{ unit() }}</span>
    <button type="button" [attr.aria-label]="'Increase ' + label()" (click)="commit(value() + step())" class="border-l border-white/10 px-2.5 py-1.5 text-sm font-bold text-slate-300 hover:bg-white/5">+</button>
  </div>`,
})
export class QtyStepper {
  readonly value = input.required<number>();
  readonly step = input(1);
  readonly unit = input("");
  readonly label = input("");
  readonly committed = output<number>();
  protected readonly draft = linkedSignal(() => String(this.value()));

  protected clean(v: string) {
    return v.replace(/[^\d.]/g, "");
  }

  protected commit(v: number) {
    const c = Math.max(0, Math.min(5000, Math.round(v * 100) / 100));
    this.draft.set(String(c));
    if (c !== this.value()) this.committed.emit(c);
  }
}

/** FSSAI-style veg / egg / non-veg marker. */
@Component({
  selector: "tf-diet-mark",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex" },
  template: `<span class="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border-2 bg-white" [class]="border[diet()]" [title]="diet()">
    <span class="h-1.5 w-1.5 rounded-full" [class]="dot[diet()]"></span>
  </span>`,
})
export class DietMark {
  readonly diet = input.required<Food["diet"]>();
  protected readonly border: Record<Food["diet"], string> = { vegan: "border-lime-600", veg: "border-green-600", egg: "border-amber-500", nonveg: "border-red-600" };
  protected readonly dot: Record<Food["diet"], string> = { vegan: "bg-lime-500", veg: "bg-green-600", egg: "bg-amber-500", nonveg: "bg-red-600" };
}

@Component({
  selector: "tf-empty",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
    <div class="text-4xl" aria-hidden="true">{{ icon() }}</div>
    <p class="max-w-sm text-sm text-slate-300">{{ text() }}</p>
    <ng-content />
  </div>`,
})
export class EmptyState {
  readonly icon = input("🍽️");
  readonly text = input("");
}

/** Debounced copy of a signal value (search-as-you-type). */
export function debounced<T>(source: () => T, ms = 250) {
  const out = signal(source());
  effect((onCleanup) => {
    const v = source();
    const id = setTimeout(() => out.set(v), ms);
    onCleanup(() => clearTimeout(id));
  });
  return out.asReadonly();
}
