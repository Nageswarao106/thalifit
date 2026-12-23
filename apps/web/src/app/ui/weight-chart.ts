import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";

interface Point {
  date: string;
  weightKg: number;
}

const W = 640;
const H = 220;
const PAD = { l: 40, r: 12, t: 12, b: 26 };
const ms = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
const fmtD = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** Dependency-free, accessible SVG chart: raw weigh-ins (dots) + 7-day average (gold line). */
@Component({
  selector: "tf-weight-chart",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<figure>
    <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" class="h-auto w-full" role="img" [attr.aria-label]="label()">
      <defs>
        <linearGradient id="wc-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ddb65c" stop-opacity=".28" />
          <stop offset="1" stop-color="#ddb65c" stop-opacity="0" />
        </linearGradient>
      </defs>
      @for (v of g().ticks; track v) {
        <line [attr.x1]="pad.l" [attr.x2]="w - pad.r" [attr.y1]="g().y(v)" [attr.y2]="g().y(v)" stroke="rgba(255,255,255,.07)" />
        <text [attr.x]="pad.l - 6" [attr.y]="g().y(v) + 4" text-anchor="end" fill="#64748b" font-size="10">{{ v }}</text>
      }
      @if (target(); as tw) {
        <line [attr.x1]="pad.l" [attr.x2]="w - pad.r" [attr.y1]="g().y(tw)" [attr.y2]="g().y(tw)" stroke="#38bdf8" stroke-dasharray="5 4" />
        <text [attr.x]="w - pad.r" [attr.y]="g().y(tw) - 4" text-anchor="end" fill="#7dd3fc" font-size="10" font-weight="700">🎯 {{ tw }}</text>
      }
      <path [attr.d]="area()" fill="url(#wc-fill)" />
      <path [attr.d]="line()" fill="none" stroke="#f5d076" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
      @for (p of raw(); track p.date; let i = $index) {
        <circle
          [attr.cx]="g().x(p.date)"
          [attr.cy]="g().y(p.weightKg)"
          [attr.r]="hover() === i ? 5 : 3"
          [attr.fill]="hover() === i ? '#ffffff' : '#94a3b8'"
          tabindex="0"
          [attr.aria-label]="p.date + ': ' + p.weightKg + ' kg'"
          (mouseenter)="hover.set(i)"
          (mouseleave)="hover.set(null)"
          (focus)="hover.set(i)"
          (blur)="hover.set(null)"
        />
      }
      <text [attr.x]="pad.l" [attr.y]="h - 6" fill="#64748b" font-size="10">{{ fmtD(g().t0) }}</text>
      <text [attr.x]="w - pad.r" [attr.y]="h - 6" text-anchor="end" fill="#64748b" font-size="10">{{ fmtD(g().t1) }}</text>
    </svg>
    <figcaption class="mt-1 h-5 text-center text-xs font-bold text-slate-300">{{ caption() }}</figcaption>
  </figure>`,
})
export class WeightChart {
  readonly raw = input.required<Point[]>();
  readonly trend = input.required<Point[]>();
  readonly target = input<number | null>(null);
  readonly label = input("");
  protected readonly hover = signal<number | null>(null);
  protected readonly w = W;
  protected readonly h = H;
  protected readonly pad = PAD;
  protected readonly fmtD = fmtD;

  protected readonly g = computed(() => {
    const raw = this.raw();
    const tw = this.target();
    const all = [...raw.map((p) => p.weightKg), ...(tw ? [tw] : [])];
    let lo = Math.min(...all);
    let hi = Math.max(...all);
    if (hi - lo < 2) {
      lo -= 1;
      hi += 1;
    }
    lo = Math.floor(lo - 0.5);
    hi = Math.ceil(hi + 0.5);
    const t0 = ms(raw[0]!.date);
    const t1 = Math.max(t0 + 86400000, ms(raw[raw.length - 1]!.date));
    const x = (d: string) => PAD.l + ((ms(d) - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + ((hi - v) / (hi - lo)) * (H - PAD.t - PAD.b);
    const step = Math.max(1, Math.round((hi - lo) / 4));
    const ticks: number[] = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    return { x, y, ticks, t0, t1, lo };
  });

  protected readonly line = computed(() => {
    const { x, y } = this.g();
    return this.trend()
      .map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.weightKg).toFixed(1)}`)
      .join(" ");
  });

  protected readonly area = computed(() => {
    const t = this.trend();
    if (t.length < 2) return "";
    const { x, y, lo } = this.g();
    const base = y(lo).toFixed(1);
    return `${this.line()} L${x(t[t.length - 1]!.date).toFixed(1)},${base} L${x(t[0]!.date).toFixed(1)},${base} Z`;
  });

  protected readonly caption = computed(() => {
    const i = this.hover();
    const p = i === null ? null : this.raw()[i];
    return p ? `${fmtD(ms(p.date))}: ${p.weightKg} kg` : "";
  });
}
