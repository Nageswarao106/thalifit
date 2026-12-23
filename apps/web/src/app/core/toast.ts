import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from "@angular/core";

export interface ToastItem {
  id: number;
  message: string;
  tone: "success" | "error";
}

@Injectable({ providedIn: "root" })
export class Toasts {
  readonly items = signal<ToastItem[]>([]);
  private seq = 0;

  show(message: string, tone: ToastItem["tone"] = "success") {
    const id = ++this.seq;
    this.items.update((x) => [...x.slice(-2), { id, message, tone }]);
    setTimeout(() => this.items.update((x) => x.filter((i) => i.id !== id)), 3500);
  }

  error(message: string) {
    this.show(message, "error");
  }
}

@Component({
  selector: "tf-toasts",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div aria-live="polite" class="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end">
      @for (t of toasts.items(); track t.id) {
        <div
          class="pointer-events-auto max-w-sm rounded-2xl border px-4 py-3 text-sm font-semibold shadow-2xl backdrop-blur"
          [class]="t.tone === 'error' ? 'border-rose-400/40 bg-rose-950/90 text-rose-100' : 'border-gold-400/40 bg-navy-900/95 text-gold-200'"
        >
          {{ t.message }}
        </div>
      }
    </div>
  `,
})
export class ToastHost {
  protected readonly toasts = inject(Toasts);
}
