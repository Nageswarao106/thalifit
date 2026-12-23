import "@angular/compiler";
import { Injector, PLATFORM_ID, runInInjectionContext } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { QueryClient } from "./query";

/** Browser-like QueryClient without TestBed (no DOM listeners needed in node). */
function client(): QueryClient {
  (globalThis as { document?: unknown }).document ??= { addEventListener: () => undefined, visibilityState: "visible" };
  const injector = Injector.create({ providers: [{ provide: PLATFORM_ID, useValue: "browser" }, { provide: QueryClient }] });
  return runInInjectionContext(injector, () => injector.get(QueryClient));
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("QueryClient", () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => vi.useRealTimers());

  it("fetches once per key and shares the entry", async () => {
    const qc = client();
    const fn = vi.fn(async () => 42);
    const a = qc.query(() => ({ key: ["x"], fn }));
    const b = qc.query(() => ({ key: ["x"], fn }));
    expect(a.isLoading()).toBe(true);
    b.data();
    await flush();
    await flush();
    expect(a.data()).toBe(42);
    expect(b.data()).toBe(42);
    expect(a.isLoading()).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("invalidates by key prefix only", async () => {
    const qc = client();
    let n = 0;
    const today = qc.query(() => ({ key: ["today", "2026-12-22"], fn: async () => ++n }));
    const me = qc.query(() => ({ key: ["me"], fn: async () => "u" }));
    today.data();
    me.data();
    await flush();
    await qc.invalidate(["today"]);
    expect(today.data()).toBe(2);
    expect(me.data()).toBe("u");
  });

  it("retries server errors, but not client errors", async () => {
    vi.useFakeTimers();
    const qc = client();
    let calls = 0;
    const flaky = qc.query(() => ({
      key: ["flaky"],
      fn: async () => {
        if (++calls < 3) throw new ApiError(503, "SERVER_ERROR", "cold start");
        return "ok";
      },
    }));
    flaky.data();
    await vi.runAllTimersAsync();
    expect(flaky.data()).toBe("ok");
    expect(calls).toBe(3);

    let bad = 0;
    const q401 = qc.query(() => ({
      key: ["bad"],
      fn: async () => {
        bad++;
        throw new ApiError(400, "BAD", "nope");
      },
    }));
    q401.data();
    await vi.runAllTimersAsync();
    expect(bad).toBe(1);
    expect(q401.error()).toBeInstanceOf(ApiError);
    expect(q401.isLoading()).toBe(false);
  });

  it("supports optimistic writes", async () => {
    const qc = client();
    const q = qc.query(() => ({ key: ["log"], fn: async () => ({ done: false }) }));
    q.data();
    await flush();
    qc.setData(["log"], { done: true });
    expect(q.data()).toEqual({ done: true });
    qc.setData<{ done: boolean }>(["log"], (prev) => ({ done: !prev!.done }));
    expect(q.data()).toEqual({ done: false });
  });

  it("does not fetch while disabled", async () => {
    const qc = client();
    const fn = vi.fn(async () => 1);
    const q = qc.query(() => ({ key: ["off"], fn, enabled: false }));
    expect(q.data()).toBeUndefined();
    expect(q.isLoading()).toBe(false);
    await flush();
    expect(fn).not.toHaveBeenCalled();
  });
});
