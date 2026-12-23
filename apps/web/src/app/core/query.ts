import { DestroyRef, Injectable, PLATFORM_ID, Signal, computed, inject, signal, untracked } from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import { ApiError } from "./api";

/**
 * A small signal-based server-state cache (the role TanStack Query played in the React app):
 * one shared entry per key, stale-time, retries for flaky/cold servers, prefix invalidation,
 * optimistic writes and refetch when the tab becomes visible again.
 */

type Key = readonly unknown[];
const hash = (k: Key) => JSON.stringify(k);
const startsWith = (k: Key, prefix: Key) => prefix.every((p, i) => JSON.stringify(k[i]) === JSON.stringify(p));

class Entry<T> {
  readonly data = signal<T | undefined>(undefined);
  readonly error = signal<unknown>(null);
  readonly fetching = signal(false);
  updatedAt = 0;
  lastAccess = Date.now();
  private inflight: Promise<void> | null = null;
  private controller: AbortController | null = null;

  constructor(
    readonly key: Key,
    public fn: (signal: AbortSignal) => Promise<T>,
    public staleTime: number,
  ) {}

  isStale() {
    return Date.now() - this.updatedAt > this.staleTime;
  }

  fetch(): Promise<void> {
    if (this.inflight) return this.inflight;
    this.controller = new AbortController();
    const { signal: abort } = this.controller;
    this.fetching.set(true);
    this.inflight = (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const value = await this.fn(abort);
          if (abort.aborted) return;
          this.data.set(value);
          this.error.set(null);
          this.updatedAt = Date.now();
          return;
        } catch (e) {
          if (abort.aborted) return;
          const retryable = (e instanceof ApiError && e.status >= 500) || e instanceof TypeError;
          if (!retryable || attempt >= 2) {
            this.error.set(e);
            return;
          }
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
    })().finally(() => {
      this.inflight = null;
      this.controller = null;
      this.fetching.set(false);
    });
    return this.inflight;
  }

  cancel() {
    this.controller?.abort();
  }
}

export interface Query<T> {
  data: Signal<T | undefined>;
  /** True until the first result (or error) for the current key arrives. */
  isLoading: Signal<boolean>;
  error: Signal<unknown>;
  fetching: Signal<boolean>;
  refetch(): Promise<void>;
}

export interface QueryOptions<T> {
  key: Key;
  fn: (signal: AbortSignal) => Promise<T>;
  enabled?: boolean;
  staleTime?: number;
  /** Keep showing the previous key's data while the next key loads (search-as-you-type). */
  keepPrevious?: boolean;
}

@Injectable({ providedIn: "root" })
export class QueryClient {
  private readonly entries = new Map<string, Entry<unknown>>();
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    if (this.browser) {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible") return;
        const recent = Date.now() - 10 * 60_000;
        for (const e of this.entries.values()) if (e.lastAccess > recent && e.isStale()) void e.fetch();
      });
    }
  }

  entry<T>(key: Key, fn: (signal: AbortSignal) => Promise<T>, staleTime = 30_000): Entry<T> {
    const h = hash(key);
    let e = this.entries.get(h) as Entry<T> | undefined;
    if (!e) {
      e = new Entry<T>(key, fn, staleTime);
      this.entries.set(h, e as Entry<unknown>);
    } else {
      e.fn = fn;
    }
    e.lastAccess = Date.now();
    // Never fetch while pre-rendering on the server: there is no session there.
    if (this.browser && (e.data() === undefined || e.isStale())) {
      const target = e;
      queueMicrotask(() => void target.fetch());
    }
    return e;
  }

  getData<T>(key: Key): T | undefined {
    return this.entries.get(hash(key))?.data() as T | undefined;
  }

  setData<T>(key: Key, value: T | ((prev: T | undefined) => T)) {
    const h = hash(key);
    let e = this.entries.get(h) as Entry<T> | undefined;
    if (!e) {
      e = new Entry<T>(key, () => Promise.resolve(untracked(() => e!.data()) as T), 30_000);
      this.entries.set(h, e as Entry<unknown>);
    }
    const next = typeof value === "function" ? (value as (p: T | undefined) => T)(e.data()) : value;
    e.cancel();
    e.data.set(next);
    e.error.set(null);
    e.updatedAt = Date.now();
  }

  /** Mark matching entries stale and refetch the ones that have data. */
  async invalidate(prefix: Key = []): Promise<void> {
    const jobs: Promise<void>[] = [];
    for (const e of this.entries.values()) {
      if (!startsWith(e.key, prefix)) continue;
      e.updatedAt = 0;
      if (this.browser) jobs.push(e.fetch());
    }
    await Promise.all(jobs);
  }

  cancel(prefix: Key) {
    for (const e of this.entries.values()) if (startsWith(e.key, prefix)) e.cancel();
  }

  clear() {
    for (const e of this.entries.values()) e.cancel();
    this.entries.clear();
  }

  /** Reactive query: re-resolves whenever signals read inside `options` change. */
  query<T>(options: () => QueryOptions<T>): Query<T> {
    let last: T | undefined;
    let keep = false;
    const current = computed(() => {
      const o = options();
      keep = !!o.keepPrevious;
      if (o.enabled === false) return null;
      return untracked(() => this.entry(o.key, o.fn, o.staleTime));
    });
    const data = computed(() => {
      const d = current()?.data();
      if (d !== undefined) last = d;
      return d ?? (keep ? last : undefined);
    });
    return {
      data,
      isLoading: computed(() => {
        const e = current();
        return !!e && e.data() === undefined && !e.error() && !(keep && last !== undefined);
      }),
      error: computed(() => current()?.error() ?? null),
      fetching: computed(() => current()?.fetching() ?? false),
      refetch: () => untracked(() => current()?.fetch() ?? Promise.resolve()),
    };
  }
}

/** Tracks a pending async action (a "mutation") so buttons can show spinners. */
export function task() {
  const pending = signal(false);
  const destroyed = { v: false };
  inject(DestroyRef, { optional: true })?.onDestroy(() => (destroyed.v = true));
  return {
    pending: pending.asReadonly(),
    async run<R>(fn: () => Promise<R>): Promise<R | undefined> {
      if (pending()) return undefined;
      pending.set(true);
      try {
        return await fn();
      } finally {
        if (!destroyed.v) pending.set(false);
      }
    },
  };
}
