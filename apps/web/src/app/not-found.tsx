import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-6xl" aria-hidden>
        🍽️
      </p>
      <h1 className="text-2xl font-extrabold text-slate-900">This plate is empty</h1>
      <p className="text-sm text-slate-600">The page you were looking for doesn&apos;t exist.</p>
      <Link href="/" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">
        Go home
      </Link>
    </div>
  );
}
