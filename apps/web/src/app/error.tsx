"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl" aria-hidden>
        😕
      </p>
      <h1 className="text-xl font-extrabold text-slate-900">Something went wrong</h1>
      <p className="max-w-sm text-sm text-slate-600">Please try again. If it keeps happening, sign out and back in.</p>
      <button onClick={reset} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">
        Try again
      </button>
    </div>
  );
}
